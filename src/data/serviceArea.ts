/**
 * Zona de cobertura de MultiOficios.
 *
 * La cobertura autorizada se define exclusivamente por cuatro límites geográficos.
 * Para cambiar la cobertura basta con editar este archivo: lo usan el mapa, la selección
 * de ubicación, el registro de técnicos y el servidor.
 */
export const SERVICE_AREA = {
  name: 'Bogotá D.C.',
  /** Referencia informativa del centro de cobertura */
  centerLabel: 'Av. Boyacá con Calle 26',
  center: { lat: 4.662, lng: -74.108 },
  radiusKm: 35, // Radio de búsqueda de referencia; no define el perímetro autorizado.
  bounds: { south: 4.480000, north: 4.950000, west: -74.300000, east: -74.000000 },
} as const;

export const SERVICE_AREA_MIDPOINT = {
  lat: (SERVICE_AREA.bounds.south + SERVICE_AREA.bounds.north) / 2,
  lng: (SERVICE_AREA.bounds.west + SERVICE_AREA.bounds.east) / 2,
};

const EARTH_RADIUS_KM = 6371;

/** Distancia en km entre dos puntos (fórmula de Haversine) */
export function distanceKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(a));
}


export function isInsideServiceArea(lat: number, lng: number): boolean {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  const { south, north, west, east } = SERVICE_AREA.bounds;
  return lat >= south && lat <= north && lng >= west && lng <= east;
}

export const OUT_OF_AREA_MESSAGE = `La ubicación está fuera de la cobertura rectangular de MultiOficios: latitud ${SERVICE_AREA.bounds.south} a ${SERVICE_AREA.bounds.north}, longitud ${SERVICE_AREA.bounds.west} a ${SERVICE_AREA.bounds.east}.`;
