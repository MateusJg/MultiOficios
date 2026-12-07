/// <reference types="node" />

/**
 * MultiOficios Full-Stack Engine (Option A: Node.js + Express + TypeScript)
 * Unifies API REST Microservices, Real-Time Endpoints, and Vite Middleware
 */

import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import http from 'http';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { INITIAL_COLLABORATORS, INITIAL_CONTRACTS } from './src/data/mockData';
import { Collaborator, WorkContract, ServiceStatus } from './src/types';
import { SERVICE_AREA, SERVICE_AREA_MIDPOINT, isInsideServiceArea, OUT_OF_AREA_MESSAGE } from './src/data/serviceArea';
import {
  initDb,
  dbHealth,
  databaseEngine,
  DocCollection,
  listChatMessages,
  addChatMessage,
  listChats,
  markChatRead,
  getAliases,
  setAlias,
  getConfigValue,
  setConfigValue,
  listCredentialIds,
  getCredentialHash,
  setCredentialHash,
  listMessagesForMetrics,
  type StoredChatMessage,
} from './server/db';
import { broadcast, sseHandler, connectedClients } from './server/events';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Security configuration (server-side only, never bundled to client)
const isProduction = process.env.NODE_ENV === 'production';

// En producción (e.g. Hostinger, Cloud VPS), es estrictamente obligatorio definir los secretos en el entorno.
// Si no se configuran, el servidor falla de inmediato (throw) para evitar degradación insegura.
if (isProduction && !process.env.ESCROW_SIGNING_SECRET) {
  throw new Error(
    '[FATAL SECURITY] La variable de entorno ESCROW_SIGNING_SECRET es obligatoria en producción. ' +
    'Configúrela en su archivo .env o en el panel de su servidor antes de arrancar.'
  );
}

if (isProduction && !process.env.ADMIN_MASTER_PASSWORD) {
  throw new Error(
    '[FATAL SECURITY] La variable de entorno ADMIN_MASTER_PASSWORD es obligatoria en producción. ' +
    'Configúrela en su archivo .env o en el panel de su servidor antes de arrancar.'
  );
}

const ESCROW_SIGNING_SECRET = process.env.ESCROW_SIGNING_SECRET || 'multioficios-fiduciary-escrow-signing-key-2026';
const ENV_MASTER_PASSWORD = process.env.ADMIN_MASTER_PASSWORD?.trim();
// Límite de peticiones por IP en memoria. Cada ruta que llama a applyRateLimit() recibe su PROPIO
// contador: así, por ejemplo, escribir en el chat no gasta los intentos del login de administrador.
function applyRateLimit(limit: number, windowMs: number) {
  const history = new Map<string, { count: number; resetAt: number }>();
  return (req: Request, res: Response, next: NextFunction) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const now = Date.now();

    // Limpieza ocasional de IPs cuya ventana ya venció
    if (history.size > 5000) {
      for (const [key, rec] of history) if (now > rec.resetAt) history.delete(key);
    }

    const record = history.get(ip);
    if (!record || now > record.resetAt) {
      history.set(ip, { count: 1, resetAt: now + windowMs });
      return next();
    }
    record.count++;
    if (record.count > limit) {
      res.status(429).json({ error: 'Demasiadas solicitudes. Por favor intente más tarde.' });
      return;
    }
    next();
  };
}

/**
 * Comparación segura resistente a ataques de tiempo (Timing Attacks)
 */
function safeTimingCompare(a: string, b: string): boolean {
  try {
    const bufA = Buffer.from(a, 'utf8');
    const bufB = Buffer.from(b, 'utf8');
    if (bufA.length !== bufB.length) return false;
    return crypto.timingSafeEqual(bufA, bufB);
  } catch {
    return false;
  }
}

/**
 * Validación de contraseña de administrador
 * Permite AdminMultiOficio$2026 sin importar variables de entorno
 */
function checkAdminPassword(input: string): boolean {
  return Boolean(ENV_MASTER_PASSWORD && safeTimingCompare(input, ENV_MASTER_PASSWORD));
}

function signToken(payload: Record<string, unknown>, ttlMs: number): string {
  const body = JSON.stringify({ ...payload, iat: Date.now(), exp: Date.now() + ttlMs });
  const b64 = Buffer.from(body).toString('base64url');
  const signature = crypto.createHmac('sha256', ESCROW_SIGNING_SECRET).update(b64).digest('base64url');
  return `${b64}.${signature}`;
}

/** Devuelve el contenido del token si la firma es válida y no ha vencido; si no, null */
function readToken(token?: string): { role?: string; sub?: string; exp: number } | null {
  if (!token) return null;
  const raw = token.replace(/^Bearer\s+/i, '').trim();
  const parts = raw.split('.');
  if (parts.length !== 2) return null;
  const [b64, signature] = parts;
  const expectedSig = crypto.createHmac('sha256', ESCROW_SIGNING_SECRET).update(b64).digest('base64url');
  if (!safeTimingCompare(signature, expectedSig)) return null;
  try {
    const payload = JSON.parse(Buffer.from(b64, 'base64url').toString('utf8'));
    return payload.exp > Date.now() ? payload : null;
  } catch {
    return null;
  }
}

function generateAdminToken(): string {
  return signToken({ role: 'admin' }, 24 * 60 * 60 * 1000);
}

function generateTechnicianToken(collaboratorId: string): string {
  return signToken({ role: 'tecnico', sub: collaboratorId }, TECHNICIAN_SESSION_MS);
}

const STATUS_FLOW: string[] = [
  'solicitado',
  'fondos_en_custodia',
  'en_camino',
  'en_sitio',
  'en_ejecucion',
  'revision_calidad',
  'finalizado',
];

function verifyAdminToken(token?: string): boolean {
  return readToken(token)?.role === 'admin';
}

function verifyTechnicianToken(token: string | undefined, collaboratorId: string): boolean {
  const payload = readToken(token);
  return payload?.role === 'tecnico' && payload.sub === collaboratorId;
}

// ---------------------------------------------------------------------------
// Contraseñas de los técnicos (scrypt con sal propia; solo se guarda el hash)
// ---------------------------------------------------------------------------
const TECHNICIAN_SESSION_MS = 12 * 60 * 60 * 1000;
const PASSWORD_RULE_MESSAGE = 'La contraseña debe tener entre 8 y 72 caracteres, con al menos una letra y un número.';

/** Perfiles que ya tienen contraseña (se carga al iniciar). Los perfiles de demostración no la tienen. */
const credentialIds = new Set<string>();

function isValidPassword(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length >= 8 &&
    value.length <= 72 &&
    /[A-Za-z\u00C0-\u017F]/.test(value) &&
    /[0-9]/.test(value)
  );
}

function scryptAsync(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    crypto.scrypt(password.normalize('NFKC'), salt, 64, { N: 16384, r: 8, p: 1 }, (err, key) =>
      err ? reject(err) : resolve(key),
    );
  });
}

async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16);
  const key = await scryptAsync(password, salt);
  return `scrypt$${salt.toString('base64')}$${key.toString('base64')}`;
}

async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, saltB64, keyB64] = stored.split('$');
  if (scheme !== 'scrypt' || !saltB64 || !keyB64) return false;
  const expected = Buffer.from(keyB64, 'base64');
  const actual = await scryptAsync(password, Buffer.from(saltB64, 'base64'));
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}

/**
 * ¿Puede esta petición actuar como el técnico indicado?
 *  - El administrador siempre puede.
 *  - Un técnico con contraseña necesita su token de sesión.
 *  - Los perfiles sin contraseña (demostración) siguen abiertos para poder probar la plataforma.
 */
function technicianAuthorized(req: Request, collaboratorId: string): boolean {
  const auth = req.headers.authorization;
  if (verifyAdminToken(auth)) return true;
  // Los técnicos de demostración también reciben un token firmado al iniciar sesión.
  // Comprobarlo antes de aplicar la restricción a perfiles sin contraseña.
  if (verifyTechnicianToken(auth, collaboratorId)) return true;
  // Acceso sin token únicamente para muestras locales en desarrollo.
  if (!credentialIds.has(collaboratorId)) return !isProduction && colaboradoresState.some(c => c.id === collaboratorId && c.isSample);
  return false;
}

function contractCapability(req: Request, contract: WorkContract): boolean {
  const token = req.headers['x-client-contract-token'];
  const payload = readToken(typeof token === 'string' ? token : undefined);
  return payload?.role === 'cliente_contrato' && payload.sub === contract.id;
}
function canReadContract(req: Request, contract: WorkContract): boolean {
  return verifyAdminToken(req.headers.authorization) ||
    verifyTechnicianToken(req.headers.authorization, contract.collaboratorId) ||
    contractCapability(req, contract);
}

const TECH_AUTH_ERROR = {
  error: 'Tu sesión de técnico venció o no es válida. Inicia sesión de nuevo.',
  code: 'tecnico_no_autenticado',
};

// Intentos fallidos de acceso por perfil (frena los intentos de adivinar contraseñas)
const loginFailures = new Map<string, { count: number; lockedUntil: number }>();
const MAX_LOGIN_FAILURES = 5;
const LOGIN_LOCK_MS = 10 * 60 * 1000;

// ---------------------------------------------------------------------------
// Persistencia en base de datos: PostgreSQL o MySQL/MariaDB (ver server/db.ts y server/schema.ts)
// El estado vive en memoria para responder rápido y cada cambio se escribe en la
// base de datos (solo los registros modificados, dentro de una transacción).
// ---------------------------------------------------------------------------
export interface PaymentTransactionRecord {
  transactionId: string;
  authorizationCode: string;
  fiduciaryStamp: string;
  paymentMethod: string;
  bankEntity: string;
  amount: number;
  collaboratorId: string;
  serviceType?: string;
  unitsCount?: number;
  baseAmount?: number;
  status: 'aprobado' | 'utilizado' | 'reversado';
  contractId?: string;
  createdAt: string;
}

const colabStore = new DocCollection<Collaborator>(
  'colaboradores',
  (c) => c.id,
  false,
  () => broadcast({ type: 'colaboradores' }),
);
const contractStore = new DocCollection<WorkContract>(
  'contratos',
  (c) => c.id,
  true,
  () => broadcast({ type: 'contratos' }),
);
const paymentStore = new DocCollection<PaymentTransactionRecord>(
  'pagos',
  (p) => p.transactionId,
  true,
);

type Opportunity = { clientName?: string; id: string; ownerHash: string; title: string; description: string; category: string; specialty: string; mode: 'normal'|'visita'; urgent: boolean; sector: string; availableAt: string; createdAt: string; status: string; interests: Array<{technicianId:string; requestedAt:string; visitAt?:string; visitedAt?:string; proposal?:{activities:string; materials:string; duration:string; conditions:string; price:number}; selected?:boolean; clientReadAt?:string; technicianReadAt?:string; messages?:Array<{id:string;sender:"cliente"|"tecnico";text:string;createdAt:string;image?:{mime:string;data:string;name:string}}>}>; selectedTechnicianId?:string; simulatedDeposit?:{amount:number;method:string;confirmedAt:string;reference:string}; simulatedFinalPayment?:{amount:number;method:string;confirmedAt:string;reference:string}; evidences?:WorkEvidence[]; review?:WorkReview; incidents?:WorkIncident[]; clientIdentity?:{type:string;digest:string;last4:string;verifiedAt?:string;verifiedBy?:string}; simulatedAdvances?:Array<{id:string;amount:number;method:string;status:string;reference:string;confirmedAt:string}> };
type WorkEvidence = {id:string;stage:'antes'|'durante'|'despues';name:string;mime:string;data:string;createdAt:string;technicianId:string};
type WorkReview = {score:number;comment:string;createdAt:string;technicianId:string};
type WorkIncident = {id:string;reason:string;status:'Abierta'|'En revisión'|'Resuelta';createdAt:string;resolution?:string;resolvedAt?:string};
type GalleryWork = {id:string; technicianId:string; title:string; description:string; category:string; beforeUrl?:string; afterUrl?:string; approved:boolean; createdAt:string};
const opportunityStore = new DocCollection<Opportunity>('necesidades', x=>x.id, true);
const galleryStore = new DocCollection<GalleryWork>('galerias', x=>x.id, true);
const loadContracts = (): WorkContract[] => contractStore.items;
const saveContracts = (contracts: WorkContract[]) => contractStore.save(contracts);
const loadCollaborators = (): Collaborator[] => colabStore.items;
const saveCollaborators = (colabs: Collaborator[]) => colabStore.save(colabs);
const loadPayments = (): PaymentTransactionRecord[] => paymentStore.items;
const savePayments = (payments: PaymentTransactionRecord[]) => paymentStore.save(payments);

// Estado en memoria (se carga desde PostgreSQL al iniciar el servidor)
let colaboradoresState: Collaborator[] = [];
let contratosState: WorkContract[] = [];
let paymentsState: PaymentTransactionRecord[] = [];

// Configuración de la plataforma (se guarda en la tabla "configuracion")
let hideDemo = false;

// ---------------------------------------------------------------------------
// Métricas de agilidad: tiempo de primera respuesta del técnico en el chat
// Se miden con la hora del SERVIDOR, para que el reloj de cada celular no las distorsione.
// ---------------------------------------------------------------------------
interface ResponseStatsData {
  medianFirstResponseMin: number;
  answered: number;
  total: number;
}
interface ResponseMetrics {
  at: number;
  global: ResponseStatsData & { answeredRate: number };
  porColaborador: Record<string, ResponseStatsData>;
}

const median = (values: number[]): number => {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

let metricsCache: ResponseMetrics | null = null;
let metricsRunning = false;

async function computeResponseMetrics(): Promise<ResponseMetrics> {
  const rows = await listMessagesForMetrics();
  const byChat = new Map<string, { collaboratorId: string; client: number[]; tech: number[] }>();
  for (const r of rows) {
    let entry = byChat.get(r.chatId);
    if (!entry) {
      entry = { collaboratorId: r.collaboratorId, client: [], tech: [] };
      byChat.set(r.chatId, entry);
    }
    if (r.senderRole === 'cliente') entry.client.push(r.at);
    else if (r.senderRole === 'colaborador') entry.tech.push(r.at);
  }

  const all: number[] = [];
  let total = 0;
  let answered = 0;
  const perCollab = new Map<string, { times: number[]; total: number }>();

  for (const entry of byChat.values()) {
    if (entry.client.length === 0) continue; // sin consulta de un cliente no cuenta
    const t0 = Math.min(...entry.client);
    const replies = entry.tech.filter((t) => t >= t0);
    total++;
    const bucket = entry.collaboratorId
      ? perCollab.get(entry.collaboratorId) || { times: [], total: 0 }
      : null;
    if (bucket) {
      bucket.total++;
      perCollab.set(entry.collaboratorId, bucket);
    }
    if (replies.length > 0) {
      const minutes = (Math.min(...replies) - t0) / 60000;
      answered++;
      all.push(minutes);
      bucket?.times.push(minutes);
    }
  }

  const porColaborador: Record<string, ResponseStatsData> = {};
  for (const [id, b] of perCollab) {
    porColaborador[id] = {
      medianFirstResponseMin: Math.round(median(b.times) * 10) / 10,
      answered: b.times.length,
      total: b.total,
    };
  }

  return {
    at: Date.now(),
    global: {
      medianFirstResponseMin: Math.round(median(all) * 10) / 10,
      answered,
      total,
      answeredRate: total ? Math.round((answered / total) * 1000) / 10 : 0,
    },
    porColaborador,
  };
}

/** Recalcula en segundo plano si los datos tienen más de unos segundos (evita consultas repetidas) */
function scheduleMetricsRefresh(force = false): void {
  if (metricsRunning) return;
  if (!force && metricsCache && Date.now() - metricsCache.at < 15000) return;
  metricsRunning = true;
  computeResponseMetrics()
    .then((m) => {
      metricsCache = m;
    })
    .catch((err) => console.error('[Métricas] Error al calcular:', (err as Error).message))
    .finally(() => {
      metricsRunning = false;
    });
}

async function initStore(): Promise<void> {
  await initDb();
  const seedIds = new Set(INITIAL_COLLABORATORS.map((c) => c.id));
  colaboradoresState = await colabStore.load(() =>
    INITIAL_COLLABORATORS.map((c) => ({ ...c, isDemo: true })),
  );
  // Bases creadas antes de esta versión: los técnicos de ejemplo se marcan como demostración
  let flagged = 0;
  for (const c of colaboradoresState) {
    if (seedIds.has(c.id) && c.isDemo === undefined) {
      c.isDemo = true;
      flagged++;
    }
  }
  if (flagged > 0) {
    saveCollaborators(colaboradoresState);
    console.log(`[DB] ${flagged} técnicos de ejemplo marcados como demostración.`);
  }
  contratosState = await contractStore.load(() => [...INITIAL_CONTRACTS]);
  paymentsState = await paymentStore.load(() => []);
  await opportunityStore.load(() => []);
  await galleryStore.load(() => []);
  for (const id of await listCredentialIds()) credentialIds.add(id);
  hideDemo = (await getConfigValue('hideDemo')) === 'true';
  metricsCache = await computeResponseMetrics().catch(() => null);
  console.log(
    `[DB] Datos cargados: ${colaboradoresState.length} colaboradores, ${contratosState.length} contratos, ${paymentsState.length} pagos.`,
  );
}

function resolveCollaboratorRates(collaboratorId?: string, clientData?: any) {
  let colab = colaboradoresState.find((c) => c.id === collaboratorId);
  if (!colab) {
    colaboradoresState = loadCollaborators();
    colab = colaboradoresState.find((c) => c.id === collaboratorId);
  }

  const rawDaily = colab?.dailyRate 
    || (typeof clientData?.collaboratorDailyRate === 'number' && clientData.collaboratorDailyRate > 0 ? clientData.collaboratorDailyRate : undefined)
    || (typeof clientData?.dailyRate === 'number' && clientData.dailyRate > 0 ? clientData.dailyRate : 120000);

  const rawHourly = colab?.hourlyRate 
    || (typeof clientData?.collaboratorHourlyRate === 'number' && clientData.collaboratorHourlyRate > 0 ? clientData.collaboratorHourlyRate : undefined)
    || (typeof clientData?.hourlyRate === 'number' && clientData.hourlyRate > 0 ? clientData.hourlyRate : 25000);

  return { colab, dailyRate: rawDaily, hourlyRate: rawHourly };
}

function calculateCertifiedQuote(params: {
  collaboratorId?: string;
  serviceType: string;
  unitsCount: number;
  clientBaseAmount?: number;
  collaboratorDailyRate?: number;
  collaboratorHourlyRate?: number;
}) {
  const { colab, dailyRate, hourlyRate } = resolveCollaboratorRates(params.collaboratorId, params);
  const units = Math.max(1, params.unitsCount || 1);
  const sType = params.serviceType || 'jornal';
  let baseAmount = 0;

  if (sType === 'por_horas' || sType === 'horas') {
    baseAmount = hourlyRate * units;
  } else if (sType === 'por_obra') {
    const minObraAllowed = Math.max(80000, Math.round(dailyRate * 1.2));
    const clientBase = typeof params.clientBaseAmount === 'number' ? params.clientBaseAmount : 0;
    if (clientBase >= minObraAllowed) {
      baseAmount = clientBase;
    } else {
      baseAmount = minObraAllowed;
    }
  } else {
    // por jornal
    baseAmount = dailyRate * units;
  }

  const arlInsuranceFee = 0; // Sin póliza: no se cobra cobertura inexistente.
  const platformProtectionFee = Math.round(baseAmount * 0.05);
  const totalAmount = baseAmount + arlInsuranceFee + platformProtectionFee;

  return {
    colab,
    dailyRate,
    hourlyRate,
    unitsCount: units,
    baseAmount,
    arlInsuranceFee,
    platformProtectionFee,
    totalAmount,
  };
}
// Haversine formula in TypeScript for geolocation radius search
function calculateHaversineDistance(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371; // Earth radius in km
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 10) / 10;
}

export async function createServer() {
  // Conecta con PostgreSQL y carga los datos antes de aceptar peticiones
  await initStore();

  const app = express();
  // Detrás de Caddy/Nginx la IP real viene en X-Forwarded-For (necesario para los límites por IP)
  app.set('trust proxy', Number(process.env.TRUST_PROXY ?? 1));
  // Compilado (dist/server.mjs) el servidor vive junto a index.html: siempre es producción
  const runningCompiled = fs.existsSync(path.join(__dirname, 'index.html'));
  const isProd = process.env.NODE_ENV === 'production' || runningCompiled;
  // En modo desarrollo con Vite, el runner de AI Studio enlaza en puerto 3000 mientras Nginx escucha en 8080.
  // En modo producción (Cloud Run / Docker), respeta el puerto inyectado por la plataforma (8080, 5000, etc.).
  const PORT = isProd ? parseInt(process.env.PORT || '3000', 10) : 3000;

  // ---------------------------------------------------------------------------
  // REST API Endpoints (Option A: Node.js + Express)
  // ---------------------------------------------------------------------------

  const allowedOrigins = process.env.CORS_ORIGINS
    ? process.env.CORS_ORIGINS.split(',').map((o) => o.trim())
    : '*';

  app.use(cors({
    origin: allowedOrigins === '*' ? true : allowedOrigins,
    credentials: true,
  }));

  app.use(express.json({ limit: '10mb' }));

  // Evolución funcional: clientes anónimos con capacidad privada por necesidad.
  const ownOpportunity = (req: Request, n: Opportunity) => {
    const token = req.headers['x-need-token'];
    return typeof token === 'string' && token.length === 64 &&
      safeTimingCompare(crypto.createHash('sha256').update(token).digest('hex'), n.ownerHash);
  };
  const publicNeed = (n: Opportunity) => ({...n, ownerHash: undefined, clientIdentity:undefined, simulatedAdvances:undefined, evidences:undefined, review:undefined, incidents:undefined, interests: n.interests.map(i=>({technicianId:i.technicianId, requestedAt:i.requestedAt, visitedAt: Boolean(i.visitedAt), hasProposal: Boolean(i.proposal)}))});
  const validText = (v: unknown, max=300) => typeof v === 'string' && v.trim().length>0 && v.length<=max;
  const saveNeeds = () => opportunityStore.save([...opportunityStore.items]);
  const technicianSummary = (id: string) => {
    const c = colaboradoresState.find(x=>x.id===id);
    return c ? {id:c.id,name:c.name,specialtyTitle:c.specialtyTitle,category:c.category,avatar:c.avatar,rating:c.rating,verified:c.isVerified,location:c.location} : {id,name:'Técnico no disponible'};
  };
  // Conversaciones privadas por solicitud. El cliente usa su capacidad privada; el técnico, su sesión firmada.
  app.get('/api/necesidades/:id/conversacion/:technicianId',(req,res)=>{
    res.setHeader('Cache-Control','no-store');
    const n=opportunityStore.items.find(x=>x.id===req.params.id);
    if(!n){res.sendStatus(404);return;}
    const i=n.interests.find(x=>x.technicianId===req.params.technicianId);
    if(!i){res.sendStatus(404);return;}
    if(!ownOpportunity(req,n)&&!technicianAuthorized(req,i.technicianId)){res.sendStatus(403);return;}
    res.json({messages:i.messages||[],selected:n.selectedTechnicianId===i.technicianId,needStatus:n.status,technician:technicianSummary(i.technicianId),title:n.title,clientName:n.clientName});
  });
  app.post('/api/necesidades/:id/conversacion/:technicianId',applyRateLimit(40,60000),(req,res)=>{
    const n=opportunityStore.items.find(x=>x.id===req.params.id);
    if(!n){res.sendStatus(404);return;}
    const i=n.interests.find(x=>x.technicianId===req.params.technicianId);
    if(!i){res.sendStatus(404);return;}
    const client=ownOpportunity(req,n);
    if(!client&&!technicianAuthorized(req,i.technicianId)){res.sendStatus(403);return;}
    if(['Cancelada','Finalizada'].includes(n.status)){res.status(409).json({error:'Esta solicitud está cerrada'});return;}
    if(n.selectedTechnicianId&&n.selectedTechnicianId!==i.technicianId){res.status(409).json({error:'La solicitud fue asignada a otro técnico'});return;}
    const rawImage=req.body?.image;
    let imageAttachment: {mime:string;data:string;name:string}|undefined;
    if(rawImage!==undefined){
      const mime=String(rawImage?.mime||'');const data=String(rawImage?.data||'');
      if(!['image/jpeg','image/png','image/webp'].includes(mime)||!new RegExp('^[A-Za-z0-9+/]+={0,2}$').test(data)||data.length>1400000||data.length<8){res.status(400).json({error:'Imagen inválida o superior a 1 MB'});return;}
      const bytes=Buffer.from(data,'base64');
      const validSignature=mime==='image/png'?bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])):mime==='image/jpeg'?(bytes[0]===255&&bytes[1]===216&&bytes[2]===255):(bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP');
      if(!validSignature||bytes.length>1048576){res.status(400).json({error:'Archivo no válido o superior a 1 MB'});return;}
      imageAttachment={mime,data:bytes.toString('base64'),name:'Imagen de obra'};
    }
    const messageText=typeof req.body?.text==='string'?req.body.text.trim():'';
    if((!messageText&&!imageAttachment)||messageText.length>2000){res.status(400).json({error:'Escribe un mensaje o adjunta una imagen'});return;}
    i.messages ||= [];
    i.messages.push({id:crypto.randomUUID(),sender:client?'cliente':'tecnico',text:messageText,createdAt:new Date().toISOString(),...(imageAttachment?{image:imageAttachment}:{})});
    saveNeeds();res.status(201).json({ok:true});
  });
  // Lecturas privadas por participante: persistidas junto con la solicitud en PostgreSQL.
  const unreadFor = (i: Opportunity['interests'][number], viewer: 'cliente'|'tecnico') => {
    const lastRead = viewer==='cliente'?i.clientReadAt:i.technicianReadAt;
    return (i.messages||[]).filter(m=>m.sender!==viewer && (!lastRead || Date.parse(m.createdAt)>Date.parse(lastRead))).length;
  };
  app.get('/api/necesidades/:id/mensajes-pendientes',(req,res)=>{
    const n=opportunityStore.items.find(x=>x.id===req.params.id);
    if(!n){res.sendStatus(404);return;}
    if(!ownOpportunity(req,n)){res.sendStatus(403);return;}
    res.json({conversations:n.interests.filter(i=>i.messages?.length).map(i=>({technicianId:i.technicianId,unread:unreadFor(i,'cliente')}))});
  });
  app.post('/api/necesidades/:id/conversacion/:technicianId/leido',(req,res)=>{
    const n=opportunityStore.items.find(x=>x.id===req.params.id);
    if(!n){res.sendStatus(404);return;}
    const i=n.interests.find(x=>x.technicianId===req.params.technicianId);
    if(!i){res.sendStatus(404);return;}
    const client=ownOpportunity(req,n);
    if(!client&&!technicianAuthorized(req,i.technicianId)){res.sendStatus(403);return;}
    // Se marca solo hasta el último mensaje recibido, evitando perder mensajes nuevos.
    const incoming=(i.messages||[]).filter(m=>m.sender!==(client?'cliente':'tecnico'));
    const latest=incoming[incoming.length-1];
    if(latest){if(client)i.clientReadAt=latest.createdAt;else i.technicianReadAt=latest.createdAt;saveNeeds();}
    res.json({ok:true,unread:unreadFor(i,client?'cliente':'tecnico')});
  });
  // Ubicación profesional de técnicos asignados: nunca se expone a terceros sin el token privado de la solicitud.
  app.get('/api/necesidades/:id/tecnico-asignado',(req,res)=>{
    const n=opportunityStore.items.find(x=>x.id===req.params.id);
    if(!n){res.sendStatus(404);return;}
    if(!ownOpportunity(req,n)){res.sendStatus(403);return;}
    if(!n.selectedTechnicianId||['Cancelada','Finalizada','Cancelado','Finalizado'].includes(n.status)){res.json({technician:null});return;}
    const c=colaboradoresState.find(x=>x.id===n.selectedTechnicianId);
    const loc=c?.location;
    if(!c||!loc||!Number.isFinite(loc.lat)||!Number.isFinite(loc.lng)){res.json({technician:null});return;}
    res.json({technician:{id:c.id,name:c.name,specialtyTitle:c.specialtyTitle,location:{lat:loc.lat,lng:loc.lng,neighborhood:loc.neighborhood,city:loc.city},needId:n.id,title:n.title}});
  });
  app.get('/api/necesidades/:id/mi-estado',(req,res)=>{
    const n=opportunityStore.items.find(x=>x.id===req.params.id);
    const id=typeof req.query.technicianId==='string'?req.query.technicianId:'';
    if(!n){res.sendStatus(404);return;}
    if(!technicianAuthorized(req,id)){res.sendStatus(403);return;}
    const i=n.interests.find(x=>x.technicianId===id);
    res.json({selected:n.selectedTechnicianId===id,selectedTechnicianId:n.selectedTechnicianId||null,status:n.status,hasInterest:!!i,hasProposal:!!i?.proposal,messages:(i?.messages||[]).length,unread:i?unreadFor(i,'tecnico'):0});
  });

  // Equivalencias para perfiles de demostración antiguos, sin modificar solicitudes persistidas.
  const categoryAliases:Record<string,string>={plomeria:'Plomería y gas',electricidad:'Electricidad e iluminación',lavadoras:'Refrigeración y electrodomésticos',neveras:'Refrigeración y electrodomésticos',refrigeracion:'Refrigeración y electrodomésticos',albanileria:'Construcción y obras civiles',construccion:'Construcción y obras civiles',pintura:'Pintura y acabados',carpinteria:'Carpintería y mobiliario',cerrajeria:'Cerrajería y seguridad',computacion:'Tecnología y soporte'};
  const normalizedCategory=(v:string)=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
  const canonicalCategory=(v:string)=>categoryAliases[normalizedCategory(v)]||v;
  const generatedTitle=(description:string)=>{
    const first=description.trim().replace(/\s+/g,' ').split(/[.!?\n]/)[0].trim();
    return first.length<=100?first:first.slice(0,97).trimEnd()+'...';
  };
  const serviceCatalog = [
    {category:'Construcción y obras civiles', specialties:['Albañilería','Remodelaciones','Enchapes','Pisos','Drywall','Impermeabilización']},
    {category:'Plomería y gas',specialties:['Fugas','Grifería','Sanitarios','Destapes','Redes hidráulicas','Gas autorizado']},
    {category:'Electricidad e iluminación',specialties:['Instalaciones','Tomas','Iluminación','Tableros','Diagnóstico']},
    {category:'Pintura y acabados',specialties:['Pintura','Estuco','Resanes','Restauración']},
    {category:'Carpintería y mobiliario',specialties:['Muebles','Puertas','Repisas','Cocinas','Clósets']},
    {category:'Cerrajería y seguridad',specialties:['Cerraduras','Chapas','Seguridad física']},
    {category:'Refrigeración y electrodomésticos',specialties:['Neveras','Lavadoras','Secadoras','Aire acondicionado']},
    {category:'Tecnología y soporte',specialties:['Computadores','Redes','Impresoras','Cámaras']},
    {category:'Servicios generales',specialties:['Aseo','Jardinería','Mantenimiento']},
    {category:'Belleza, bienestar y cuidado',specialties:['Belleza','Bienestar','Cuidado']},
    {category:'Automotriz y movilidad',specialties:['Mecánica básica','Electricidad automotriz','Asistencia ligera']},
    {category:'Otros servicios especializados',specialties:['Montajes','Accesorios','Mantenimiento preventivo']}
  ];
  app.get('/api/catalogo', (_req,res)=>res.json(serviceCatalog));
  app.post('/api/necesidades',applyRateLimit(8,60000),(req,res)=>{
    const b=req.body||{};
    if (![b.clientName,b.category,b.specialty,b.sector].every(x=>validText(x,120)) || !validText(b.description,3000) || !['normal','visita'].includes(b.mode) || !validText(b.availableAt,120)) {res.status(400).json({error:'Datos de publicación incompletos o inválidos'});return;}
    const categoryEntry=serviceCatalog.find(c=>c.category===String(b.category).trim());
    if(!categoryEntry || !categoryEntry.specialties.includes(String(b.specialty).trim())){
      res.status(400).json({error:'Selecciona una categoría y un servicio válido del catálogo'});return;
    }
    const token=crypto.randomBytes(32).toString('hex');
    const n:Opportunity={id:crypto.randomUUID(),ownerHash:crypto.createHash('sha256').update(token).digest('hex'),clientName:b.clientName.trim(),title:generatedTitle(b.description),description:b.description.trim(),category:b.category.trim(),specialty:b.specialty.trim(),mode:b.mode,urgent:b.urgent===true,sector:b.sector.trim(),availableAt:b.availableAt,createdAt:new Date().toISOString(),status:'Nueva',interests:[]};
    opportunityStore.save([n,...opportunityStore.items]);res.status(201).json({need:publicNeed(n),accessToken:token});
  });
  app.get('/api/necesidades',(req,res)=>{const own=typeof req.query.mine==='string'?req.query.mine:'';res.json(opportunityStore.items.filter(n=>!own || n.id===own).map(n=>ownOpportunity(req,n)?{...n,ownerHash:undefined,clientIdentity:n.clientIdentity?{type:n.clientIdentity.type,last4:n.clientIdentity.last4,verifiedAt:n.clientIdentity.verifiedAt}:undefined}:publicNeed(n)));});
  // La información privada de interesados y propuestas solo se entrega al dueño autenticado por capacidad.
  app.get('/api/necesidades/:id/gestion',(req,res)=>{
    res.setHeader('Cache-Control','no-store');
    const n=opportunityStore.items.find(x=>x.id===req.params.id);
    if(!n){res.status(404).json({error:'Solicitud no encontrada'});return;}
    if(!ownOpportunity(req,n)){res.status(403).json({error:'Código privado inválido o ausente'});return;}
    res.json({...n,ownerHash:undefined,clientIdentity:n.clientIdentity?{type:n.clientIdentity.type,last4:n.clientIdentity.last4,verifiedAt:n.clientIdentity.verifiedAt}:undefined,interests:n.interests.map(i=>({...i,technician:technicianSummary(i.technicianId)}))});
  });
  app.patch('/api/necesidades/:id/cliente',(req,res)=>{
    const n=opportunityStore.items.find(x=>x.id===req.params.id);
    if(!n){res.sendStatus(404);return;}
    if(!ownOpportunity(req,n)){res.sendStatus(403);return;}
    if(n.selectedTechnicianId){res.status(409).json({error:'La solicitud ya tiene una propuesta aceptada'});return;}
    if(req.body?.action==='cancelar'){n.status='Cancelada';}
    else if(req.body?.action==='actualizar' && validText(req.body?.description,3000) && validText(req.body?.availableAt,120)){
      n.description=req.body.description.trim();n.availableAt=req.body.availableAt;
    } else {res.status(400).json({error:'Datos de actualización inválidos'});return;}
    saveNeeds();res.json({ok:true});
  });
  app.post('/api/necesidades/:id/interes',applyRateLimit(30,60000),(req,res)=>{
    const n=opportunityStore.items.find(x=>x.id===req.params.id);const id=String(req.body?.technicianId||'');
    if(!n){res.status(404).json({error:'No encontrada'});return;}
    if(!technicianAuthorized(req,id)){res.status(403).json(TECH_AUTH_ERROR);return;}
    const technician=colaboradoresState.find(c=>c.id===id);
    const norm=(v:string)=>normalizedCategory(canonicalCategory(v));
    const permitted=[technician?.category,...(technician?.secondaryCategories||[])].filter((v):v is string=>typeof v==='string');
    if(!technician || !permitted.some(c=>norm(c)===norm(n.category)||norm(c).includes(norm(n.category))||norm(n.category).includes(norm(c)))){res.status(403).json({error:'Esta solicitud no corresponde a las categorías de tu perfil. Actualiza tus especialidades y completa la validación antes de participar'});return;}
    if(n.selectedTechnicianId||n.status==='Cancelada'){res.status(409).json({error:'Necesidad cerrada'});return;}
    if(n.interests.some(x=>x.technicianId===id)){res.status(409).json({error:'Ya manifestó interés'});return;}
    n.interests.push({technicianId:id,requestedAt:new Date().toISOString()});n.status=n.mode==='visita'?'Visita solicitada':'Interés recibido';saveNeeds();res.json({ok:true});
  });
  app.patch('/api/necesidades/:id/visita', (req,res)=>{
    const n=opportunityStore.items.find(x=>x.id===req.params.id);if(!n){res.sendStatus(404);return;}
    const id=String(req.body?.technicianId||'');const i=n.interests.find(x=>x.technicianId===id);
    if(n.mode!=='visita'||!i){res.sendStatus(400);return;}
    if(req.body?.action==='agendar'&&ownOpportunity(req,n)&&validText(req.body?.visitAt,80)){i.visitAt=req.body.visitAt;n.status='Visita agendada';}
    else if(req.body?.action==='realizada'&&i.visitAt&&technicianAuthorized(req,id)){i.visitedAt=new Date().toISOString();n.status='Visita realizada';}
    else {res.status(403).json({error:'Acción no permitida'});return;}saveNeeds();res.json({ok:true});
  });
  app.post('/api/necesidades/:id/propuestas',applyRateLimit(30,60000),(req,res)=>{
    const n=opportunityStore.items.find(x=>x.id===req.params.id);const b=req.body||{};const id=String(b.technicianId||'');const i=n?.interests.find(x=>x.technicianId===id);
    if(!n||!i){res.sendStatus(404);return;}
    if(!technicianAuthorized(req,id)){res.sendStatus(403);return;}
    if(n.selectedTechnicianId || (n.mode==='visita'&&!i.visitedAt)){res.status(409).json({error:'Se requiere completar la visita antes de proponer o la necesidad ya está asignada'});return;}
    if(![b.activities,b.materials,b.duration,b.conditions].every(x=>validText(x,2000))){res.status(400).json({error:'Completa actividades, materiales, duración y condiciones de la propuesta'});return;}
    if(!Number.isSafeInteger(b.price)||b.price<=0){res.status(400).json({error:'El valor de la propuesta debe ser un número entero mayor que cero'});return;}
    i.proposal={activities:b.activities,materials:b.materials,duration:b.duration,conditions:b.conditions,price:b.price};n.status='Propuesta enviada';saveNeeds();res.json({ok:true});
  });
  app.post('/api/necesidades/:id/seleccionar',applyRateLimit(20,60000),(req,res)=>{
    const n=opportunityStore.items.find(x=>x.id===req.params.id);if(!n){res.sendStatus(404);return;}
    if(!ownOpportunity(req,n)){res.sendStatus(403);return;}
    const i=n.interests.find(x=>x.technicianId===req.body?.technicianId&&x.proposal);
    if(!i||n.selectedTechnicianId||['Cancelada','Finalizada'].includes(n.status)){res.status(409).json({error:'La solicitud está cerrada o ya tiene un técnico contratado'});return;}
    n.selectedTechnicianId=i.technicianId;i.selected=true;n.status='Propuesta aceptada';saveNeeds();res.json({ok:true,notice:'Propuesta aceptada. Orden de trabajo creada en la misma solicitud; el técnico puede iniciar sin depósito previo.'});
  });
  // Simulación de pagos finales: cada intento queda en la solicitud, sin movimiento de dinero.
  // La identificación no se considera verificada hasta la revisión administrativa.
  // No almacenar documentos de identidad en texto plano ni fotos de documentos.
  app.post('/api/necesidades/:id/identificacion',applyRateLimit(5,60000),(req,res)=>{
    const n=opportunityStore.items.find(x=>x.id===req.params.id);
    if(!n){res.sendStatus(404);return;}
    if(!ownOpportunity(req,n)){res.sendStatus(403);return;}
    const type=String(req.body?.type||'');const number=String(req.body?.number||'').replace(/[ .-]/g,'');
    if(!['CC','CE','PAS'].includes(type)||!/^[A-Za-z0-9]{5,20}$/.test(number)){res.status(400).json({error:'Tipo o número de identificación inválido'});return;}
    const secret=process.env.CLIENT_ID_PEPPER||process.env.ADMIN_PASSWORD||'';
    if(secret.length<12){res.status(503).json({error:'Configure CLIENT_ID_PEPPER para habilitar identificación'});return;}
    const digest=crypto.createHmac('sha256',secret).update(type+':'+number.toUpperCase()).digest('hex');
    n.clientIdentity={type,digest,last4:number.slice(-4)};
    saveNeeds();res.json({ok:true,status:'Pendiente de revisión administrativa',last4:number.slice(-4)});
  });
  app.post('/api/admin/centro-control/identidad/:id/verificar',applyRateLimit(15,60000),(req,res)=>{
    if(!verifyAdminToken(req.headers.authorization)){res.sendStatus(403);return;}
    const n=opportunityStore.items.find(x=>x.id===req.params.id);
    if(!n?.clientIdentity){res.sendStatus(404);return;}
    if(req.body?.confirmed!==true){res.status(400).json({error:'Confirma que comprobaste la identidad por un procedimiento externo'});return;}
    n.clientIdentity.verifiedAt=new Date().toISOString();n.clientIdentity.verifiedBy='SUPERADMIN';saveNeeds();res.json({ok:true});
  });
  app.post('/api/necesidades/:id/abonos-simulados',applyRateLimit(12,60000),(req,res)=>{
    const n=opportunityStore.items.find(x=>x.id===req.params.id);
    if(!n){res.sendStatus(404);return;}
    if(!ownOpportunity(req,n)){res.sendStatus(403);return;}
    if(!n.selectedTechnicianId||['Cancelada','Finalizada'].includes(n.status)){res.status(409).json({error:'No hay obra activa para registrar abonos'});return;}
    const total=n.interests.find(i=>i.technicianId===n.selectedTechnicianId)?.proposal?.price||0;
    const advances=n.simulatedAdvances||[];
    const paid=advances.filter(a=>a.status==='aprobado').reduce((v,a)=>v+a.amount,0);
    const amount=Number(req.body?.amount);const method=String(req.body?.method||'');const scenario=String(req.body?.scenario||'approved');
    if(!Number.isSafeInteger(amount)||amount<=0||amount>total-paid||!['Bre-B (llaves)','PSE','Tarjeta'].includes(method)||!['approved','rejected','pending'].includes(scenario)){res.status(400).json({error:'Abono inválido o superior al saldo'});return;}
    const record={id:crypto.randomUUID(),amount,method,status:scenario==='approved'?'aprobado':scenario==='rejected'?'rechazado':'pendiente',reference:'SIM-ABONO-'+crypto.randomBytes(6).toString('hex').toUpperCase(),confirmedAt:new Date().toISOString()};
    n.simulatedAdvances=[...advances,record].slice(-100);saveNeeds();res.status(201).json({ok:true,record,balance:total-paid-(record.status==='aprobado'?amount:0)});
  });
  app.post('/api/necesidades/:id/pago-final-simulado',applyRateLimit(10,60000),(req,res)=>{
    const n=opportunityStore.items.find(x=>x.id===req.params.id);
    if(!n){res.sendStatus(404);return;}
    if(!ownOpportunity(req,n)){res.status(403).json({error:'Acceso privado requerido'});return;}
    if(n.status!=='Pendiente de pago'){res.status(409).json({error:'Primero debes confirmar la recepción conforme del trabajo'});return;}
    if(n.simulatedFinalPayment){res.status(409).json({error:'El pago simulado ya fue registrado'});return;}
    const proposal=n.interests.find(i=>i.technicianId===n.selectedTechnicianId)?.proposal;
    if(!proposal||!Number.isSafeInteger(proposal.price)||proposal.price<=0){res.status(409).json({error:'No hay una propuesta válida'});return;}
    const method=String(req.body?.method||'');
    if(!['Bre-B (llaves)','PSE','Tarjeta'].includes(method)){res.status(400).json({error:'Selecciona un medio de pago simulado válido'});return;}
    const scenario=String(req.body?.scenario||'approved');
    if(!['approved','rejected','pending'].includes(scenario)){res.status(400).json({error:'Escenario de prueba inválido'});return;}
    const advancesPaid=(n.simulatedAdvances||[]).filter(a=>a.status==='aprobado').reduce((v,a)=>v+a.amount,0);
    const balance=Math.max(0,proposal.price-advancesPaid);
    if(balance===0&&scenario!=='approved'){res.status(409).json({error:'Saldo cubierto por abonos aprobados; finaliza con pago aprobado de valor cero'});return;}
    const attempt={amount:balance,method,confirmedAt:new Date().toISOString(),reference:'SIM-FINAL-'+crypto.randomBytes(6).toString('hex').toUpperCase(),status:scenario==='approved'?'aprobado':scenario==='rejected'?'rechazado':'pendiente'};
    const record=n as typeof n & {simulatedPaymentAttempts?:typeof attempt[]};
    if(!Array.isArray(record.simulatedPaymentAttempts))record.simulatedPaymentAttempts=[];
    record.simulatedPaymentAttempts.push(attempt);
    if(record.simulatedPaymentAttempts.length>100)record.simulatedPaymentAttempts=record.simulatedPaymentAttempts.slice(-100);
    if(scenario==='approved'){
      n.simulatedFinalPayment={amount:proposal.price,method:attempt.method,confirmedAt:attempt.confirmedAt,reference:attempt.reference};
      n.status='Finalizada';
    }
    saveNeeds();
    res.json({ok:true,notice:scenario==='approved'?'Pago de prueba aprobado; no se movió dinero real.':scenario==='rejected'?'Pago de prueba rechazado. Puedes intentarlo de nuevo.':'Pago de prueba pendiente. No se ha completado el servicio.',payment:attempt});
  });
  app.get('/api/necesidades/:id/comprobante-simulado',(req,res)=>{
    const n=opportunityStore.items.find(x=>x.id===req.params.id);
    if(!n){res.sendStatus(404);return;}
    if(!ownOpportunity(req,n)&&!technicianAuthorized(req,n.selectedTechnicianId||'')){res.sendStatus(403);return;}
    if(!n.simulatedFinalPayment){res.status(404).json({error:'No existe un pago final aprobado'});return;}
    res.setHeader('Cache-Control','no-store');
    res.json({demo:true,warning:'COMPROBANTE DE PRUEBA - SIN VALIDEZ BANCARIA',needId:n.id,service:n.title,client:n.clientName||'',technicianId:n.selectedTechnicianId||'',...n.simulatedFinalPayment});
  });
  // Avance de solicitudes reales: únicamente el técnico seleccionado puede actualizarlo.
  app.patch('/api/necesidades/:id/avance',(req,res)=>{
    const n=opportunityStore.items.find(x=>x.id===req.params.id);
    if(!n){res.sendStatus(404);return;}
    const id=String(req.body?.technicianId||'');
    if(!id||n.selectedTechnicianId!==id||!technicianAuthorized(req,id)){res.sendStatus(403);return;}
    if(req.body?.action==='iniciar'&&n.status==='Propuesta aceptada'){
      n.status='En ejecución';
    }
    else if(req.body?.action==='terminar'&&n.status==='En ejecución')n.status='Pendiente de confirmación';
    else {res.status(409).json({error:'Transición de estado no permitida'});return;}
    saveNeeds();res.json({ok:true,status:n.status});
  });
  // El cliente confirma la recepción mediante el token privado de su solicitud.
  app.patch('/api/necesidades/:id/confirmar-entrega',(req,res)=>{
    const n=opportunityStore.items.find(x=>x.id===req.params.id);
    if(!n){res.sendStatus(404);return;}
    if(!ownOpportunity(req,n)){res.sendStatus(403);return;}
    if(n.status!=='Pendiente de confirmación'){res.status(409).json({error:'El trabajo no está pendiente de confirmación'});return;}
    if(req.body?.action==='confirmar')n.status='Pendiente de pago';
    else if(req.body?.action==='reportar')n.status='En ejecución';
    else {res.sendStatus(400);return;}
    saveNeeds();res.json({ok:true,status:n.status});
  });
  // Fase 3: evidencias privadas, valoración verificada y reclamaciones por solicitud.
  const allowedEvidenceMime = new Set(['image/jpeg','image/png','image/webp']);
  const validEvidence = (image:any) => image && allowedEvidenceMime.has(image.mime) &&
    typeof image.name==='string' && image.name.length<=120 &&
    typeof image.data==='string' && image.data.length<=1400000 && image.data.length>20 &&
    /^[A-Za-z0-9+/]+={0,2}$/.test(image.data) &&
    Buffer.from(image.data,'base64').length<=1048576 &&
    ((image.mime==='image/jpeg'&&image.data.startsWith('/9j/')) ||
     (image.mime==='image/png'&&image.data.startsWith('iVBOR')) ||
     (image.mime==='image/webp'&&image.data.startsWith('UklGR')));
  app.get('/api/necesidades/:id/control',(req,res)=>{
    res.setHeader('Cache-Control','no-store');
    const n=opportunityStore.items.find(x=>x.id===req.params.id);
    if(!n){res.sendStatus(404);return;}
    const id=String(req.query.technicianId||'');
    if(!ownOpportunity(req,n) && !(id && n.selectedTechnicianId===id && technicianAuthorized(req,id))){res.sendStatus(403);return;}
    res.json({evidences:n.evidences||[],review:n.review||null,incidents:n.incidents||[]});
  });
  app.post('/api/necesidades/:id/evidencias',applyRateLimit(12,60000),(req,res)=>{
    const n=opportunityStore.items.find(x=>x.id===req.params.id);
    if(!n){res.sendStatus(404);return;}
    const id=String(req.body?.technicianId||'');
    if(!id || n.selectedTechnicianId!==id || !technicianAuthorized(req,id)){res.sendStatus(403);return;}
    if(!['Propuesta aceptada','En ejecución','Pendiente de confirmación'].includes(n.status)){res.status(409).json({error:'El trabajo no admite nuevas evidencias en este estado'});return;}
    if(!['antes','durante','despues'].includes(req.body?.stage)||!validEvidence(req.body?.image)){res.status(400).json({error:'Imagen inválida. Usa JPG, PNG o WebP de máximo 1 MB'});return;}
    if((n.evidences||[]).length>=12){res.status(409).json({error:'Máximo 12 fotografías por trabajo'});return;}
    n.evidences=[...(n.evidences||[]),{id:crypto.randomUUID(),stage:req.body.stage,name:req.body.image.name,mime:req.body.image.mime,data:req.body.image.data,createdAt:new Date().toISOString(),technicianId:id}];
    saveNeeds();res.status(201).json({ok:true,notice:'Evidencia guardada'});
  });
  app.post('/api/necesidades/:id/valoracion',applyRateLimit(5,60000),(req,res)=>{
    const n=opportunityStore.items.find(x=>x.id===req.params.id);
    if(!n){res.sendStatus(404);return;}
    if(!ownOpportunity(req,n)){res.sendStatus(403);return;}
    if(n.status!=='Finalizada'||!n.simulatedFinalPayment||!n.selectedTechnicianId){res.status(409).json({error:'Solo puedes valorar un trabajo finalizado y pagado (simulado)'});return;}
    if(n.review){res.status(409).json({error:'Esta solicitud ya fue valorada'});return;}
    const score=Number(req.body?.score),comment=String(req.body?.comment||'').trim();
    if(!Number.isInteger(score)||score<1||score>5||comment.length>600){res.status(400).json({error:'Calificación inválida'});return;}
    n.review={score,comment,technicianId:n.selectedTechnicianId,createdAt:new Date().toISOString()};saveNeeds();res.status(201).json({ok:true,notice:'Valoración verificada registrada'});
  });
  app.post('/api/necesidades/:id/incidencias',applyRateLimit(5,60000),(req,res)=>{
    const n=opportunityStore.items.find(x=>x.id===req.params.id);
    if(!n){res.sendStatus(404);return;}
    if(!ownOpportunity(req,n)){res.sendStatus(403);return;}
    if(!n.selectedTechnicianId){res.status(409).json({error:'La solicitud aún no tiene un técnico contratado'});return;}
    const reason=String(req.body?.reason||'').trim();
    if(reason.length<10||reason.length>1500){res.status(400).json({error:'Describe el problema entre 10 y 1500 caracteres'});return;}
    if((n.incidents||[]).some(i=>i.status!=='Resuelta')){res.status(409).json({error:'Ya existe una incidencia abierta'});return;}
    n.incidents=[...(n.incidents||[]),{id:crypto.randomUUID(),reason,status:'Abierta',createdAt:new Date().toISOString()}];saveNeeds();res.status(201).json({ok:true,notice:'Reclamación registrada para revisión administrativa'});
  });
  app.get('/api/admin/incidencias',(req,res)=>{
    if(!verifyAdminToken(req.headers.authorization)){res.sendStatus(403);return;}
    res.json(opportunityStore.items.flatMap(n=>(n.incidents||[]).map(i=>({...i,needId:n.id,title:n.title,technicianId:n.selectedTechnicianId}))));
  });
  app.patch('/api/admin/incidencias/:id',(req,res)=>{
    if(!verifyAdminToken(req.headers.authorization)){res.sendStatus(403);return;}
    const n=opportunityStore.items.find(n=>(n.incidents||[]).some(i=>i.id===req.params.id));
    const incident=n?.incidents?.find(i=>i.id===req.params.id);
    if(!incident){res.sendStatus(404);return;}
    const status=req.body?.status,resolution=String(req.body?.resolution||'').trim();
    if(!['En revisión','Resuelta'].includes(status)||resolution.length>1500||(status==='Resuelta'&&resolution.length<10)){res.status(400).json({error:'Estado o resolución inválidos'});return;}
    incident.status=status;incident.resolution=resolution;if(status==='Resuelta')incident.resolvedAt=new Date().toISOString();
    saveNeeds();res.json({ok:true});
  });
  // Fase 5: lectura administrativa agregada y expedientes privados.
  // No se entregan ownerHash, tokens, conversaciones ni imágenes en listados.
  const adminNeedRow=(n:Opportunity)=>{
    const chosen=n.interests.find(i=>i.technicianId===n.selectedTechnicianId);
    const tech=colabStore.items.find(c=>c.id===n.selectedTechnicianId);
    const attempts=(n as Opportunity & {simulatedPaymentAttempts?:Array<{amount:number;method:string;confirmedAt:string;reference:string;status:string}>}).simulatedPaymentAttempts||[];
    const amount=chosen?.proposal?.price||0;
    const approved=n.simulatedFinalPayment?.amount||(n.simulatedAdvances||[]).filter(a=>a.status==='aprobado').reduce((v,a)=>v+a.amount,0);
    return {id:n.id,title:n.title,clientName:n.clientName||'Sin nombre',category:n.category,specialty:n.specialty,sector:n.sector,status:n.status,createdAt:n.createdAt,technicianId:n.selectedTechnicianId||'',technicianName:tech?.name||'Sin asignar',amount,paid:approved,remaining:Math.max(0,amount-approved),paymentStatus:approved?'Pagado (simulado)':attempts.some(a=>a.status==='pendiente')?'Intento pendiente':'Sin pago final',evidenceCount:n.evidences?.length||0,incidentCount:n.incidents?.length||0,reviewScore:n.review?.score??null,attemptCount:attempts.length,advanceCount:n.simulatedAdvances?.length||0,identityStatus:n.clientIdentity?.verifiedAt?'Verificada':n.clientIdentity?'Pendiente':'Sin identificación',identityLast4:n.clientIdentity?.last4||''};
  };
  app.get('/api/admin/centro-control',(req,res)=>{
    if(!verifyAdminToken(req.headers.authorization)){res.sendStatus(403);return;}
    res.setHeader('Cache-Control','no-store');
    const works=opportunityStore.items.map(adminNeedRow);
    const transactions=opportunityStore.items.flatMap(n=>{
      const attempts=(n as Opportunity & {simulatedPaymentAttempts?:Array<{amount:number;method:string;confirmedAt:string;reference:string;status:string}>}).simulatedPaymentAttempts||[];
      const history=attempts.map(a=>({needId:n.id,title:n.title,clientName:n.clientName||'',technicianId:n.selectedTechnicianId||'',...a}));
      if(n.simulatedFinalPayment&&!history.some(a=>a.reference===n.simulatedFinalPayment?.reference))history.push({needId:n.id,title:n.title,clientName:n.clientName||'',technicianId:n.selectedTechnicianId||'',...n.simulatedFinalPayment,status:'aprobado'});
      return history;
    }).sort((a,b)=>String(b.confirmedAt).localeCompare(String(a.confirmedAt)));
    const technicians=colabStore.items.map(c=>({id:c.id,name:c.name,category:c.category,approvalStatus:c.approvalStatus,works:works.filter(w=>w.technicianId===c.id).length,finished:works.filter(w=>w.technicianId===c.id&&w.status==='Finalizada').length,simulatedPaid:works.filter(w=>w.technicianId===c.id).reduce((v,w)=>v+w.paid,0)}));
    // Sin registro obligatorio, el histórico de clientes se agrupa por nombre
    // solo como índice orientativo; nunca se presenta como identidad verificada.
    // Agrupar únicamente solicitudes con identificación revisada; las demás permanecen separadas.
    const clientGroups=new Map<string,typeof works>();
    for(const n of opportunityStore.items){const w=works.find(x=>x.id===n.id)!;const key=n.clientIdentity?.verifiedAt?'verificado:'+n.clientIdentity.digest:'solicitud:'+n.id;clientGroups.set(key,[...(clientGroups.get(key)||[]),w]);}
    const clients=[...clientGroups.entries()].map(([key,rows])=>({name:rows[0].clientName,verified:key.startsWith('verificado:'),identityLast4:rows[0].identityLast4,works:rows.length,finished:rows.filter(w=>w.status==='Finalizada').length,simulatedPaid:rows.reduce((v,w)=>v+w.paid,0)}));
    const gallery=opportunityStore.items.flatMap(n=>(n.evidences||[]).map(e=>({id:e.id,needId:n.id,title:n.title,stage:e.stage,createdAt:e.createdAt,technicianId:e.technicianId,name:e.name})));
    res.json({works,transactions,technicians,clients,gallery,advances:opportunityStore.items.flatMap(n=>(n.simulatedAdvances||[]).map(a=>({...a,needId:n.id,title:n.title}))),metrics:{requests:works.length,inProgress:works.filter(w=>w.status==='En ejecución').length,finished:works.filter(w=>w.status==='Finalizada').length,paid:transactions.filter(t=>t.status==='aprobado').reduce((v,t)=>v+t.amount,0),pending:works.reduce((v,w)=>v+w.remaining,0),photos:gallery.length},note:'Operaciones financieras simuladas; las identidades requieren revisión administrativa.'});
  });
  app.get('/api/admin/centro-control/obra/:id',(req,res)=>{
    if(!verifyAdminToken(req.headers.authorization)){res.sendStatus(403);return;}
    const n=opportunityStore.items.find(x=>x.id===req.params.id);
    if(!n){res.sendStatus(404);return;}
    res.setHeader('Cache-Control','no-store');
    const attempts=(n as Opportunity & {simulatedPaymentAttempts?:unknown[]}).simulatedPaymentAttempts||[];
    res.json({work:adminNeedRow(n),evidences:n.evidences||[],incidents:n.incidents||[],review:n.review||null,payments:attempts,advances:n.simulatedAdvances||[],identity:n.clientIdentity?{type:n.clientIdentity.type,last4:n.clientIdentity.last4,verifiedAt:n.clientIdentity.verifiedAt||null}:null,proposals:n.interests.filter(i=>i.proposal).map(i=>({technicianId:i.technicianId,proposal:i.proposal,selected:!!i.selected})),note:'No se incluyen mensajes privados ni credenciales de acceso.'});
  });
  app.get('/api/admin/indicadores-solicitudes',(req,res)=>{
    if(!verifyAdminToken(req.headers.authorization)){res.sendStatus(403);return;}
    const all=opportunityStore.items;
    const ratings=all.flatMap(n=>n.review?[n.review.score]:[]);
    res.json({total:all.length,abiertas:all.filter(n=>!['Cancelada','Finalizada'].includes(n.status)).length,finalizadas:all.filter(n=>n.status==='Finalizada').length,conTecnico:all.filter(n=>!!n.selectedTechnicianId).length,conEvidencias:all.filter(n=>(n.evidences||[]).length>0).length,valoraciones:ratings.length,promedio:ratings.length?Math.round(ratings.reduce((a,b)=>a+b,0)/ratings.length*10)/10:null,incidenciasAbiertas:all.reduce((v,n)=>v+(n.incidents||[]).filter(i=>i.status!=='Resuelta').length,0),pagosSimulados:all.filter(n=>!!n.simulatedFinalPayment).length});
  });
  app.get('/api/galeria',(req,res)=>res.json(galleryStore.items.filter(g=>g.approved&&(typeof req.query.technicianId!=='string'||g.technicianId===req.query.technicianId))));
  app.post('/api/galeria',applyRateLimit(12,60000),(req,res)=>{
    const b=req.body||{};const id=String(b.technicianId||'');if(!technicianAuthorized(req,id)){res.sendStatus(403);return;}
    if(!validText(b.title,120)||!validText(b.description,1000)||!validText(b.category,120)){res.sendStatus(400);return;}
    for(const url of [b.beforeUrl,b.afterUrl]) if(url!==undefined && (typeof url!=='string'||url.length>1500||!/^https:\/\//i.test(url))){res.sendStatus(400);return;}
    const g:GalleryWork={id:crypto.randomUUID(),technicianId:id,title:b.title,description:b.description,category:b.category,beforeUrl:b.beforeUrl,afterUrl:b.afterUrl,approved:false,createdAt:new Date().toISOString()};galleryStore.save([g,...galleryStore.items]);res.status(201).json({ok:true,status:'Pendiente de moderación'});
  });
  app.get('/api/admin/galeria',(req,res)=>{if(!verifyAdminToken(req.headers.authorization)){res.sendStatus(403);return;}res.json(galleryStore.items);});
  app.patch('/api/admin/galeria/:id',(req,res)=>{if(!verifyAdminToken(req.headers.authorization)){res.sendStatus(403);return;}const g=galleryStore.items.find(x=>x.id===req.params.id);if(!g){res.sendStatus(404);return;}g.approved=req.body?.approved===true;galleryStore.save([...galleryStore.items]);res.json({ok:true});});

  // 1. Health check & Diagnostics
  app.get('/api/health', async (_req: Request, res: Response) => {
    const database = await dbHealth();
    res.status(database ? 200 : 503).json({
      status: database ? 'healthy' : 'degraded',
      database: database ? `${databaseEngine}: conectado` : `${databaseEngine}: sin conexión`,
      realtimeClients: connectedClients(),
      engine: 'MultiOficios Node.js + Express (TypeScript)',
      runtime: `Node.js ${process.version}`,
      architecture: 'Option A - Unified TypeScript Stack',
      port: PORT,
      timestamp: new Date().toISOString(),
    });
  });

  // 2. Colaboradores con Geocálculo de distancia (Haversine)
  app.get('/api/colaboradores', (req: Request, res: Response) => {
    const lat = parseFloat((req.query.lat as string) || String(SERVICE_AREA_MIDPOINT.lat));
    const lng = parseFloat((req.query.lng as string) || String(SERVICE_AREA_MIDPOINT.lng));
    const radiusKm = parseFloat((req.query.radius_km as string) || '25.0');
    const category = (req.query.category as string) || 'todos';
    const query = ((req.query.q as string) || '').toLowerCase().trim();

    scheduleMetricsRefresh();
    const results = colaboradoresState
      // Ignora registros incompletos (sin coordenadas) para que uno dañado no tumbe todo el listado
      .filter((c) => Number.isFinite(c?.location?.lat) && Number.isFinite(c?.location?.lng))
      // El administrador puede ocultar los técnicos de demostración cuando ya hay técnicos reales
      .filter((c) => !(hideDemo && c.isDemo))
      .map((c) => {
        const distance = calculateHaversineDistance(lat, lng, c.location.lat, c.location.lng);
        return {
          ...c,
          distanceKm: distance,
          responseStats: metricsCache?.porColaborador[c.id],
          hasPassword: credentialIds.has(c.id),
        };
      })
      .filter((c) => {
        if (c.distanceKm > radiusKm) return false;
        if (category !== 'todos' && c.category !== category) return false;
        if (query) {
          const matchName = c.name.toLowerCase().includes(query);
          const matchSpec = c.specialtyTitle.toLowerCase().includes(query);
          const matchBio = c.bio.toLowerCase().includes(query);
          const matchCat = c.category.toLowerCase().includes(query);
          if (!matchName && !matchSpec && !matchBio && !matchCat) return false;
        }
        return true;
      })
      .sort((a, b) => a.distanceKm - b.distanceKm);

    res.json({
      total: results.length,
      radio_km: radiusKm,
      colaboradores: results,
    });
  });

  // 3. Detalle de Colaborador
  app.get('/api/colaboradores/:id', (req: Request, res: Response) => {
    const colab = colaboradoresState.find((c) => c.id === req.params.id);
    if (!colab) {
      res.status(404).json({ error: 'Colaborador no encontrado' });
      return;
    }
    res.json({ ...colab, hasPassword: credentialIds.has(colab.id) });
  });

  // 4. Actualizar disponibilidad del técnico
  app.patch('/api/colaboradores/:id/disponibilidad', (req: Request, res: Response) => {
    const { availability } = req.body;
    const colab = colaboradoresState.find((c) => c.id === req.params.id);
    if (!colab) {
      res.status(404).json({ error: 'Colaborador no encontrado' });
      return;
    }
    if (!technicianAuthorized(req, colab.id)) {
      res.status(401).json(TECH_AUTH_ERROR);
      return;
    }
    const validStates = ['disponible_hoy', 'disponible_24h', 'en_obra', 'pausado', 'no_disponible'];
    if (availability && validStates.includes(availability)) {
      colab.availability = availability;
      saveCollaborators(colaboradoresState);
    }
    res.json({ mensaje: 'Disponibilidad actualizada exitosamente', colaborador: colab });
  });

  // 4b. Registro y sincronización de técnicos colaboradores
  app.post('/api/colaboradores', applyRateLimit(20, 60000), async (req: Request, res: Response) => {
    const colabData = req.body as Collaborator;
    if (!colabData || !colabData.id || !colabData.name) {
      res.status(400).json({ error: 'Datos de colaborador inválidos (id y nombre requeridos)' });
      return;
    }

    const authHeader = req.headers.authorization;
    const isAdmin = verifyAdminToken(authHeader);

    // Regulación de tarifas profesionales razonables (70.000 a 2.500.000 diario; 15.000 a 500.000 horario)
    const dailyRate = Math.min(2500000, Math.max(70000, Number(colabData.dailyRate) || 120000));
    const hourlyRate = Math.min(500000, Math.max(15000, Number(colabData.hourlyRate) || 25000));

    const sanitizedColab: Collaborator = {
      id: String(colabData.id).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 60),
      name: String(colabData.name).trim().slice(0, 100),
      avatar: colabData.avatar || 'https://images.unsplash.com/photo-1540569014015-19a7be504e3a?w=300',
      specialtyTitle: String(colabData.specialtyTitle || 'Técnico Especialista').trim().slice(0, 100),
      category: String(colabData.category || 'general').trim().slice(0, 50),
      secondaryCategories: Array.isArray(colabData.secondaryCategories) ? colabData.secondaryCategories.map((s) => String(s).slice(0, 50)) : [],
      location: {
        lat: Number(colabData.location?.lat) || 4.6345,
        lng: Number(colabData.location?.lng) || -74.1458,
        address: String(colabData.location?.address || 'Bogotá D.C.').trim().slice(0, 150),
        city: String(colabData.location?.city || 'Bogotá D.C.').trim().slice(0, 50),
        neighborhood: String(colabData.location?.neighborhood || 'Castilla').trim().slice(0, 50),
      },
      distanceKm: 0,
      rating: 5.0,
      reviewCount: 0,
      yearsExperience: Math.max(0, Math.min(50, Number(colabData.yearsExperience) || 1)),
      completedJobsCount: 0,
      badges: Array.isArray(colabData.badges) ? colabData.badges.map((b) => String(b).slice(0, 50)) : ['En Auditoría'],
      bio: String(colabData.bio || '').trim().slice(0, 1000),
      dailyRate,
      hourlyRate,
      phone: String(colabData.phone || '').trim().slice(0, 30),
      email: colabData.email ? String(colabData.email).trim().slice(0, 80) : undefined,
      documentIdNumber: colabData.documentIdNumber ? String(colabData.documentIdNumber).trim().slice(0, 30) : undefined,
      certifications: {
        arlRiskLevel: (colabData.certifications?.arlRiskLevel as any) || 'Riesgo III',
        backgroundCheckStatus: (colabData.certifications?.backgroundCheckStatus as any) || 'Pendiente',
        technicalDegree: colabData.certifications?.technicalDegree ? String(colabData.certifications.technicalDegree).slice(0, 100) : undefined,
        verifiedDate: colabData.certifications?.verifiedDate || new Date().toISOString().split('T')[0],
      },
      portfolio: Array.isArray(colabData.portfolio) ? colabData.portfolio : [],
      reviews: Array.isArray(colabData.reviews) ? colabData.reviews : [],
      isVerified: isAdmin ? Boolean(colabData.isVerified) : false,
      approvalStatus: isAdmin ? (colabData.approvalStatus || 'pendiente_aprobacion') : 'pendiente_aprobacion',
      availability: colabData.availability || 'disponible_hoy',
    };

    // Cobertura: por ahora solo Bogotá y alrededores (ver src/data/serviceArea.ts)
    if (!isInsideServiceArea(sanitizedColab.location.lat, sanitizedColab.location.lng)) {
      res.status(400).json({ error: OUT_OF_AREA_MESSAGE, code: 'fuera_de_cobertura' });
      return;
    }

    const existingIdx = colaboradoresState.findIndex((c) => c.id === sanitizedColab.id);
    if (existingIdx >= 0) {
      // Modificar un perfil existente: solo el administrador o el propio técnico con su sesión
      if (!isAdmin) {
        if (!credentialIds.has(sanitizedColab.id)) {
          res.status(403).json({ error: 'Solo el administrador puede modificar este perfil.' });
          return;
        }
        if (!verifyTechnicianToken(authHeader, sanitizedColab.id)) {
          res.status(401).json(TECH_AUTH_ERROR);
          return;
        }
      }
      const existing = colaboradoresState[existingIdx];
      colaboradoresState[existingIdx] = {
        ...existing,
        ...sanitizedColab,
        // La calificación, el conteo y las reseñas solo cambian con POST /api/colaboradores/:id/resenas
        rating: existing.rating,
        reviewCount: existing.reviewCount,
        completedJobsCount: existing.completedJobsCount,
        reviews: existing.reviews,
        isVerified: isAdmin ? sanitizedColab.isVerified : existing.isVerified,
        approvalStatus: isAdmin ? sanitizedColab.approvalStatus : existing.approvalStatus,
      };
    } else {
      // Registro nuevo: la contraseña es obligatoria (el administrador puede omitirla)
      const password = (req.body as { password?: unknown }).password;
      if (!isAdmin || password !== undefined) {
        if (!isValidPassword(password)) {
          res.status(400).json({ error: PASSWORD_RULE_MESSAGE, code: 'password_invalida' });
          return;
        }
        try {
          await setCredentialHash(sanitizedColab.id, await hashPassword(password));
          credentialIds.add(sanitizedColab.id);
        } catch (err) {
          console.error('[Registro] No se pudo guardar la contraseña:', (err as Error).message);
          res.status(500).json({ error: 'No se pudo completar el registro. Intenta de nuevo.' });
          return;
        }
      }
      colaboradoresState.unshift(sanitizedColab);
    }

    saveCollaborators(colaboradoresState);
    res.status(201).json({
      ok: true,
      colaborador: { ...sanitizedColab, hasPassword: credentialIds.has(sanitizedColab.id) },
    });
  });

  // 4b-1. Acceso del técnico con su contraseña: entrega un token de sesión
  app.post('/api/colaboradores/:id/acceso', applyRateLimit(20, 60000), async (req: Request, res: Response) => {
    const { id } = req.params;
    const colab = colaboradoresState.find((c) => c.id === id);
    if (!colab) {
      res.status(404).json({ error: 'Perfil de técnico no encontrado' });
      return;
    }
    if (!credentialIds.has(id)) {
      res.status(409).json({
        error: 'Este perfil aún no tiene contraseña. Solicita al administrador que la restablezca.',
        code: 'sin_password',
      });
      return;
    }
    const failure = loginFailures.get(id);
    if (failure && failure.lockedUntil > Date.now()) {
      const minutes = Math.ceil((failure.lockedUntil - Date.now()) / 60000);
      res.status(429).json({ error: `Demasiados intentos fallidos. Vuelve a intentarlo en ${minutes} min.` });
      return;
    }

    const password = typeof req.body?.password === 'string' ? req.body.password.slice(0, 200) : '';
    try {
      const stored = await getCredentialHash(id);
      const valid = stored ? await verifyPassword(password, stored) : false;
      if (!valid) {
        const current = loginFailures.get(id) || { count: 0, lockedUntil: 0 };
        current.count += 1;
        if (current.count >= MAX_LOGIN_FAILURES) {
          current.count = 0;
          current.lockedUntil = Date.now() + LOGIN_LOCK_MS;
        }
        loginFailures.set(id, current);
        res.status(401).json({ error: 'Contraseña incorrecta.' });
        return;
      }
      loginFailures.delete(id);
      res.json({
        ok: true,
        token: generateTechnicianToken(id),
        expiresInMs: TECHNICIAN_SESSION_MS,
        colaborador: { id: colab.id, name: colab.name },
      });
    } catch (err) {
      console.error('[Acceso] Error al verificar la contraseña:', (err as Error).message);
      res.status(500).json({ error: 'No se pudo verificar la contraseña.' });
    }
  });

  // Acceso de perfiles de muestra SOLO en desarrollo: emite sesión firmada para API.
  app.post('/api/colaboradores/:id/acceso-demo', applyRateLimit(10, 60000), (req: Request, res: Response) => {
    if (process.env.ENABLE_DEMO_LOGIN !== 'true') { res.sendStatus(404); return; }
    const colab = colaboradoresState.find(c => c.id === req.params.id && c.isDemo);
    if (!colab || credentialIds.has(colab.id)) { res.status(403).json({ error: 'Perfil de prueba no disponible' }); return; }
    // Números de prueba autorizados. Solo se aplican a perfiles isDemo,
    // sin credenciales reales y cuando ENABLE_DEMO_LOGIN=true.
    const demoPhones: Record<string, string> = {
      'colab-1': '3124589210', // Carlos Eduardo Mendoza
      'colab-2': '3187654321', // Javier Orlando Herrera
      'colab-3': '3208941122', // Wilson Darío Garzón
      'colab-4': '3145557890', // Héctor Fabio Ramírez
      'colab-5': '3112345678', // José Ignacio Beltrán
      'colab-6': '3164448899', // Mauricio Silva Osorio
    };
    const normalizePhone = (value: unknown): string => {
      const digits = String(value ?? '').replace(/\D/g, '');
      if (digits.length === 12 && digits.startsWith('57')) return digits.slice(2);
      if (digits.length === 14 && digits.startsWith('0057')) return digits.slice(4);
      return digits;
    };
    const supplied = normalizePhone(req.body?.verification);
    const expected = demoPhones[colab.id];
    // La base de datos puede conservar el teléfono con +57 o una versión antigua.
    // Para perfiles de prueba conocidos, el catálogo de demostración es la referencia.
    const valid = expected
      ? supplied === expected
      : Boolean(supplied && supplied === normalizePhone(colab.phone));
    if (!valid) { res.status(401).json({ error: 'Teléfono de demostración incorrecto' }); return; }
    res.json({ ok: true, token: generateTechnicianToken(colab.id) });
  });

  // 4b-1b. El administrador restablece la contraseña de un técnico (si no envía una, se genera)
  app.post('/api/admin/colaboradores/:id/password', async (req: Request, res: Response) => {
    if (!verifyAdminToken(req.headers.authorization)) {
      res.status(401).json({ error: 'No autorizado. Se requiere sesión de administrador.' });
      return;
    }
    const { id } = req.params;
    if (!colaboradoresState.some((c) => c.id === id)) {
      res.status(404).json({ error: 'Perfil de técnico no encontrado' });
      return;
    }
    let password: string | undefined = req.body?.password;
    let generated = false;
    if (password === undefined) {
      do {
        password = crypto.randomBytes(9).toString('base64url');
      } while (!isValidPassword(password));
      generated = true;
    } else if (!isValidPassword(password)) {
      res.status(400).json({ error: PASSWORD_RULE_MESSAGE, code: 'password_invalida' });
      return;
    }
    try {
      await setCredentialHash(id, await hashPassword(password));
      credentialIds.add(id);
      loginFailures.delete(id);
      res.json({ ok: true, ...(generated ? { password } : {}) });
    } catch (err) {
      console.error('[Admin] No se pudo restablecer la contraseña:', (err as Error).message);
      res.status(500).json({ error: 'No se pudo restablecer la contraseña.' });
    }
  });

  // 4b-2. Reseñas de clientes: el servidor recalcula la calificación promedio
  app.post('/api/colaboradores/:id/resenas', applyRateLimit(30, 60000), (req: Request, res: Response) => {
    const colab = colaboradoresState.find((c) => c.id === req.params.id);
    if (!colab) {
      res.status(404).json({ error: 'Colaborador no encontrado' });
      return;
    }
    const { rating, comment, clientId, clientName, clientAvatar, serviceTitle } = req.body || {};
    const stars = Number(rating);
    if (!Number.isFinite(stars) || stars < 1 || stars > 5) {
      res.status(400).json({ error: 'La calificación debe estar entre 1 y 5 estrellas.' });
      return;
    }

    const review = {
      id: `rev-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      clientId: String(clientId || 'cliente').slice(0, 80),
      clientName: String(clientName || 'Cliente MultiOficios').trim().slice(0, 100),
      clientAvatar: String(clientAvatar || 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=150').slice(0, 500),
      rating: Math.round(stars),
      date: 'Hoy',
      comment: String(comment || '').trim().slice(0, 800),
      serviceTitle: String(serviceTitle || 'Servicio por obra').trim().slice(0, 100),
    };

    const total = (colab.reviewCount || 0) + 1;
    colab.rating = Math.round((((colab.rating || 0) * (colab.reviewCount || 0) + review.rating) / total) * 10) / 10;
    colab.reviewCount = total;
    colab.reviews = [review, ...(colab.reviews || [])];
    saveCollaborators(colaboradoresState);

    res.status(201).json({ ok: true, colaborador: colab });
  });

  // 4c. Aprobación y verificación de colaboradores (Protegido para Administrador)
  app.patch('/api/colaboradores/:id/aprobacion', (req: Request, res: Response) => {
    const authHeader = req.headers.authorization;
    if (!verifyAdminToken(authHeader)) {
      res.status(403).json({ error: 'Acceso no autorizado. Se requiere token administrativo válido.' });
      return;
    }

    const { approvalStatus, isVerified } = req.body;
    let colab = colaboradoresState.find((c) => c.id === req.params.id);
    if (!colab) {
      colaboradoresState = loadCollaborators();
      colab = colaboradoresState.find((c) => c.id === req.params.id);
    }

    if (!colab) {
      res.status(404).json({ error: 'Colaborador no encontrado' });
      return;
    }

    if (approvalStatus) colab.approvalStatus = approvalStatus;
    if (typeof isVerified === 'boolean') colab.isVerified = isVerified;
    saveCollaborators(colaboradoresState);

    res.json({
      mensaje: `Colaborador ${colab.name} actualizado: estado ${colab.approvalStatus}`,
      colaborador: colab,
    });
  });

  // 4d. Autenticación de Administrador (Server-Side Token Verification con Rate Limiting)
  app.post('/api/admin/login', applyRateLimit(10, 60000), (req: Request, res: Response) => {
    const { password } = req.body;
    if (!password || typeof password !== 'string') {
      res.status(400).json({ error: 'Contraseña requerida' });
      return;
    }

    const inputClean = password.trim();
    const isAuthorized = checkAdminPassword(inputClean);

    if (isAuthorized) {
      const token = generateAdminToken();
      res.json({
        ok: true,
        token,
        role: 'admin',
        mensaje: 'Autenticación administrativa concedida.',
        expiresIn: 86400,
      });
      return;
    }

    res.status(401).json({ error: 'Credenciales administrativas inválidas.' });
  });

  app.get('/api/admin/verify', (req: Request, res: Response) => {
    const authHeader = req.headers.authorization;
    if (verifyAdminToken(authHeader)) {
      res.json({ valid: true, role: 'admin' });
      return;
    }
    res.status(401).json({ valid: false, error: 'Token administrativo inválido o expirado' });
  });

  // 4e. Pasarela de Pagos & Custodia Fiduciaria (Payment Gateway Integration)
  app.post('/api/pagos/iniciar', (req: Request, res: Response) => {
    const {
      method,
      bankEntity,
      amount,
      collaboratorId,
      serviceType,
      unitsCount,
      baseAmount,
      collaboratorDailyRate,
      collaboratorHourlyRate,
      workDescription,
    } = req.body;

    const numAmount = typeof amount === 'number' ? amount : parseFloat(amount);
    if (!numAmount || isNaN(numAmount) || numAmount <= 0) {
      res.status(400).json({ error: 'Monto de pago inválido. Debe ser un valor numérico positivo.' });
      return;
    }

    // Validación previa y cálculo estricto de la cotización fiduciaria
    const quote = calculateCertifiedQuote({
      collaboratorId,
      serviceType: serviceType || 'jornal',
      unitsCount: Math.max(1, parseInt(unitsCount, 10) || 1),
      clientBaseAmount: typeof baseAmount === 'number' ? baseAmount : parseFloat(baseAmount),
      collaboratorDailyRate,
      collaboratorHourlyRate,
    });

    if (Math.abs(numAmount - quote.totalAmount) > 100) {
      res.status(400).json({
        error: `Discrepancia en cotización previa al pago. El monto solicitado ($${numAmount.toLocaleString('es-CO')}) no coincide con el total certificado del servicio ($${quote.totalAmount.toLocaleString('es-CO')}).`,
        expectedTotal: quote.totalAmount,
        expectedBase: quote.baseAmount,
        technicianDailyRate: quote.dailyRate,
        technicianHourlyRate: quote.hourlyRate,
      });
      return;
    }

    const transactionId = `TX-DEMO-${(method || 'PSE').toUpperCase()}-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`;
    const authorizationCode = `AUTH-${Math.floor(100000 + Math.random() * 900000)}`;
    const fiduciaryStamp = crypto
      .createHmac('sha256', ESCROW_SIGNING_SECRET)
      .update(`${transactionId}-${quote.totalAmount}-${collaboratorId || 'mo'}`)
      .digest('hex')
      .substring(0, 16)
      .toUpperCase();

    const newPaymentRecord: PaymentTransactionRecord = {
      transactionId,
      authorizationCode,
      fiduciaryStamp,
      paymentMethod: method || 'pse',
      bankEntity: bankEntity || 'Bancolombia (PSE)',
      amount: quote.totalAmount,
      collaboratorId: collaboratorId || '',
      serviceType: serviceType || 'jornal',
      unitsCount: quote.unitsCount,
      baseAmount: quote.baseAmount,
      status: 'aprobado',
      createdAt: new Date().toISOString(),
    };

    paymentsState.unshift(newPaymentRecord);
    savePayments(paymentsState);

    const paymentResult = {
      ok: true,
      transactionId,
      authorizationCode,
      fiduciaryStamp,
      paymentMethod: method || 'pse',
      bankEntity: bankEntity || 'Bancolombia (PSE)',
      amount: quote.totalAmount,
      status: 'aprobado',
      fiduciaryEntity: 'MultiOficios · simulación sin custodia real',
      timestamp: new Date().toISOString(),
      guarantee: 'Transacción simulada: no hay transferencia ni retención de fondos reales.',
    };

    res.json(paymentResult);
  });

  // 4f. Reversa de Pagos (Payment Refund / Reversal)
  app.post('/api/pagos/reversar', (req: Request, res: Response) => {
    if (!verifyAdminToken(req.headers.authorization)) { res.status(403).json({ error: 'La reversión requiere autorización administrativa.' }); return; }
    const { transactionId, reason } = req.body;
    if (!transactionId) {
      res.status(400).json({ error: 'transactionId requerido' });
      return;
    }

    paymentsState = loadPayments();
    const tx = paymentsState.find((t) => t.transactionId === transactionId);
    if (!tx) {
      res.status(404).json({ error: 'Transacción fiduciaria no encontrada' });
      return;
    }

    if (tx.status === 'utilizado') {
      res.status(400).json({ error: 'No es posible reversar una transacción que ya fue formalizada en un contrato activo.' });
      return;
    }

    tx.status = 'reversado';
    savePayments(paymentsState);

    res.json({
      ok: true,
      mensaje: 'Transacción fiduciaria reversada y fondos liberados.',
      transactionId,
      refundAmount: tx.amount,
      reason: reason || 'Reversa solicitada por usuario o cancelación',
    });
  });

  // 5. Listado de Obras y Contratos
  app.get('/api/obras', (req: Request, res: Response) => {
    const colabId = req.query.colaborador_id as string;
    const clienteId = req.query.cliente_id as string;

    let filtered = [...contratosState];
    if (colabId) {
      filtered = filtered.filter((c) => c.collaboratorId === colabId);
    }
    if (clienteId) {
      filtered = filtered.filter((c) => c.clientId === clienteId);
    }
    filtered = filtered.filter(c => canReadContract(req, c));
    res.json(filtered);
  });

  // 6. Contratar Obra con Custodia Escrow (Validación Segura de Tarifas del Lado del Servidor)
  app.post('/api/obras/contratar', (req: Request, res: Response) => {
    const data = req.body;
    if (!data || !data.collaboratorId || !data.workDescription) {
      res.status(400).json({ error: 'Datos de contrato incompletos (colaborador y descripción requeridos)' });
      return;
    }

    // Fase 1: las contrataciones nuevas deben originarse en una solicitud con
    // propuesta aceptada. Se conservan los contratos históricos sin migrarlos.
    // Las muestras antiguas solo pueden crearse desde una sesión administrativa.
    if (!data.isSample) {
      res.status(410).json({error:'La contratación directa se unificó con las solicitudes. Publica una necesidad, recibe una propuesta y acéptala desde Mis solicitudes.'});
      return;
    }
    if (!verifyAdminToken(req.headers.authorization)) {
      res.status(403).json({error:'Solo administración puede crear contratos de demostración heredados'});
      return;
    }

    // Contratación directa: pago al finalizar por defecto, anticipo total opcional.
    const paymentTiming = data.paymentTiming === 'advance' ? 'advance' : 'final';
    if (data.paymentTiming && !['advance', 'final'].includes(data.paymentTiming)) {
      res.status(400).json({error:'Modalidad de pago no válida'});return;
    }
    paymentsState = loadPayments();
    const tx = paymentTiming === 'advance'
      ? paymentsState.find(t => t.transactionId === data.paymentTransactionId) : undefined;
    if (paymentTiming === 'advance' && (!tx || tx.status !== 'aprobado' || tx.collaboratorId !== data.collaboratorId)) {
      res.status(400).json({error:'El pago anticipado simulado no está autorizado o ya fue utilizado'});return;
    }

    const quote = calculateCertifiedQuote({
      collaboratorId: data.collaboratorId,
      serviceType: data.serviceType || 'jornal',
      unitsCount: Math.max(1, parseInt(data.unitsCount, 10) || 1),
      clientBaseAmount: typeof data.baseAmount === 'number' ? data.baseAmount : parseFloat(data.baseAmount),
      collaboratorDailyRate: data.collaboratorDailyRate,
      collaboratorHourlyRate: data.collaboratorHourlyRate,
    });

    if (tx && Math.abs(tx.amount - quote.totalAmount) > 100) {
      res.status(400).json({
        error: `Discrepancia en custodia fiduciaria: El monto retenido en la transacción ($${tx.amount.toLocaleString('es-CO')}) no coincide con el total certificado del contrato ($${quote.totalAmount.toLocaleString('es-CO')}).`,
      });
      return;
    }

    const orderNumber = `MO-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
    const escrowCertificateId = tx ? `CERT-DEMO-${crypto.randomUUID().substring(0, 8).toUpperCase()}` : null;

    const newContract: WorkContract = {
      id: `contrato-${Date.now()}`,
      orderNumber,
      collaboratorId: data.collaboratorId,
      collaboratorName: quote.colab?.name || data.collaboratorName || 'Técnico Especialista',
      collaboratorSpecialty: quote.colab?.specialtyTitle || data.collaboratorSpecialty || 'Técnico Especialista',
      collaboratorAvatar: quote.colab?.avatar || data.collaboratorAvatar || 'https://images.unsplash.com/photo-1540569014015-19a7be504e3a?w=300',
      clientId: data.clientId || 'user-client-1',
      clientName: data.clientName || 'Cliente MultiOficios',
      clientPhone: data.clientPhone || '+57 310 123 4567',
      workDescription: data.workDescription.trim(),
      serviceType: data.serviceType || 'jornal',
      unitsCount: quote.unitsCount,
      baseAmount: quote.baseAmount,
      arlInsuranceFee: quote.arlInsuranceFee,
      platformProtectionFee: quote.platformProtectionFee,
      totalAmount: quote.totalAmount,
      status: tx ? 'fondos_en_custodia' : 'solicitado',
      paymentTiming,
      paymentMethod: data.paymentMethod || 'pse',
      paymentTransactionId: tx?.transactionId,
      paymentReceiptAmount: tx?.amount,
      collaboratorDailyRate: quote.dailyRate,
      collaboratorHourlyRate: quote.hourlyRate,
      isSample: Boolean(data.isSample),
      escrowStatus: tx ? 'fondos_retenidos' : 'pendiente_pago',
      scheduledDate: data.scheduledDate || new Date().toISOString().split('T')[0],
      scheduledTime: data.scheduledTime || '08:00 AM - 12:00 PM',
      location: data.location || {
        lat: 4.6345,
        lng: -74.1458,
        address: 'Dirección del Servicio',
        city: 'Bogotá D.C.',
        neighborhood: 'Kennedy / Castilla',
      },
      createdAt: new Date().toISOString(),
      progressUpdates: [{
        status: tx ? 'fondos_en_custodia' : 'solicitado',
        timestamp: new Date().toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'}),
        note: tx ? 'Pago anticipado de demostración registrado; no existe custodia real.' : 'Contratación aceptada sin anticipo. Pago pendiente tras entrega conforme.',
      }],
    };

    if (tx) {
      tx.status = 'utilizado'; tx.contractId = newContract.id;
      savePayments(paymentsState);
    }

    contratosState.unshift(newContract);
    saveContracts(contratosState);

    res.status(201).json({
      mensaje: tx ? 'Contrato registrado con pago anticipado simulado.' : 'Contrato registrado sin pago anticipado. Pago pendiente al finalizar.',
      contract: newContract,
      clientAccessToken: signToken({ role: 'cliente_contrato', sub: newContract.id }, 365 * 24 * 60 * 60 * 1000),
    });
  });

  // 7. Actualizar Estado de la Obra y Bitácora
  app.patch('/api/obras/:id/actualizar-estado', (req: Request, res: Response) => {
    const { id } = req.params;
    const { status, note, photoUrl, actorId } = req.body;

    const contract = contratosState.find((c) => c.id === id);
    if (!contract) {
      res.status(404).json({ error: 'Obra no encontrada' });
      return;
    }

    // Autorización: sólo el técnico o el cliente de la obra, o un administrador autenticado
    const isAdmin = verifyAdminToken(req.headers.authorization);
    if (!isAdmin && (!actorId || (actorId !== contract.collaboratorId && actorId !== contract.clientId))) {
      res.status(403).json({ error: 'No autorizado. Sólo el cliente o el técnico de la obra pueden actualizar su estado.' });
      return;
    }
    if (!isAdmin && actorId === contract.clientId && !contractCapability(req, contract)) {
      res.status(403).json({ error: 'Se requiere el acceso privado del contrato.' });
      return;
    }
    // Si quien actualiza es el técnico de la obra, debe tener su sesión iniciada
    if (!isAdmin && actorId === contract.collaboratorId && !technicianAuthorized(req, contract.collaboratorId)) {
      res.status(401).json(TECH_AUTH_ERROR);
      return;
    }

    if (status) {
      if (!STATUS_FLOW.includes(status) && status !== 'cancelado') {
        res.status(400).json({ error: `Estado inválido: '${status}'.` });
        return;
      }
      if (contract.escrowStatus === 'liberado_al_colaborador' || contract.status === 'cancelado') {
        res.status(400).json({ error: 'La obra ya está cerrada (fondos liberados o cancelada); no admite cambios de estado.' });
        return;
      }
      if (status !== contract.status) {
        if (status === 'cancelado') {
          // Sólo se cancela antes de iniciar labores en sitio
          if (STATUS_FLOW.indexOf(contract.status) > STATUS_FLOW.indexOf('en_camino')) {
            res.status(400).json({ error: 'No se puede cancelar una obra que ya inició labores en sitio.' });
            return;
          }
        } else if (STATUS_FLOW.indexOf(status) <= STATUS_FLOW.indexOf(contract.status)) {
          res.status(400).json({ error: `Transición inválida: de '${contract.status}' a '${status}'.` });
          return;
        }
      }

      contract.status = status as ServiceStatus;
      if (!contract.progressUpdates) contract.progressUpdates = [];
      contract.progressUpdates.push({
        status: status as ServiceStatus,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        note: note || `Estado actualizado a ${status}`,
        photoUrl,
      });
      saveContracts(contratosState);
    }

    res.json({
      mensaje: `Estado actualizado a ${contract.status}`,
      contract,
    });
  });

  // 8. Liberación de fondos Escrow (Validación Segura de Autorización y Prevención de Doble Gasto)
  app.post('/api/obras/:id/liberar-fondos', async (req: Request, res: Response) => {
    const { id } = req.params;
    const { clientId } = req.body;
    const authHeader = req.headers.authorization;
    const isAdmin = verifyAdminToken(authHeader);

    let contract = contratosState.find((c) => c.id === id);
    if (!contract) {
      contratosState = loadContracts();
      contract = contratosState.find((c) => c.id === id);
    }

    if (!contract) {
      res.status(404).json({ error: 'Contrato de obra no encontrado' });
      return;
    }

    // Prevención de doble liberación
    if (contract.escrowStatus === 'liberado_al_colaborador') {
      res.status(400).json({ error: 'Los fondos de esta obra ya fueron liberados al técnico previamente.' });
      return;
    }

    if (contract.status === 'cancelado') {
      res.status(400).json({ error: 'No es posible liberar fondos de una obra cancelada.' });
      return;
    }

    // Los fondos sólo se liberan cuando el técnico reportó la obra lista para revisión (acta de entrega)
    if (!isAdmin && contract.status !== 'revision_calidad' && contract.status !== 'finalizado') {
      res.status(400).json({
        error: 'Aún no se puede liberar el pago: el técnico debe terminar la obra y dejarla en revisión de calidad.',
      });
      return;
    }

    // Validación de autoridad estricta: sólo el cliente dueño del contrato o un administrador autenticado
    if (!isAdmin) {
      if (!clientId || contract.clientId !== clientId || !contractCapability(req, contract)) {
        res.status(403).json({
          error: 'No autorizado. Se requiere que el cliente titular de la obra o un administrador autorice la liberación de fondos.',
        });
        return;
      }
    }

    contract.status = 'finalizado';
    const wasPendingPayment = contract.escrowStatus === 'pendiente_pago';
    contract.escrowStatus = wasPendingPayment ? 'pagado_simulado' : 'liberado_al_colaborador';
    const stampId = `DISP-${crypto.randomUUID().substring(0, 8).toUpperCase()}`;

    if (!contract.progressUpdates) contract.progressUpdates = [];
    contract.progressUpdates.push({
      status: 'finalizado',
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      note: wasPendingPayment ? `Entrega aprobada. Pago final simulado registrado: ${stampId}` : `Acta de entrega aprobada. Pago anticipado simulado cerrado: ${stampId}`,
    });
    saveContracts(contratosState);

    res.json({
      ok: true,
      mensaje: wasPendingPayment ? 'Entrega aprobada y pago final simulado registrado.' : 'Pago anticipado simulado cerrado.',
      contract,
      dispersalReceipt: {
        stampId,
        amount: contract.baseAmount,
        dispersedAt: new Date().toISOString(),
      },
    });
  });

  // 8b. Auditoría del Libro Fiduciario Escrow (Protegido para Administrador)
  app.get('/api/admin/escrow-ledger', (req: Request, res: Response) => {
    const authHeader = req.headers.authorization;
    if (!verifyAdminToken(authHeader)) {
      res.status(403).json({ error: 'Acceso no autorizado. Se requiere token administrativo válido.' });
      return;
    }

    const totalRetained = contratosState
      .filter((c) => c.escrowStatus === 'fondos_retenidos')
      .reduce((acc, c) => acc + c.totalAmount, 0);

    const totalDispersed = contratosState
      .filter((c) => c.escrowStatus === 'liberado_al_colaborador')
      .reduce((acc, c) => acc + c.baseAmount, 0);

    const totalPlatformFees = contratosState.reduce((acc, c) => acc + c.platformProtectionFee, 0);
    const totalArlFees = contratosState.reduce((acc, c) => acc + c.arlInsuranceFee, 0);

    res.json({
      totalContracts: contratosState.length,
      escrowSummary: {
        totalRetainedInCustody: totalRetained,
        totalDispersedToCollaborators: totalDispersed,
        totalPlatformFeesCollected: totalPlatformFees,
        totalArlInsurancesCollected: totalArlFees,
      },
      contracts: contratosState,
    });
  });

  // 9. Mensajería de Chat API
  // ---------------------------------------------------------------------------
  // Configuración de la plataforma y métricas de agilidad
  // ---------------------------------------------------------------------------
  const demoCount = () => colaboradoresState.filter((c) => c.isDemo).length;

  app.get('/api/config', (_req: Request, res: Response) => {
    res.json({ hideDemo, demoCount: demoCount() });
  });

  app.post('/api/admin/config', async (req: Request, res: Response) => {
    if (!verifyAdminToken(req.headers.authorization)) {
      res.status(401).json({ error: 'No autorizado. Se requiere sesión de administrador.' });
      return;
    }
    if (typeof req.body?.hideDemo !== 'boolean') {
      res.status(400).json({ error: 'hideDemo debe ser verdadero o falso' });
      return;
    }
    try {
      await setConfigValue('hideDemo', req.body.hideDemo ? 'true' : 'false');
      hideDemo = req.body.hideDemo;
      broadcast({ type: 'colaboradores' });
      res.json({ hideDemo, demoCount: demoCount() });
    } catch (err) {
      console.error('[Config] Error al guardar:', (err as Error).message);
      res.status(500).json({ error: 'No se pudo guardar la configuración' });
    }
  });

  app.get('/api/admin/metricas', async (req: Request, res: Response) => {
    if (!verifyAdminToken(req.headers.authorization)) {
      res.status(401).json({ error: 'No autorizado. Se requiere sesión de administrador.' });
      return;
    }
    try {
      const metrics = await computeResponseMetrics();
      metricsCache = metrics;
      res.json({
        ...metrics,
        contratos: {
          total: contratosState.length,
          finalizados: contratosState.filter((c) => c.status === 'finalizado').length,
        },
        colaboradores: {
          total: colaboradoresState.length,
          demostracion: demoCount(),
          reales: colaboradoresState.length - demoCount(),
        },
      });
    } catch (err) {
      console.error('[Métricas] Error:', (err as Error).message);
      res.status(500).json({ error: 'No se pudieron calcular las métricas' });
    }
  });

  // ---------------------------------------------------------------------------
  // Chat privado y tiempo real (base de datos + Server-Sent Events)
  // ---------------------------------------------------------------------------
  const isValidChatId = (id: unknown): id is string =>
    typeof id === 'string' && /^[A-Za-z0-9_.:-]{1,190}$/.test(id);

  // Flujo de eventos: el navegador se entera de cambios sin recargar
  app.get('/api/events', sseHandler);

  app.get('/api/chat/:chatId/mensajes', async (req: Request, res: Response) => {
    const { chatId } = req.params;
    if (!isValidChatId(chatId)) {
      res.status(400).json({ error: 'Identificador de chat inválido' });
      return;
    }
    try {
      const messages = await listChatMessages(chatId);
      const collaboratorId = messages[0]?.collaboratorId;
      if (!verifyAdminToken(req.headers.authorization) &&
          !(collaboratorId && verifyTechnicianToken(req.headers.authorization, collaboratorId))) {
        res.status(403).json({ error: 'Historial privado: requiere sesión de técnico.' }); return;
      }
      res.json(messages);
    } catch (err) {
      console.error('[Chat] Error al leer mensajes:', (err as Error).message);
      res.status(500).json({ error: 'No se pudo leer el historial del chat' });
    }
  });

  app.post('/api/chat/:chatId/mensajes', applyRateLimit(120, 60000), async (req: Request, res: Response) => {
    const { chatId } = req.params;
    if (!isValidChatId(chatId)) {
      res.status(400).json({ error: 'Identificador de chat inválido' });
      return;
    }
    const b = req.body || {};
    const text = typeof b.text === 'string' ? b.text.trim() : '';
    const senderName = typeof b.senderName === 'string' ? b.senderName.trim() : '';
    if (!text || !senderName) {
      res.status(400).json({ error: 'Mensaje inválido' });
      return;
    }

    if (b.senderRole === 'admin' && !verifyAdminToken(req.headers.authorization)) { res.status(403).json({ error: 'No autorizado' }); return; }
    const message: StoredChatMessage = {
      id: typeof b.id === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(b.id)
        ? b.id
        : `msg-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      chatId,
      contractId: b.contractId ? String(b.contractId).slice(0, 80) : undefined,
      collaboratorId: b.collaboratorId ? String(b.collaboratorId).slice(0, 80) : undefined,
      clientId: b.clientId ? String(b.clientId).slice(0, 80) : undefined,
      senderId: String(b.senderId || 'user').slice(0, 80),
      senderName: senderName.slice(0, 100),
      senderRole: ['cliente', 'colaborador', 'admin'].includes(b.senderRole) ? b.senderRole : 'cliente',
      text: text.slice(0, 2000),
      timestamp: typeof b.timestamp === 'string' && b.timestamp
        ? b.timestamp.slice(0, 20)
        : new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      imageUrl: b.imageUrl ? String(b.imageUrl).slice(0, 500) : undefined,
      clientAlias: b.clientAlias ? String(b.clientAlias).slice(0, 80) : undefined,
      estimate: undefined,
      receivedAt: Date.now(),
      isEncrypted: true,
      createdAt: Number.isFinite(Number(b.createdAt)) && Number(b.createdAt) > 0 ? Number(b.createdAt) : Date.now(),
    };

    // Un mensaje enviado como técnico exige la sesión de ese técnico (si tiene contraseña)
    if (message.senderRole === 'colaborador') {
      if (!message.collaboratorId) {
        res.status(400).json({ error: 'Falta el técnico del mensaje' });
        return;
      }
      if (!technicianAuthorized(req, message.collaboratorId)) {
        res.status(401).json(TECH_AUTH_ERROR);
        return;
      }
    }

    // Tarjeta de estimado: solo la envía el técnico, con valores acotados
    if (message.senderRole === 'colaborador' && b.estimate && typeof b.estimate === 'object') {
      const eta = Math.round(Number(b.estimate.etaMinutes));
      const cost = Math.round(Number(b.estimate.costApprox));
      const solution = typeof b.estimate.solution === 'string' ? b.estimate.solution.trim().slice(0, 300) : '';
      const estimate = {
        etaMinutes: Number.isFinite(eta) && eta >= 1 && eta <= 1440 ? eta : undefined,
        solution: solution || undefined,
        costApprox: Number.isFinite(cost) && cost >= 0 && cost <= 50000000 ? cost : undefined,
      };
      if (estimate.etaMinutes || estimate.solution || estimate.costApprox !== undefined) {
        message.estimate = estimate;
      }
    }

    try {
      const summary = await addChatMessage(chatId, message);
      scheduleMetricsRefresh(true);
      broadcast({ type: 'chat', chatId });
      broadcast({ type: 'chats' });
      res.status(201).json({ ...message, summary });
    } catch (err) {
      console.error('[Chat] Error al guardar mensaje:', (err as Error).message);
      res.status(500).json({ error: 'No se pudo guardar el mensaje' });
    }
  });

  // Resumen de conversaciones (bandeja del técnico)
  app.get('/api/chats', async (req: Request, res: Response) => {
    const collaboratorId = typeof req.query.colaborador_id === 'string' ? req.query.colaborador_id : undefined;
    // La bandeja de un técnico es privada; el listado completo es solo del administrador
    if (collaboratorId ? !technicianAuthorized(req, collaboratorId) : !verifyAdminToken(req.headers.authorization)) {
      res.status(401).json(collaboratorId ? TECH_AUTH_ERROR : { error: 'No autorizado.' });
      return;
    }
    try {
      res.json(await listChats(collaboratorId));
    } catch (err) {
      console.error('[Chat] Error al listar conversaciones:', (err as Error).message);
      res.status(500).json({ error: 'No se pudo listar las conversaciones' });
    }
  });

  app.post('/api/chats/:chatId/leido', async (req: Request, res: Response) => {
    const { chatId } = req.params;
    if (!isValidChatId(chatId)) {
      res.status(400).json({ error: 'Identificador de chat inválido' });
      return;
    }
    const existing = await listChatMessages(chatId);
    const owner = existing[0]?.collaboratorId;
    if (!verifyAdminToken(req.headers.authorization) && !(owner && verifyTechnicianToken(req.headers.authorization, owner))) { res.status(403).json({ error: 'No autorizado' }); return; }
    const readAt = Number(req.body?.readAt) || Date.now();
    try {
      await markChatRead(chatId, readAt);
      broadcast({ type: 'chats' });
      res.json({ ok: true, readAt });
    } catch (err) {
      console.error('[Chat] Error al marcar leído:', (err as Error).message);
      res.status(500).json({ error: 'No se pudo marcar como leído' });
    }
  });

  // Gestión de alias de clientes
  app.get('/api/alias', async (req: Request, res: Response) => {
    if (!verifyAdminToken(req.headers.authorization) && readToken(req.headers.authorization)?.role !== 'tecnico') { res.status(403).json({ error: 'No autorizado' }); return; }
    try {
      res.json(await getAliases());
    } catch (err) {
      console.error('[Alias] Error al leer alias:', (err as Error).message);
      res.status(500).json({ error: 'No se pudo leer los alias' });
    }
  });

  app.post('/api/alias', applyRateLimit(120, 60000), async (req: Request, res: Response) => {
    if (!verifyAdminToken(req.headers.authorization) && readToken(req.headers.authorization)?.role !== 'tecnico') { res.status(403).json({ error: 'No autorizado' }); return; }
    const { key, alias } = req.body || {};
    if (!key || typeof key !== 'string' || key.length > 190) {
      res.status(400).json({ error: 'Key requerida' });
      return;
    }
    try {
      await setAlias(key, typeof alias === 'string' && alias.trim() ? alias.trim().slice(0, 80) : null);
      broadcast({ type: 'alias' });
      broadcast({ type: 'chats' });
      res.json({ ok: true, aliases: await getAliases() });
    } catch (err) {
      console.error('[Alias] Error al guardar alias:', (err as Error).message);
      res.status(500).json({ error: 'No se pudo guardar el alias' });
    }
  });

  // ---------------------------------------------------------------------------
  // Vite Integration (Dev Mode: vite.middlewares | Prod Mode: dist static)
  // ---------------------------------------------------------------------------
  const server = http.createServer(app);

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);

    // Fallback for HTML5 SPA routing in dev mode (only for HTML navigation requests)
    app.use('*', async (req: Request, res: Response, next: NextFunction) => {
      if (req.method !== 'GET' || req.originalUrl.startsWith('/api')) {
        return next();
      }
      const accept = req.headers.accept || '';
      // Skip non-HTML asset requests (e.g. scripts, stylesheets, images)
      if (!accept.includes('text/html') && req.originalUrl.includes('.')) {
        return next();
      }
      try {
        const url = req.originalUrl;
        let template = fs.readFileSync(path.resolve(__dirname, 'index.html'), 'utf-8');
        template = await vite.transformIndexHtml(url, template);
        res.status(200).set({ 'Content-Type': 'text/html' }).end(template);
      } catch (e) {
        vite.ssrFixStacktrace(e as Error);
        next(e);
      }
    });
  } else {
    // Con tsx el servidor está en la raíz (dist/ al lado); compilado, server.mjs vive dentro de dist/
    const distPath = fs.existsSync(path.join(__dirname, 'index.html')) ? __dirname : path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.resolve(distPath, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`[MultiOficios Backend Option A] Express Server running on port ${PORT}`);
    console.log(`[MultiOficios Backend Option A] Mode: ${isProd ? 'Production (static)' : 'Development (Vite middlewares)'}`);
    console.log(`[MultiOficios Backend Option A] REST API ready at /api/*`);
  });

  // Apagado ordenado: termina de escribir en la base de datos antes de salir
  const shutdown = async (signal: string) => {
    console.log(`[MultiOficios] ${signal} recibido, cerrando...`);
    server.close();
    await Promise.allSettled([colabStore.flush(), contractStore.flush(), paymentStore.flush()]);
    process.exit(0);
  };
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));

  return server;
}

// Start server
createServer().catch((err) => {
  console.error('[MultiOficios Server Error]:', err);
  // Si no hay base de datos el servicio no puede operar: se sale con error para que Docker lo reinicie
  process.exit(1);
});
