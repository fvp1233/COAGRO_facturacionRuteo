import { getJson } from './api';
import { query } from './supervisor';
import { PATHS } from '../config/api';

// Alertas del Supervisor (GET /fr/supervisor/alertas), siempre en línea: no se guardan en la caché del
// supervisor. El servidor las calcula y las guarda 2 minutos; refrescar = true (pull-to-refresh) le
// pide recalcularlas.
// Devuelve result: { generado, desdeCache, parametros, fuentesConError, conteo, alertas }.
// Los errores (401, success false con errors[0], sin red) se lanzan como ApiError (services/api).

// Cada cuánto se vuelve a consultar mientras el inicio del supervisor está abierto.
export const INTERVALO_ALERTAS_MS = 5 * 60 * 1000;

export const PRIORIDADES = ['ALTA', 'MEDIA', 'BAJA'];

export const TIPOS_ALERTA = {
  SIN_SINCRONIZAR: { label: 'Sin sincronizar', icono: 'cloud-off-outline' },
  MARGEN_BAJO: { label: 'Margen bajo', icono: 'trending-down' },
  FUERA_UBICACION: { label: 'Fuera de ubicación', icono: 'map-marker-outline' },
  CLIENTE_DESATENDIDO: { label: 'Cliente desatendido', icono: 'account-clock-outline' },
  VERSION_DESACTUALIZADA: { label: 'Versión desactualizada', icono: 'download' },
  DESCUENTO_SOBRE_TOPE: { label: 'Descuento sobre tope', icono: 'percent-outline' },
  META_EN_RIESGO: { label: 'Meta en riesgo', icono: 'bullseye-arrow' },
};

export async function getAlertas({ refrescar = false, prioridad, tipo, vendedor } = {}) {
  const json = await getJson(
    `${PATHS.supervisorAlertas}${query({ prioridad, tipo, vendedor, refrescar: refrescar ? 1 : undefined })}`
  );
  const r = json?.result ?? {};
  return {
    ...r,
    alertas: Array.isArray(r.alertas) ? r.alertas : [],
    fuentesConError: Array.isArray(r.fuentesConError) ? r.fuentesConError : [],
    conteo: r.conteo ?? {},
    parametros: r.parametros ?? {},
  };
}
