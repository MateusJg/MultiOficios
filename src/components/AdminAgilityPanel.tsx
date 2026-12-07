import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Zap, MessageSquare, CheckCircle2, EyeOff, Eye, Link2, Copy, Check, FlaskConical, RefreshCw } from 'lucide-react';
import { api, AdminMetrics } from '../services/api';
import { formatResponseTime } from '../utils/chatHelpers';
import { Collaborator } from '../types';

interface AdminAgilityPanelProps {
  collaborators: Collaborator[];
}

/**
 * Panel de agilidad: tiempo de primera respuesta, técnicos de demostración
 * e invitación de técnicos (enlace y código QR).
 */
export const AdminAgilityPanel: React.FC<AdminAgilityPanelProps> = ({ collaborators }) => {
  const [metrics, setMetrics] = useState<AdminMetrics | null>(null);
  const [config, setConfig] = useState<{ hideDemo: boolean; demoCount: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copied, setCopied] = useState<boolean>(false);

  const adminToken = sessionStorage.getItem('multioficios_admin_token') || undefined;
  const inviteUrl = `${window.location.origin}/#tecnicos`;

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const [m, c] = await Promise.all([api.getAdminMetrics(adminToken), api.getConfig()]);
      setMetrics(m);
      setConfig(c);
    } catch (err) {
      setError((err as Error).message || 'No se pudieron cargar las métricas');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  useEffect(() => {
    QRCode.toDataURL(inviteUrl, { width: 160, margin: 1, color: { dark: '#1c1917', light: '#ffffff' } })
      .then(setQrDataUrl)
      .catch(() => setQrDataUrl(''));
  }, [inviteUrl]);

  const toggleDemo = async () => {
    if (!config) return;
    try {
      const next = await api.setHideDemo(!config.hideDemo, adminToken);
      setConfig(next);
    } catch (err) {
      setError((err as Error).message || 'No se pudo cambiar la configuración');
    }
  };

  const copyInvite = async () => {
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // el navegador no permite copiar: se deja el enlace visible para copiarlo a mano
    }
  };

  const nameOf = (id: string) => collaborators.find((c) => c.id === id)?.name || id;
  const rows = metrics
    ? Object.entries(metrics.porColaborador).sort((a, b) => b[1].total - a[1].total).slice(0, 8)
    : [];
  const g = metrics?.global;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-extrabold text-stone-900 flex items-center gap-2">
          <Zap className="w-4 h-4 text-amber-600" />
          <span>Agilidad de la atención</span>
        </h3>
        <button
          type="button"
          onClick={() => void load()}
          className="inline-flex items-center gap-1 text-[11px] font-bold text-stone-600 hover:text-stone-900 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Actualizar</span>
        </button>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 font-medium">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200">
          <div className="flex items-center justify-between text-amber-800">
            <span className="text-xs font-bold">Primera respuesta (mediana)</span>
            <Zap className="w-4 h-4" />
          </div>
          <div className="text-2xl font-black text-stone-900 mt-2">
            {g && g.answered > 0 ? formatResponseTime(g.medianFirstResponseMin) : 'Sin datos'}
          </div>
          <div className="text-[11px] text-stone-600 mt-1">Desde la consulta del cliente hasta la respuesta del técnico</div>
        </div>
        <div className="p-4 rounded-2xl bg-sky-50 border border-sky-200">
          <div className="flex items-center justify-between text-sky-800">
            <span className="text-xs font-bold">Consultas respondidas</span>
            <MessageSquare className="w-4 h-4" />
          </div>
          <div className="text-2xl font-black text-stone-900 mt-2">
            {g && g.total > 0 ? `${g.answeredRate}%` : 'Sin datos'}
          </div>
          <div className="text-[11px] text-stone-600 mt-1">
            {g ? `${g.answered} de ${g.total} conversaciones` : 'Cargando...'}
          </div>
        </div>
        <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200">
          <div className="flex items-center justify-between text-emerald-800">
            <span className="text-xs font-bold">Contratos finalizados</span>
            <CheckCircle2 className="w-4 h-4" />
          </div>
          <div className="text-2xl font-black text-stone-900 mt-2">
            {metrics ? `${metrics.contratos.finalizados} / ${metrics.contratos.total}` : '...'}
          </div>
          <div className="text-[11px] text-stone-600 mt-1">Obras cerradas con acta firmada</div>
        </div>
      </div>

      {rows.length > 0 && (
        <div className="rounded-2xl border border-stone-200 overflow-hidden">
          <table className="w-full text-xs">
            <thead className="bg-stone-50 text-stone-500">
              <tr>
                <th className="text-left px-3 py-2 font-bold">Técnico</th>
                <th className="text-right px-3 py-2 font-bold">Consultas</th>
                <th className="text-right px-3 py-2 font-bold">Respondidas</th>
                <th className="text-right px-3 py-2 font-bold">Primera respuesta</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(([id, s]) => (
                <tr key={id} className="border-t border-stone-100">
                  <td className="px-3 py-2 font-semibold text-stone-800">{nameOf(id)}</td>
                  <td className="px-3 py-2 text-right text-stone-600">{s.total}</td>
                  <td className="px-3 py-2 text-right text-stone-600">{s.answered}</td>
                  <td className="px-3 py-2 text-right font-bold text-stone-900">
                    {s.answered > 0 ? formatResponseTime(s.medianFirstResponseMin) : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        {/* Técnicos de demostración */}
        <div className="p-4 rounded-2xl bg-stone-50 border border-stone-200 space-y-2.5">
          <div className="flex items-center gap-2 text-sm font-extrabold text-stone-900">
            <FlaskConical className="w-4 h-4 text-amber-600" />
            <span>Técnicos de demostración</span>
          </div>
          <p className="text-xs text-stone-600 leading-relaxed">
            {metrics
              ? `Hay ${metrics.colaboradores.demostracion} técnicos de ejemplo y ${metrics.colaboradores.reales} reales. Los de ejemplo se muestran con la etiqueta DEMOSTRACIÓN.`
              : 'Cargando...'}{' '}
            Cuando ya tengas técnicos reales, ocúltalos para que los clientes solo vean personas verdaderas.
          </p>
          <button
            type="button"
            onClick={toggleDemo}
            disabled={!config}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-stone-900 hover:bg-stone-800 text-amber-400 text-xs font-extrabold transition cursor-pointer active:scale-95 disabled:opacity-50"
          >
            {config?.hideDemo ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
            <span>{config?.hideDemo ? 'Mostrar técnicos de demostración' : 'Ocultar técnicos de demostración'}</span>
          </button>
          {config?.hideDemo && (
            <div className="text-[11px] text-emerald-700 font-bold">Hoy los clientes no ven los técnicos de demostración.</div>
          )}
        </div>

        {/* Invitar técnicos */}
        <div className="p-4 rounded-2xl bg-stone-50 border border-stone-200 space-y-2.5">
          <div className="flex items-center gap-2 text-sm font-extrabold text-stone-900">
            <Link2 className="w-4 h-4 text-amber-600" />
            <span>Invitar técnicos</span>
          </div>
          <p className="text-xs text-stone-600 leading-relaxed">
            Comparte este enlace o código QR: abre directamente el formulario de vinculación. Cada solicitud queda
            pendiente hasta que la apruebes en la pestaña de colaboradores.
          </p>
          <div className="flex items-center gap-3">
            {qrDataUrl && (
              <img src={qrDataUrl} alt="Código QR de invitación para técnicos" className="w-24 h-24 rounded-lg border border-stone-200 bg-white" />
            )}
            <div className="min-w-0 flex-1 space-y-2">
              <div className="text-[11px] font-mono text-stone-700 bg-white border border-stone-200 rounded-lg px-2 py-1.5 break-all">
                {inviteUrl}
              </div>
              <button
                type="button"
                onClick={copyInvite}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-extrabold transition cursor-pointer active:scale-95"
              >
                {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'Copiado' : 'Copiar enlace'}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
