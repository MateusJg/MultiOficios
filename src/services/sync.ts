/**
 * Sincronización con el servidor propio (reemplaza a Firebase/Firestore).
 *
 * - Los datos viven en PostgreSQL y se leen/escriben por la API REST (`/api/*`).
 * - Los cambios en vivo llegan por Server-Sent Events (`/api/events`): el servidor
 *   avisa "algo cambió" y aquí se vuelve a consultar solo lo necesario.
 * - Los mensajes que no se pueden enviar (sin conexión) quedan en una bandeja de
 *   salida local y se reenvían solos al recuperar la conexión.
 */
import { Collaborator, WorkContract, ChatMessage } from '../types';
import { api } from './api';

// ---------------------------------------------------------------------------
// Canal de eventos en tiempo real (SSE)
// ---------------------------------------------------------------------------
interface RealtimeEvent {
  type: string;
  chatId?: string;
}

const eventListeners = new Set<(e: RealtimeEvent) => void>();
const statusListeners = new Set<(connected: boolean) => void>();
let source: EventSource | null = null;
let serverConnected = false;
let lastEventAt = 0;
let watchdog: ReturnType<typeof setInterval> | null = null;

function setConnected(value: boolean) {
  if (serverConnected === value) return;
  serverConnected = value;
  statusListeners.forEach((fn) => fn(value));
  if (value) void flushOutbox();
}

function ensureSource() {
  if (source || typeof window === 'undefined' || typeof EventSource === 'undefined') return;
  source = new EventSource('/api/events');
  source.onopen = () => setConnected(true);
  source.onerror = () => setConnected(false); // EventSource reintenta solo
  lastEventAt = Date.now();
  // Si el servidor deja de enviar eventos (incluido el latido de 25 s) la conexión está "muda"
  // (típico de proxys que retienen la respuesta): se reabre y mientras tanto se consulta más seguido.
  watchdog = setInterval(() => {
    if (source && Date.now() - lastEventAt > 70000) {
      setConnected(false);
      source.close();
      source = null;
      ensureSource();
    }
  }, 20000);
  source.onmessage = (msg) => {
    try {
      lastEventAt = Date.now();
      setConnected(true);
      const event: RealtimeEvent = JSON.parse(msg.data);
      if (event.type === 'ping' || event.type === 'hello') return;
      if (event.type === 'alias') void refreshAliases();
      eventListeners.forEach((fn) => fn(event));
    } catch {
      // mensaje inválido: se ignora
    }
  };
}

function releaseSourceIfIdle() {
  if (source && eventListeners.size === 0) {
    source.close();
    source = null;
    if (watchdog) clearInterval(watchdog);
    watchdog = null;
    setConnected(false);
  }
}

function onRealtime(fn: (e: RealtimeEvent) => void): () => void {
  eventListeners.add(fn);
  ensureSource();
  return () => {
    eventListeners.delete(fn);
    releaseSourceIfIdle();
  };
}

/** Estado de la conexión con el servidor (para el indicador del encabezado) */
export function onServerStatus(fn: (connected: boolean) => void): () => void {
  statusListeners.add(fn);
  fn(serverConnected);
  return () => statusListeners.delete(fn);
}

/**
 * Refresco de seguridad por si se pierde algún evento (red inestable o proxy que no
 * entrega el flujo en vivo): lento con el tiempo real activo, rápido sin él.
 */
const SAFETY_TICK_MS = 4000;
const SAFETY_TICKS_WHEN_CONNECTED = 5; // ~20 s

function startSafetyRefresh(load: () => void): () => void {
  let tick = 0;
  const timer = setInterval(() => {
    tick++;
    if (!serverConnected || tick % SAFETY_TICKS_WHEN_CONNECTED === 0) load();
  }, SAFETY_TICK_MS);
  return () => clearInterval(timer);
}

// ---------------------------------------------------------------------------
// Colaboradores y contratos
// ---------------------------------------------------------------------------
export function subscribeToCollaborators(
  onData: (collaborators: Collaborator[], isRemote: boolean) => void,
  onError?: (error: Error) => void,
) {
  let active = true;
  const load = async () => {
    try {
      // Radio muy grande: se trae el catálogo completo y la distancia se calcula en el cliente
      const res = await api.getCollaborators({ radiusKm: 20000 });
      if (active) onData(res.colaboradores, true);
    } catch (err) {
      if (active && onError) onError(err as Error);
    }
  };
  void load();
  const off = onRealtime((e) => {
    if (e.type === 'colaboradores') void load();
  });
  const stopSafety = startSafetyRefresh(() => void load());
  return () => {
    active = false;
    off();
    stopSafety();
  };
}

export function subscribeToContracts(
  onData: (contracts: WorkContract[]) => void,
  onError?: (error: Error) => void,
) {
  let active = true;
  const load = async () => {
    try {
      const list = await api.getContracts();
      if (active && Array.isArray(list)) onData(list);
    } catch (err) {
      if (active && onError) onError(err as Error);
    }
  };
  void load();
  const off = onRealtime((e) => {
    if (e.type === 'contratos') void load();
  });
  const stopSafety = startSafetyRefresh(() => void load());
  return () => {
    active = false;
    off();
    stopSafety();
  };
}

// ---------------------------------------------------------------------------
// Chat
// ---------------------------------------------------------------------------
export interface ChatSummary {
  chatId: string;
  collaboratorId: string;
  lastMessage: string;
  lastMessageTime: string;
  lastSenderRole: string;
  lastSenderName: string;
  updatedAt: number;
  clientAlias?: string;
  lastReadByTechnicianAt?: number;
}

const OUTBOX_KEY = 'multioficios_outbox';
type OutboxItem = { chatId: string; message: ChatMessage };

function readOutbox(): OutboxItem[] {
  try {
    const raw = localStorage.getItem(OUTBOX_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function writeOutbox(items: OutboxItem[]) {
  try {
    localStorage.setItem(OUTBOX_KEY, JSON.stringify(items));
  } catch {
    // almacenamiento no disponible
  }
}

let flushing = false;
async function flushOutbox(): Promise<void> {
  if (flushing) return;
  flushing = true;
  try {
    let pending = readOutbox();
    for (const item of [...pending]) {
      try {
        await api.sendChatMessage(item.chatId, item.message);
        pending = pending.filter((p) => p.message.id !== item.message.id);
        writeOutbox(pending);
      } catch (err) {
        const status = (err as { status?: number }).status;
        if (status && status >= 400 && status < 500) {
          // El servidor lo rechazó de forma definitiva: se descarta para no reintentarlo siempre
          pending = pending.filter((p) => p.message.id !== item.message.id);
          writeOutbox(pending);
          continue;
        }
        break; // sigue sin conexión: se reintenta luego
      }
    }
  } finally {
    flushing = false;
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => void flushOutbox());
}

export function subscribeToChatMessages(
  chatId: string,
  onData: (messages: ChatMessage[]) => void,
  onError?: (error: Error) => void,
) {
  let active = true;
  const load = async () => {
    try {
      const msgs = (await api.getChatMessages(chatId)) as ChatMessage[];
      if (active) onData(msgs);
    } catch (err) {
      if (active && onError) onError(err as Error);
    }
  };
  void load();
  const off = onRealtime((e) => {
    if (e.type === 'chat' && e.chatId === chatId) void load();
  });
  const stopSafety = startSafetyRefresh(() => void load());
  return () => {
    active = false;
    off();
    stopSafety();
  };
}

/** Envía un mensaje. Si no hay conexión queda en la bandeja de salida y se reintenta solo. */
export async function sendChatMessage(chatId: string, message: ChatMessage): Promise<void> {
  const alias = getChatClientAlias(chatId) || message.clientAlias;
  const payload: ChatMessage = {
    ...message,
    clientAlias: alias,
    createdAt: message.createdAt || Date.now(),
  };
  try {
    await api.sendChatMessage(chatId, payload);
  } catch (err) {
    // Un rechazo del servidor (sesión vencida, mensaje inválido) no se reintenta: se avisa a quien lo envió
    const status = (err as { status?: number }).status;
    if (status && status >= 400 && status < 500) throw err;
    console.warn('Mensaje en bandeja de salida (se reenviará al reconectar):', err);
    const outbox = readOutbox();
    if (!outbox.some((o) => o.message.id === payload.id)) {
      outbox.push({ chatId, message: payload });
      writeOutbox(outbox);
    }
  }
}

export function subscribeToCollaboratorChats(
  collaboratorId: string,
  onData: (chats: ChatSummary[]) => void,
) {
  let active = true;
  const load = async () => {
    try {
      const list = (await api.getChats(collaboratorId)) as ChatSummary[];
      if (!active) return;
      const readMap = readLocalReadMap();
      onData(
        list.map((c) => ({
          ...c,
          lastReadByTechnicianAt: Math.max(readMap[c.chatId] || 0, c.lastReadByTechnicianAt || 0),
        })),
      );
    } catch {
      // sin conexión: se conserva lo último mostrado
    }
  };
  void load();
  const off = onRealtime((e) => {
    if (e.type === 'chats' || e.type === 'chat') void load();
  });
  const onLocalChange = () => void load();
  window.addEventListener('multioficios_chat_read', onLocalChange);
  window.addEventListener('multioficios_alias_updated', onLocalChange);
  const stopSafety = startSafetyRefresh(() => void load());
  return () => {
    active = false;
    off();
    stopSafety();
    window.removeEventListener('multioficios_chat_read', onLocalChange);
    window.removeEventListener('multioficios_alias_updated', onLocalChange);
  };
}

// ---------------------------------------------------------------------------
// Estado de lectura (se guarda en el servidor y en el dispositivo)
// ---------------------------------------------------------------------------
const READ_KEY = 'multioficios_chats_read';

function readLocalReadMap(): Record<string, number> {
  try {
    const raw = localStorage.getItem(READ_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function getChatLastReadAt(chatId: string): number {
  if (typeof window === 'undefined') return 0;
  return readLocalReadMap()[chatId] || 0;
}

/** Indica si una conversación tiene un mensaje de cliente sin leer por el técnico */
export function isChatUnreadForTechnician(chat: ChatSummary): boolean {
  if (!chat || !chat.lastMessage) return false;
  if (chat.lastSenderRole === 'colaborador') return false;
  const lastRead = Math.max(getChatLastReadAt(chat.chatId), chat.lastReadByTechnicianAt || 0);
  return (chat.updatedAt || 0) > lastRead;
}

const lastReadPost = new Map<string, number>();

export async function markChatAsRead(chatId: string): Promise<void> {
  const now = Date.now();

  try {
    const map = readLocalReadMap();
    map[chatId] = now;
    localStorage.setItem(READ_KEY, JSON.stringify(map));
  } catch {
    // almacenamiento no disponible
  }

  try {
    window.dispatchEvent(new CustomEvent('multioficios_chat_read', { detail: { chatId, readAt: now } }));
  } catch {
    // ignore
  }

  // Se evita saturar al servidor: máximo una notificación por chat cada 2 segundos
  if (now - (lastReadPost.get(chatId) || 0) < 2000) return;
  lastReadPost.set(chatId, now);
  try {
    await api.markChatRead(chatId, now);
  } catch (err) {
    console.warn('No se pudo sincronizar el estado de leído:', err);
  }
}

// ---------------------------------------------------------------------------
// Alias de clientes (el técnico les pone un nombre privado)
// ---------------------------------------------------------------------------
let aliasCache: Record<string, string> = {};

export async function refreshAliases(): Promise<void> {
  try {
    const remote = await api.getAliases();
    const keys = new Set([...Object.keys(aliasCache), ...Object.keys(remote)]);
    const changed: string[] = [];
    keys.forEach((k) => {
      if (aliasCache[k] !== remote[k]) changed.push(k);
    });
    aliasCache = remote;
    changed.forEach((k) => {
      window.dispatchEvent(
        new CustomEvent('multioficios_alias_updated', {
          detail: { chatId: k, alias: remote[k] || '', keys: [k] },
        }),
      );
    });
  } catch {
    // sin conexión: se conservan los alias en memoria
  }
}

if (typeof window !== 'undefined') {
  void refreshAliases();
}

export interface ClientAliasParams {
  chatId?: string;
  clientId?: string;
  clientName?: string;
  clientPhone?: string;
}

export function getClientAlias(target: string | ClientAliasParams): string | undefined {
  const aliases = aliasCache;
  if (typeof target === 'string') {
    return aliases[target] || aliases[target.toLowerCase()] || undefined;
  }
  if (target.chatId && aliases[target.chatId]) return aliases[target.chatId];
  if (target.clientId && aliases[target.clientId]) return aliases[target.clientId];
  if (target.clientName) {
    const clean = target.clientName.trim();
    if (aliases[clean.toLowerCase()]) return aliases[clean.toLowerCase()];
    if (aliases[clean]) return aliases[clean];
  }
  if (target.clientPhone && aliases[target.clientPhone.trim()]) return aliases[target.clientPhone.trim()];
  return undefined;
}

export function getChatClientAlias(chatId: string): string | undefined {
  return getClientAlias(chatId);
}

export async function updateChatClientAlias(
  target: string | ClientAliasParams,
  alias: string,
): Promise<void> {
  const trimmed = alias.trim();
  const keys: string[] = [];

  if (typeof target === 'string') {
    keys.push(target);
    if (target.includes(' ')) keys.push(target.toLowerCase());
  } else {
    if (target.chatId) keys.push(target.chatId);
    if (target.clientId) keys.push(target.clientId);
    if (target.clientName) {
      keys.push(target.clientName.trim());
      keys.push(target.clientName.trim().toLowerCase());
    }
    if (target.clientPhone) keys.push(target.clientPhone.trim());
  }

  // Actualización inmediata en pantalla
  keys.forEach((k) => {
    if (trimmed) aliasCache[k] = trimmed;
    else delete aliasCache[k];
  });
  const primaryId = typeof target === 'string' ? target : target.chatId || target.clientName || '';
  try {
    window.dispatchEvent(
      new CustomEvent('multioficios_alias_updated', { detail: { chatId: primaryId, alias: trimmed, keys } }),
    );
  } catch {
    // ignore
  }

  // Persistencia en el servidor
  try {
    await Promise.all(keys.map((k) => api.setAlias(k, trimmed)));
  } catch (err) {
    console.warn('No se pudo guardar el alias en el servidor:', err);
  }
}
