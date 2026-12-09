import { deleteJson, getJson, postJson, putJson } from './api';
import { consultar, query } from './supervisor';
import { PATHS } from '../config/api';

// Planificación de rutas del Supervisor (Fase 3). Las consultas usan la caché del supervisor (sin red
// se muestra la última copia); los cambios van siempre en línea (no se encolan) y devuelven el result
// del servidor. Los errores (401, success false con errors[0], sin red) se lanzan como ApiError.
// Los cambios a RUTA_CLIENTE los ve la handheld después de su siguiente carga de datos.

// { hoy, semanaDelMes, semanasHabilitadas, reasignacionHabilitada, dias: { 1: 'Lunes', ... }, rutas }.
// Cada ruta: { RUTA, DESCRIPCION, VENDEDOR, NOMBRE_VENDEDOR, HANDHELD, semanas (null = todas),
// clientesPorDia: { 1: n, ... }, totalClientes, reasignaciones: [{ ID, HANDHELD_DESTINO, FECHA_DESDE,
// FECHA_HASTA, MOTIVO, VIGENTE }] }.
export const getPlanificacion = () => consultar(PATHS.supervisorPlanificacion, 'planificacion');

// Detalle de una ruta: { RUTA, DESCRIPCION, VENDEDOR, HANDHELD, semanas, dia, nombreDia,
// dias: [{ dia, nombre, clientes }], clientes: [{ CLIENTE, ORDEN, NOMBRE, ALIAS, DIRECCION, TELEFONO,
// ULTIMA_VISITA, ULTIMA_COMPRA, LATITUD, LONGITUD, otrasRutas: [{ RUTA, DIA }] }] }.
// Sin dia = el día de hoy del servidor.
export function getPlanRuta(ruta, dia) {
  const q = query({ dia });
  return consultar(`${PATHS.supervisorPlanRuta(ruta)}${q}`, `plan|${ruta}${q}`);
}

const resultDe = (json) => json?.result ?? {};

// Nuevo orden de un día: clientes = TODOS los códigos del día en el orden nuevo.
export async function ordenarDia(ruta, dia, clientes) {
  return resultDe(await putJson(PATHS.supervisorPlanOrden(ruta, dia), { clientes }));
}

// Mueve un cliente a otro día y/o ruta, o a otra posición: { dia?, rutaDestino?, posicion? }.
export async function moverCliente(ruta, cliente, cambios) {
  const body = Object.fromEntries(Object.entries(cambios).filter(([, v]) => v != null && v !== ''));
  return resultDe(await putJson(PATHS.supervisorPlanCliente(ruta, cliente), body));
}

// Quita el cliente de la ruta: { quitado, otrasRutas, sinRuta } (sinRuta = ya no está en ninguna ruta).
export async function quitarCliente(ruta, cliente) {
  return resultDe(await deleteJson(PATHS.supervisorPlanCliente(ruta, cliente)));
}

// Asigna un cliente (sin ruta) a la ruta en un día: { CLIENTE, ORDEN, asociacionCreada, aviso }.
export async function asignarCliente(ruta, { cliente, dia, posicion }) {
  const body = { cliente, dia };
  if (posicion) body.posicion = posicion;
  return resultDe(await postJson(PATHS.supervisorPlanClientes(ruta), body));
}

// Semanas del mes en que se visita la ruta (1..4); [] = todas las semanas.
export async function guardarSemanas(ruta, semanas) {
  return resultDe(await putJson(PATHS.supervisorPlanSemanas(ruta), { semanas }));
}

// Clientes sin ruta, por páginas: { items, total, totalPages }. Siempre en línea.
// alcance: 'equipo' | 'todos'; diasNuevos: solo clientes ingresados en los últimos N días.
export async function getClientesSinRuta({ alcance = 'equipo', diasNuevos, buscar, page = 1, limit = 20 } = {}) {
  const json = await getJson(
    `${PATHS.supervisorClientesSinRuta}${query({ alcance, diasNuevos, buscar: buscar?.trim(), page, limit })}`
  );
  const items = Array.isArray(json?.result) ? json.result : [];
  const p = json?.pagination ?? {};
  return { items, total: p.total ?? null, totalPages: Math.max(1, Number(p.totalPages) || 1) };
}

// Reasignaciones (estado: 'vigentes' | 'todas'). Cada una trae ESTADO: VIGENTE | PROGRAMADA |
// TERMINADA | ANULADA. Siempre en línea.
export async function getReasignaciones({ estado = 'vigentes' } = {}) {
  const json = await getJson(`${PATHS.supervisorReasignaciones}${query({ estado })}`);
  return Array.isArray(json?.result) ? json.result : [];
}

// { ruta, handheldDestino, fechaDesde, fechaHasta ('YYYY-MM-DD'), motivo? } -> { ID, ..., aviso }.
export async function crearReasignacion(datos) {
  return resultDe(await postJson(PATHS.supervisorReasignaciones, datos));
}

export async function anularReasignacion(id) {
  return resultDe(await putJson(PATHS.supervisorAnularReasignacion(id)));
}
