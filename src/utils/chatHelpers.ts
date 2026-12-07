/** Utilidades del chat: formato de tiempos y estimación de llegada */

/** Texto corto para el tiempo de respuesta ("~4 min", "~1,5 h") */
export function formatResponseTime(minutes: number): string {
  if (!Number.isFinite(minutes) || minutes < 0) return '';
  if (minutes < 1) return 'menos de 1 min';
  if (minutes < 60) return `~${Math.round(minutes)} min`;
  if (minutes < 1440) {
    const hours = Math.round((minutes / 60) * 10) / 10;
    return `~${String(hours).replace('.', ',')} h`;
  }
  return 'más de 1 día';
}

/**
 * Tiempo de llegada orientativo según la distancia (tráfico urbano de Bogotá:
 * ~3 min por km más unos minutos de salida). Es solo una referencia; el técnico confirma.
 */
export function estimateArrivalRange(distanceKm: number): { min: number; max: number } | null {
  if (!Number.isFinite(distanceKm) || distanceKm <= 0) return null;
  const base = Math.max(10, Math.round(distanceKm * 3 + 5));
  return { min: base, max: Math.round(base * 1.5) };
}

export const formatCop = (value: number): string =>
  `$${Math.round(value).toLocaleString('es-CO')}`;

/** Consultas que el cliente envía con un solo toque */
export const CLIENT_QUICK_QUESTIONS: string[] = [
  '¿Cuánto tarda en llegar?',
  '¿Cuál sería la posible solución?',
  '¿Cuál es el costo aproximado?',
  '¿Está disponible hoy?',
];

/** Plantillas del técnico: "__" marca lo que debe completar antes de enviar */
export const TECH_QUICK_TEMPLATES: string[] = [
  'Llego en __ minutos.',
  'Posible solución: __',
  'Costo aproximado: $__ (puede variar al revisar en sitio).',
  'Voy en camino, te aviso al llegar.',
];
