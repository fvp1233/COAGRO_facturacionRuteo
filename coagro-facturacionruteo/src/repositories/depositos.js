import { getDatabase } from '../db/database';

// Recibos de cobro como depósitos (alCXC_ENC_DEP local; se suben con POST /fr/sync/enviar -> depositos).
// Cada pago a un documento es UN recibo (NUM_DEP = RUTA_CONSECUT_RT.RECIBO de la ruta). Si el cliente
// pagó a varias cuentas de banco, el recibo tiene una PARTE por cuenta: un encabezado en alCXC_ENC_DEP
// por cuenta, todos con el mismo NUM_DEP (el servidor los une por NUM_DEP + CTA_BCO), y en cada uno una
// línea por documento en alCXC_DET_DEP con lo que se pagó a esa cuenta. Cada forma de pago
// (COBRO_PAGO_DET) apunta a su parte con DEP_CIA + DEP_BCO + DEP_CTA + DEP_NUM.

const EPS = 0.005;

// Largos de las columnas de texto en el servidor (erpadmin.alCXC_DET_DEP / alCXC_ENC_DEP).
const LARGO_REF = 80;
const LARGO_NOTAS = 80;
const corta = (v, max) => (v == null ? null : String(v).slice(0, max));
const redondea = (n) => Math.round(n * 100) / 100;

// Transfer 365 y Link de pago van en MON_TRA junto con la transferencia; en REF llevan su monto para
// poder separarlas al leer el recibo del servidor: 'T365 <ref> $monto', 'LNK <ref> $monto'.
const PREFIJO_REF = { TRANSFER365: 'T365', LINK_PAGO: 'LNK' };
const FORMAS_EN_MON_TRA = ['TRANSFERENCIA', 'TRANSFER365', 'LINK_PAGO'];
// En REF van primero las formas electrónicas y al final los cheques: si REF se recorta (80
// caracteres), lo que se pierde es el detalle de cheques, que ya tiene su respaldo en MON_CHE.
const ORDEN_REF = { TRANSFERENCIA: 0, TRANSFER365: 1, LINK_PAGO: 2, DEPOSITO: 3, CHEQUE: 4 };

// Texto plano de REF (alCXC_DET_DEP): números de transferencia y boleta del depósito del cliente,
// Transfer 365, Link de pago y los cheques.
// Ej.: 'TRA 778899; T365 4455 $20.00; LNK AB12 $10.00; DEP 5566; CH 1234 BCO AGRICOLA CTA 5678 15/11/2026 $50.00'.
const textoRef = (filas) =>
  [...filas]
    .sort((a, b) => (ORDEN_REF[a.FORMA] ?? 9) - (ORDEN_REF[b.FORMA] ?? 9))
    .map((f) => {
      if (f.FORMA === 'TRANSFERENCIA') return f.NUM_TRANSACCION ? `TRA ${f.NUM_TRANSACCION}` : null;
      if (f.FORMA === 'DEPOSITO') return f.NUM_TRANSACCION ? `DEP ${f.NUM_TRANSACCION}` : null;
      if (PREFIJO_REF[f.FORMA]) {
        return `${PREFIJO_REF[f.FORMA]} ${f.NUM_TRANSACCION || '-'} $${Number(f.MONTO).toFixed(2)}`;
      }
      if (f.FORMA === 'CHEQUE') {
        return [
          `CH ${f.NUM_CHEQUE ?? ''}`.trim(),
          f.BANCO_CHEQUE ? `BCO ${f.BANCO_CHEQUE}` : null,
          f.NUM_CUENTA ? `CTA ${f.NUM_CUENTA}` : null,
          f.FECHA_CHEQUE,
          `$${Number(f.MONTO).toFixed(2)}`,
        ]
          .filter(Boolean)
          .join(' ');
      }
      return null;
    })
    .filter(Boolean)
    .join('; ');

// Partes de recibo pendientes de enviar, en el formato de POST /fr/sync/enviar -> depositos: un
// depósito por cuenta (un recibo repartido en dos cuentas da dos depósitos con el mismo NUM_DEP; uno
// de una sola cuenta, el mismo JSON de siempre). Solo van las partes sin enviar: si un envío se cortó a
// la mitad, el siguiente manda únicamente las que faltaban (y reenviar una ya guardada es inofensivo).
// Las líneas se agrupan por documento (el servidor rechaza un NUM_DOC repetido): MON_EFE (efectivo),
// MON_CHE (cheques), MON_DEP (depósito del cliente), MON_TRA (transferencia + Transfer 365 + Link de
// pago) y REF. MON_DEP y MON_TRA
// solo van si tienen monto. MON_DEP del encabezado = suma de las líneas de ESA cuenta.
// Solo se envían los recibos (ORIGEN 'RECIBO', NUM_DEP = RERT_<ruta>_<n>): los depósitos de pruebas
// con el diseño anterior (ORIGEN 'PAGO' / 'DEPOSITO', NUM_DEP = boleta o transferencia) ya no aplican,
// no se envían ni cuentan como pendientes (no bloquean Cargar datos).
export async function leerDepositosPendientes(db) {
  const encabezados = await db.getAllAsync(
    "SELECT * FROM alCXC_ENC_DEP WHERE ENVIADO = 0 AND ORIGEN = 'RECIBO' ORDER BY FEC_DEP"
  );
  const depositos = [];
  for (const e of encabezados) {
    const filas = await db.getAllAsync(
      `SELECT d.FORMA, d.MONTO, d.NUM_CHEQUE, d.NUM_CUENTA, d.FECHA_CHEQUE, d.NUM_TRANSACCION, d.BANCO_CHEQUE, p.NUM_DOC
         FROM COBRO_PAGO_DET d JOIN COBRO_PAGO p ON p.ID = d.ID_PAGO
        WHERE d.DEP_CIA = ? AND d.DEP_BCO = ? AND d.DEP_CTA = ? AND d.DEP_NUM = ?
        ORDER BY p.NUM_DOC, d.ID_PAGO, d.LINEA`,
      [e.COD_CIA, e.COD_BCO, e.CTA_BCO, e.NUM_DEP]
    );
    if (!filas.length) continue;

    const porDoc = new Map();
    for (const f of filas) {
      const l = porDoc.get(f.NUM_DOC) ?? { NUM_DOC: f.NUM_DOC, MON_EFE: 0, MON_CHE: 0, MON_DEP: 0, MON_TRA: 0, filas: [] };
      const monto = Number(f.MONTO ?? 0);
      if (f.FORMA === 'EFECTIVO') l.MON_EFE += monto;
      else if (f.FORMA === 'CHEQUE') l.MON_CHE += monto;
      else if (f.FORMA === 'DEPOSITO') l.MON_DEP += monto;
      else if (FORMAS_EN_MON_TRA.includes(f.FORMA)) l.MON_TRA += monto;
      l.filas.push(f);
      porDoc.set(f.NUM_DOC, l);
    }
    const lineas = [...porDoc.values()].map((l) => ({
      NUM_DOC: l.NUM_DOC,
      MON_EFE: redondea(l.MON_EFE),
      MON_CHE: redondea(l.MON_CHE),
      ...(l.MON_DEP > EPS ? { MON_DEP: redondea(l.MON_DEP) } : {}),
      ...(l.MON_TRA > EPS ? { MON_TRA: redondea(l.MON_TRA) } : {}),
      // REF admite 80 caracteres: con muchos cheques se recorta (el detalle completo queda en el equipo).
      REF: corta(textoRef(l.filas), LARGO_REF) || null,
    }));
    const total = redondea(
      lineas.reduce((s, l) => s + l.MON_EFE + l.MON_CHE + (l.MON_DEP ?? 0) + (l.MON_TRA ?? 0), 0)
    );
    if (total <= EPS) continue;

    depositos.push({
      encabezado: {
        COD_CIA: e.COD_CIA,
        COD_BCO: e.COD_BCO,
        CTA_BCO: e.CTA_BCO,
        NUM_DEP: e.NUM_DEP,
        MON_DEP: total,
        FEC_DEP: e.FEC_DEP,
        IND_MON: e.IND_MON,
        NOTAS: corta(e.NOTAS, LARGO_NOTAS),
        // Sin procesar: lo cambia después el proceso de la web.
        DOC_PRO: 'N',
      },
      lineas,
    });
  }
  return depositos;
}

// --- Recibos pendientes del servidor (GET /fr/sync/recibosPendientes) ------------------------------
// DOC_PRO del recibo en el servidor: 'N' = pendiente (control aún no lo aplica en el ERP), 'S' =
// aplicado. El servidor solo manda los 'N' de esta handheld. Se guarda localmente en
// alCXC_ENC_DEP.DOC_PRO: los 'S' ya no se descuentan del saldo del documento (ver repositories/cobros).

const t = (v) => (v == null ? '' : String(v).trim());
const num = (v) => Number(v ?? 0) || 0;
const WHERE_RECIBO = 'COD_CIA = ? AND COD_BCO = ? AND CTA_BCO = ? AND NUM_DEP = ?';
// COMPROBANTE de una parte del recibo en el servidor: 'S' (ya tiene) | 'N'.
const comprobanteServidor = (r) => (t(r?.COMPROBANTE).toUpperCase() === 'S' ? 'S' : 'N');

// Formas de pago de una línea de alCXC_DET_DEP. Los números de transferencia / boleta y el detalle de
// los cheques salen de REF ('TRA 778899; DEP 5566; CH 1234 BCO X CTA 5678 11/11/2026 $100.00'). Si REF
// se recortó (80 caracteres) y no cuadra con MON_CHE, lo que falte va en un cheque sin detalle.
export function formasDeLinea(l) {
  const partes = t(l.REF).split(';').map((x) => x.trim()).filter(Boolean);
  const tra = partes.map((x) => /^TRA (\S+)$/.exec(x)?.[1]).find(Boolean) ?? null;
  const dep = partes.map((x) => /^DEP (\S+)$/.exec(x)?.[1]).find(Boolean) ?? null;
  const cheques = partes
    .map((x) => /^CH (\S*)(?: BCO (.+?))?(?: CTA (\S+))?(?: (\d{2}\/\d{2}\/\d{4}))? \$([\d.]+)$/.exec(x))
    .filter(Boolean)
    .map((m) => ({
      forma: 'CHEQUE',
      monto: num(m[5]),
      numeroCheque: m[1] || null,
      banco: m[2] ?? null,
      cuenta: m[3] ?? null,
      fecha: m[4] ?? null,
    }));

  const formas = [];
  if (num(l.MON_EFE) > EPS) formas.push({ forma: 'EFECTIVO', monto: num(l.MON_EFE) });
  const totalCheques = num(l.MON_CHE);
  if (totalCheques > EPS) {
    let detallados = 0;
    for (const c of cheques) {
      if (detallados + c.monto > totalCheques + EPS) break;
      formas.push(c);
      detallados += c.monto;
    }
    if (totalCheques - detallados > EPS) formas.push({ forma: 'CHEQUE', monto: redondea(totalCheques - detallados) });
  }
  // MON_TRA = transferencia + Transfer 365 + Link de pago. Las dos últimas traen su monto en REF; lo que
  // quede es la transferencia (si REF se recortó, lo no detallado también queda como transferencia).
  const totalTra = num(l.MON_TRA);
  if (totalTra > EPS) {
    let detallados = 0;
    for (const e of electronicasDeRef(partes)) {
      if (detallados + e.monto > totalTra + EPS) break;
      formas.push(e);
      detallados += e.monto;
    }
    if (totalTra - detallados > EPS) {
      formas.push({ forma: 'TRANSFERENCIA', monto: redondea(totalTra - detallados), transaccion: tra });
    }
  }
  if (num(l.MON_DEP) > EPS) formas.push({ forma: 'DEPOSITO', monto: num(l.MON_DEP), transaccion: dep });
  return formas;
}

// Transfer 365 ('T365 <ref> $monto') y Link de pago ('LNK <ref> $monto') de las partes de REF.
function electronicasDeRef(partes) {
  const forma = { T365: 'TRANSFER365', LNK: 'LINK_PAGO' };
  return partes
    .map((x) => /^(T365|LNK) (\S+) \$([\d.]+)$/.exec(x))
    .filter(Boolean)
    .map((m) => ({ forma: forma[m[1]], monto: num(m[3]), transaccion: m[2] === '-' ? null : m[2] }));
}

// Borra del equipo un recibo completo (todas sus partes, una por cuenta) con sus pagos
// (COBRO_PAGO + COBRO_PAGO_DET).
async function borrarRecibo(db, numero) {
  const pagos = await db.getAllAsync('SELECT DISTINCT ID_PAGO FROM COBRO_PAGO_DET WHERE DEP_NUM = ?', [numero]);
  for (const { ID_PAGO } of pagos) {
    await db.runAsync('DELETE FROM COBRO_PAGO_DET WHERE ID_PAGO = ?', [ID_PAGO]);
    await db.runAsync('DELETE FROM COBRO_PAGO WHERE ID = ?', [ID_PAGO]);
  }
  await db.runAsync("DELETE FROM alCXC_ENC_DEP WHERE NUM_DEP = ? AND ORIGEN = 'RECIBO'", [numero]);
}

// Guarda en el equipo un recibo pendiente que llegó del servidor y no estaba (reinstalación, otro
// equipo de la misma handheld). partes: las entradas del servidor con ese NUM_DEP, una por cuenta.
// Se guarda un encabezado por parte y UN pago por documento (aunque se haya pagado en varias
// cuentas), con las formas de pago de cada parte apuntando a la suya: así el recibo sale una vez y
// el saldo del documento se descuenta una vez.
async function insertarReciboServidor(db, partes) {
  const [primera] = partes;
  const numero = t(primera.NUM_DEP);
  const fecha = t(primera.FEC_DEP);
  const moneda = t(primera.IND_MON) === 'D' ? 'D' : 'L';
  const porDoc = new Map();
  for (const r of partes) {
    const llave = [t(r.COD_CIA), t(r.COD_BCO), t(r.CTA_BCO), numero];
    await db.runAsync(
      `INSERT OR REPLACE INTO alCXC_ENC_DEP
         (COD_CIA, COD_BCO, CTA_BCO, NUM_DEP, FEC_DEP, IND_MON, NOTAS, ORIGEN, ENVIADO, CONSEC_DEP, DOC_PRO, COMPROBANTE)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'RECIBO', 1, ?, 'N', ?)`,
      [...llave, fecha, moneda, r.NOTAS ?? null, r.CONSEC_DEP ?? null, comprobanteServidor(r)]
    );
    for (const l of Array.isArray(r.lineas) ? r.lineas : []) {
      const formas = formasDeLinea(l);
      if (!formas.length) continue;
      const clave = [t(l.COD_TIP_DC), t(l.NUM_DOC), t(l.COD_CLT), t(l.COD_ZON)].join('|');
      const doc = porDoc.get(clave) ?? { linea: l, formas: [] };
      for (const f of formas) doc.formas.push({ ...f, llave });
      porDoc.set(clave, doc);
    }
  }

  for (const { linea: l, formas } of porDoc.values()) {
    const res = await db.runAsync(
      `INSERT INTO COBRO_PAGO (COD_CIA, COD_CLT, COD_ZON, COD_TIP_DC, NUM_DOC, MONEDA, FECHA, MONTO, ENVIADO, NUM_REC)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`,
      [
        formas[0].llave[0] || null,
        t(l.COD_CLT),
        t(l.COD_ZON),
        t(l.COD_TIP_DC),
        t(l.NUM_DOC),
        moneda,
        fecha,
        redondea(formas.reduce((s, f) => s + f.monto, 0)),
        numero,
      ]
    );
    let linea = 1;
    for (const f of formas) {
      const llave = f.llave;
      await db.runAsync(
        `INSERT INTO COBRO_PAGO_DET
           (ID_PAGO, LINEA, FORMA, MONTO, NUM_CHEQUE, NUM_CUENTA, BANCO_CHEQUE, FECHA_CHEQUE, NUM_TRANSACCION,
            COD_CIA, COD_BCO, DEP_CIA, DEP_BCO, DEP_CTA, DEP_NUM)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          res.lastInsertRowId,
          linea++,
          f.forma,
          f.monto,
          f.numeroCheque ?? null,
          f.forma === 'CHEQUE' ? f.cuenta ?? null : llave[2],
          f.forma === 'CHEQUE' ? f.banco ?? null : null,
          f.fecha ?? null,
          f.transaccion ?? null,
          llave[0] || null,
          llave[1],
          ...llave,
        ]
      );
    }
  }
}

// Cuadra los recibos del equipo con los pendientes del servidor, como parte de "Cargar datos" (lo que
// estaba pendiente de enviar ya se envió antes de cargar). El servidor manda UNA entrada por parte del
// recibo (mismo NUM_DEP, distinta CTA_BCO) y control puede aplicar cada parte por separado:
// - Parte enviada que el servidor manda: sigue pendiente (DOC_PRO 'N').
// - Parte enviada que el servidor ya no manda: control la aplicó (DOC_PRO 'S'; ya no se descuenta del
//   saldo, ver pagos.getAbonosCliente).
// - Recibo con TODAS sus partes aplicadas: se borra del equipo, salvo los de hoy, que se conservan
//   (marcados 'S') para poder reimprimirlos.
// - Recibo del servidor que el equipo no tiene (ninguna parte con ese NUM_DEP): se agrega completo.
export async function sincronizarRecibos(db, recibos) {
  const delServidor = new Map(recibos.map((r) => [`${t(r.CTA_BCO)}|${t(r.NUM_DEP)}`, r]));
  const locales = await db.getAllAsync(
    "SELECT COD_CIA, COD_BCO, CTA_BCO, NUM_DEP FROM alCXC_ENC_DEP WHERE ORIGEN = 'RECIBO' AND ENVIADO = 1"
  );
  const porNumero = new Map();
  for (const e of locales) {
    if (!porNumero.has(e.NUM_DEP)) porNumero.set(e.NUM_DEP, []);
    porNumero.get(e.NUM_DEP).push(e);
  }

  for (const [numero, partes] of porNumero) {
    let pendientes = 0;
    for (const e of partes) {
      const llave = [e.COD_CIA, e.COD_BCO, e.CTA_BCO, e.NUM_DEP];
      const clave = `${t(e.CTA_BCO)}|${t(e.NUM_DEP)}`;
      const delSrv = delServidor.get(clave);
      const sigue = Boolean(delSrv);
      if (sigue) pendientes += 1;
      delServidor.delete(clave);
      // COMPROBANTE: el del servidor si la parte sigue pendiente; si ya no viene, el último conocido.
      await db.runAsync(
        `UPDATE alCXC_ENC_DEP SET DOC_PRO = ?, COMPROBANTE = COALESCE(?, COMPROBANTE) WHERE ${WHERE_RECIBO}`,
        [sigue ? 'N' : 'S', sigue ? comprobanteServidor(delSrv) : null, ...llave]
      );
    }
    if (pendientes) continue;
    const deHoy = await db.getFirstAsync(
      `SELECT 1 AS x FROM COBRO_PAGO p JOIN COBRO_PAGO_DET d ON d.ID_PAGO = p.ID
        WHERE d.DEP_NUM = ? AND date(p.FECHA) = date('now', 'localtime')
        LIMIT 1`,
      [numero]
    );
    if (!deHoy) await borrarRecibo(db, numero);
  }

  // Partes que el equipo no tiene, juntas por recibo. Si el equipo ya tiene alguna parte de ese
  // número (aunque sea sin enviar), no se agrega nada: el del equipo tiene más detalle.
  const nuevos = new Map();
  for (const r of delServidor.values()) {
    const numero = t(r.NUM_DEP);
    if (!nuevos.has(numero)) nuevos.set(numero, []);
    nuevos.get(numero).push(r);
  }
  for (const [numero, partes] of nuevos) {
    const existe = await db.getFirstAsync(
      "SELECT 1 AS x FROM alCXC_ENC_DEP WHERE NUM_DEP = ? AND ORIGEN = 'RECIBO' LIMIT 1",
      [numero]
    );
    if (!existe) await insertarReciboServidor(db, partes);
  }
}

// Marca como enviados los pagos cuyo recibo ya se envió.
export async function marcarPagosEnviados(db) {
  await db.runAsync(
    `UPDATE COBRO_PAGO SET ENVIADO = 1
      WHERE ENVIADO = 0
        AND NOT EXISTS (
          SELECT 1 FROM COBRO_PAGO_DET d
            LEFT JOIN alCXC_ENC_DEP e
                   ON e.COD_CIA = d.DEP_CIA AND e.COD_BCO = d.DEP_BCO AND e.CTA_BCO = d.DEP_CTA AND e.NUM_DEP = d.DEP_NUM
           WHERE d.ID_PAGO = COBRO_PAGO.ID AND COALESCE(e.ENVIADO, 0) = 0)`
  );
}
