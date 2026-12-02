import { getJson, ApiError } from './api';
import { PATHS } from '../config/api';

// Del servidor llegan campos de SQL Server (a veces con espacios al final): se limpian.
const text = (v) => (v === null || v === undefined ? null : String(v).trim());
const textOr = (v, fallback = '') => text(v) ?? fallback;
const num = (v) => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
const entero = (v) => {
  const n = num(v);
  return Number.isInteger(n) ? n : null;
};
// Fechas como 'YYYY-MM-DD' (si el servidor manda datetime '2026-12-01T00:00:00' se recorta).
const fecha = (v) => {
  const t = textOr(v);
  return /^\d{4}-\d{2}-\d{2}/.test(t) ? t.slice(0, 10) : null;
};

const COLUMNAS = [
  'ID', 'CLIENTE', 'ALCANCE', 'VALOR', 'DESCUENTO_MAX', 'PRECIO_ESPECIAL', 'CANTIDAD_MIN',
  'FECHA_INICIO', 'FECHA_FIN', 'ACTIVA', 'FECHA_MODIFICACION',
];
const SQL = `INSERT OR REPLACE INTO FR_CONDICION_CLIENTE (${COLUMNAS.join(', ')}) VALUES (${COLUMNAS.map(() => '?').join(', ')})`;

// Descarga las condiciones comerciales por cliente de la web (FR_CONDICION_CLIENTE). Respuesta:
//   { result: { condiciones: [{ ID, CLIENTE, ALCANCE, VALOR, DESCUENTO_MAX, PRECIO_ESPECIAL,
//                               CANTIDAD_MIN, FECHA_INICIO, FECHA_FIN, ACTIVA, FECHA_MODIFICACION }] } }
// Solo llegan las activas, vigentes o futuras, de los clientes de las rutas de la handheld.
// Con success = false getJson lanza el error (con sus errors) y la carga se detiene sin tocar la base.
// Solo descarga y valida: no toca la base. Devuelve { guardar(db), resumen }; DatosScreen llama
// guardar dentro de UNA transacción con el resto de la carga (o se guarda todo o no se toca nada).
export async function descargarCondicionesCliente() {
  const json = await getJson(PATHS.syncCondicionesCliente);
  const data = json?.result;
  const raw = Array.isArray(data) ? data : data?.condiciones;
  if (!Array.isArray(raw)) {
    throw new ApiError('La respuesta del servidor no tiene el formato esperado (condiciones de cliente).');
  }
  // Se descartan filas sin sus campos obligatorios o que no dan ningún beneficio.
  const condiciones = raw.filter(
    (c) =>
      c &&
      typeof c === 'object' &&
      entero(c.ID) != null &&
      textOr(c.CLIENTE) !== '' &&
      textOr(c.ALCANCE) !== '' &&
      textOr(c.VALOR) !== '' &&
      fecha(c.FECHA_INICIO) != null &&
      (num(c.DESCUENTO_MAX) != null || num(c.PRECIO_ESPECIAL) != null)
  );
  const omitidos = raw.length - condiciones.length;

  const guardar = async (db) => {
    // Se reemplaza completa: lo que se borró o desactivó en la web ya no viene.
    await db.runAsync('DELETE FROM FR_CONDICION_CLIENTE');
    const sql = await db.prepareAsync(SQL);
    try {
      for (const c of condiciones) {
        await sql.executeAsync([
          entero(c.ID),
          textOr(c.CLIENTE),
          textOr(c.ALCANCE).toUpperCase(),
          textOr(c.VALOR),
          num(c.DESCUENTO_MAX),
          num(c.PRECIO_ESPECIAL),
          entero(c.CANTIDAD_MIN),
          fecha(c.FECHA_INICIO),
          fecha(c.FECHA_FIN),
          textOr(c.ACTIVA, 'S').toUpperCase() || 'S',
          text(c.FECHA_MODIFICACION),
        ]);
      }
    } finally {
      await sql.finalizeAsync();
    }
    await db.runAsync("INSERT OR REPLACE INTO app_meta (key, value) VALUES ('sync_condiciones_cliente_at', ?)", [
      new Date().toISOString(),
    ]);
  };

  return { guardar, resumen: { condiciones: condiciones.length, omitidos } };
}
