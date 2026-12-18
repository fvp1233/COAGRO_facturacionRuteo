import { File, Paths } from 'expo-file-system';

import { getJson, isNetworkError, putJson } from './api';
import { readConfig } from './localConfig';
import { PATHS } from '../config/api';

// Consultas del Supervisor. Trabaja en línea (sin SQLite ni /fr/sync); cada respuesta buena se guarda
// en una caché local para mostrarla si después no hay red.
// La caché es un JSON en el directorio de documentos (como coagro-config.json) y no AsyncStorage: este
// es un módulo nativo que los APK instalados no traen, y agregarlo cerraría la app tras una
// actualización por internet (ver services/modulosNativos.js).
// La caché es del usuario que la guardó: si entra otro supervisor en el equipo, no ve la del anterior.
const CACHE_FILE = 'coagro-supervisor-cache.json';
// Respuestas guardadas como máximo (las más recientes): una por fecha + filtros, alcance y rutas.
const MAX_ENTRADAS = 40;

const archivoCache = () => new File(Paths.document, CACHE_FILE);

async function emailActual() {
  return (await readConfig())?.user?.email ?? '';
}

async function leerCache() {
  try {
    const file = archivoCache();
    if (!file.exists) return null;
    const cache = JSON.parse(await file.text());
    return cache && typeof cache.entradas === 'object' ? cache : null;
  } catch {
    return null;
  }
}

// Nunca lanza: si no se puede guardar, la consulta sigue igual.
export async function guardarEnCache(clave, result) {
  try {
    const email = await emailActual();
    const cache = await leerCache();
    const entradas = cache?.email === email ? { ...cache.entradas } : {};
    entradas[clave] = { guardado: Date.now(), result };
    const recientes = Object.entries(entradas)
      .sort((a, b) => b[1].guardado - a[1].guardado)
      .slice(0, MAX_ENTRADAS);
    const file = archivoCache();
    if (!file.exists) file.create();
    file.write(JSON.stringify({ email, entradas: Object.fromEntries(recientes) }));
  } catch {
    // sin caché: no detiene la consulta
  }
}

// { guardado, result } o null. Nunca lanza.
export async function leerDeCache(clave) {
  try {
    const cache = await leerCache();
    if (!cache || cache.email !== (await emailActual())) return null;
    return cache.entradas[clave] ?? null;
  } catch {
    return null;
  }
}

// GET en línea. Sin red (ApiError 'RED') devuelve la última copia guardada de la misma consulta; si no
// la hay, lanza el error. Los demás errores (401 'AUTH', success false, HTTP) se lanzan siempre.
// Devuelve { result, sinConexion }.
export async function consultar(path, clave) {
  try {
    const json = await getJson(path);
    const result = json?.result ?? null;
    await guardarEnCache(clave, result);
    return { result, sinConexion: false };
  } catch (e) {
    if (!isNetworkError(e)) throw e;
    const copia = await leerDeCache(clave);
    if (!copia) throw e;
    return { result: copia.result, sinConexion: true };
  }
}

// "?fecha=...&vendedor=..." sin los parámetros vacíos.
export function query(params) {
  const partes = Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([k, v]) => `${k}=${encodeURIComponent(v)}`);
  return partes.length ? `?${partes.join('&')}` : '';
}

// { usuario, equipos, vendedores, rutas } que puede ver el supervisor.
export const getAlcance = () => consultar(PATHS.supervisorAlcance, 'alcance');

// Tablero del día. Sin fecha = hoy según el servidor.
export function getTablero({ fecha, equipoId, vendedor } = {}) {
  const q = query({ fecha, equipoId, vendedor });
  return consultar(`${PATHS.supervisorTablero}${q}`, `tablero${q}`);
}

// Visitas fuera de programación: { fecha, diaSemana, esHoy, generado, aviso, total, clientes }. Cada
// cliente: { VENDEDOR, NOMBRE_VENDEDOR, RUTA, DESCRIPCION_RUTA, CLIENTE, NOMBRE, PRIMERA_VISITA, VISITAS,
// DIAS } (DIAS: 1 = lunes ... 7 = domingo en que sí está programado; vacío = no está en la ruta).
export function getFueraProgramacion({ fecha, equipoId, vendedor } = {}) {
  const q = query({ fecha, equipoId, vendedor });
  return consultar(`${PATHS.supervisorFueraProgramacion}${q}`, `fuera${q}`);
}

// Pedidos (tipo 'F') o cotizaciones (tipo 'C') del día: { fecha, tipo, esHoy, generado, aviso, total, monto,
// pedidos }. Cada documento: { COD_CIA, TIP_DOC,
// NUM_PED, RUTA, DESCRIPCION_RUTA, VENDEDOR, NOMBRE_VENDEDOR, COD_CLT, NOM_CLT, FEC_PED, HOR_INI,
// HOR_FIN, MON_CIV, MON_SIV, MON_DSC, LINEAS, DOC_PRO, OBS_PED }. Mismos filtros que el tablero.
export function getPedidosDia({ fecha, equipoId, vendedor, tipo = 'F' } = {}) {
  const q = query({ fecha, equipoId, vendedor, tipo });
  return consultar(`${PATHS.supervisorPedidosDia}${q}`, `pedidos${q}`);
}

// Detalle de un pedido o cotización: { encabezado, lineas } (las líneas como en Aprobaciones > Cotización).
export function getPedidoDia(cia, pedido) {
  return consultar(PATHS.supervisorPedidoDia(cia, pedido), `pedido|${cia}|${pedido}`);
}

// Mapa de visitas: { fecha, esHoy, generado, umbralMetros, aviso, resumen, vendedores }. Sin fecha = hoy
// del servidor; sin vendedor = todo el equipo (solo para el resumen).
export function getMapa({ fecha, vendedor, ruta } = {}) {
  const q = query({ fecha, vendedor, ruta });
  return consultar(`${PATHS.supervisorMapa}${q}`, `mapa${q}`);
}

// Clientes sin visita en más de `dias` días, por páginas. Devuelve { result, items, total, totalPages,
// sinConexion }. La página 1 se guarda en la caché; sin red se devuelve esa copia.
export async function getClientesDesatendidos({ dias = 30, vendedor, ruta, page = 1, limit = 20 } = {}) {
  const filtros = query({ dias, vendedor, ruta });
  const clave = `desatendidos${filtros}`;
  try {
    const json = await getJson(`${PATHS.supervisorDesatendidos}${query({ dias, vendedor, ruta, page, limit })}`);
    const result = json?.result ?? {};
    const pagination = json?.pagination ?? result?.pagination ?? null;
    const datos = {
      result: { dias: result.dias, totalClientes: result.totalClientes, nuncaVisitados: result.nuncaVisitados },
      items: Array.isArray(result.clientes) ? result.clientes : [],
      total: pagination?.total ?? null,
      totalPages: Math.max(1, Number(pagination?.totalPages) || 1),
    };
    if (page === 1) await guardarEnCache(clave, datos);
    return { ...datos, sinConexion: false };
  } catch (e) {
    if (page !== 1 || !isNetworkError(e)) throw e;
    const copia = await leerDeCache(clave);
    if (!copia) throw e;
    return { ...copia.result, sinConexion: true };
  }
}

// Ventas del equipo: { periodo, desde, hasta, fuente, equipos, totales, promedioEquipo, vendedores }.
// periodo: hoy | semana | mes | anio | rango (rango exige desde y hasta 'YYYY-MM-DD').
export function getVentas({ periodo = 'mes', desde, hasta, equipoId, orden } = {}) {
  const rango = periodo === 'rango';
  const q = query({ periodo, desde: rango ? desde : null, hasta: rango ? hasta : null, equipoId, orden });
  return consultar(`${PATHS.supervisorVentas}${q}`, `ventas${q}`);
}

// Detalle de un vendedor en el mismo periodo: { vendedor, totales, cascada, vsEquipo, porArticulo,
// porCliente, bonificados }.
export function getVentasVendedor(vendedor, { periodo = 'mes', desde, hasta, orden, limit = 50 } = {}) {
  const rango = periodo === 'rango';
  const q = query({ periodo, desde: rango ? desde : null, hasta: rango ? hasta : null, orden, limit });
  return consultar(`${PATHS.supervisorVentasVendedor(vendedor)}${q}`, `ventas|${vendedor}${q}`);
}

// Metas del equipo en un mes: { periodo, equipo: { cumplimiento, cumplimientoProyectado, estado, sinMetas,
// serieDiaria }, ranking, articulosBrecha }. Solo consulta.
export function getMetas({ anio, mes } = {}) {
  const q = query({ anio, mes });
  return consultar(`${PATHS.supervisorMetas}${q}`, `metas${q}`);
}

// Metas de un vendedor en el mes: { vendedor, periodo, resumen, vsEquipo, serieDiaria, articulos }.
export function getMetasVendedor(vendedor, { anio, mes } = {}) {
  const q = query({ anio, mes });
  return consultar(`${PATHS.supervisorMetasVendedor(vendedor)}${q}`, `metas|${vendedor}${q}`);
}

// Handhelds: { generado, minutosAlDia, versionPublicada, resumen, dispositivos }.
export function getDispositivos({ vendedor } = {}) {
  const q = query({ vendedor });
  return consultar(`${PATHS.supervisorDispositivos}${q}`, `dispositivos${q}`);
}

// Última respuesta guardada de getDispositivos (para mostrarla mientras se consulta) o null.
export async function getDispositivosGuardados({ vendedor } = {}) {
  return (await leerDeCache(`dispositivos${query({ vendedor })}`))?.result ?? null;
}

// Desvincula el equipo de la handheld (PUT sin body). Requiere conexión: no se encola.
export function liberarHandheld(handheld) {
  return putJson(PATHS.supervisorLiberarHandheld(handheld));
}

// Detalle de una ruta: { ruta, resumen, clientes }.
export function getTableroRuta(ruta, fecha) {
  const q = query({ fecha });
  return consultar(`${PATHS.supervisorTableroRuta(ruta)}${q}`, `ruta|${ruta}${q}`);
}
