import React, { useState } from 'react';
import { 
  X, 
  FolderGit2, 
  Server, 
  Database, 
  FileCode, 
  Terminal, 
  Globe, 
  CheckCircle2, 
  Copy, 
  Download,
  Layers,
  Cloud
} from 'lucide-react';

interface DockerArchitectureModalProps {
  onClose: () => void;
}

export const DockerArchitectureModal: React.FC<DockerArchitectureModalProps> = ({ onClose }) => {
  const [activeTab, setActiveTab] = useState<'estructura' | 'docker' | 'backend' | 'migraciones' | 'hostinger'>('estructura');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const copyToClipboard = (text: string, key: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const dockerComposeSnippet = `# =============================================================================
# MultiOficios - Docker Compose para PRODUCCIÓN (VPS de Hostinger)
#
#   cp .env.example .env      # y completa los valores
#   docker compose -f docker-compose.prod.yml up -d --build
#
# Solo Caddy publica puertos (80 y 443). Caddy obtiene y renueva el certificado
# HTTPS automáticamente. La base de datos y el backend NO son accesibles desde
# Internet: solo se comunican por la red interna de Docker.
# =============================================================================
services:
  caddy:
    image: caddy:2-alpine
    container_name: multioficios_caddy
    restart: always
    ports:
      - "80:80"
      - "443:443"
    environment:
      # tu-dominio.com  -> HTTPS automático
      # :80             -> solo HTTP (pruebas por IP, sin dominio)
      - DOMAIN=\${DOMAIN:?Define DOMAIN en el archivo .env}
    volumes:
      - ./Caddyfile:/etc/caddy/Caddyfile:ro
      - caddy_data:/data
      - caddy_config:/config
    depends_on:
      - frontend
    networks:
      - multioficios_network

  frontend:
    build:
      context: .
      dockerfile: Dockerfile
    container_name: multioficios_frontend
    restart: always
    depends_on:
      backend:
        condition: service_healthy
    networks:
      - multioficios_network

  backend:
    build:
      context: .
      dockerfile: Dockerfile.backend
    container_name: multioficios_backend
    restart: always
    depends_on:
      db:
        condition: service_healthy
    environment:
      - NODE_ENV=production
      - PORT=5000
      - DATABASE_URL=postgres://\${POSTGRES_USER:-multioficios}:\${POSTGRES_PASSWORD:?Define POSTGRES_PASSWORD en .env}@db:5432/\${POSTGRES_DB:-multioficios}
      - ADMIN_MASTER_PASSWORD=\${ADMIN_MASTER_PASSWORD:?Define ADMIN_MASTER_PASSWORD en .env}
      - ESCROW_SIGNING_SECRET=\${ESCROW_SIGNING_SECRET:?Define ESCROW_SIGNING_SECRET en .env}
      - CORS_ORIGINS=\${PUBLIC_URL:?Define PUBLIC_URL en .env (ej. https://tu-dominio.com)}
      - TRUST_PROXY=2   # Caddy + Nginx delante del backend
    networks:
      - multioficios_network

  db:
    image: postgres:16-alpine
    container_name: multioficios_db
    restart: always
    environment:
      POSTGRES_USER: \${POSTGRES_USER:-multioficios}
      POSTGRES_PASSWORD: \${POSTGRES_PASSWORD:?Define POSTGRES_PASSWORD en .env}
      POSTGRES_DB: \${POSTGRES_DB:-multioficios}
    volumes:
      - pgdata:/var/lib/postgresql/data
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U \${POSTGRES_USER:-multioficios} -d \${POSTGRES_DB:-multioficios}"]
      interval: 5s
      timeout: 5s
      retries: 10
    networks:
      - multioficios_network

networks:
  multioficios_network:
    driver: bridge

volumes:
  pgdata:
  caddy_data:
  caddy_config:`;

  const expressAppSnippet = `// server/db.ts - Capa de datos PostgreSQL (extracto)
import pg from 'pg';
export const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });

// Espera a que PostgreSQL esté listo y crea las tablas (server/schema.ts)
export async function initDb(retries = 30, delayMs = 2000) { /* ... */ }

// Colección en memoria con escritura transaccional solo de lo que cambió
export class DocCollection<T extends object> {
  save(list: T[]): void { /* UPSERT de registros modificados dentro de BEGIN/COMMIT */ }
}

// server.ts - API REST (extracto)
app.get('/api/health', async (_req, res) => {
  const database = await dbHealth();
  res.status(database ? 200 : 503).json({ status: database ? 'healthy' : 'degraded' });
});

// Colaboradores con geolocalización (Haversine en TypeScript)
app.get('/api/colaboradores', (req, res) => { /* filtra por radio y categoría */ });

// Contrato por obra con pago en custodia (Escrow, pasarela simulada)
app.post('/api/obras/contratar', (req, res) => { /* valida pago, crea contrato y lo guarda */ });

// Acta de entrega y liberación de fondos al técnico
app.post('/api/obras/:id/liberar-fondos', (req, res) => { /* solo cliente titular o admin */ });

// Chat privado + tiempo real (Server-Sent Events)
app.get('/api/events', sseHandler);
app.post('/api/chat/:chatId/mensajes', async (req, res) => { /* guarda en PostgreSQL y avisa */ });`;

  const migrationsSnippet = `# =======================================================
# MultiOficios: Base de datos PostgreSQL (contenedor "db")
# =======================================================
# Los datos viven en el volumen Docker "pgdata": sobreviven a reinicios y a
# "docker compose down" (NO usar "down -v", que borra el volumen).

# Esquema: server/schema.ts (se aplica solo al iniciar el backend)
# Tablas: colaboradores, contratos, pagos, chats, chat_mensajes, alias_clientes

# Consola SQL dentro del contenedor
docker compose -f docker-compose.prod.yml exec db psql -U multioficios -d multioficios
#   \\dt                                   -> lista las tablas
#   SELECT id, data->>'name' FROM colaboradores;

# Respaldo manual (genera backups/multioficios_FECHA.sql.gz)
COMPOSE_FILE=docker-compose.prod.yml ./scripts/backup.sh

# Respaldo automático diario a las 3:00 a.m. (crontab -e)
0 3 * * * cd /opt/multioficios && COMPOSE_FILE=docker-compose.prod.yml ./scripts/backup.sh

# Restaurar un respaldo
COMPOSE_FILE=docker-compose.prod.yml ./scripts/restore.sh backups/multioficios_20261027_030000.sql.gz`;

  const hostingerSnippet = `# =======================================================
# Guía para desplegar MultiOficios en un VPS de Hostinger
# (plantilla Ubuntu 24.04 con Docker)
# =======================================================

# Paso 1: Conectarse por SSH al VPS
ssh root@IP-DE-TU-VPS

# Paso 2: Abrir solo los puertos necesarios
ufw allow OpenSSH && ufw allow 80 && ufw allow 443 && ufw enable

# Paso 3: En tu proveedor de dominio, crea un registro DNS tipo A
#         tu-dominio.com -> IP-DE-TU-VPS

# Paso 4: Subir el proyecto (git clone o scp) y entrar a la carpeta
cd /opt/multioficios && chmod +x scripts/*.sh

# Paso 5: Crear el .env con contraseñas aleatorias (anota la del administrador)
./scripts/init-env.sh tu-dominio.com

# Paso 6: Construir, levantar y verificar (Caddy genera el HTTPS solo)
./scripts/deploy.sh

# Paso 7: Comprobar
curl https://tu-dominio.com/api/health      # "database": "PostgreSQL: conectado"

# Actualizar tras cambios en el código
git pull && ./scripts/deploy.sh

# Sin dominio (solo pruebas por IP, sin HTTPS)
./scripts/init-env.sh :80`;

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-stone-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6 animate-in fade-in duration-200">
      <div 
        className="relative w-full max-w-5xl bg-white rounded-3xl shadow-2xl border border-stone-200 overflow-hidden my-6 flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="bg-stone-900 text-white p-5 sm:p-6 flex items-center justify-between border-b border-stone-800">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-blue-600 flex items-center justify-center text-white shadow-md shadow-blue-600/30">
              <FolderGit2 className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-lg sm:text-xl font-black text-white">
                  Arquitectura Docker • Microservicios & Hostinger
                </h3>
                <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-blue-500/20 text-blue-300 border border-blue-500/30">
                  DOCKER READY
                </span>
              </div>
              <p className="text-xs text-stone-400">
                Arquitectura de 3 servicios: <code className="text-amber-400">frontend</code> (Nginx), <code className="text-blue-400">backend</code> (Node.js + Express TS) y <code className="text-emerald-400">db</code> (PostgreSQL)
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tab switcher */}
        <div className="flex border-b border-stone-200 px-6 bg-stone-50 overflow-x-auto">
          <button
            onClick={() => setActiveTab('estructura')}
            className={`py-3.5 px-4 text-xs font-bold border-b-2 cursor-pointer transition whitespace-nowrap ${
              activeTab === 'estructura'
                ? 'border-blue-600 text-blue-600 bg-white'
                : 'border-transparent text-stone-600 hover:text-stone-900'
            }`}
          >
            Arquitectura de 3 Servicios
          </button>
          <button
            onClick={() => setActiveTab('docker')}
            className={`py-3.5 px-4 text-xs font-bold border-b-2 cursor-pointer transition whitespace-nowrap ${
              activeTab === 'docker'
                ? 'border-blue-600 text-blue-600 bg-white'
                : 'border-transparent text-stone-600 hover:text-stone-900'
            }`}
          >
            docker-compose.prod.yml
          </button>
          <button
            onClick={() => setActiveTab('backend')}
            className={`py-3.5 px-4 text-xs font-bold border-b-2 cursor-pointer transition whitespace-nowrap ${
              activeTab === 'backend'
                ? 'border-blue-600 text-blue-600 bg-white'
                : 'border-transparent text-stone-600 hover:text-stone-900'
            }`}
          >
            Backend Node.js Express (Opción A)
          </button>
          <button
            onClick={() => setActiveTab('migraciones')}
            className={`py-3.5 px-4 text-xs font-bold border-b-2 cursor-pointer transition whitespace-nowrap ${
              activeTab === 'migraciones'
                ? 'border-blue-600 text-blue-600 bg-white'
                : 'border-transparent text-stone-600 hover:text-stone-900'
            }`}
          >
            Base de Datos PostgreSQL
          </button>
          <button
            onClick={() => setActiveTab('hostinger')}
            className={`py-3.5 px-4 text-xs font-bold border-b-2 cursor-pointer transition whitespace-nowrap ${
              activeTab === 'hostinger'
                ? 'border-blue-600 text-blue-600 bg-white'
                : 'border-transparent text-stone-600 hover:text-stone-900'
            }`}
          >
            Despliegue en Hostinger VPS
          </button>
        </div>

        {/* Tab Content */}
        <div className="p-6 overflow-y-auto flex-1 space-y-5 bg-stone-50/50">
          {activeTab === 'estructura' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {/* 1. Frontend */}
                <div className="p-5 rounded-2xl bg-white border border-stone-200 shadow-xs space-y-3">
                  <div className="flex items-center gap-2.5 text-amber-600">
                    <Globe className="w-5 h-5" />
                    <h4 className="font-extrabold text-stone-900 text-sm">frontend</h4>
                  </div>
                  <p className="text-xs text-stone-600 leading-relaxed">
                    Interfaz de usuario responsive construida con React 19, Tailwind CSS y Vite PWA.
                  </p>
                  <ul className="text-xs text-stone-700 space-y-1 font-mono bg-stone-50 p-3 rounded-xl border border-stone-200">
                    <li>├── index.html</li>
                    <li>├── src/</li>
                    <li>├── public/</li>
                    <li>├── package.json</li>
                    <li>└── Dockerfile (Nginx)</li>
                  </ul>
                </div>

                {/* 2. Backend */}
                <div className="p-5 rounded-2xl bg-white border border-stone-200 shadow-xs space-y-3">
                  <div className="flex items-center gap-2.5 text-blue-600">
                    <Server className="w-5 h-5" />
                    <h4 className="font-extrabold text-stone-900 text-sm">backend</h4>
                  </div>
                  <p className="text-xs text-stone-600 leading-relaxed">
                    Node.js + Express (TypeScript): API REST, geocálculos Haversine, custodia Escrow (pasarela simulada), chat y eventos en tiempo real.
                  </p>
                  <ul className="text-xs text-stone-700 space-y-1 font-mono bg-stone-50 p-3 rounded-xl border border-stone-200">
                    <li>├── server.ts</li>
                    <li>├── server/db.ts</li>
                    <li>├── server/events.ts</li>
                    <li>├── server/schema.ts</li>
                    <li>└── Dockerfile.backend (Node 20)</li>
                  </ul>
                </div>

                {/* 3. Datos */}
                <div className="p-5 rounded-2xl bg-white border border-stone-200 shadow-xs space-y-3">
                  <div className="flex items-center gap-2.5 text-emerald-600">
                    <Database className="w-5 h-5" />
                    <h4 className="font-extrabold text-stone-900 text-sm">db (PostgreSQL)</h4>
                  </div>
                  <p className="text-xs text-stone-600 leading-relaxed">
                    Base de datos PostgreSQL en su propio contenedor, con volumen persistente, esquema automático y scripts de respaldo.
                  </p>
                  <ul className="text-xs text-stone-700 space-y-1 font-mono bg-stone-50 p-3 rounded-xl border border-stone-200">
                    <li>├── volumen pgdata</li>
                    <li>├── server/schema.ts</li>
                    <li>├── scripts/backup.sh</li>
                    <li>└── scripts/restore.sh</li>
                  </ul>
                </div>
              </div>

              {/* Architecture benefits */}
              <div className="p-4 rounded-2xl bg-white border border-stone-200 flex items-center justify-between text-xs">
                <div className="flex items-center gap-2 text-stone-800">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  <span>Tres contenedores con responsabilidades separadas; solo Caddy expone puertos y gestiona el HTTPS.</span>
                </div>
                <span className="font-bold text-blue-600">Hostinger & VPS Ready</span>
              </div>
            </div>
          )}

          {activeTab === 'docker' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-stone-700">docker-compose.prod.yml (Producción: Caddy + Frontend + Backend + PostgreSQL)</span>
                <button
                  onClick={() => copyToClipboard(dockerComposeSnippet, 'docker')}
                  className="flex items-center gap-1.5 text-xs font-bold text-blue-600 hover:text-blue-700 bg-white px-3 py-1.5 rounded-xl border border-stone-200 cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>{copiedKey === 'docker' ? '¡Copiado!' : 'Copiar Archivo'}</span>
                </button>
              </div>

              <pre className="p-4 bg-stone-950 text-stone-200 rounded-2xl text-xs font-mono overflow-x-auto leading-relaxed border border-stone-800">
                {dockerComposeSnippet}
              </pre>
            </div>
          )}

          {activeTab === 'backend' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-stone-700">server.ts y server/db.ts (Node.js + Express + PostgreSQL)</span>
                <button
                  onClick={() => copyToClipboard(expressAppSnippet, 'express')}
                  className="flex items-center gap-1.5 text-xs font-bold text-blue-600 hover:text-blue-700 bg-white px-3 py-1.5 rounded-xl border border-stone-200 cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>{copiedKey === 'express' ? '¡Copiado!' : 'Copiar Código'}</span>
                </button>
              </div>

              <pre className="p-4 bg-stone-950 text-stone-200 rounded-2xl text-xs font-mono overflow-x-auto leading-relaxed border border-stone-800">
                {expressAppSnippet}
              </pre>
            </div>
          )}

          {activeTab === 'migraciones' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-stone-700">Base de datos PostgreSQL: esquema, respaldos y restauración</span>
                <button
                  onClick={() => copyToClipboard(migrationsSnippet, 'migraciones')}
                  className="flex items-center gap-1.5 text-xs font-bold text-blue-600 hover:text-blue-700 bg-white px-3 py-1.5 rounded-xl border border-stone-200 cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>{copiedKey === 'migraciones' ? '¡Copiado!' : 'Copiar Comandos'}</span>
                </button>
              </div>

              <pre className="p-4 bg-stone-950 text-emerald-300 rounded-2xl text-xs font-mono overflow-x-auto leading-relaxed border border-stone-800">
                {migrationsSnippet}
              </pre>
            </div>
          )}

          {activeTab === 'hostinger' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-stone-700">Instrucciones de Despliegue en Hostinger VPS</span>
                <button
                  onClick={() => copyToClipboard(hostingerSnippet, 'hostinger')}
                  className="flex items-center gap-1.5 text-xs font-bold text-blue-600 hover:text-blue-700 bg-white px-3 py-1.5 rounded-xl border border-stone-200 cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>{copiedKey === 'hostinger' ? '¡Copiado!' : 'Copiar Guía'}</span>
                </button>
              </div>

              <pre className="p-4 bg-stone-950 text-amber-200 rounded-2xl text-xs font-mono overflow-x-auto leading-relaxed border border-stone-800">
                {hostingerSnippet}
              </pre>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
