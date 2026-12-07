/**
 * MultiOficios Frontend REST Client
 * Interacts directly with the verified server-side microservices in server.ts
 */

import { Collaborator, WorkContract, ServiceStatus } from '../types';

export interface AdminMetrics {
  global: { medianFirstResponseMin: number; answered: number; total: number; answeredRate: number };
  porColaborador: Record<string, { medianFirstResponseMin: number; answered: number; total: number }>;
  contratos: { total: number; finalizados: number };
  colaboradores: { total: number; demostracion: number; reales: number };
}

export interface PaymentInitiationPayload {
  method: 'pse' | 'nequi' | 'daviplata' | 'tarjeta_credito' | 'tarjeta' | 'billetera';
  bankEntity: string;
  amount: number;
  collaboratorId: string;
  serviceType?: string;
  unitsCount?: number;
  baseAmount?: number;
  collaboratorDailyRate?: number;
  collaboratorHourlyRate?: number;
  workDescription: string;
}

export interface PaymentReceipt {
  ok: boolean;
  transactionId: string;
  authorizationCode: string;
  fiduciaryStamp: string;
  paymentMethod: string;
  bankEntity: string;
  amount: number;
  status: string;
  fiduciaryEntity: string;
  timestamp: string;
  guarantee: string;
}

export interface EscrowReleaseResponse {
  ok: boolean;
  mensaje: string;
  contract: WorkContract;
  dispersalReceipt?: {
    stampId: string;
    amount: number;
    dispersedAt: string;
  };
}

export interface AdminLoginResponse {
  ok: boolean;
  token?: string;
  role?: string;
  mensaje?: string;
  error?: string;
}

// ---------------------------------------------------------------------------
// Sesión del técnico (se guarda solo mientras la pestaña esté abierta)
// ---------------------------------------------------------------------------
const TECH_TOKEN_KEY = 'multioficios_tech_token';

export const techSession = {
  get(): string | null {
    try {
      return sessionStorage.getItem(TECH_TOKEN_KEY);
    } catch {
      return null;
    }
  },
  set(token: string) {
    try {
      sessionStorage.setItem(TECH_TOKEN_KEY, token);
    } catch {
      // almacenamiento no disponible
    }
  },
  clear() {
    try {
      sessionStorage.removeItem(TECH_TOKEN_KEY);
    } catch {
      // almacenamiento no disponible
    }
  },
};

const CLIENT_ACCESS_KEY = 'multioficios_contract_access';
function clientTokens(): Record<string,string> {
  try { return JSON.parse(localStorage.getItem(CLIENT_ACCESS_KEY) || '{}'); } catch { return {}; }
}
function clientAuthHeader(id: string): Record<string,string> {
  const token = clientTokens()[id];
  return token ? { 'X-Client-Contract-Token': token } : {};
}

/** Cabecera con la sesión del técnico, si la hay */
function techAuthHeaders(): Record<string, string> {
  const token = techSession.get();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

/** Si el servidor dice que la sesión de técnico venció, se limpia y se avisa a la aplicación */
async function notifyIfTechSessionExpired(res: Response): Promise<void> {
  if (res.status !== 401) return;
  try {
    const data = await res.clone().json();
    if (data?.code === 'tecnico_no_autenticado') {
      techSession.clear();
      window.dispatchEvent(new Event('multioficios_tech_auth_expired'));
    }
  } catch {
    // ignore
  }
}

async function parseErrorMessage(res: Response, fallback: string): Promise<string> {
  try {
    const data: unknown = await res.json();
    if (data && typeof data === 'object' && 'error' in data) {
      const errVal = (data as { error?: unknown }).error;
      if (typeof errVal === 'string' && errVal.length > 0) {
        return errVal;
      }
    }
  } catch {
    // ignore
  }
  return fallback;
}

export const api = {
  // 1. Diagnostics
  async getHealth() {
    const res = await fetch('/api/health');
    return res.json();
  },

  // 2. Colaboradores
  async getCollaborators(params?: {
    lat?: number;
    lng?: number;
    radiusKm?: number;
    category?: string;
    query?: string;
  }): Promise<{ total: number; radio_km: number; colaboradores: Collaborator[] }> {
    const query = new URLSearchParams();
    if (params?.lat !== undefined) query.set('lat', String(params.lat));
    if (params?.lng !== undefined) query.set('lng', String(params.lng));
    if (params?.radiusKm !== undefined) query.set('radius_km', String(params.radiusKm));
    if (params?.category) query.set('category', params.category);
    if (params?.query) query.set('q', params.query);

    const res = await fetch(`/api/colaboradores?${query.toString()}`);
    if (!res.ok) throw new Error('Error al obtener colaboradores del servidor');
    return res.json();
  },

  async getCollaborator(id: string): Promise<Collaborator> {
    const res = await fetch(`/api/colaboradores/${encodeURIComponent(id)}`);
    if (!res.ok) throw new Error('Colaborador no encontrado');
    return res.json();
  },

  async updateAvailability(id: string, availability: string) {
    const res = await fetch(`/api/colaboradores/${encodeURIComponent(id)}/disponibilidad`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', ...techAuthHeaders() },
      body: JSON.stringify({ availability }),
    });
    if (!res.ok) {
      await notifyIfTechSessionExpired(res);
      throw new Error(await parseErrorMessage(res, 'Error al actualizar disponibilidad'));
    }
    return res.json();
  },

  async syncCollaborator(colab: Collaborator, adminToken?: string): Promise<{ ok: boolean; colaborador: Collaborator }> {
    const headers: Record<string, string> = { 'Content-Type': 'application/json', ...techAuthHeaders(), ...clientAuthHeader(id) };
    if (adminToken) headers['Authorization'] = `Bearer ${adminToken}`;

    const res = await fetch('/api/colaboradores', {
      method: 'POST',
      headers,
      body: JSON.stringify(colab),
    });
    if (!res.ok) {
      await notifyIfTechSessionExpired(res);
      const errMsg = await parseErrorMessage(res, 'Error al sincronizar técnico en el servidor');
      throw new Error(errMsg);
    }
    return res.json();
  },

  async approveCollaborator(
    id: string,
    payload: { approvalStatus: string; isVerified: boolean },
    adminToken?: string,
  ) {
    const headers: Record<string, string> = { 'Content-Type': 'application/json', ...clientAuthHeader(id) };
    if (adminToken) headers['Authorization'] = `Bearer ${adminToken}`;

    const res = await fetch(`/api/colaboradores/${encodeURIComponent(id)}/aprobacion`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const errMsg = await parseErrorMessage(res, 'Error al actualizar aprobación');
      throw new Error(errMsg);
    }
    return res.json();
  },

  // 3. Contratos & Fideicomiso Escrow
  async getContracts(params?: { collaboratorId?: string; clientId?: string }): Promise<WorkContract[]> {
    const query = new URLSearchParams();
    if (params?.collaboratorId) query.set('colaborador_id', params.collaboratorId);
    if (params?.clientId) query.set('cliente_id', params.clientId);

    const tokens = Object.values(clientTokens());
    if (!tokens.length) {
      const res = await fetch(`/api/obras?${query.toString()}`, { headers: techAuthHeaders() });
      if (!res.ok) throw new Error('Error al consultar contratos del servidor');
      return res.json();
    }
    const responses = await Promise.all(tokens.map(token => fetch(`/api/obras?${query.toString()}`, {
      headers: { 'X-Client-Contract-Token': token },
    })));
    const contracts = (await Promise.all(responses.map(async r => r.ok ? r.json() as Promise<WorkContract[]> : []))).flat();
    return [...new Map(contracts.map(c => [c.id, c])).values()];
  },

  async createContract(data: Partial<WorkContract>): Promise<{
    mensaje: string;
    contract: WorkContract;
    escrowCertificate?: any;
  }> {
    const res = await fetch('/api/obras/contratar', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });

    if (!res.ok) {
      const errMsg = await parseErrorMessage(res, 'Error al generar contrato con custodia');
      throw new Error(errMsg);
    }
    const result = await res.json();
    if (result.clientAccessToken && result.contract?.id) {
      try { localStorage.setItem(CLIENT_ACCESS_KEY, JSON.stringify({ ...clientTokens(), [result.contract.id]: result.clientAccessToken })); } catch {}
    }
    return result;
  },

  async updateContractStatus(
    id: string,
    payload: { status: ServiceStatus; note?: string; photoUrl?: string; actorId?: string },
    adminToken?: string,
  ): Promise<{ mensaje: string; contract: WorkContract }> {
    const headers: Record<string, string> = { 'Content-Type': 'application/json', ...techAuthHeaders(), ...clientAuthHeader(id) };
    if (adminToken) headers['Authorization'] = `Bearer ${adminToken}`;
    const res = await fetch(`/api/obras/${encodeURIComponent(id)}/actualizar-estado`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      await notifyIfTechSessionExpired(res);
      const errMsg = await parseErrorMessage(res, 'Error al actualizar estado del contrato');
      throw new Error(errMsg);
    }
    return res.json();
  },

  async releaseEscrow(
    id: string,
    clientId?: string,
    adminToken?: string,
  ): Promise<EscrowReleaseResponse> {
    const headers: Record<string, string> = { 'Content-Type': 'application/json', ...clientAuthHeader(id) };
    if (adminToken) headers['Authorization'] = `Bearer ${adminToken}`;

    const res = await fetch(`/api/obras/${encodeURIComponent(id)}/liberar-fondos`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ clientId }),
    });

    if (!res.ok) {
      const errMsg = await parseErrorMessage(res, 'Error al liberar fondos en custodia');
      throw new Error(errMsg);
    }
    return res.json();
  },

  // 4. Pasarela de Pagos (Payment Gateway Simulation)
  async initiatePayment(payload: PaymentInitiationPayload): Promise<PaymentReceipt> {
    const res = await fetch('/api/pagos/iniciar', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      const errMsg = await parseErrorMessage(res, 'Fallo en la pasarela de pagos');
      throw new Error(errMsg);
    }
    return res.json();
  },

  async reversePayment(transactionId: string, reason?: string): Promise<{ ok: boolean; refundAmount?: number }> {
    const res = await fetch('/api/pagos/reversar', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ transactionId, reason }),
    });

    if (!res.ok) {
      const errMsg = await parseErrorMessage(res, 'Fallo al reversar el pago');
      throw new Error(errMsg);
    }
    return res.json();
  },

  // 5. Autenticación Administrativa
  async adminLogin(password: string): Promise<AdminLoginResponse> {
    const res = await fetch('/api/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password }),
    });

    return res.json();
  },

  async adminVerify(token: string): Promise<{ valid: boolean; role?: string }> {
    const res = await fetch('/api/admin/verify', {
      headers: { Authorization: `Bearer ${token}` },
    });
    return res.json();
  },

  async getEscrowLedger(adminToken: string) {
    const res = await fetch('/api/admin/escrow-ledger', {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    if (!res.ok) throw new Error('No autorizado para ver el libro fiduciario');
    return res.json();
  },

  // 6. Chat REST
  async getChatMessages(chatId: string) {
    const res = await fetch(`/api/chat/${encodeURIComponent(chatId)}/mensajes`, { headers: techAuthHeaders() });
    if (!res.ok) return [];
    return res.json();
  },

  async sendChatMessage(chatId: string, message: object) {
    const res = await fetch(`/api/chat/${encodeURIComponent(chatId)}/mensajes`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...techAuthHeaders() },
      body: JSON.stringify(message),
    });
    if (!res.ok) {
      await notifyIfTechSessionExpired(res);
      const err = new Error(await parseErrorMessage(res, 'Error al enviar mensaje')) as Error & { status?: number };
      err.status = res.status;
      throw err;
    }
    return res.json();
  },

  async getChats(collaboratorId?: string) {
    const query = collaboratorId ? `?colaborador_id=${encodeURIComponent(collaboratorId)}` : '';
    const res = await fetch(`/api/chats${query}`, { headers: techAuthHeaders() });
    if (!res.ok) {
      await notifyIfTechSessionExpired(res);
      throw new Error('Error al consultar conversaciones');
    }
    return res.json();
  },

  async markChatRead(chatId: string, readAt: number) {
    const res = await fetch(`/api/chats/${encodeURIComponent(chatId)}/leido`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...techAuthHeaders() },
      body: JSON.stringify({ readAt }),
    });
    if (!res.ok) throw new Error('Error al marcar la conversación como leída');
    return res.json();
  },

  async getAliases(): Promise<Record<string, string>> {
    const res = await fetch('/api/alias', { headers: techAuthHeaders() });
    if (!res.ok) throw new Error('Error al consultar alias');
    return res.json();
  },

  async setAlias(key: string, alias: string) {
    const res = await fetch('/api/alias', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...techAuthHeaders() },
      body: JSON.stringify({ key, alias }),
    });
    if (!res.ok) throw new Error('Error al guardar el alias');
    return res.json();
  },

  /** Registro de un técnico nuevo: la contraseña es obligatoria */
  async registerCollaborator(
    colab: Collaborator,
    password: string,
  ): Promise<{ ok: boolean; colaborador: Collaborator }> {
    const res = await fetch('/api/colaboradores', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...colab, password }),
    });
    if (!res.ok) throw new Error(await parseErrorMessage(res, 'No se pudo completar el registro'));
    return res.json();
  },

  /** Acceso del técnico con su contraseña; guarda la sesión mientras la pestaña esté abierta */
  async technicianLogin(id: string, password: string): Promise<{ token: string; colaborador: { id: string; name: string } }> {
    const res = await fetch(`/api/colaboradores/${encodeURIComponent(id)}/acceso`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password }),
    });
    if (!res.ok) throw new Error(await parseErrorMessage(res, 'No se pudo iniciar sesión'));
    const data = await res.json();
    techSession.set(data.token);
    return data;
  },

  async technicianDemoLogin(id: string, verification: string): Promise<void> {
    const res = await fetch(`/api/colaboradores/${encodeURIComponent(id)}/acceso-demo`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ verification }),
    });
    if (!res.ok) throw new Error(await parseErrorMessage(res, 'No se pudo validar el perfil de demostración'));
    const data = await res.json();
    techSession.set(data.token);
  },

  /** El administrador restablece la contraseña de un técnico; si no envía una, se genera */
  async adminResetPassword(id: string, adminToken?: string, password?: string): Promise<{ ok: boolean; password?: string }> {
    const res = await fetch(`/api/admin/colaboradores/${encodeURIComponent(id)}/password`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(adminToken ? { Authorization: `Bearer ${adminToken}` } : {}),
      },
      body: JSON.stringify(password ? { password } : {}),
    });
    if (!res.ok) throw new Error(await parseErrorMessage(res, 'No se pudo restablecer la contraseña'));
    return res.json();
  },

  async getConfig(): Promise<{ hideDemo: boolean; demoCount: number }> {
    const res = await fetch('/api/config');
    if (!res.ok) throw new Error('Error al consultar la configuración');
    return res.json();
  },

  async setHideDemo(hideDemo: boolean, adminToken?: string): Promise<{ hideDemo: boolean; demoCount: number }> {
    const res = await fetch('/api/admin/config', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(adminToken ? { Authorization: `Bearer ${adminToken}` } : {}),
      },
      body: JSON.stringify({ hideDemo }),
    });
    if (!res.ok) throw new Error(await parseErrorMessage(res, 'No se pudo guardar la configuración'));
    return res.json();
  },

  async getAdminMetrics(adminToken?: string): Promise<AdminMetrics> {
    const res = await fetch('/api/admin/metricas', {
      headers: adminToken ? { Authorization: `Bearer ${adminToken}` } : {},
    });
    if (!res.ok) throw new Error(await parseErrorMessage(res, 'No se pudieron consultar las métricas'));
    return res.json();
  },

  async addReview(
    collaboratorId: string,
    review: { rating: number; comment: string; clientId?: string; clientName?: string; serviceTitle?: string },
  ) {
    const res = await fetch(`/api/colaboradores/${encodeURIComponent(collaboratorId)}/resenas`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(review),
    });
    if (!res.ok) throw new Error(await parseErrorMessage(res, 'Error al publicar la reseña'));
    return res.json();
  },
};
