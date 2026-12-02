import { getDatabase } from '../db/database';
import { hoyISO, VIGENCIA } from './descuentos';

// Condiciones comerciales por cliente de la web (FR_CONDICION_CLIENTE): descuento máximo (%) o precio
// especial para un artículo, una línea o los artículos cuya descripción contiene un texto. Se descargan
// en Datos > Cargar datos. Misma regla que la web (utils/precioFr.js del backend).

// FR_CONDICION_CLIENTE.ALCANCE: 'A' código de artículo, 'L' línea (ARTICULO.CLASIFICACION3),
// 'T' texto contenido en la descripción (DES_ART).
export const ALCANCE_CONDICION = { articulo: 'A', linea: 'L', texto: 'T' };

const norm = (v) => String(v ?? '').trim().toUpperCase();
const numOrNull = (v) => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
// % con 4 decimales (igual que el tope de la línea): un precio especial convertido a % da decimales largos.
const r4 = (n) => Math.round((Number(n) || 0) * 10000) / 10000;

// Fila de la tabla -> objeto de la app.
export const filaACondicion = (r) => ({
  id: r.ID,
  cliente: String(r.CLIENTE ?? '').trim(),
  alcance: norm(r.ALCANCE),
  valor: String(r.VALOR ?? '').trim(),
  descuentoMax: numOrNull(r.DESCUENTO_MAX),
  precioEspecial: numOrNull(r.PRECIO_ESPECIAL),
  cantidadMin: numOrNull(r.CANTIDAD_MIN),
  fechaInicio: String(r.FECHA_INICIO ?? '').slice(0, 10),
  fechaFin: r.FECHA_FIN ? String(r.FECHA_FIN).slice(0, 10) : null,
  activa: norm(r.ACTIVA || 'S'),
});

// ACTIVA = 'S' y FECHA_INICIO <= fecha <= FECHA_FIN (FECHA_FIN null = no vence). Texto 'YYYY-MM-DD'.
export function condicionVigente(c, fecha = hoyISO()) {
  return c.activa === 'S' && c.fechaInicio <= fecha && (!c.fechaFin || c.fechaFin >= fecha);
}

// ¿La condición incluye al artículo? articulo: { codigo, descripcion, linea }.
export function condicionIncluye(c, articulo) {
  const v = norm(c.valor);
  if (!v) return false;
  if (c.alcance === ALCANCE_CONDICION.articulo) return norm(articulo.codigo) === v;
  if (c.alcance === ALCANCE_CONDICION.linea) return norm(articulo.linea) === v;
  if (c.alcance === ALCANCE_CONDICION.texto) return norm(articulo.descripcion).includes(v);
  return false;
}

// CANTIDAD_MIN null = cualquier cantidad (> 0). Cantidad en unidades de almacén.
export const cumpleCantidad = (c, cantidad) =>
  cantidad > 0 && (c.cantidadMin == null || cantidad + 1e-9 >= c.cantidadMin);

// Condiciones del cliente vigentes en la fecha del documento (activas, sin importar artículo ni
// cantidad, que se validan al capturar la línea porque la cantidad cambia mientras se escribe).
export async function condicionesDelCliente(cliente, fecha = hoyISO()) {
  const db = await getDatabase();
  const rows = await db.getAllAsync(
    `SELECT ID, CLIENTE, ALCANCE, VALOR, DESCUENTO_MAX, PRECIO_ESPECIAL, CANTIDAD_MIN,
            FECHA_INICIO, FECHA_FIN, ACTIVA
       FROM FR_CONDICION_CLIENTE
      WHERE UPPER(TRIM(CLIENTE)) = UPPER(TRIM(?))
      ORDER BY ID`,
    [cliente]
  );
  return rows.map(filaACondicion).filter((c) => condicionVigente(c, fecha));
}

// Para la pantalla Descuentos y promociones: TODAS las condiciones activas del cliente (vigentes,
// próximas y vencidas), con la descripción del artículo cuando el alcance es 'A'. Cada una trae
// descripcion (DES_ART o null) y su vigencia respecto a hoy (FECHA_FIN null = no vence).
export async function getCondicionesClienteConsulta(cliente) {
  const db = await getDatabase();
  const rows = await db.getAllAsync(
    `SELECT c.ID, c.CLIENTE, c.ALCANCE, c.VALOR, c.DESCUENTO_MAX, c.PRECIO_ESPECIAL, c.CANTIDAD_MIN,
            c.FECHA_INICIO, c.FECHA_FIN, c.ACTIVA,
            CASE WHEN UPPER(TRIM(c.ALCANCE)) = 'A'
                 THEN (SELECT a.DES_ART FROM ARTICULO a WHERE UPPER(TRIM(a.COD_ART)) = UPPER(TRIM(c.VALOR)) LIMIT 1) END AS DES_ART
       FROM FR_CONDICION_CLIENTE c
      WHERE UPPER(TRIM(c.CLIENTE)) = UPPER(TRIM(?))
      ORDER BY c.ID`,
    [cliente]
  );
  const hoy = hoyISO();
  return rows
    .map((r) => ({ ...filaACondicion(r), descripcion: r.DES_ART ? String(r.DES_ART).trim() : null }))
    .filter((c) => c.activa === 'S')
    .map((c) => ({
      ...c,
      vigencia: c.fechaInicio > hoy ? VIGENCIA.proximo : c.fechaFin && c.fechaFin < hoy ? VIGENCIA.vencido : VIGENCIA.vigente,
    }));
}

// Condiciones (ya filtradas por cliente y fecha) que incluyen al artículo, sin mirar la cantidad.
export const condicionesDeArticulo = (condiciones, articulo) =>
  (condiciones ?? []).filter((c) => condicionIncluye(c, articulo));

// Precios candidatos de una condición sobre el precio base: DESCUENTO_MAX -> base × (1 − %/100);
// PRECIO_ESPECIAL -> ese precio. [{ tipo: 'descuento' | 'especial', precio }], a 2 decimales.
export function preciosCondicion(c, precioBase) {
  const r = [];
  if (c.descuentoMax != null) {
    const d = Math.min(100, Math.max(0, c.descuentoMax));
    r.push({ tipo: 'descuento', precio: r2(precioBase * (1 - d / 100)), porc: d });
  }
  if (c.precioEspecial != null && c.precioEspecial >= 0) {
    const porc = precioBase > 0 ? r4(Math.min(100, Math.max(0, (1 - c.precioEspecial / precioBase) * 100))) : 0;
    r.push({ tipo: 'especial', precio: r2(c.precioEspecial), porc });
  }
  return r;
}

// Mejor condición para la línea: de las del artículo, las que cumplen CANTIDAD_MIN, y gana el precio
// más bajo que BAJE el precio base. null si ninguna. Devuelve { condicion, tipo, precio, porc }
// (porc = % equivalente sobre el precio base, que es como la app maneja el tope del descuento).
export function mejorCondicion(condiciones, cantidad, precioBase) {
  if (!(cantidad > 0)) return null;
  let mejor = null;
  for (const c of condiciones ?? []) {
    if (!cumpleCantidad(c, cantidad)) continue;
    for (const cand of preciosCondicion(c, precioBase)) {
      if (!(cand.porc > 0) || cand.precio >= r2(precioBase)) continue;
      if (!mejor || cand.porc > mejor.porc) mejor = { condicion: c, ...cand };
    }
  }
  return mejor;
}

// Precio especial del cliente POR ARTÍCULO: condición con ALCANCE 'A' y PRECIO_ESPECIAL que cumple
// CANTIDAD_MIN y baja el precio de lista (si hay varias, el más bajo). No se convierte a %: pasa a ser el
// precio de la línea (MON_PRC_MX) y, encima de él, el vendedor puede aplicar como tope el mayor
// DESCUENTO_MAX de las condiciones del cliente que incluyen al artículo y cumplen su cantidad (de
// cualquier alcance, incluida la misma fila; los % no se suman). Ejemplo: lista 25, especial 20 y la
// familia con 6% -> línea a 20 con tope 6% (mínimo 18.80).
//   condiciones: las del artículo (condicionesDeArticulo). Devuelve null o
//   { condicion, precio, descuentoMax, minimo } (minimo = precio con todo el descuento).
export function precioEspecialCliente(condiciones, cantidad, precioLista) {
  if (!(cantidad > 0)) return null;
  let mejor = null;
  for (const c of condiciones ?? []) {
    if (c.alcance !== ALCANCE_CONDICION.articulo || c.precioEspecial == null || c.precioEspecial < 0) continue;
    if (!cumpleCantidad(c, cantidad)) continue;
    const precio = r2(c.precioEspecial);
    if (precio >= r2(precioLista)) continue;
    if (!mejor || precio < mejor.precio) mejor = { condicion: c, precio };
  }
  if (!mejor) return null;
  const descuentoMax = (condiciones ?? [])
    .filter((c) => c.descuentoMax != null && cumpleCantidad(c, cantidad))
    .reduce((m, c) => Math.max(m, Math.min(100, Math.max(0, c.descuentoMax))), 0);
  return { ...mejor, descuentoMax, minimo: r2(mejor.precio * (1 - descuentoMax / 100)) };
}

// Origen del descuento para mostrarlo: "Descuento máximo 10% (A: 22034)" o
// "Precio especial (L: FERTILIZANTES)". conPorcentaje = false lo oculta (la captura del pedido no
// muestra el tope: se descubre con el contador).
export function textoCondicion({ condicion, tipo, porc }, conPorcentaje = true) {
  const donde = `(${condicion.alcance}: ${norm(condicion.valor)})`;
  if (tipo === 'especial') return `Precio especial ${donde}`;
  const p = condicion.descuentoMax ?? porc;
  return conPorcentaje ? `Descuento máximo ${r2(p)}% ${donde}` : `Descuento máximo ${donde}`;
}

// Qué define el tope de descuento de la línea: DESCUENTO_CLIART (regla), la mejor promoción (promo) o
// la mejor condición del cliente (condicion). Gana el que deja el precio más bajo (mayor %); los
// descuentos NO se suman. En empate se queda el primero (cliente, promoción, condición).
// Devuelve { fuente: 'cliente' | 'promocion' | 'condicion', porc } o null si ninguno aplica.
export function ganadorDescuento(regla, promo, condicion) {
  const candidatos = [
    regla && { fuente: 'cliente', porc: Number(regla.monto) || 0 },
    promo && { fuente: 'promocion', porc: Number(promo.porc) || 0 },
    condicion && { fuente: 'condicion', porc: Number(condicion.porc) || 0 },
  ].filter((c) => c && c.porc > 0);
  return candidatos.reduce((mejor, c) => (!mejor || c.porc > mejor.porc ? c : mejor), null);
}
