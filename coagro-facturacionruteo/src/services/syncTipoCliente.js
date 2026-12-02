import { getJson, ApiError } from './api';
import { PATHS } from '../config/api';

// Del servidor llegan campos de SQL Server (a veces con espacios al final): se limpian.
const text = (v) => (v === null || v === undefined ? null : String(v).trim());
const textOr = (v, fallback = '') => text(v) ?? fallback;

// Descarga el catálogo de tipos de cliente de la web (erpadmin.alFAC_TIPO_CLI). Respuesta:
//   { result: { tiposCliente: [{ CODIGO, COD_CIA, DESCRIPCION }] } }
// Es el catálogo de CLIENTE_CIA.TIPO_CLI (y de las promociones con DESTINO 'K'). NO es el
// `tiposCliente` de /fr/sync/clientes (alFAC_TIP_CLT, para COD_TIP_CL), que no se toca aquí.
// Con success = false getJson lanza el error (con sus errors) y la carga se detiene sin tocar la base.
// Solo descarga y valida: no toca la base. Devuelve { guardar(db), resumen }; DatosScreen llama
// guardar dentro de UNA transacción con el resto de la carga (o se guarda todo o no se toca nada).
export async function descargarTiposCliente() {
  const json = await getJson(PATHS.syncTipoCliente);
  const data = json?.result;
  const raw = Array.isArray(data) ? data : data?.tiposCliente;
  if (!Array.isArray(raw)) {
    throw new ApiError('La respuesta del servidor no tiene el formato esperado (tipos de cliente).');
  }
  // Se descartan filas sin código o sin descripción; un código repetido se queda con la última.
  const validos = raw.filter(
    (t) => t && typeof t === 'object' && textOr(t.CODIGO) !== '' && textOr(t.DESCRIPCION) !== ''
  );
  const tipos = [...new Map(validos.map((t) => [textOr(t.CODIGO), t])).values()];
  const omitidos = raw.length - validos.length;

  const guardar = async (db) => {
    // Se reemplaza completo con el catálogo del servidor.
    await db.runAsync('DELETE FROM alFAC_TIPO_CLI');
    const sql = await db.prepareAsync('INSERT OR REPLACE INTO alFAC_TIPO_CLI (CODIGO, COD_CIA, DESCRIPCION) VALUES (?, ?, ?)');
    try {
      for (const t of tipos) await sql.executeAsync([textOr(t.CODIGO), text(t.COD_CIA), textOr(t.DESCRIPCION)]);
    } finally {
      await sql.finalizeAsync();
    }
    await db.runAsync("INSERT OR REPLACE INTO app_meta (key, value) VALUES ('sync_tipo_cliente_at', ?)", [
      new Date().toISOString(),
    ]);
  };

  return { guardar, resumen: { tipos: tipos.length, omitidos } };
}
