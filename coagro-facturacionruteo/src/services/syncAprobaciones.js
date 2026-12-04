import { getJson, ApiError } from './api';
import { PATHS } from '../config/api';
import { guardarAprobaciones, normalizarTexto } from '../repositories/aprobaciones';

// Descarga los recibos (de esta handheld) y notas de crédito (de sus rutas) APROBADOS en la web en
// los últimos 60 días. Respuesta: { result: { recibos: [{ CONSEC_DEP, NUM_DEP }],
// notasCredito: [{ COD_CIA, COD_ZON, NUM_DEV }] } }.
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

  const guardar = async (db) => {
    await guardarAprobaciones(db, { recibos, notasCredito });
    await db.runAsync("INSERT OR REPLACE INTO app_meta (key, value) VALUES ('sync_aprobaciones_at', ?)", [
      new Date().toISOString(),
    ]);
  };

  return { guardar, resumen: { recibos: recibos.length, notasCredito: notasCredito.length, omitidos } };
}
