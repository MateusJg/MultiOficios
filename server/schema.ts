/**
 * Esquema de la base de datos de MultiOficios (idempotente: CREATE ... IF NOT EXISTS).
 * Se aplica automáticamente al iniciar el backend.
 *
 * Hay dos versiones equivalentes:
 *  - PostgreSQL (Docker / VPS)
 *  - MySQL / MariaDB (hosting web de Hostinger, que no ofrece PostgreSQL)
 *
 * Diseño: colaboradores, contratos y pagos se guardan como documentos JSON con su
 * identificador y orden de inserción (permite evolucionar los campos sin migraciones);
 * el chat usa tablas relacionales porque se consulta por conversación y por fecha.
 */

export const SCHEMA_POSTGRES: string[] = [
  `CREATE TABLE IF NOT EXISTS necesidades (id TEXT PRIMARY KEY, seq BIGSERIAL, data JSONB NOT NULL, updated_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
  `CREATE TABLE IF NOT EXISTS galerias (id TEXT PRIMARY KEY, seq BIGSERIAL, data JSONB NOT NULL, updated_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
  `CREATE TABLE IF NOT EXISTS colaboradores (
     id          TEXT PRIMARY KEY,
     seq         BIGSERIAL,
     data        JSONB       NOT NULL,
     updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
   )`,
  `CREATE TABLE IF NOT EXISTS contratos (
     id          TEXT PRIMARY KEY,
     seq         BIGSERIAL,
     data        JSONB       NOT NULL,
     updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
   )`,
  `CREATE TABLE IF NOT EXISTS pagos (
     id          TEXT PRIMARY KEY,
     seq         BIGSERIAL,
     data        JSONB       NOT NULL,
     updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
   )`,
  `CREATE TABLE IF NOT EXISTS chats (
     chat_id                    TEXT PRIMARY KEY,
     collaborator_id            TEXT NOT NULL DEFAULT '',
     last_message               TEXT NOT NULL DEFAULT '',
     last_message_time          TEXT NOT NULL DEFAULT '',
     last_sender_role           TEXT NOT NULL DEFAULT '',
     last_sender_name           TEXT NOT NULL DEFAULT '',
     updated_at                 BIGINT NOT NULL DEFAULT 0,
     client_alias               TEXT,
     last_read_by_technician_at BIGINT NOT NULL DEFAULT 0
   )`,
  `CREATE INDEX IF NOT EXISTS idx_chats_colaborador ON chats (collaborator_id, updated_at DESC)`,
  `CREATE TABLE IF NOT EXISTS chat_mensajes (
     id          TEXT PRIMARY KEY,
     chat_id     TEXT   NOT NULL REFERENCES chats (chat_id) ON DELETE CASCADE,
     created_at  BIGINT NOT NULL,
     data        JSONB  NOT NULL
   )`,
  `CREATE INDEX IF NOT EXISTS idx_chat_mensajes_chat ON chat_mensajes (chat_id, created_at)`,
  `CREATE TABLE IF NOT EXISTS alias_clientes (
     clave  TEXT PRIMARY KEY,
     alias  TEXT NOT NULL
   )`,
  `CREATE TABLE IF NOT EXISTS configuracion (
     clave  TEXT PRIMARY KEY,
     valor  TEXT NOT NULL
   )`,
  `CREATE TABLE IF NOT EXISTS credenciales (
     colaborador_id  TEXT PRIMARY KEY,
     hash            TEXT NOT NULL,
     updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
   )`,
];

const MYSQL_OPTS = 'ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci';

export const SCHEMA_MYSQL: string[] = [
  `CREATE TABLE IF NOT EXISTS necesidades (id VARCHAR(190) PRIMARY KEY, seq BIGINT NOT NULL AUTO_INCREMENT UNIQUE, data LONGTEXT NOT NULL, updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP) ${MYSQL_OPTS}`,
  `CREATE TABLE IF NOT EXISTS galerias (id VARCHAR(190) PRIMARY KEY, seq BIGINT NOT NULL AUTO_INCREMENT UNIQUE, data LONGTEXT NOT NULL, updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP) ${MYSQL_OPTS}`,
  `CREATE TABLE IF NOT EXISTS colaboradores (
     id          VARCHAR(190) NOT NULL PRIMARY KEY,
     seq         BIGINT NOT NULL AUTO_INCREMENT,
     data        LONGTEXT NOT NULL,
     updated_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
     UNIQUE KEY uq_colaboradores_seq (seq)
   ) ${MYSQL_OPTS}`,
  `CREATE TABLE IF NOT EXISTS contratos (
     id          VARCHAR(190) NOT NULL PRIMARY KEY,
     seq         BIGINT NOT NULL AUTO_INCREMENT,
     data        LONGTEXT NOT NULL,
     updated_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
     UNIQUE KEY uq_contratos_seq (seq)
   ) ${MYSQL_OPTS}`,
  `CREATE TABLE IF NOT EXISTS pagos (
     id          VARCHAR(190) NOT NULL PRIMARY KEY,
     seq         BIGINT NOT NULL AUTO_INCREMENT,
     data        LONGTEXT NOT NULL,
     updated_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
     UNIQUE KEY uq_pagos_seq (seq)
   ) ${MYSQL_OPTS}`,
  `CREATE TABLE IF NOT EXISTS chats (
     chat_id                    VARCHAR(190) NOT NULL PRIMARY KEY,
     collaborator_id            VARCHAR(190) NOT NULL DEFAULT '',
     last_message               TEXT NOT NULL,
     last_message_time          VARCHAR(40) NOT NULL DEFAULT '',
     last_sender_role           VARCHAR(40) NOT NULL DEFAULT '',
     last_sender_name           VARCHAR(190) NOT NULL DEFAULT '',
     updated_at                 BIGINT NOT NULL DEFAULT 0,
     client_alias               VARCHAR(190) NULL,
     last_read_by_technician_at BIGINT NOT NULL DEFAULT 0,
     KEY idx_chats_colaborador (collaborator_id, updated_at)
   ) ${MYSQL_OPTS}`,
  `CREATE TABLE IF NOT EXISTS chat_mensajes (
     id          VARCHAR(190) NOT NULL PRIMARY KEY,
     chat_id     VARCHAR(190) NOT NULL,
     created_at  BIGINT NOT NULL,
     data        LONGTEXT NOT NULL,
     KEY idx_chat_mensajes_chat (chat_id, created_at),
     CONSTRAINT fk_chat_mensajes_chat FOREIGN KEY (chat_id) REFERENCES chats (chat_id) ON DELETE CASCADE
   ) ${MYSQL_OPTS}`,
  `CREATE TABLE IF NOT EXISTS alias_clientes (
     clave  VARCHAR(190) NOT NULL PRIMARY KEY,
     alias  VARCHAR(190) NOT NULL
   ) ${MYSQL_OPTS}`,
  `CREATE TABLE IF NOT EXISTS configuracion (
     clave  VARCHAR(190) NOT NULL PRIMARY KEY,
     valor  TEXT NOT NULL
   ) ${MYSQL_OPTS}`,
  `CREATE TABLE IF NOT EXISTS credenciales (
     colaborador_id  VARCHAR(190) NOT NULL PRIMARY KEY,
     hash            TEXT NOT NULL,
     updated_at      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
   ) ${MYSQL_OPTS}`,
];
