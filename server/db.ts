/**
 * Capa de datos de MultiOficios.
 *
 * Soporta dos motores con el mismo código de negocio:
 *  - PostgreSQL    -> Docker / VPS              (DATABASE_URL=postgres://...)
 *  - MySQL/MariaDB -> hosting web de Hostinger  (DATABASE_URL=mysql://...  o variables DB_HOST, DB_USER...)
 *
 * - `DocCollection` mantiene en memoria la lista de documentos (colaboradores,
 *   contratos, pagos) y escribe en la base de datos SOLO los que cambiaron
 *   (comparando contra la última versión guardada), dentro de una transacción.
 * - El chat y los alias se consultan directamente en la base de datos.
 */
import pg from 'pg';
import mysql from 'mysql2/promise';
import { SCHEMA_POSTGRES, SCHEMA_MYSQL } from './schema';

type Row = Record<string, any>;
type Params = unknown[];

interface Tx {
  query(sql: string, params?: Params): Promise<Row[]>;
}

interface Driver {
  kind: 'postgres' | 'mysql';
  query(sql: string, params?: Params): Promise<Row[]>;
  transaction<T>(fn: (tx: Tx) => Promise<T>): Promise<T>;
  runSchema(): Promise<void>;
}

// ---------------------------------------------------------------------------
// Selección y creación del driver según la configuración
// ---------------------------------------------------------------------------
const DEFAULT_PG_URL = 'postgres://multioficios:multioficios@localhost:5432/multioficios';

function resolveKind(): 'postgres' | 'mysql' {
  const url = process.env.DATABASE_URL;
  if (url) return /^(mysql2?|mariadb):/i.test(url) ? 'mysql' : 'postgres';
  if (process.env.DB_HOST) return process.env.DB_CLIENT === 'postgres' ? 'postgres' : 'mysql';
  return 'postgres';
}

/** Convierte los marcadores "?" a "$1, $2..." (PostgreSQL) */
function toPgPlaceholders(sql: string): string {
  let i = 0;
  return sql.replace(/\?/g, () => `$${++i}`);
}

function createPostgresDriver(): Driver {
  const pool = new pg.Pool({
    connectionString: process.env.DATABASE_URL || DEFAULT_PG_URL,
    max: 10,
    idleTimeoutMillis: 30000,
  });
  pool.on('error', (err) => console.error('[DB] Error inesperado en el pool de PostgreSQL:', err.message));

  return {
    kind: 'postgres',
    async query(sql, params = []) {
      const res = await pool.query(toPgPlaceholders(sql), params as any[]);
      return res.rows;
    },
    async transaction(fn) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const result = await fn({
          query: async (sql, params = []) => (await client.query(toPgPlaceholders(sql), params as any[])).rows,
        });
        await client.query('COMMIT');
        return result;
      } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        throw err;
      } finally {
        client.release();
      }
    },
    async runSchema() {
      for (const stmt of SCHEMA_POSTGRES) await pool.query(stmt);
    },
  };
}

function createMysqlDriver(): Driver {
  const base = {
    charset: 'utf8mb4',
    // El hosting compartido limita las conexiones simultáneas: se mantiene un pool pequeño
    connectionLimit: Number(process.env.DB_POOL_SIZE || 5),
    waitForConnections: true,
    enableKeepAlive: true,
    keepAliveInitialDelay: 10000,
  };
  const pool = process.env.DATABASE_URL
    ? mysql.createPool({ uri: process.env.DATABASE_URL, ...base })
    : mysql.createPool({
        host: process.env.DB_HOST,
        port: Number(process.env.DB_PORT || 3306),
        user: process.env.DB_USER,
        password: process.env.DB_PASSWORD,
        database: process.env.DB_NAME,
        ...base,
      });

  const asRows = (result: unknown): Row[] => (Array.isArray(result) ? (result as Row[]) : []);

  return {
    kind: 'mysql',
    async query(sql, params = []) {
      const [rows] = await pool.query(sql, params as any[]);
      return asRows(rows);
    },
    async transaction(fn) {
      const conn = await pool.getConnection();
      try {
        await conn.beginTransaction();
        const result = await fn({
          query: async (sql, params = []) => {
            const [rows] = await conn.query(sql, params as any[]);
            return asRows(rows);
          },
        });
        await conn.commit();
        return result;
      } catch (err) {
        await conn.rollback().catch(() => {});
        throw err;
      } finally {
        conn.release();
      }
    },
    async runSchema() {
      for (const stmt of SCHEMA_MYSQL) await pool.query(stmt);
    },
  };
}

const driver: Driver = resolveKind() === 'mysql' ? createMysqlDriver() : createPostgresDriver();
const isPg = driver.kind === 'postgres';

export const databaseEngine = isPg ? 'PostgreSQL' : 'MySQL/MariaDB';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Los documentos JSON se guardan como JSONB (PostgreSQL, ya como objeto) o como texto (MySQL) */
const parseDoc = <T>(value: unknown): T =>
  (typeof value === 'string' ? JSON.parse(value) : value) as T;

/**
 * Espera a que la base de datos acepte conexiones (en Docker puede tardar unos
 * segundos) y crea las tablas si no existen.
 */
export async function initDb(retries = 30, delayMs = 2000): Promise<void> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      await driver.query('SELECT 1');
      await driver.runSchema();
      console.log(`[DB] ${databaseEngine} conectado y esquema verificado.`);
      return;
    } catch (err) {
      lastError = err;
      console.warn(
        `[DB] Esperando a ${databaseEngine} (intento ${attempt}/${retries}): ${(err as Error).message}`,
      );
      await sleep(delayMs);
    }
  }
  throw new Error(`No se pudo conectar a ${databaseEngine}: ${(lastError as Error)?.message}`);
}

export async function dbHealth(): Promise<boolean> {
  try {
    await driver.query('SELECT 1');
    return true;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// Sentencias que cambian entre motores
// ---------------------------------------------------------------------------
type TableName = 'colaboradores' | 'contratos' | 'pagos' | 'necesidades' | 'galerias';

const upsertDocSql = (table: TableName) =>
  isPg
    ? `INSERT INTO ${table} (id, data) VALUES (?, ?::jsonb)
       ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = now()`
    : `INSERT INTO ${table} (id, data) VALUES (?, ?)
       ON DUPLICATE KEY UPDATE data = VALUES(data), updated_at = CURRENT_TIMESTAMP`;

const insertDocIfMissingSql = (table: TableName) =>
  isPg
    ? `INSERT INTO ${table} (id, data) VALUES (?, ?::jsonb) ON CONFLICT (id) DO NOTHING`
    : `INSERT IGNORE INTO ${table} (id, data) VALUES (?, ?)`;

// ---------------------------------------------------------------------------
// Colecciones de documentos (colaboradores, contratos, pagos)
// ---------------------------------------------------------------------------
export class DocCollection<T extends object> {
  items: T[] = [];
  private snapshot = new Map<string, string>();
  private queue: Promise<void> = Promise.resolve();

  constructor(
    private readonly table: TableName,
    private readonly idOf: (item: T) => string,
    /** true: el elemento más reciente va primero (contratos, pagos) */
    private readonly newestFirst: boolean,
    private readonly onChange?: () => void,
  ) {}

  private async readAll(): Promise<T[]> {
    const order = this.newestFirst ? 'DESC' : 'ASC';
    const rows = await driver.query(`SELECT data FROM ${this.table} ORDER BY seq ${order}`);
    return rows.map((r) => parseDoc<T>(r.data));
  }

  /** Carga desde la base de datos. Si está vacía, inserta los datos iniciales. */
  async load(seed: () => T[]): Promise<T[]> {
    let items = await this.readAll();

    if (items.length === 0) {
      const initial = seed();
      if (initial.length > 0) {
        // Se insertan al revés cuando lo más nuevo va primero, para conservar el orden original
        const toInsert = this.newestFirst ? [...initial].reverse() : initial;
        await driver.transaction(async (tx) => {
          for (const item of toInsert) {
            await tx.query(insertDocIfMissingSql(this.table), [this.idOf(item), JSON.stringify(item)]);
          }
        });
        console.log(`[DB] Tabla "${this.table}" vacía: sembrados ${initial.length} registros iniciales.`);
        items = await this.readAll();
      }
    }

    this.items = items;
    this.snapshot = new Map(items.map((it) => [this.idOf(it), JSON.stringify(it)]));
    return items;
  }

  /**
   * Guarda la lista completa: actualiza en memoria y escribe en la base de datos solo lo
   * que cambió (insertados, modificados y eliminados). Las escrituras se encolan
   * para respetar el orden aunque lleguen varias peticiones seguidas.
   */
  save(list: T[]): void {
    this.items = list;

    const next = new Map<string, string>();
    const upserts: Array<[string, string]> = [];
    for (const item of list) {
      const id = this.idOf(item);
      const json = JSON.stringify(item);
      next.set(id, json);
      if (this.snapshot.get(id) !== json) upserts.push([id, json]);
    }
    const deletes = [...this.snapshot.keys()].filter((id) => !next.has(id));

    this.snapshot = next;
    if (upserts.length === 0 && deletes.length === 0) return;

    this.queue = this.queue
      .then(async () => {
        try {
          await driver.transaction(async (tx) => {
            for (const [id, json] of upserts) await tx.query(upsertDocSql(this.table), [id, json]);
            for (const id of deletes) await tx.query(`DELETE FROM ${this.table} WHERE id = ?`, [id]);
          });
        } catch (err) {
          // Se olvida el snapshot de los registros fallidos para reintentar en el próximo guardado
          for (const [id] of upserts) this.snapshot.delete(id);
          console.error(`[DB] Error al guardar en "${this.table}":`, (err as Error).message);
        }
      })
      .catch((err) => console.error('[DB] Error en la cola de escritura:', err));

    this.onChange?.();
  }

  /** Espera a que terminen las escrituras pendientes (apagado ordenado / pruebas) */
  flush(): Promise<void> {
    return this.queue;
  }
}

// ---------------------------------------------------------------------------
// Chat
// ---------------------------------------------------------------------------
export interface ChatEstimateData {
  etaMinutes?: number;
  solution?: string;
  costApprox?: number;
}

export interface StoredChatMessage {
  id: string;
  chatId?: string;
  contractId?: string;
  collaboratorId?: string;
  clientId?: string;
  senderId: string;
  senderName: string;
  senderRole: string;
  text: string;
  timestamp: string;
  imageUrl?: string;
  clientAlias?: string;
  /** Tarjeta de estimado del técnico (tiempo de llegada, posible solución y costo aproximado) */
  estimate?: ChatEstimateData;
  isEncrypted: boolean;
  createdAt: number;
  /** Hora en que el SERVIDOR recibió el mensaje (no depende del reloj del celular) */
  receivedAt?: number;
}

export interface ChatSummaryRow {
  chatId: string;
  collaboratorId: string;
  lastMessage: string;
  lastMessageTime: string;
  lastSenderRole: string;
  lastSenderName: string;
  updatedAt: number;
  clientAlias?: string;
  lastReadByTechnicianAt: number;
}

const SUMMARY_SELECT = `
  SELECT c.chat_id, c.collaborator_id, c.last_message, c.last_message_time,
         c.last_sender_role, c.last_sender_name, c.updated_at,
         COALESCE(a.alias, c.client_alias) AS client_alias,
         c.last_read_by_technician_at
  FROM chats c
  LEFT JOIN alias_clientes a ON a.clave = c.chat_id`;

function toSummary(r: Row): ChatSummaryRow {
  return {
    chatId: r.chat_id,
    collaboratorId: r.collaborator_id,
    lastMessage: r.last_message,
    lastMessageTime: r.last_message_time,
    lastSenderRole: r.last_sender_role,
    lastSenderName: r.last_sender_name,
    updatedAt: Number(r.updated_at),
    clientAlias: r.client_alias || undefined,
    lastReadByTechnicianAt: Number(r.last_read_by_technician_at),
  };
}

export async function listChatMessages(chatId: string): Promise<StoredChatMessage[]> {
  const rows = await driver.query(
    `SELECT data FROM chat_mensajes WHERE chat_id = ? ORDER BY created_at ASC, id ASC LIMIT 1000`,
    [chatId],
  );
  return rows.map((r) => parseDoc<StoredChatMessage>(r.data));
}

const upsertChatSql = isPg
  ? `INSERT INTO chats (chat_id, collaborator_id, last_message, last_message_time,
                        last_sender_role, last_sender_name, updated_at, client_alias)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (chat_id) DO UPDATE SET
       collaborator_id   = COALESCE(NULLIF(EXCLUDED.collaborator_id, ''), chats.collaborator_id),
       last_message      = EXCLUDED.last_message,
       last_message_time = EXCLUDED.last_message_time,
       last_sender_role  = EXCLUDED.last_sender_role,
       last_sender_name  = EXCLUDED.last_sender_name,
       updated_at        = EXCLUDED.updated_at,
       client_alias      = COALESCE(EXCLUDED.client_alias, chats.client_alias)`
  : `INSERT INTO chats (chat_id, collaborator_id, last_message, last_message_time,
                        last_sender_role, last_sender_name, updated_at, client_alias)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE
       collaborator_id   = COALESCE(NULLIF(VALUES(collaborator_id), ''), collaborator_id),
       last_message      = VALUES(last_message),
       last_message_time = VALUES(last_message_time),
       last_sender_role  = VALUES(last_sender_role),
       last_sender_name  = VALUES(last_sender_name),
       updated_at        = VALUES(updated_at),
       client_alias      = COALESCE(VALUES(client_alias), client_alias)`;

const insertMessageSql = isPg
  ? `INSERT INTO chat_mensajes (id, chat_id, created_at, data) VALUES (?, ?, ?, ?::jsonb) ON CONFLICT (id) DO NOTHING`
  : `INSERT IGNORE INTO chat_mensajes (id, chat_id, created_at, data) VALUES (?, ?, ?, ?)`;

/** Guarda un mensaje (idempotente por id) y actualiza el resumen de la conversación. */
export async function addChatMessage(chatId: string, msg: StoredChatMessage): Promise<ChatSummaryRow> {
  return driver.transaction(async (tx) => {
    await tx.query(upsertChatSql, [
      chatId,
      msg.collaboratorId || '',
      msg.text,
      msg.timestamp,
      msg.senderRole,
      msg.senderName,
      Date.now(),
      msg.clientAlias || null,
    ]);
    await tx.query(insertMessageSql, [msg.id, chatId, msg.createdAt, JSON.stringify(msg)]);
    const rows = await tx.query(`${SUMMARY_SELECT} WHERE c.chat_id = ?`, [chatId]);
    return toSummary(rows[0]);
  });
}

export async function listChats(collaboratorId?: string): Promise<ChatSummaryRow[]> {
  if (collaboratorId) {
    const contains = isPg ? 'position(? in c.chat_id) > 0' : 'LOCATE(?, c.chat_id) > 0';
    const rows = await driver.query(
      `${SUMMARY_SELECT}
       WHERE c.last_message <> '' AND (c.collaborator_id = ? OR ${contains})
       ORDER BY c.updated_at DESC`,
      [collaboratorId, collaboratorId],
    );
    return rows.map(toSummary);
  }
  const rows = await driver.query(
    `${SUMMARY_SELECT} WHERE c.last_message <> '' ORDER BY c.updated_at DESC LIMIT 500`,
  );
  return rows.map(toSummary);
}

export async function markChatRead(chatId: string, readAt: number): Promise<void> {
  await driver.query(
    isPg
      ? `INSERT INTO chats (chat_id, last_message, last_read_by_technician_at) VALUES (?, '', ?)
         ON CONFLICT (chat_id) DO UPDATE SET
           last_read_by_technician_at = GREATEST(chats.last_read_by_technician_at, EXCLUDED.last_read_by_technician_at)`
      : `INSERT INTO chats (chat_id, last_message, last_read_by_technician_at) VALUES (?, '', ?)
         ON DUPLICATE KEY UPDATE
           last_read_by_technician_at = GREATEST(last_read_by_technician_at, VALUES(last_read_by_technician_at))`,
    [chatId, readAt],
  );
}

// ---------------------------------------------------------------------------
// Alias de clientes
// ---------------------------------------------------------------------------
export async function getAliases(): Promise<Record<string, string>> {
  const rows = await driver.query('SELECT clave, alias FROM alias_clientes');
  const map: Record<string, string> = {};
  for (const r of rows) map[r.clave] = r.alias;
  return map;
}

export async function setAlias(key: string, alias: string | null): Promise<void> {
  if (alias) {
    await driver.query(
      isPg
        ? `INSERT INTO alias_clientes (clave, alias) VALUES (?, ?)
           ON CONFLICT (clave) DO UPDATE SET alias = EXCLUDED.alias`
        : `INSERT INTO alias_clientes (clave, alias) VALUES (?, ?)
           ON DUPLICATE KEY UPDATE alias = VALUES(alias)`,
      [key, alias],
    );
  } else {
    await driver.query('DELETE FROM alias_clientes WHERE clave = ?', [key]);
  }
}

// ---------------------------------------------------------------------------
// Métricas de respuesta (se calculan con la hora del servidor)
// ---------------------------------------------------------------------------
export interface MetricMessageRow {
  chatId: string;
  collaboratorId: string;
  senderRole: string;
  at: number;
}

export async function listMessagesForMetrics(limit = 50000): Promise<MetricMessageRow[]> {
  const rows = await driver.query(
    `SELECT m.chat_id, c.collaborator_id, m.created_at, m.data
     FROM chat_mensajes m JOIN chats c ON c.chat_id = m.chat_id
     ORDER BY m.created_at DESC LIMIT ?`,
    [limit],
  );
  return rows.map((r) => {
    const d = parseDoc<StoredChatMessage>(r.data);
    return {
      chatId: r.chat_id,
      collaboratorId: r.collaborator_id || '',
      senderRole: d.senderRole,
      at: Number(d.receivedAt || r.created_at),
    };
  });
}

// ---------------------------------------------------------------------------
// Configuración de la plataforma (clave / valor)
// ---------------------------------------------------------------------------
export async function getConfigValue(key: string): Promise<string | null> {
  const rows = await driver.query('SELECT valor FROM configuracion WHERE clave = ?', [key]);
  return rows.length ? String(rows[0].valor) : null;
}

export async function setConfigValue(key: string, value: string): Promise<void> {
  await driver.query(
    isPg
      ? `INSERT INTO configuracion (clave, valor) VALUES (?, ?)
         ON CONFLICT (clave) DO UPDATE SET valor = EXCLUDED.valor`
      : `INSERT INTO configuracion (clave, valor) VALUES (?, ?)
         ON DUPLICATE KEY UPDATE valor = VALUES(valor)`,
    [key, value],
  );
}

// ---------------------------------------------------------------------------
// Credenciales de los técnicos (solo se guarda el hash de la contraseña)
// Viven en su propia tabla: así nunca viajan dentro del perfil público del técnico.
// ---------------------------------------------------------------------------
export async function listCredentialIds(): Promise<string[]> {
  const rows = await driver.query('SELECT colaborador_id FROM credenciales');
  return rows.map((r) => String(r.colaborador_id));
}

export async function getCredentialHash(collaboratorId: string): Promise<string | null> {
  const rows = await driver.query('SELECT hash FROM credenciales WHERE colaborador_id = ?', [collaboratorId]);
  return rows.length ? String(rows[0].hash) : null;
}

export async function setCredentialHash(collaboratorId: string, hash: string): Promise<void> {
  await driver.query(
    isPg
      ? `INSERT INTO credenciales (colaborador_id, hash) VALUES (?, ?)
         ON CONFLICT (colaborador_id) DO UPDATE SET hash = EXCLUDED.hash, updated_at = now()`
      : `INSERT INTO credenciales (colaborador_id, hash) VALUES (?, ?)
         ON DUPLICATE KEY UPDATE hash = VALUES(hash), updated_at = CURRENT_TIMESTAMP`,
    [collaboratorId, hash],
  );
}
