import { File, Paths } from 'expo-file-system';

import { getArchivo, getJson, isNetworkError, putJson } from './api';
import { abrirPdf } from './fichaArticulo';
import { guardarEnCache, leerDeCache, query } from './supervisor';
import { PATHS, TIMEOUT_ENVIO_MS } from '../config/api';

// Bandeja de aprobaciones del Supervisor (en línea): recibos, notas de crédito y descuentos sobre el
// tope por aprobar y cotizaciones (solo consulta). (Las solicitudes de promocionales ya no las aprueba
// el supervisor: el backend quitó ese tipo.) La primera página de cada lista y el conteo se guardan en la caché del
// supervisor (services/supervisor) para abrir rápido o sin red; aprobar SIEMPRE requiere conexión
// (no se encola).

export const LIMITE_PAGINA = 20;
export const DIAS_CONTEO = 30;

// tipo (parámetro ?tipo= del backend) -> arreglo de result con la lista y si se puede aprobar.
export const TIPOS = {
  recibo: { campo: 'recibos', titulo: 'Recibos', aprobable: true },
  notaCredito: { campo: 'notasCredito', titulo: 'Notas de crédito', aprobable: true },
  cotizacion: { campo: 'cotizaciones', titulo: 'Cotizaciones', aprobable: false },
  // Pedidos / cotizaciones con descuento sobre el tope: se aprueban o rechazan desde el detalle.
  descuento: { campo: 'descuentos', titulo: 'Descuentos', aprobable: true, rechazable: true, enLista: false },
};

// Segmentos que el servidor puede apagar (result.<tipo>Habilitado = false).
export const OPCIONALES = { descuento: 'descuentoHabilitado' };

// Llave única de un documento de la lista.
export function claveItem(tipo, d) {
  if (tipo === 'recibo') return String(d.CONSEC_DEP);
  if (tipo === 'notaCredito') return `${d.COD_CIA}|${d.COD_ZON}|${d.NUM_DEV}`;
  if (tipo === 'descuento') return String(d.ID);
  return `${d.COD_CIA}|${d.NUM_PED}`;
}

function pathDocumento(tipo, d) {
  if (tipo === 'recibo') return PATHS.supervisorRecibo(d.CONSEC_DEP);
  if (tipo === 'notaCredito') return PATHS.supervisorNotaCredito(d.COD_CIA, d.COD_ZON, d.NUM_DEV);
  if (tipo === 'descuento') return PATHS.supervisorDescuento(d.ID);
  return PATHS.supervisorCotizacion(d.COD_CIA, d.NUM_PED);
}

const claveConteo = (vendedor) => `aprob|conteo${query({ vendedor })}`;
const claveLista = (tipo, vendedor) => `aprob|${tipo}${query({ vendedor })}`;

// <campo>Habilitado del servidor: true / false; null si no lo manda (backend anterior).
function leerHabilitado(result, campo) {
  const v = result?.[campo] ?? result?.conteo?.[campo];
  return v == null ? null : v === true || v === 1 || v === 'S' || v === 'true';
}

// { conteo: { recibo, notaCredito, cotizacion, descuento }, habilitados: { descuento } (true / false /
// null), sinConexion }. Sin red devuelve el último guardado.
export async function getConteoAprobaciones({ vendedor } = {}) {
  try {
    const json = await getJson(`${PATHS.supervisorAprobaciones}${query({ dias: DIAS_CONTEO, vendedor })}`);
    const conteo = json?.result?.conteo ?? {};
    const habilitados = {};
    for (const [tipo, campo] of Object.entries(OPCIONALES)) habilitados[tipo] = leerHabilitado(json?.result, campo);
    await guardarEnCache(claveConteo(vendedor), { conteo, habilitados });
    return { conteo, habilitados, sinConexion: false };
  } catch (e) {
    if (!isNetworkError(e)) throw e;
    const copia = await leerDeCache(claveConteo(vendedor));
    if (!copia) throw e;
    const r = copia.result ?? {};
    // Copias viejas guardaban solo el conteo.
    if (!r.conteo) return { conteo: r, habilitados: {}, sinConexion: true };
    return { conteo: r.conteo, habilitados: { descuento: r.habilitados?.descuento ?? null }, sinConexion: true };
  }
}

// Una página de la lista: { items, totalPages }. La página 1 queda guardada en la caché.
export async function getListaAprobaciones(tipo, { page = 1, vendedor } = {}) {
  const json = await getJson(
    `${PATHS.supervisorAprobaciones}${query({ tipo, page, limit: LIMITE_PAGINA, vendedor })}`
  );
  const result = json?.result;
  const items = Array.isArray(result?.[TIPOS[tipo].campo])
    ? result[TIPOS[tipo].campo]
    : Array.isArray(result)
      ? result
      : [];
  const pagination = json?.pagination ?? result?.pagination ?? null;
  const totalPages = Math.max(1, Number(pagination?.totalPages) || 1);
  if (page === 1) await guardarEnCache(claveLista(tipo, vendedor), { items, totalPages });
  return { items, totalPages };
}

// Última primera página guardada ({ items, totalPages }) o null.
export async function getListaGuardada(tipo, { vendedor } = {}) {
  return (await leerDeCache(claveLista(tipo, vendedor)))?.result ?? null;
}

// Reemplaza la copia guardada (p. ej. tras aprobar, sin el documento aprobado).
export function guardarLista(tipo, { vendedor, items, totalPages }) {
  return guardarEnCache(claveLista(tipo, vendedor), { items, totalPages });
}

// Detalle: { encabezado, lineas, resumen }. Si el servidor manda el encabezado suelto (con lineas
// dentro), se acomoda a la misma forma. resumen: el de los descuentos (excesoMonto, margenEstimado,
// margenAlTope); si no viene aparte, se lee del encabezado.
export async function getDetalleAprobacion(tipo, d) {
  const json = await getJson(pathDocumento(tipo, d));
  const r = json?.result ?? {};
  const { lineas, encabezado, resumen, ...resto } = r;
  const enc = encabezado ?? resto;
  return { encabezado: enc, lineas: Array.isArray(lineas) ? lineas : [], resumen: resumen ?? enc };
}

// PUT .../aprobar { aprobado: 'S' }. Es idempotente en el servidor: reintentar no hace daño.
// Devuelve { yaResuelto }: true si otro ya lo había resuelto (se trata como éxito).
export async function aprobarDocumento(tipo, d) {
  const json = await putJson(`${pathDocumento(tipo, d)}/aprobar`, { aprobado: 'S' });
  return { yaResuelto: Boolean(json?.result?.yaResuelto ?? json?.yaResuelto) };
}

// PUT .../rechazar (solo los tipos rechazables). Devuelve { yaResuelto } como aprobarDocumento.
export async function rechazarDocumento(tipo, d) {
  const json = await putJson(`${pathDocumento(tipo, d)}/rechazar`, { rechazado: 'S' });
  return { yaResuelto: Boolean(json?.result?.yaResuelto ?? json?.yaResuelto) };
}

const EXT_POR_TIPO = {
  'application/pdf': 'pdf',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

const nombreArchivo = (v) => String(v ?? '').replace(/[^A-Za-z0-9_-]/g, '_') || 'documento';

// Baja un archivo del servidor (con el token; si vence se renueva igual que las demás consultas) y lo
// abre: un PDF con el visor del sistema (services/fichaArticulo.abrirPdf); una imagen devuelve su uri
// para mostrarla en la pantalla. El tipo sale del Content-Type de la respuesta.
// Devuelve { tipo: 'pdf' } o { tipo: 'imagen', uri }.
async function abrirArchivo(path, nombre, titulo) {
  let respuesta;
  try {
    respuesta = await getArchivo(path, { conTipo: true, timeout: TIMEOUT_ENVIO_MS });
  } catch (e) {
    if (isNetworkError(e)) throw new Error('Requiere conexión para ver este archivo.');
    throw e;
  }
  const ext = EXT_POR_TIPO[respuesta.tipo] ?? (respuesta.tipo.startsWith('image/') ? 'jpg' : 'pdf');
  // Nombre con la hora: el visor de imágenes no reutiliza una copia anterior del mismo archivo.
  const archivo = new File(Paths.cache, `${nombreArchivo(nombre)}_${Date.now()}.${ext}`);
  archivo.create();
  archivo.write(respuesta.bytes);
  if (ext === 'pdf') {
    await abrirPdf(archivo, titulo);
    return { tipo: 'pdf' };
  }
  return { tipo: 'imagen', uri: archivo.uri };
}

export const abrirReciboPdf = (d) =>
  abrirArchivo(`${PATHS.supervisorRecibo(d.CONSEC_DEP)}/pdf`, `Recibo_${d.NUM_DEP ?? d.CONSEC_DEP}`, `Recibo ${d.NUM_DEP ?? ''}`);

export const abrirReciboComprobante = (d) =>
  abrirArchivo(
    `${PATHS.supervisorRecibo(d.CONSEC_DEP)}/comprobante`,
    `Comprobante_${d.NUM_DEP ?? d.CONSEC_DEP}`,
    `Comprobante ${d.NUM_DEP ?? ''}`
  );

export const abrirCotizacionPdf = (d) =>
  abrirArchivo(`${PATHS.supervisorCotizacion(d.COD_CIA, d.NUM_PED)}/pdf`, `Cotizacion_${d.NUM_PED}`, `Cotización ${d.NUM_PED}`);
