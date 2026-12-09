import { getJson, ApiError } from './api';
import { PATHS } from '../config/api';
import { guardarAprobaciones, normalizarTexto } from '../repositories/aprobaciones';
import { guardarDescuentosServidor } from '../repositories/descuentoAprobacion';
import { getDatabase } from '../db/database';

// Descarga los recibos (de esta handheld) y notas de crédito (de sus rutas) APROBADOS en la web en
// los últimos 60 días. Respuesta: { result: { recibos: [{ CONSEC_DEP, NUM_DEP }],
// notasCredito: [{ COD_CIA, COD_ZON, NUM_DEV }], descuentos: [{ ID, COD_CIA, COD_ZON, NUM_PED, COD_CLT,
// TIP_DOC, ESTADO, FECHA_RECIBIDO, FECHA_RESUELTO }] } }. descuentos = pedidos / cotizaciones con
// descuento sobre el tope (aprobación del supervisor), todos los estados; si no viene (backend
// anterior) la tabla DESCUENTO_APROBACION no se toca.
// resumen.rechazadosNuevos: NUM_PED que pasaron a rechazado desde la última carga (para avisar).
// Solo descarga y valida: no toca la base. Devuelve { guardar(db), resumen }; DatosScreen llama
// guardar dentro de UNA transacción con el resto de la carga: borra APROBACION_DOC y la vuelve a
// llenar con lo recibido. Si falla (success = false, formato, red), DatosScreen no llama guardar y la
// tabla conserva lo anterior.
export async function descargarAprobaciones() {
  const json = await getJson(PATHS.syncAprobaciones);
  const data = json?.result;
  if (!data || !Array.isArray(data.recibos) || !Array.isArray(data.notasCredito)) {
    throw new ApiError('La respuesta del servidor no tiene el formato esperado (aprobaciones).');
  }
  const recibos = data.recibos.filter((r) => r && normalizarTexto(r.NUM_DEP) !== '');
  const notasCredito = data.notasCredito.filter((n) => n && normalizarTexto(n.NUM_DEV) !== '');
  const omitidos = data.recibos.length + data.notasCredito.length - recibos.length - notasCredito.length;
  const descuentos = Array.isArray(data.descuentos)
    ? data.descuentos.filter((d) => d && normalizarTexto(d.NUM_PED) !== '' && normalizarTexto(d.COD_ZON) !== '')
    : null;

  // Rechazados que el equipo aún no tenía como rechazados.
  let rechazadosNuevos = [];
  if (descuentos) {
    const db = await getDatabase();
    const locales = await db.getAllAsync("SELECT COD_ZON, NUM_PED FROM DESCUENTO_APROBACION WHERE ESTADO = 'N'");
    const yaRechazados = new Set(locales.map((f) => `${f.COD_ZON}|${f.NUM_PED}`));
    rechazadosNuevos = descuentos
      .filter((d) => normalizarTexto(d.ESTADO) === 'N')
      .filter((d) => !yaRechazados.has(`${String(d.COD_ZON).trim()}|${String(d.NUM_PED).trim()}`))
      .map((d) => String(d.NUM_PED).trim());
  }

  const guardar = async (db) => {
    await guardarAprobaciones(db, { recibos, notasCredito });
    if (descuentos) await guardarDescuentosServidor(db, descuentos);
    await db.runAsync("INSERT OR REPLACE INTO app_meta (key, value) VALUES ('sync_aprobaciones_at', ?)", [
      new Date().toISOString(),
    ]);
  };

  return {
    guardar,
    resumen: {
      recibos: recibos.length,
      notasCredito: notasCredito.length,
      descuentos: descuentos?.length ?? null,
      rechazadosNuevos,
      omitidos,
    },
  };
}
