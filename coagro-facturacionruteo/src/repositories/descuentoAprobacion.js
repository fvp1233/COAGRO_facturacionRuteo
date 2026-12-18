import { getDatabase } from '../db/database';

// Aprobación del supervisor de pedidos y cotizaciones con descuento SOBRE EL TOPE (tabla
// DESCUENTO_APROBACION, migración v49). La app NO decide nada: el servidor calcula el tope con la misma
// regla y responde en POST /fr/sync/enviar si el documento quedó pendiente; GET /fr/sync/aprobaciones
// (descuentos[]) trae cómo va cada uno (últimos 60 días).
// Llave: COD_ZON + NUM_PED (sin espacios).

export const ESTADO_DESCUENTO = { pendiente: 'P', aprobado: 'S', rechazado: 'N' };

// Texto y tono (Etiqueta de HistorialComun) de cada estado.
export const ETIQUETA_DESCUENTO = {
  P: { texto: 'Pendiente de aprobación', tono: 'ambar' },
  S: { texto: 'Descuento aprobado', tono: 'verde' },
  N: { texto: 'Descuento rechazado', tono: 'rojo' },
};

export const MENSAJE_RECHAZADO =
  'El supervisor rechazó el descuento: este documento no se puede editar ni reenviar. Haz un pedido nuevo.';

const txt = (v) => (v == null ? '' : String(v).trim());
// 'P' | 'S' | 'N'; cualquier otro valor cuenta como pendiente.
const estadoDe = (v) => {
  const e = txt(v).toUpperCase();
  return e === 'S' || e === 'N' ? e : ESTADO_DESCUENTO.pendiente;
};

// Expresión SQL con el estado ('P' | 'S' | 'N' | NULL) de un documento. zon / num: expresiones SQL.
export const sqlEstadoDescuento = (zon, num) =>
  `(SELECT d.ESTADO FROM DESCUENTO_APROBACION d
     WHERE d.COD_ZON = TRIM(COALESCE(${zon}, '')) AND d.NUM_PED = TRIM(COALESCE(${num}, '')))`;

// Inserta o actualiza una fila sin perder lo que ya se sabía (p. ej. las líneas sobre el tope del envío).
async function upsert(db, f) {
  await db.runAsync(
    `INSERT INTO DESCUENTO_APROBACION
       (COD_ZON, NUM_PED, COD_CIA, ID, TIP_DOC, COD_CLT, ESTADO, FECHA_RECIBIDO, FECHA_RESUELTO, LINEAS_SOBRE_TOPE)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (COD_ZON, NUM_PED) DO UPDATE SET
       COD_CIA = COALESCE(excluded.COD_CIA, COD_CIA),
       ID = COALESCE(excluded.ID, ID),
       TIP_DOC = COALESCE(excluded.TIP_DOC, TIP_DOC),
       COD_CLT = COALESCE(excluded.COD_CLT, COD_CLT),
       ESTADO = excluded.ESTADO,
       FECHA_RECIBIDO = COALESCE(excluded.FECHA_RECIBIDO, FECHA_RECIBIDO),
       FECHA_RESUELTO = COALESCE(excluded.FECHA_RESUELTO, FECHA_RESUELTO),
       LINEAS_SOBRE_TOPE = COALESCE(excluded.LINEAS_SOBRE_TOPE, LINEAS_SOBRE_TOPE)`,
    [
      txt(f.COD_ZON),
      txt(f.NUM_PED),
      txt(f.COD_CIA) || null,
      f.ID == null || f.ID === '' ? null : String(f.ID),
      txt(f.TIP_DOC) || null,
      txt(f.COD_CLT) || null,
      estadoDe(f.ESTADO),
      f.FECHA_RECIBIDO ?? null,
      f.FECHA_RESUELTO ?? null,
      f.LINEAS_SOBRE_TOPE ?? null,
    ]
  );
}

// Resultado de un pedido / cotización en POST /fr/sync/enviar (res: { ok, pendienteAprobacion,
// estadoAprobacion, idAprobacion, lineasSobreTope }). Solo guarda si el servidor lo dejó sujeto a
// aprobación. encabezado: el que se envió. Devuelve el estado guardado o null.
export async function guardarDescuentoDeEnvio(db, encabezado, res) {
  if (!res?.pendienteAprobacion && !res?.estadoAprobacion) return null;
  const estado = estadoDe(res.estadoAprobacion);
  await upsert(db, {
    COD_ZON: encabezado.COD_ZON,
    NUM_PED: encabezado.NUM_PED,
    COD_CIA: encabezado.COD_CIA,
    ID: res.idAprobacion,
    TIP_DOC: encabezado.TIP_DOC,
    COD_CLT: encabezado.COD_CLT,
    ESTADO: estado,
    LINEAS_SOBRE_TOPE: Array.isArray(res.lineasSobreTope) ? JSON.stringify(res.lineasSobreTope) : null,
  });
  return estado;
}

// Aprobación de cotización (aprobaciones[] del envío) que el servidor rechazó por el descuento.
export function marcarDescuentoRechazado(db, { COD_CIA, COD_ZON, NUM_PED }) {
  return upsert(db, { COD_CIA, COD_ZON, NUM_PED, TIP_DOC: 'C', ESTADO: ESTADO_DESCUENTO.rechazado });
}

// descuentos[] de GET /fr/sync/aprobaciones (llamar dentro de una transacción). Actualiza los que vienen
// y borra los que ya no (más de 60 días): el servidor manda todos los estados.
export async function guardarDescuentosServidor(db, descuentos) {
  const vistos = new Set();
  for (const d of descuentos) {
    await upsert(db, d);
    vistos.add(`${txt(d.COD_ZON)}|${txt(d.NUM_PED)}`);
  }
  const filas = await db.getAllAsync('SELECT COD_ZON, NUM_PED FROM DESCUENTO_APROBACION');
  for (const f of filas) {
    if (!vistos.has(`${f.COD_ZON}|${f.NUM_PED}`)) {
      await db.runAsync('DELETE FROM DESCUENTO_APROBACION WHERE COD_ZON = ? AND NUM_PED = ?', [f.COD_ZON, f.NUM_PED]);
    }
  }
}

// Estado de un documento: { estado, lineasSobreTope, fechaResuelto } o null si no está sujeto a aprobación.
export async function getDescuentoAprobacion(ruta, numero) {
  const db = await getDatabase();
  const f = await db.getFirstAsync(
    'SELECT ESTADO, LINEAS_SOBRE_TOPE, FECHA_RESUELTO FROM DESCUENTO_APROBACION WHERE COD_ZON = ? AND NUM_PED = ?',
    [txt(ruta), txt(numero)]
  );
  if (!f) return null;
  let lineas = [];
  try {
    const l = JSON.parse(f.LINEAS_SOBRE_TOPE ?? '[]');
    lineas = Array.isArray(l) ? l : [];
  } catch {
    lineas = [];
  }
  return { estado: f.ESTADO, lineasSobreTope: lineas, fechaResuelto: f.FECHA_RESUELTO ?? null };
}
