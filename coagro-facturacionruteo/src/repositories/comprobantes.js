import { Directory, File, Paths } from 'expo-file-system';

import { getDatabase } from '../db/database';

// Comprobantes (foto o PDF) de las transferencias y depósitos de los recibos de cobro.
// Uno por PARTE del recibo (NUM_DEP + CTA_BCO): un recibo repartido en dos cuentas lleva uno por cuenta.
// - COMPROBANTE_PENDIENTE: cola local (sobrevive a cerrar la app). El archivo se copia a
//   documentos/comprobantes/. ESTADO 'COLA' (por subir) | 'SUBIDO' | 'RECHAZADO' (no se reintenta).
// - alCXC_ENC_DEP.COMPROBANTE: lo que dice el servidor ('S' ya tiene | 'N'); 'S' también al subirlo.
// Se sube DESPUÉS de que POST /fr/sync/enviar aceptó el recibo (services/comprobantes).

// Las mismas de pagos.FORMAS_BANCARIAS (no se importa: pagos.js importa este archivo).
export const FORMAS_COMPROBANTE = ['TRANSFERENCIA', 'DEPOSITO', 'TRANSFER365', 'LINK_PAGO'];
export const ESTADO_COLA = { cola: 'COLA', subido: 'SUBIDO', rechazado: 'RECHAZADO' };
export const MAX_BYTES_COMPROBANTE = 10 * 1024 * 1024;

const t = (v) => (v == null ? '' : String(v).trim());

// Carpeta de las copias (documentos de la app: no se borra como la caché).
const carpeta = () => new Directory(Paths.document, 'comprobantes');
const seguro = (v) => t(v).replace(/[^A-Za-z0-9_-]/g, '_') || 'x';

function borrarArchivo(ruta) {
  if (!ruta) return;
  try {
    const f = new File(ruta);
    if (f.exists) f.delete();
  } catch {
    // se intenta de nuevo en la próxima limpieza
  }
}

export function existeArchivo(ruta) {
  if (!ruta) return false;
  try {
    return new File(ruta).exists;
  } catch {
    return false;
  }
}

// Copia un archivo (temporal) a la carpeta de comprobantes y devuelve el File nuevo.
async function copiarACarpeta(uri, numDep, ctaBco, tipo) {
  const dir = carpeta();
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  const destino = new File(dir, `${seguro(numDep)}__${seguro(ctaBco)}__${Date.now()}.${tipo}`);
  await new File(uri).copy(destino);
  return destino;
}

// Nombre del archivo de una ruta guardada ('file:///…/comprobantes/X.jpg' -> 'X.jpg').
const nombreDe = (ruta) => decodeURIComponent(String(ruta ?? '').split('/').pop() ?? '');

// Estado para mostrar de una parte: 'cola' | 'rechazado' | 'subido' | 'sin'.
// Lo que está en la cola manda (es lo más nuevo que eligió el vendedor); si no, lo que dice el servidor.
export function estadoComprobante({ estadoCola, comprobanteServidor }) {
  if (estadoCola === ESTADO_COLA.cola) return 'cola';
  if (estadoCola === ESTADO_COLA.rechazado) return 'rechazado';
  if (comprobanteServidor === 'S') return 'subido';
  return 'sin';
}

// Partes de los recibos (NUM_DEP en `numeros`) que llevan transferencia o depósito, con su cola.
async function leerPartes(db, numeros) {
  if (!numeros.length) return [];
  return db.getAllAsync(
    `SELECT TRIM(e.NUM_DEP) AS NUM_DEP, e.COD_CIA, e.COD_BCO, TRIM(e.CTA_BCO) AS CTA_BCO, e.ENVIADO, e.DOC_PRO,
            e.COMPROBANTE, b.NOM_CTA,
            c.RUTA_ARCHIVO, c.TIPO, c.ESTADO, c.INTENTOS, c.ULTIMO_ERROR, c.FECHA AS FECHA_COLA
       FROM alCXC_ENC_DEP e
       LEFT JOIN (SELECT COD_BCO, CTA_BCO, MIN(NOM_CTA) AS NOM_CTA FROM alCXC_CTA_BCO GROUP BY COD_BCO, CTA_BCO) b
              ON b.COD_BCO = e.COD_BCO AND b.CTA_BCO = e.CTA_BCO
       LEFT JOIN COMPROBANTE_PENDIENTE c ON c.NUM_DEP = TRIM(e.NUM_DEP) AND c.CTA_BCO = TRIM(e.CTA_BCO)
      WHERE e.ORIGEN = 'RECIBO'
        AND TRIM(e.NUM_DEP) IN (${numeros.map(() => '?').join(',')})
        AND EXISTS (SELECT 1 FROM COBRO_PAGO_DET d
                     WHERE d.DEP_NUM = e.NUM_DEP AND d.DEP_CTA = e.CTA_BCO AND d.DEP_BCO = e.COD_BCO
                       AND d.FORMA IN (${FORMAS_COMPROBANTE.map((f) => `'${f}'`).join(',')})
                       AND COALESCE(d.MONTO, 0) > 0)
      ORDER BY e.NUM_DEP, e.CTA_BCO`,
    numeros.map(t)
  );
}

const aParte = (r) => ({
  recibo: r.NUM_DEP,
  cuenta: r.CTA_BCO,
  banco: r.COD_BCO,
  nombreCuenta: r.NOM_CTA ?? '',
  enviado: r.ENVIADO === 1,
  // Control ya aplicó esta parte en el ERP: el servidor no acepta cambiar su comprobante.
  procesado: r.DOC_PRO === 'S',
  estado: estadoComprobante({ estadoCola: r.ESTADO, comprobanteServidor: r.COMPROBANTE }),
  motivo: r.ESTADO === ESTADO_COLA.rechazado || r.ESTADO === ESTADO_COLA.cola ? r.ULTIMO_ERROR ?? null : null,
  archivo: existeArchivo(r.RUTA_ARCHIVO) ? { uri: r.RUTA_ARCHIVO, tipo: r.TIPO } : null,
});

// Partes de un recibo que pueden llevar comprobante (las que tienen transferencia o depósito).
// [{ recibo, cuenta, banco, nombreCuenta, enviado, procesado, estado, motivo, archivo: { uri, tipo } | null }]
export async function getPartesComprobante(numDep) {
  if (!t(numDep)) return [];
  const db = await getDatabase();
  return (await leerPartes(db, [numDep])).map(aParte);
}

// Estado de comprobante de cada recibo (para la lista de recibos): Map NUM_DEP -> { estado, motivo }.
// Con varias partes se muestra la que más atención pide: rechazado > cola > sin > subido. Los recibos
// sin transferencia ni depósito no aparecen.
const PRIORIDAD = { rechazado: 0, cola: 1, sin: 2, subido: 3 };
export async function getEstadosComprobante(db, numeros) {
  const unicos = [...new Set(numeros.map(t).filter(Boolean))];
  const porRecibo = new Map();
  for (const p of (await leerPartes(db, unicos)).map(aParte)) {
    const actual = porRecibo.get(p.recibo);
    if (!actual || PRIORIDAD[p.estado] < PRIORIDAD[actual.estado]) {
      porRecibo.set(p.recibo, { estado: p.estado, motivo: p.motivo });
    }
  }
  return porRecibo;
}

// Guarda el comprobante elegido en la cola (copia el archivo a la carpeta de la app). Si ya había uno
// para el mismo recibo + cuenta, lo reemplaza (gana el último) y borra su copia.
// archivo: { uri, tipo: 'jpg' | 'pdf' } (ya reducido / validado, ver services/comprobantes).
export async function encolarComprobante({ numDep, ctaBco, archivo }) {
  const num = t(numDep);
  const cta = t(ctaBco);
  const db = await getDatabase();
  const parte = await db.getFirstAsync(
    "SELECT DOC_PRO FROM alCXC_ENC_DEP WHERE TRIM(NUM_DEP) = ? AND TRIM(CTA_BCO) = ? AND ORIGEN = 'RECIBO' LIMIT 1",
    [num, cta]
  );
  if (!parte) throw new Error(`El recibo ${num} (cuenta ${cta}) ya no está en el equipo.`);
  if (parte.DOC_PRO === 'S') {
    throw new Error(`El recibo ${num} ya fue procesado en el sistema: ya no se puede cambiar su comprobante.`);
  }
  const anterior = await db.getFirstAsync(
    'SELECT RUTA_ARCHIVO FROM COMPROBANTE_PENDIENTE WHERE NUM_DEP = ? AND CTA_BCO = ?',
    [num, cta]
  );
  const copia = await copiarACarpeta(archivo.uri, num, cta, archivo.tipo);
  try {
    await db.runAsync(
      `INSERT OR REPLACE INTO COMPROBANTE_PENDIENTE
         (NUM_DEP, CTA_BCO, RUTA_ARCHIVO, TIPO, ESTADO, INTENTOS, ULTIMO_ERROR, FECHA, PROXIMO_INTENTO)
       VALUES (?, ?, ?, ?, '${ESTADO_COLA.cola}', 0, NULL, ?, NULL)`,
      [num, cta, copia.uri, archivo.tipo, new Date().toISOString()]
    );
  } catch (e) {
    borrarArchivo(copia.uri);
    throw e;
  }
  if (anterior?.RUTA_ARCHIVO && anterior.RUTA_ARCHIVO !== copia.uri) borrarArchivo(anterior.RUTA_ARCHIVO);
}

// Comprobantes en cola cuyo recibo (esa parte) ya aceptó el servidor (ENVIADO = 1), más viejos primero.
export async function leerColaParaSubir(db) {
  return db.getAllAsync(
    `SELECT c.* FROM COMPROBANTE_PENDIENTE c
      WHERE c.ESTADO = '${ESTADO_COLA.cola}'
        AND EXISTS (SELECT 1 FROM alCXC_ENC_DEP e
                     WHERE TRIM(e.NUM_DEP) = c.NUM_DEP AND TRIM(e.CTA_BCO) = c.CTA_BCO
                       AND e.ORIGEN = 'RECIBO' AND e.ENVIADO = 1)
      ORDER BY c.FECHA`
  );
}

// Subido (incluye duplicado): la copia local se conserva para verlo sin conexión.
export async function marcarComprobanteSubido(db, numDep, ctaBco) {
  await db.runAsync(
    `UPDATE COMPROBANTE_PENDIENTE SET ESTADO = '${ESTADO_COLA.subido}', ULTIMO_ERROR = NULL, PROXIMO_INTENTO = NULL
      WHERE NUM_DEP = ? AND CTA_BCO = ?`,
    [numDep, ctaBco]
  );
  await db.runAsync(
    "UPDATE alCXC_ENC_DEP SET COMPROBANTE = 'S' WHERE TRIM(NUM_DEP) = ? AND TRIM(CTA_BCO) = ? AND ORIGEN = 'RECIBO'",
    [numDep, ctaBco]
  );
}

export async function marcarComprobanteRechazado(db, numDep, ctaBco, error) {
  await db.runAsync(
    `UPDATE COMPROBANTE_PENDIENTE
        SET ESTADO = '${ESTADO_COLA.rechazado}', ULTIMO_ERROR = ?, INTENTOS = INTENTOS + 1, PROXIMO_INTENTO = NULL
      WHERE NUM_DEP = ? AND CTA_BCO = ?`,
    [error, numDep, ctaBco]
  );
}

// Sigue en cola: guarda el error y cuándo volver a intentar (ISO).
export async function marcarComprobanteReintento(db, numDep, ctaBco, error, proximo) {
  await db.runAsync(
    `UPDATE COMPROBANTE_PENDIENTE SET ULTIMO_ERROR = ?, INTENTOS = INTENTOS + 1, PROXIMO_INTENTO = ?
      WHERE NUM_DEP = ? AND CTA_BCO = ?`,
    [error, proximo, numDep, ctaBco]
  );
}

// Fila de la cola de una parte (o null).
export async function getFilaComprobante(numDep, ctaBco) {
  const db = await getDatabase();
  return db.getFirstAsync('SELECT * FROM COMPROBANTE_PENDIENTE WHERE NUM_DEP = ? AND CTA_BCO = ?', [t(numDep), t(ctaBco)]);
}

// Guarda la copia bajada del servidor (Ver comprobante sin copia local) para verla después sin conexión.
// Solo si no hay nada en cola para esa parte (un comprobante en cola o rechazado es otro archivo).
export async function guardarCopiaServidor({ numDep, ctaBco, bytes, tipo }) {
  const num = t(numDep);
  const cta = t(ctaBco);
  const dir = carpeta();
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  const archivo = new File(dir, `${seguro(num)}__${seguro(cta)}__srv_${Date.now()}.${tipo}`);
  archivo.create();
  archivo.write(bytes);
  const db = await getDatabase();
  const fila = await db.getFirstAsync(
    'SELECT ESTADO, RUTA_ARCHIVO FROM COMPROBANTE_PENDIENTE WHERE NUM_DEP = ? AND CTA_BCO = ?',
    [num, cta]
  );
  if (!fila) {
    await db.runAsync(
      `INSERT INTO COMPROBANTE_PENDIENTE (NUM_DEP, CTA_BCO, RUTA_ARCHIVO, TIPO, ESTADO, INTENTOS, FECHA)
       VALUES (?, ?, ?, ?, '${ESTADO_COLA.subido}', 0, ?)`,
      [num, cta, archivo.uri, tipo, new Date().toISOString()]
    );
  } else if (fila.ESTADO === ESTADO_COLA.subido) {
    await db.runAsync('UPDATE COMPROBANTE_PENDIENTE SET RUTA_ARCHIVO = ?, TIPO = ? WHERE NUM_DEP = ? AND CTA_BCO = ?', [
      archivo.uri,
      tipo,
      num,
      cta,
    ]);
    if (fila.RUTA_ARCHIVO !== archivo.uri) borrarArchivo(fila.RUTA_ARCHIVO);
  }
  return archivo;
}

// Después de Cargar datos: borra de la cola (y sus archivos) los comprobantes de recibos que ya no
// están en el equipo, y los archivos de la carpeta que ninguna fila usa.
export async function limpiarComprobantesHuerfanos() {
  const db = await getDatabase();
  const huerfanos = await db.getAllAsync(
    `SELECT NUM_DEP, CTA_BCO, RUTA_ARCHIVO FROM COMPROBANTE_PENDIENTE c
      WHERE NOT EXISTS (SELECT 1 FROM alCXC_ENC_DEP e
                         WHERE TRIM(e.NUM_DEP) = c.NUM_DEP AND TRIM(e.CTA_BCO) = c.CTA_BCO AND e.ORIGEN = 'RECIBO')`
  );
  for (const h of huerfanos) {
    await db.runAsync('DELETE FROM COMPROBANTE_PENDIENTE WHERE NUM_DEP = ? AND CTA_BCO = ?', [h.NUM_DEP, h.CTA_BCO]);
    borrarArchivo(h.RUTA_ARCHIVO);
  }
  const dir = carpeta();
  if (!dir.exists) return;
  const usados = new Set(
    (await db.getAllAsync('SELECT RUTA_ARCHIVO FROM COMPROBANTE_PENDIENTE')).map((r) => nombreDe(r.RUTA_ARCHIVO))
  );
  for (const item of dir.list()) {
    if (item instanceof File && !usados.has(item.name)) {
      try {
        item.delete();
      } catch {
        // se intenta de nuevo en la próxima limpieza
      }
    }
  }
}
