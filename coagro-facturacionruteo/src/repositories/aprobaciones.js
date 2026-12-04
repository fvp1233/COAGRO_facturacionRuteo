// Aprobación en la web de recibos de cobro y notas de crédito enviados (tabla APROBACION_DOC,
// descargada con GET /fr/sync/aprobaciones en Datos > Cargar datos).
// "Aprobado" = revisado por la oficina en la web. NO es DOC_PRO (aplicado en el ERP): son
// estados independientes y no se mezclan.

// El servidor solo manda las aprobaciones de los últimos 60 días: un documento más viejo, aunque se
// haya aprobado, sale como pendiente (decisión del negocio: la tabla es auxiliar para créditos y cobros).

export const TIPO_APROBACION = { recibo: 'R', notaCredito: 'N' };

// Los textos se comparan sin espacios al inicio ni al final y sin distinguir mayúsculas.
export const normalizarTexto = (v) => (v == null ? '' : String(v).trim().toUpperCase());

// Reemplazo completo de la tabla (llamar dentro de una transacción).
// recibos: [{ NUM_DEP }]; notasCredito: [{ COD_CIA, COD_ZON, NUM_DEV }].
export async function guardarAprobaciones(db, { recibos, notasCredito }) {
  await db.runAsync('DELETE FROM APROBACION_DOC');
  const ins = await db.prepareAsync(
    'INSERT OR IGNORE INTO APROBACION_DOC (TIPO, COD_CIA, COD_ZON, NUM_DOC) VALUES (?, ?, ?, ?)'
  );
  try {
    for (const r of recibos) {
      await ins.executeAsync([TIPO_APROBACION.recibo, '', '', normalizarTexto(r.NUM_DEP)]);
    }
    for (const n of notasCredito) {
      await ins.executeAsync([
        TIPO_APROBACION.notaCredito,
        normalizarTexto(n.COD_CIA),
        normalizarTexto(n.COD_ZON),
        normalizarTexto(n.NUM_DEV),
      ]);
    }
  } finally {
    await ins.finalizeAsync();
  }
}

// Expresiones SQL (0/1) para saber si un documento está aprobado. numRec / cia / zon / numDev son
// expresiones SQL de la consulta que las usa.
export const sqlReciboAprobado = (numRec) =>
  `EXISTS (SELECT 1 FROM APROBACION_DOC a
            WHERE a.TIPO = '${TIPO_APROBACION.recibo}' AND a.NUM_DOC = UPPER(TRIM(COALESCE(${numRec}, ''))))`;

export const sqlNotaCreditoAprobada = (cia, zon, numDev) =>
  `EXISTS (SELECT 1 FROM APROBACION_DOC a
            WHERE a.TIPO = '${TIPO_APROBACION.notaCredito}'
              AND a.COD_CIA = UPPER(TRIM(COALESCE(${cia}, '')))
              AND a.COD_ZON = UPPER(TRIM(COALESCE(${zon}, '')))
              AND a.NUM_DOC = UPPER(TRIM(COALESCE(${numDev}, ''))))`;

// Estado de aprobación para mostrar: 'aprobado' | 'pendiente' | null (sin enviar: no aplica).
// Todo lo enviado que no está en la tabla se muestra pendiente, sin importar su antigüedad.
export function estadoAprobacion({ enviado, aprobado }) {
  if (!enviado) return null;
  return aprobado ? 'aprobado' : 'pendiente';
}

// Texto y tono (Etiqueta de HistorialComun) de cada estado.
export const ETIQUETA_APROBACION = {
  aprobado: { texto: 'Aprobado', tono: 'verde' },
  pendiente: { texto: 'Pendiente de aprobación', tono: 'ambar' },
};
