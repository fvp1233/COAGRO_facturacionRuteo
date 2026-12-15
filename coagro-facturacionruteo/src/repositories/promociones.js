import { getDatabase } from '../db/database';
import { claveArticulo, hoyISO, vigenciaDescuento, VIGENCIA } from './descuentos';

// Promociones de la web (FR_PROMOCION + FR_PROMOCION_DESTINO + FR_PROMOCION_PRODUCTO +
// FR_PROMOCION_BONIFICADO), unidas por PROMOCION_ID. Se descargan en Datos > Cargar datos.

// FR_PROMOCION.DESTINO / FR_PROMOCION_DESTINO.TIPO: a quién aplica la promoción.
//   'T' todos los clientes (sin filas en FR_PROMOCION_DESTINO);
//   'K' tipo de cliente (VALOR = CLIENTE_CIA.TIPO_CLI, catálogo alFAC_TIPO_CLI; NO COD_TIP_CL);
//   'R' ruta; 'C' cliente (VALOR = código).
export const DESTINO = { todos: 'T', tipoCliente: 'K', cliente: 'C', ruta: 'R' };
// FR_PROMOCION_PRODUCTO.ALCANCE: cómo se buscan los artículos de la promoción.
export const ALCANCE = { articulo: 'A', linea: 'L', texto: 'T' };
// FR_PROMOCION.TIPO de las promociones que regalan artículos (FR_PROMOCION_BONIFICADO).
export const TIPO_BONIFICACION = 'B';
// Promociones que solo bajan el precio ('D' descuento, 'P' precio especial): en Descuentos y
// promociones van en la pestaña Descuentos (sea cual sea su destino, también tipo de cliente), no en
// Promociones, que queda para las bonificaciones ('B').
export const TIPOS_PROMO_DESCUENTO = ['D', 'P'];
export const esPromoDescuento = (promo) => TIPOS_PROMO_DESCUENTO.includes(String(promo?.tipo ?? '').trim().toUpperCase());

const norm = (v) => String(v ?? '').trim().toUpperCase();

// Promociones ACTIVAS que aplican al cliente: DESTINO 'T' (todos), o algún destino es el cliente
// (TIPO 'C'), su ruta (TIPO 'R') o su tipo de cliente (TIPO 'K', contra CLIENTE_CIA.TIPO_CLI; un
// cliente sin TIPO_CLI no recibe promociones 'K'). Es la misma regla con la que el backend valida los regalos.
// Cada una trae su vigencia respecto a hoy y sus productos (con la descripción del artículo cuando
// el alcance es 'A'). Primero las vigentes, luego las próximas y al final las vencidas.
// bonificados: artículos que regala la promoción (FR_PROMOCION_BONIFICADO; ARTICULO_BONIFICADO /
// CANTIDAD_BONIFICADA del encabezado ya no se usan). Cada uno trae los datos del artículo que necesita
// la línea regalada del pedido (encontrado = false si el artículo no está en la base del equipo).
// Devuelve { promociones, descargado } (descargado = ISO de la última carga; null si nunca).
export async function getPromocionesCliente(cliente, ruta) {
  const db = await getDatabase();
  const [promos, destinos, productos, bonificados, meta, tipos] = await Promise.all([
    db.getAllAsync(
      `SELECT p.ID, p.TITULO, p.DESCRIPCION, p.TIPO, p.FECHA_INICIO, p.FECHA_FIN, p.DESTINO
         FROM FR_PROMOCION p
        WHERE p.ACTIVA = 1
        ORDER BY p.FECHA_FIN, p.ID`
    ),
    db.getAllAsync('SELECT PROMOCION_ID, TIPO, VALOR FROM FR_PROMOCION_DESTINO'),
    db.getAllAsync(
      `SELECT pp.ID, pp.PROMOCION_ID, pp.ALCANCE, pp.VALOR, pp.CANTIDAD_MIN, pp.DESCUENTO, pp.PRECIO_ESPECIAL,
              CASE WHEN pp.ALCANCE = 'A'
                   THEN (SELECT a.DES_ART FROM ARTICULO a WHERE a.COD_ART = pp.VALOR LIMIT 1) END AS DES_ART
         FROM FR_PROMOCION_PRODUCTO pp
        ORDER BY pp.PROMOCION_ID, pp.ID`
    ),
    // ARTICULO tiene una fila por grupo (COD_ART + GRP_ART): se toma una cualquiera.
    db.getAllAsync(
      `SELECT b.ID, b.PROMOCION_ID, b.ARTICULO, b.CANTIDAD,
              a.COD_ART, a.DES_ART, a.FACTOR_VENTA, a.EMP_ALM, a.EMP_DET, a.CANASTA_BASICA, a.ES_OTRO_CARGO,
              COALESCE(i.IMPUESTO1, 0) AS IMPUESTO1, COALESCE(i.IMPUESTO2, 0) AS IMPUESTO2
         FROM FR_PROMOCION_BONIFICADO b
         LEFT JOIN ARTICULO a ON a.rowid = (SELECT x.rowid FROM ARTICULO x WHERE x.COD_ART = b.ARTICULO LIMIT 1)
         LEFT JOIN IMPUESTO i ON i.IMPUESTO = a.IMPUESTO
        ORDER BY b.PROMOCION_ID, b.ID`
    ),
    db.getFirstAsync("SELECT value FROM app_meta WHERE key = 'sync_promociones_at'"),
    // Tipo de cliente de la web (TIPO_CLI). CLIENTE_CIA puede tener una fila por compañía.
    db.getAllAsync('SELECT DISTINCT TIPO_CLI FROM CLIENTE_CIA WHERE TRIM(COD_CLT) = TRIM(?)', [cliente]),
  ]);

  const cli = norm(cliente);
  const rut = norm(ruta);
  const tiposCliente = new Set(tipos.map((t) => norm(t.TIPO_CLI)).filter(Boolean));
  const aplica = new Set(
    destinos
      .filter(
        (d) =>
          (norm(d.TIPO) === DESTINO.cliente && norm(d.VALOR) === cli) ||
          (norm(d.TIPO) === DESTINO.ruta && norm(d.VALOR) === rut) ||
          (norm(d.TIPO) === DESTINO.tipoCliente && tiposCliente.has(norm(d.VALOR)))
      )
      .map((d) => d.PROMOCION_ID)
  );
  // DESTINO 'T' no trae filas en FR_PROMOCION_DESTINO: aplica a todos los clientes.
  for (const p of promos) if (norm(p.DESTINO) === DESTINO.todos) aplica.add(p.ID);

  const porPromo = new Map();
  for (const p of productos) {
    if (!porPromo.has(p.PROMOCION_ID)) porPromo.set(p.PROMOCION_ID, []);
    porPromo.get(p.PROMOCION_ID).push({
      id: p.ID,
      alcance: norm(p.ALCANCE),
      valor: String(p.VALOR ?? '').trim(),
      descripcion: p.DES_ART ?? null,
      cantidadMin: p.CANTIDAD_MIN ?? 0,
      descuento: p.DESCUENTO,
      precioEspecial: p.PRECIO_ESPECIAL,
    });
  }

  const regalosPorPromo = new Map();
  for (const b of bonificados) {
    if (!regalosPorPromo.has(b.PROMOCION_ID)) regalosPorPromo.set(b.PROMOCION_ID, []);
    regalosPorPromo.get(b.PROMOCION_ID).push({
      id: b.ID,
      articulo: String(b.COD_ART ?? b.ARTICULO ?? '').trim(),
      cantidad: Number(b.CANTIDAD) || 0,
      encontrado: b.COD_ART != null,
      descripcion: b.DES_ART ? String(b.DES_ART).trim() : null,
      factorVenta: b.FACTOR_VENTA > 0 ? b.FACTOR_VENTA : 1,
      empAlm: String(b.EMP_ALM ?? '').trim(),
      empDet: String(b.EMP_DET ?? '').trim(),
      canastaBasica: String(b.CANASTA_BASICA ?? '').trim().toUpperCase() === 'S',
      esOtroCargo: b.ES_OTRO_CARGO ?? null,
      impuesto1: b.IMPUESTO1 ?? 0,
      impuesto2: b.IMPUESTO2 ?? 0,
    });
  }

  const hoy = hoyISO();
  const orden = { [VIGENCIA.vigente]: 0, [VIGENCIA.proximo]: 1, [VIGENCIA.vencido]: 2 };
  const promociones = promos
    .filter((p) => aplica.has(p.ID))
    .map((p) => {
      const promo = {
        id: p.ID,
        titulo: p.TITULO,
        descripcion: p.DESCRIPCION,
        tipo: p.TIPO,
        fechaInicio: p.FECHA_INICIO ?? '',
        fechaFin: p.FECHA_FIN ?? '9999-12-31',
        destino: norm(p.DESTINO),
        productos: porPromo.get(p.ID) ?? [],
        // Solo las tipo 'B' regalan (igual que valida el servidor).
        bonificados: norm(p.TIPO) === TIPO_BONIFICACION ? regalosPorPromo.get(p.ID) ?? [] : [],
      };
      return { ...promo, vigencia: vigenciaDescuento(promo, hoy) };
    })
    .sort((a, b) => orden[a.vigencia] - orden[b.vigencia]);

  return { promociones, descargado: meta?.value ?? null };
}

// Promociones del equipo dirigidas a un tipo de cliente (DESTINO 'K', FR_PROMOCION_DESTINO.VALOR =
// tipo), activas y no vencidas. El servidor manda TODAS las 'K' en cada Cargar datos (aunque ningún
// cliente tenga hoy ese tipo), así que al asignarle el tipo a un cliente ya le aplican sin conexión;
// solo faltan las creadas en la web después de la última carga.
// Devuelve { promociones: [{ id, titulo, tipo, vigencia }] (vigentes primero), descargado (ISO o null) }.
export async function getPromocionesTipoCliente(tipo) {
  const db = await getDatabase();
  const [rows, meta] = await Promise.all([
    db.getAllAsync(
      `SELECT DISTINCT p.ID, p.TITULO, p.TIPO, p.FECHA_INICIO, p.FECHA_FIN
         FROM FR_PROMOCION p
         JOIN FR_PROMOCION_DESTINO d ON d.PROMOCION_ID = p.ID
        WHERE p.ACTIVA = 1
          AND UPPER(TRIM(p.DESTINO)) = 'K'
          AND UPPER(TRIM(d.TIPO)) = 'K'
          AND UPPER(TRIM(d.VALOR)) = UPPER(TRIM(?))
        ORDER BY p.FECHA_INICIO, p.ID`,
      [tipo]
    ),
    db.getFirstAsync("SELECT value FROM app_meta WHERE key = 'sync_promociones_at'"),
  ]);
  const hoy = hoyISO();
  const promociones = rows
    .map((p) => ({
      id: p.ID,
      titulo: p.TITULO || `Promoción ${p.ID}`,
      tipo: norm(p.TIPO),
      vigencia: vigenciaDescuento({ fechaInicio: p.FECHA_INICIO ?? '', fechaFin: p.FECHA_FIN ?? '9999-12-31' }, hoy),
    }))
    .filter((p) => p.vigencia !== VIGENCIA.vencido)
    .sort((a, b) => (a.vigencia === b.vigencia ? 0 : a.vigencia === VIGENCIA.vigente ? -1 : 1));
  return { promociones, descargado: meta?.value ?? null };
}

// ¿El producto de la promoción incluye al artículo? Según ALCANCE:
//   'A' = código igual a VALOR; 'L' = línea (ARTICULO.CLASIFICACION3) igual a VALOR;
//   'T' = la descripción contiene VALOR (sin distinguir mayúsculas).
// articulo: { codigo, descripcion, linea }.
export function productoIncluye(producto, articulo) {
  const v = norm(producto.valor);
  if (!v) return false;
  if (producto.alcance === ALCANCE.articulo) return claveArticulo(articulo.codigo) === v;
  if (producto.alcance === ALCANCE.linea) return norm(articulo.linea) === v;
  if (producto.alcance === ALCANCE.texto) return norm(articulo.descripcion).includes(v);
  return false;
}

// Productos de promociones VIGENTES hoy que incluyen al artículo: [{ promo, producto }].
export function promocionesDeArticulo(promociones, articulo) {
  const r = [];
  for (const promo of promociones) {
    if (promo.vigencia !== VIGENCIA.vigente) continue;
    for (const producto of promo.productos) {
      if (productoIncluye(producto, articulo)) r.push({ promo, producto });
    }
  }
  return r;
}

// % equivalente de un producto de promoción sobre el precio de lista: DESCUENTO (%) o
// PRECIO_ESPECIAL convertido a % (1 − especial / precio). Si trae los dos, el que deje el precio más
// bajo. 0 si no rebaja nada.
export function porcentajePromocion(producto, precio) {
  const desc = Number(producto.descuento) > 0 ? Number(producto.descuento) : 0;
  const especial = Number(producto.precioEspecial);
  const porEspecial = precio > 0 && especial >= 0 && producto.precioEspecial != null ? (1 - especial / precio) * 100 : 0;
  return Math.min(100, Math.max(0, desc, porEspecial));
}

// % de descuento de un producto de promoción de bonificación (TIPO 'B'): su DESCUENTO si es > 0, o 0
// (B sin descuento = solo regalos, como siempre). Una B nunca trae PRECIO_ESPECIAL: no se considera.
export function descuentoBonificacion(producto) {
  const d = Number(producto?.descuento);
  return d > 0 ? Math.min(100, d) : 0;
}

// Promociones que se cumplen por FAMILIA ('D' descuento y 'B' bonificación): la cantidad que se compara
// con CANTIDAD_MIN para el DESCUENTO es la suma de las unidades vendidas de todos los artículos del
// documento que entran en cualquier producto de la promoción, no la de un solo artículo. Las 'P' siguen
// por línea. Los REGALOS de las 'B' no usan esto: van por reparto (repartoBonificaciones).
export const TIPOS_PROMO_FAMILIA = ['D', TIPO_BONIFICACION];
export const esPromoFamilia = (promo) => TIPOS_PROMO_FAMILIA.includes(norm(promo?.tipo));

const r6 = (n) => Math.round((Number(n) || 0) * 1e6) / 1e6;

// Familias del documento, una por promoción 'D' / 'B': las líneas compradas (ni regalos ni flete) a las
// que aplica la promoción (candidatasDe(codigo) ya respeta el beneficio elegido y "sin promoción") y la
// suma de sus unidades vendidas (cantidad = CNT_MAX + CNT_MIN / FACTOR_VENTA, en unidades de almacén).
// Una línea cuenta una vez por promoción aunque la incluyan varios productos de ella.
// min = CANTIDAD_MIN de la promoción (todos sus productos traen el mismo; si no, el menor > 0).
//   lineas: [{ codigo, cantidad }]. Devuelve Map promoId -> { promo, producto, min, cantidad, lineas: [índices] }.
export function familiasDocumento(lineas, candidatasDe) {
  const m = new Map();
  lineas.forEach((l, i) => {
    if (l.bonificado || l.esFlete) return;
    const cantidad = Number(l.cantidad) || 0;
    if (!(cantidad > 0)) return;
    const vistas = new Set();
    for (const c of candidatasDe(l.codigo) ?? []) {
      if (!esPromoFamilia(c.promo) || vistas.has(c.promo.id)) continue;
      vistas.add(c.promo.id);
      let f = m.get(c.promo.id);
      if (!f) {
        const mins = (c.promo.productos ?? []).map((p) => Number(p.cantidadMin) || 0).filter((n) => n > 0);
        f = { promo: c.promo, producto: c.producto, min: mins.length ? Math.min(...mins) : 0, cantidad: 0, lineas: [] };
        m.set(c.promo.id, f);
      }
      f.cantidad = r6(f.cantidad + cantidad);
      f.lineas.push(i);
    }
  });
  return m;
}

// Cantidad con la que se evalúa una promoción: la de la familia si es 'D' / 'B' y se conoce (familias),
// si no la de la línea.
const cantidadPromo = (promo, cantidad, familias) =>
  esPromoFamilia(promo) ? familias?.get(promo.id)?.cantidad ?? cantidad : cantidad;

// Mejor promoción para la línea: de las vigentes del artículo, las que cumplen CANTIDAD_MIN y gana la
// que deja el precio más bajo. null si ninguna aplica. En las 'D' y 'B' se compara la cantidad de la
// familia (familiasDocumento): si la familia llega al mínimo, el DESCUENTO del producto que incluye al
// artículo vale para la línea; en las 'P', la cantidad de la línea (unidades de almacén).
// TIPO 'B' (bonificación) solo entra si su producto trae DESCUENTO > 0: con la familia >= CANTIDAD_MIN
// da ese % (y además sus regalos, que se calculan aparte por promoción, gane o no este %). Por debajo de
// CANTIDAD_MIN (o CANTIDAD_MIN vacío / 0, que tampoco bonifica) no da descuento.
// Devuelve { porc, promo, producto }.
export function mejorPromocion(candidatas, cantidad, precio, familias = null) {
  if (!(cantidad > 0)) return null;
  let mejor = null;
  for (const c of candidatas) {
    const cant = cantidadPromo(c.promo, cantidad, familias);
    let porc;
    if (norm(c.promo.tipo) === TIPO_BONIFICACION) {
      const min = Number(c.producto.cantidadMin) || 0;
      // Misma tolerancia que las bonificaciones: descuento y regalo se ganan juntos.
      if (!(min > 0) || cant + 1e-9 < min) continue;
      porc = descuentoBonificacion(c.producto);
    } else {
      if (cant + 1e-9 < (Number(c.producto.cantidadMin) || 0)) continue;
      porc = porcentajePromocion(c.producto, precio);
    }
    if (porc > 0 && (!mejor || porc > mejor.porc)) mejor = { ...c, porc };
  }
  return mejor;
}

// Regalos de una bonificación que se cumple `veces` veces: CANTIDAD × veces de cada artículo de
// FR_PROMOCION_BONIFICADO.
const regalosPorVeces = (promo, veces) => promo.bonificados.map((r) => ({ ...r, cantidad: r6(r.cantidad * veces) }));

// Orden ascendente de códigos (o de IDs): numérico si los dos son números, si no alfabético.
function compararCodigo(a, b) {
  const x = claveArticulo(a);
  const y = claveArticulo(b);
  const nx = Number(x);
  const ny = Number(y);
  if (x !== '' && y !== '' && Number.isFinite(nx) && Number.isFinite(ny) && nx !== ny) return nx - ny;
  return x < y ? -1 : x > y ? 1 : 0;
}

// BENEFICIO de una línea con promociones (alFAC_DET_PED.BENEFICIO, solo local):
//   'promo:<ID>'               una promoción, sin tope de veces;
//   'promo:<ID>*<N>,<ID>*<N>'  varias promociones en el mismo artículo, cada una con su tope de veces.
// Devuelve [{ id: String, veces: número | null }] ([] si no es de promociones).
export function promosDeBeneficio(beneficio) {
  const t = String(beneficio ?? '');
  if (!t.startsWith('promo:')) return [];
  return t
    .slice('promo:'.length)
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean)
    .map((x) => {
      const [id, n] = x.split('*');
      const veces = n != null && n !== '' ? Math.max(0, Math.floor(Number(n) || 0)) : null;
      return { id: String(id).trim(), veces };
    });
}

// Inverso de promosDeBeneficio. Una sola promoción sin tope -> 'promo:<ID>'.
export function beneficioDePromos(lista) {
  if (!lista?.length) return null;
  if (lista.length === 1 && lista[0].veces == null) return `promo:${lista[0].id}`;
  return `promo:${lista.map((x) => (x.veces == null ? x.id : `${x.id}*${x.veces}`)).join(',')}`;
}

// Topes de veces de las promociones de un documento: Map String(promoId) -> veces (el mayor de las
// líneas que lo indican). lineas: [{ beneficio }]. null si ninguna línea trae topes.
export function limitesDePromos(lineas) {
  const m = new Map();
  for (const l of lineas ?? []) {
    for (const { id, veces } of promosDeBeneficio(l?.beneficio)) {
      if (veces == null) continue;
      m.set(id, Math.max(m.get(id) ?? 0, veces));
    }
  }
  return m.size ? m : null;
}

// "Por cada" de una promoción 'B': el MAYOR CANTIDAD_MIN de sus productos (0 = la promoción no aplica).
export function porCadaBonificacion(promo) {
  const mins = (promo?.productos ?? []).map((p) => Number(p.cantidadMin) || 0);
  return mins.length ? Math.max(0, ...mins) : 0;
}

// REPARTO de las bonificaciones (promociones 'B') de TODO el documento. Se calcula por pedido y se
// vuelve a calcular cada vez que se agrega, cambia o quita una línea:
//   1. Unidades vendidas por artículo = suma de las cantidades (CNT_MAX + CNT_MIN / FACTOR_VENTA) de
//      sus líneas compradas (ni regalos ni flete).
//   2. Promociones 'B' vigentes que aplican a alguna línea (candidatasDe ya filtra destino, vigencia y
//      el beneficio elegido en la línea), con regalos y porCada (porCadaBonificacion) > 0, ordenadas por
//      porCada de mayor a menor y, en empate, por ID menor.
//   3. Para cada una, en ese orden: familia = unidades QUE QUEDAN de los artículos que entran en algún
//      producto de la promoción (un artículo cuenta una vez); veces = floor(familia / porCada). Si
//      veces >= 1 se regala CANTIDAD × veces de cada artículo bonificado y se descuentan veces × porCada
//      unidades de esos artículos en orden ascendente de código (vaciando uno antes de pasar al
//      siguiente). Lo que queda pasa a la siguiente promoción.
// Ejemplo (promo Drontal por cada 2, promo Asuntol por cada 1): 3 Credelio -> 1 Drontal + 1 Asuntol.
//   lineas: [{ codigo, cantidad }]. candidatasDe(codigo): promociones que aplican a la línea.
//   limites: Map String(promoId) -> máximo de veces (opcional). Cuando el vendedor junta varias
//   promociones en el mismo artículo (p. ej. "2 Credelio = 1 Drontal" y "2 Credelio = 1 Asuntol") elige
//   cuántas veces lleva cada una: la promoción no pasa de ese tope y lo que sobra sigue a la siguiente.
// Devuelve TODAS las promociones evaluadas, en orden, también las de veces 0:
// [{ promo, producto, porCada, familia, veces, codigos (artículos de la familia), consumo: Map codigo ->
//   unidades usadas, lineas: [índices: primero las que aportaron unidades, luego el resto], regalos }].
export function repartoBonificaciones(lineas, candidatasDe, limites = null) {
  const quedan = new Map();
  const indices = new Map();
  const promos = new Map();
  lineas.forEach((l, i) => {
    if (l.bonificado || l.esFlete) return;
    const cantidad = Number(l.cantidad) || 0;
    if (!(cantidad > 0)) return;
    quedan.set(l.codigo, r6((quedan.get(l.codigo) ?? 0) + cantidad));
    if (!indices.has(l.codigo)) indices.set(l.codigo, []);
    indices.get(l.codigo).push(i);
    for (const c of candidatasDe(l.codigo) ?? []) {
      if (norm(c.promo.tipo) !== TIPO_BONIFICACION || !c.promo.bonificados?.length) continue;
      let p = promos.get(c.promo.id);
      if (!p) {
        p = { promo: c.promo, producto: c.producto, porCada: porCadaBonificacion(c.promo), codigos: [] };
        promos.set(c.promo.id, p);
      }
      if (!p.codigos.includes(l.codigo)) p.codigos.push(l.codigo);
    }
  });
  const orden = [...promos.values()]
    .filter((p) => p.porCada > 0)
    .sort((a, b) => b.porCada - a.porCada || compararCodigo(a.promo.id, b.promo.id));
  return orden.map((p) => {
    const codigos = [...p.codigos].sort(compararCodigo);
    const familia = r6(codigos.reduce((s, c) => s + (quedan.get(c) ?? 0), 0));
    const tope = limites?.get(String(p.promo.id));
    const veces = Math.min(Math.floor(familia / p.porCada + 1e-9), tope ?? Infinity);
    const consumo = new Map();
    let falta = r6(veces * p.porCada);
    for (const c of codigos) {
      if (!(falta > 1e-9)) break;
      const usa = Math.min(quedan.get(c) ?? 0, falta);
      if (!(usa > 0)) continue;
      quedan.set(c, r6(quedan.get(c) - usa));
      consumo.set(c, r6(usa));
      falta = r6(falta - usa);
    }
    const aportan = codigos.filter((c) => consumo.has(c));
    const resto = codigos.filter((c) => !consumo.has(c));
    return {
      ...p,
      codigos,
      familia,
      veces,
      consumo,
      lineas: [...aportan, ...resto].flatMap((c) => indices.get(c) ?? []),
      regalos: veces >= 1 ? regalosPorVeces(p.promo, veces) : [],
    };
  });
}

// Bonificaciones que se ganan en el documento (repartoBonificaciones con veces >= 1).
export function bonificacionesDocumento(lineas, candidatasDe, limites = null) {
  return repartoBonificaciones(lineas, candidatasDe, limites).filter((b) => b.veces >= 1);
}

const tituloPromo = (promo) => promo.titulo || `Promoción ${promo.id}`;

// Suma los regalos de varias bonificaciones en el Map m (clave = artículo regalado).
function acumularRegalos(m, bonificaciones) {
  for (const b of bonificaciones) {
    const titulo = tituloPromo(b.promo);
    for (const r of b.regalos) {
      const k = claveArticulo(r.articulo);
      const actual = m.get(k) ?? { ...r, cantidad: 0, promociones: [] };
      actual.cantidad = r6(actual.cantidad + r.cantidad);
      if (!actual.promociones.includes(titulo)) actual.promociones.push(titulo);
      m.set(k, actual);
    }
  }
  return m;
}

// Artículos regalados de TODO el documento, sumados por artículo regalado. Es lo que se MUESTRA en
// pantalla; al guardar se reparten por línea con partirBonificaciones. lineas: las compradas
// [{ codigo, cantidad }] (ni flete ni regalos).
// candidatasDe(codigo): promociones que aplican a la línea ([{ promo, producto }]).
// Devuelve [{ ...datos del artículo regalado, cantidad, promociones: [títulos] }] en orden de aparición.
export function regalosDocumento(lineas, candidatasDe, limites = null) {
  return [...acumularRegalos(new Map(), bonificacionesDocumento(lineas, candidatasDe, limites)).values()];
}

// Parte de una línea comprada con almacen / detalle propios: los montos se reparten en proporción a
// la cantidad (todos son lineales: subtotal, descuento, impuestos, exoneración y total).
// porcDescuento NO cambia: todas las partes llevan el % calculado con la cantidad TOTAL de la línea
// (el servidor valida el tope sumando las partes compradas del mismo artículo).
function parteDeLinea(l, almacen, detalle) {
  const factor = l.factorVenta > 1 ? l.factorVenta : 1;
  const cantidad = r6(almacen + (factor > 1 ? detalle / factor : 0));
  const k = l.cantidad > 0 ? cantidad / l.cantidad : 0;
  const escala = (n) => (Number(n) || 0) * k;
  return {
    ...l,
    almacen,
    detalle,
    cantidad,
    subtotal: escala(l.subtotal),
    descuento: escala(l.descuento),
    iva: escala(l.iva),
    oi: escala(l.oi),
    exoneracion: escala(l.exoneracion),
    adicional: escala(l.adicional),
    total: escala(l.total),
  };
}

// Unidades enteras de almacén que se pueden separar de una parte dejando algo (> 0) en ella.
function separables(parte) {
  const enteros = Math.floor(parte.almacen + 1e-9);
  const conFraccion = parte.detalle > 0 || parte.almacen - enteros > 1e-9;
  return Math.max(0, enteros - (conFraccion ? 0 : 1));
}

// Regla de Softland: una línea comprada solo lleva UN artículo bonificado. Los regalos son de la
// PROMOCIÓN (bonificacionesDocumento), no de una línea: cada artículo regalado se cuelga de cualquier
// línea de la familia de su promoción (COD_ART_RFR = NUM_LN de esa línea), en este orden:
//   1. una parte de la familia que ya lleva ese mismo artículo regalado (se suma: sigue siendo uno);
//   2. una parte de la familia sin bonificado;
//   3. se parte la línea de la familia con más unidades enteras: la parte nueva toma 1 unidad de
//      almacén y la original se queda con el resto (y con el detalle).
// Si no hay de dónde partir, el regalo va con una línea de la familia que ya tiene bonificado (Softland
// no lo acepta): la promoción se devuelve en faltantes para avisar; se deja guardar y se revisa en
// facturación. Cada parte va seguida de sus bonificados (ref = índice de la parte en el resultado).
// Ejemplo: familia [8 A] [3 B] regala 4 de X y 1 de Y -> [8 A] [4 X ref 0] [3 B] [1 Y ref 2].
//   compradas: líneas del vendedor (ni flete ni regalos). candidatasDe(codigo): como en regalosDocumento.
// Devuelve { partes: [{ linea } | { regalo, ref }], faltantes: [texto] }.
export function partirBonificaciones(compradas, candidatasDe, limites = null) {
  const lineas = compradas.map((l) => ({
    l,
    partes: [{ almacen: Number(l.almacen) || 0, detalle: Number(l.detalle) || 0, regalos: [] }],
  }));
  const sinLugar = new Map();
  for (const b of bonificacionesDocumento(compradas, candidatasDe, limites)) {
    const titulo = tituloPromo(b.promo);
    const familia = b.lineas.map((i) => lineas[i]);
    const partesFamilia = () => familia.flatMap((x) => x.partes);
    for (const r of b.regalos) {
      if (!(r.cantidad > 0)) continue;
      const k = claveArticulo(r.articulo);
      const igual = partesFamilia()
        .flatMap((p) => p.regalos)
        .find((x) => claveArticulo(x.articulo) === k);
      if (igual) {
        igual.cantidad = r6(igual.cantidad + r.cantidad);
        if (!igual.promociones.includes(titulo)) igual.promociones.push(titulo);
        continue;
      }
      const regalo = { ...r, promociones: [titulo] };
      const libre = partesFamilia().find((p) => !p.regalos.length);
      if (libre) {
        libre.regalos.push(regalo);
        continue;
      }
      let mejor = null;
      for (const x of familia) {
        if (separables(x.partes[0]) > 0 && (!mejor || x.partes[0].almacen > mejor.partes[0].almacen)) mejor = x;
      }
      if (mejor) {
        mejor.partes[0].almacen = r6(mejor.partes[0].almacen - 1);
        mejor.partes.push({ almacen: 1, detalle: 0, regalos: [regalo] });
        continue;
      }
      const ultima = familia[familia.length - 1].partes;
      ultima[ultima.length - 1].regalos.push(regalo);
      sinLugar.set(titulo, familia.map((x) => x.l.descripcion || x.l.codigo));
    }
  }
  const partes = [];
  for (const { l, partes: ps } of lineas) {
    for (const p of ps) {
      const ref = partes.length;
      partes.push({ linea: ps.length === 1 ? l : parteDeLinea(l, p.almacen, p.detalle) });
      for (const regalo of p.regalos) partes.push({ regalo, ref });
    }
  }
  const faltantes = [...sinLugar].map(
    ([titulo, nombres]) =>
      `«${titulo}»: regala más artículos distintos de los que caben en sus líneas (${nombres.join(', ')}). ` +
      'Softland pide una línea comprada por cada artículo regalado: aumenten la cantidad de alguna de ellas.'
  );
  return { partes, faltantes };
}
