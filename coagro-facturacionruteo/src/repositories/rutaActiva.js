import { getDatabase } from '../db/database';

const text = (v) => (v === null || v === undefined ? null : String(v).trim() || null);
const pad = (n) => String(n).padStart(2, '0');
// 'YYYY-MM-DD' de hoy en el equipo (hora local).
const hoyLocal = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
// '15/12/2026' de 'YYYY-MM-DD'.
const fechaCorta = (v) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v ?? ''));
  return m ? `${m[3]}/${m[2]}/${m[1]}` : String(v ?? '');
};
const MAX_DIAS_HISTORIAL = 60;

// ---------- Rutas reasignadas (Fase 3) ----------
// Un supervisor puede prestar una ruta de otra handheld a esta por unas fechas. Mientras está vigente,
// el login / la sesión la traen en rutas[] con REASIGNADA 'S', HANDHELD_ORIGEN y REASIGNADA_HASTA, y se
// trabaja como una ruta propia (clientes, pedidos y consecutivos de esa ruta llegan con Cargar datos).
// Al vencer, el servidor deja de mandarla. Como RUTA_ARTICULO_RT la conserva hasta la siguiente carga,
// aquí se guarda el historial (app_meta.rutas_reasignadas = { RUTA: { hasta, origen, id, descripcion } })
// para ocultarla en cuanto vence y avisar si quedan documentos suyos sin enviar.

async function leerReasignadas(db) {
  const row = await db.getFirstAsync("SELECT value FROM app_meta WHERE key = 'rutas_reasignadas'");
  try {
    const v = JSON.parse(row?.value ?? 'null');
    return v && typeof v === 'object' ? v : {};
  } catch {
    return {};
  }
}

// Actualiza el historial con las rutas del último login / sesión. Las reasignadas se guardan (o
// renuevan); las que ya no vienen se conservan unos días (para saber que vencieron); si una vuelve como
// ruta propia (sin REASIGNADA), sale del historial. Nunca lanza.
export async function registrarRutasReasignadas(rutasSesion) {
  try {
    const db = await getDatabase();
    const previas = await leerReasignadas(db);
    const lista = Array.isArray(rutasSesion) ? rutasSesion : [];
    const propias = new Set(lista.filter((r) => text(r?.REASIGNADA) !== 'S').map((r) => text(r?.RUTA)));
    const limite = (() => {
      const d = new Date();
      d.setDate(d.getDate() - MAX_DIAS_HISTORIAL);
      return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    })();
    const nuevas = {};
    for (const [ruta, info] of Object.entries(previas)) {
      if (propias.has(ruta)) continue;
      if (info?.hasta && info.hasta < limite) continue;
      nuevas[ruta] = info;
    }
    for (const r of lista) {
      if (text(r?.REASIGNADA) !== 'S' || !text(r?.RUTA)) continue;
      nuevas[text(r.RUTA)] = {
        hasta: text(r.REASIGNADA_HASTA)?.slice(0, 10) ?? null,
        origen: text(r.HANDHELD_ORIGEN),
        id: r.REASIGNACION_ID ?? null,
        descripcion: text(r.DESCRIPCION),
      };
    }
    await db.runAsync("INSERT OR REPLACE INTO app_meta (key, value) VALUES ('rutas_reasignadas', ?)", [
      JSON.stringify(nuevas),
    ]);
  } catch {
    // sin historial: las rutas se muestran como vengan
  }
}

// true si la reasignación ya no aplica: pasó su fecha final o la última sesión (con rutas) ya no la trae.
function reasignacionVencida(codigo, info, sesion) {
  if (!info) return false;
  if (info.hasta && info.hasta < hoyLocal()) return true;
  return sesion.length > 0 && !sesion.some((r) => text(r.RUTA) === codigo);
}

// Documentos sin enviar de una ruta (todas las tablas que se envían y guardan la ruta). Nunca lanza.
const TABLAS_POR_RUTA = [
  ['alFAC_ENC_PED', 'COD_ZON'],
  ['COTIZACION_APROBACION', 'COD_ZON'],
  ['alFAC_ENC_DEV', 'COD_ZON'],
  ['alFAC_ENC_INV', 'COD_ZON'],
  ['COBRO_PAGO', 'COD_ZON'],
  ['VISITA', 'RUTA'],
  ['CLIENTE_UBICACION', 'RUTA'],
  ['PROMOCIONAL', 'RUTA'],
  ['CLIENTE_CAMBIO', 'RUTA'],
];
async function pendientesDeRuta(db, ruta) {
  let total = 0;
  for (const [tabla, columna] of TABLAS_POR_RUTA) {
    try {
      const r = await db.getFirstAsync(`SELECT COUNT(*) AS n FROM ${tabla} WHERE ENVIADO = 0 AND ${columna} = ?`, [ruta]);
      total += Number(r?.n) || 0;
    } catch {
      // tabla sin crear en esta versión de la base
    }
  }
  return total;
}

// Avisos de rutas reasignadas para el inicio del vendedor: [{ ruta, descripcion, hasta, hastaTexto,
// pendientes, vencida }]. Vigentes siempre; vencidas solo si les quedan documentos sin enviar.
export async function getAvisosReasignacion() {
  const db = await getDatabase();
  const [reasignadas, sesion] = await Promise.all([leerReasignadas(db), getRutasSesion(db)]);
  const avisos = [];
  for (const [ruta, info] of Object.entries(reasignadas)) {
    const vencida = reasignacionVencida(ruta, info, sesion);
    const pendientes = await pendientesDeRuta(db, ruta);
    if (vencida && !pendientes) continue;
    avisos.push({
      ruta,
      descripcion: info?.descripcion ?? null,
      hasta: info?.hasta ?? null,
      hastaTexto: info?.hasta ? fechaCorta(info.hasta) : '',
      pendientes,
      vencida,
    });
  }
  return avisos.sort((a, b) => String(a.hasta).localeCompare(String(b.hasta)));
}

// Rutas de la handheld del último login/sesión (app_meta.mobile_sesion). [] si no hay.
async function getRutasSesion(db) {
  const row = await db.getFirstAsync("SELECT value FROM app_meta WHERE key = 'mobile_sesion'");
  try {
    const rutas = JSON.parse(row?.value ?? 'null')?.rutas;
    return Array.isArray(rutas) ? rutas.filter((r) => text(r?.RUTA)) : [];
  } catch {
    return [];
  }
}

// Rutas de la handheld con su grupo de artículos y bodegas:
//   { codigo, descripcion, label, grupoArticulo, bodega, bodegaErp, reasignada, reasignadaHasta,
//     handheldOrigen, etiquetaReasignada }
// Las reasignadas (prestadas por un supervisor) llevan "(reasignada hasta DD/MM/YYYY)" en el label y
// se tratan como propias; las que ya vencieron no se devuelven (ver registrarRutasReasignadas).
// bodega = código de ruteo (alias); bodegaErp = bodega real del ERP (la que se cruza con existencias).
// Salen de RUTA_ARTICULO_RT (Cargar datos); si aún no se cargaron, del último login/sesión.
export async function getRutasHandheld() {
  const db = await getDatabase();
  const [sesion, reasignadas] = await Promise.all([getRutasSesion(db), leerReasignadas(db)]);
  const descripcionSesion = new Map(sesion.map((r) => [text(r.RUTA), text(r.DESCRIPCION)]));

  let rows = await db.getAllAsync(
    `SELECT r.RUTA, r.GRUPO_ARTICULO, r.BODEGA, r.BODEGA_ERP, rt.DESCRIPCION
       FROM RUTA_ARTICULO_RT r
       LEFT JOIN RUTA_RT rt ON rt.RUTA = r.RUTA
      ORDER BY r.RUTA`
  );
  if (rows.length === 0) {
    rows = [...sesion].sort((a, b) => String(a.RUTA).localeCompare(String(b.RUTA)));
  }

  const lista = [];
  for (const r of rows) {
    const codigo = text(r.RUTA);
    const info = reasignadas[codigo] ?? null;
    if (reasignacionVencida(codigo, info, sesion)) continue;
    const descripcion = text(r.DESCRIPCION) ?? descripcionSesion.get(codigo) ?? null;
    const base = descripcion ? `${codigo} - ${descripcion}` : codigo;
    const etiquetaReasignada = info ? `Ruta reasignada hasta ${info.hasta ? fechaCorta(info.hasta) : '—'}` : null;
    lista.push({
      codigo,
      descripcion,
      label: info?.hasta ? `${base} (reasignada hasta ${fechaCorta(info.hasta)})` : base,
      grupoArticulo: text(r.GRUPO_ARTICULO),
      bodega: text(r.BODEGA),
      bodegaErp: text(r.BODEGA_ERP),
      reasignada: Boolean(info),
      reasignadaHasta: info?.hasta ?? null,
      handheldOrigen: info?.origen ?? null,
      etiquetaReasignada,
    });
  }
  return lista;
}

// Ruta con la que trabaja el vendedor (una a la vez). Si la handheld tiene una sola ruta, es esa.
// null si hay varias y aún no se eligió, o si no hay rutas en el equipo.
// Los documentos que se generen (pedidos, facturas) deben llevar codigo y bodegaErp de esta ruta.
export async function getRutaActiva(rutas) {
  const lista = rutas ?? (await getRutasHandheld());
  if (lista.length === 1) return lista[0];
  const db = await getDatabase();
  const row = await db.getFirstAsync("SELECT value FROM app_meta WHERE key = 'ruta_activa'");
  return lista.find((r) => r.codigo === row?.value) ?? null;
}

export async function setRutaActiva(codigo) {
  const db = await getDatabase();
  await db.runAsync("INSERT OR REPLACE INTO app_meta (key, value) VALUES ('ruta_activa', ?)", [codigo]);
}
