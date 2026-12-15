import { getDatabase } from '../db/database';
import { PAIS_DIVISION_DEFECTO } from '../utils/divisiones';

// Rutas disponibles en el equipo. Si aún no hay catálogo (RUTA_RT), se deducen de los clientes.
export async function getRutas() {
  const db = await getDatabase();
  let rows = await db.getAllAsync('SELECT RUTA, DESCRIPCION FROM RUTA_RT ORDER BY RUTA');
  if (rows.length === 0) {
    rows = await db.getAllAsync('SELECT DISTINCT COD_ZON AS RUTA, NULL AS DESCRIPCION FROM CLIENTE ORDER BY COD_ZON');
  }
  return rows.map((r) => ({
    codigo: r.RUTA,
    label: r.DESCRIPCION ? `${r.RUTA} - ${r.DESCRIPCION}` : r.RUTA,
  }));
}

// Clientes de una ruta. dia: 1 = Lunes ... 7 = Domingo, o null/undefined para TODOS los días
// (cada cliente aparece una sola vez). estado: 'Visitados' | 'No visitados' | 'Todos'
// (según VISITA de hoy).
export async function getClientesRuta({ ruta, dia = null, estado = 'Todos' }) {
  const db = await getDatabase();

  const visitaHoy = `EXISTS (
      SELECT 1 FROM VISITA v
       WHERE v.CLIENTE = c.COD_CLT
         AND v.RUTA = c.COD_ZON
         AND date(v.INICIO) = date('now', 'localtime'))`;
  let filtroEstado = '';
  if (estado === 'Visitados') filtroEstado = `AND ${visitaHoy}`;
  if (estado === 'No visitados') filtroEstado = `AND NOT ${visitaHoy}`;

  const params = [ruta];
  let filtroDia = '';
  if (dia !== null && dia !== undefined) {
    filtroDia = 'AND o.DIA = ?';
    params.push(String(dia));
  }

  const rows = await db.getAllAsync(
    `SELECT c.COD_CLT AS codigo, c.NOM_CLT AS nombre, c.DIR_CLT AS direccion,
            MAX(CASE WHEN c.POTENCIAL = 'S' THEN 1 ELSE 0 END) AS potencial,
            MIN(o.ORDEN) AS orden,
            (SELECT MIN(v.INICIO) FROM VISITA v
              WHERE v.CLIENTE = c.COD_CLT
                AND v.RUTA = c.COD_ZON
                AND date(v.INICIO) = date('now', 'localtime')) AS visitaHoy
       FROM CLIENTE c
       JOIN alFAC_RUTA_ORDEN o ON o.COD_CLT = c.COD_CLT AND o.COD_ZON = c.COD_ZON
      WHERE c.COD_ZON = ?
      ${filtroDia}
      ${filtroEstado}
      GROUP BY c.COD_CLT, c.NOM_CLT, c.DIR_CLT
      ORDER BY MIN(o.DIA), MIN(o.ORDEN)`,
    params
  );

  // El RNC aún no viene del servidor (no existe en el endpoint); la tabla lo muestra si aparece.
  // potencial: true = cliente potencial (solo visitas y cotizaciones).
  return rows.map((r) => ({ ...r, potencial: r.potencial === 1, rnc: null }));
}

const NOMBRE_DIA = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];

// Ficha de consulta del cliente en una ruta: CLIENTE (datos básicos), CLIENTE_CIA (datos
// comerciales), alFAC_TIP_CLT (tipo), ACTIVIDAD_COMERCIAL (descripción de la actividad), alFAC_RUTA_ORDEN (días de visita) y alCXC_PEN_COB
// (facturas pendientes). Los datos comerciales son null si el cliente no tiene fila en
// CLIENTE_CIA o si su tipo no está en el catálogo.
// Nivel de precio: CLIENTE.NIVEL_PRECIO (llega en /fr/sync/clientes).
export async function getClienteConsulta(cliente, ruta) {
  const db = await getDatabase();
  const c = await db.getFirstAsync(
    `SELECT c.COD_CLT, c.NOM_CLT, c.ALIAS, c.DIR_CLT, c.POTENCIAL,
            cc.COD_CLT AS CIA_CLT, cc.NOM_CTO, cc.NUM_TEL, cc.CORREO, cc.COD_TIP_CL, t.DES_TIP_CL, cc.TIPO_CLI, tc.DESCRIPCION AS DES_TIPO_CLI, c.NIVEL_PRECIO, cc.DIA_CRE, cc.LIM_CRE,
            cc.POR_EXC_VT, cc.POR_EXC_CS, cc.IND_MON, cc.DESCUENTO,
            NULLIF(TRIM(cc.codActividad), '') AS COD_ACTIVIDAD,
            COALESCE(NULLIF(TRIM(cc.desActividad), ''), a.descripcion) AS DES_ACTIVIDAD,
            cc.codActividad, cc.desActividad,
            cc.nomEncargadoCompras, cc.telEncargadoCompras, cc.nomEncargadoPagos, cc.telEncargadoPagos,
            cc.COD_PAIS, p.ETIQUETA_DIV_GEO1, p.ETIQUETA_DIV_GEO2,
            COALESCE(pd.PAIS, '${PAIS_DIVISION_DEFECTO}') AS PAIS_DIVISION,
            cc.DIVISION_GEOGRAFICA1, d1.NOMBRE AS NOM_DIV1,
            cc.DIVISION_GEOGRAFICA2, d2.NOMBRE AS NOM_DIV2,
            cc.DIVISION_GEOGRAFICA3, d3.NOMBRE AS NOM_DIV3
       FROM CLIENTE c
       LEFT JOIN CLIENTE_CIA cc ON cc.COD_CLT = c.COD_CLT
       LEFT JOIN alFAC_PAIS p ON p.COD_PAIS = cc.COD_PAIS
       -- País de las divisiones: COD_PAIS no siempre es un país (trae códigos de vendedor como 'VRR1');
       -- si no tiene departamentos se usa 'ESA' (utils/divisiones, paisGeografico).
       LEFT JOIN (SELECT DISTINCT PAIS FROM DIVISION_GEOGRAFICA1) pd ON pd.PAIS = cc.COD_PAIS
       LEFT JOIN DIVISION_GEOGRAFICA1 d1
              ON d1.PAIS = COALESCE(pd.PAIS, '${PAIS_DIVISION_DEFECTO}') AND d1.DIVISION_GEOGRAFICA1 = cc.DIVISION_GEOGRAFICA1
       LEFT JOIN DIVISION_GEOGRAFICA2 d2
              ON d2.PAIS = COALESCE(pd.PAIS, '${PAIS_DIVISION_DEFECTO}') AND d2.DIVISION_GEOGRAFICA1 = cc.DIVISION_GEOGRAFICA1
             AND d2.DIVISION_GEOGRAFICA2 = cc.DIVISION_GEOGRAFICA2
       LEFT JOIN DIVISION_GEOGRAFICA3 d3
              ON d3.PAIS = COALESCE(pd.PAIS, '${PAIS_DIVISION_DEFECTO}') AND d3.DIVISION_GEOGRAFICA1 = cc.DIVISION_GEOGRAFICA1
             AND d3.DIVISION_GEOGRAFICA2 = cc.DIVISION_GEOGRAFICA2 AND d3.DIVISION_GEOGRAFICA3 = cc.DIVISION_GEOGRAFICA3
       -- Descripción de la actividad por codActividad (CLIENTE_CIA.CODIGO es el NRC, no la actividad).
       LEFT JOIN (SELECT TRIM(codigo) AS codigo, MIN(descripcion) AS descripcion FROM ACTIVIDAD_COMERCIAL GROUP BY TRIM(codigo)) a
              ON a.codigo = TRIM(cc.codActividad)
       LEFT JOIN (SELECT COD_TIP_CL, MIN(DES_TIP_CL) AS DES_TIP_CL FROM alFAC_TIP_CLT GROUP BY COD_TIP_CL) t
              ON t.COD_TIP_CL = cc.COD_TIP_CL
       -- Tipo de cliente de la web (CLIENTE_CIA.TIPO_CLI -> alFAC_TIPO_CLI). Distinto de COD_TIP_CL.
       LEFT JOIN alFAC_TIPO_CLI tc ON UPPER(TRIM(tc.CODIGO)) = UPPER(TRIM(cc.TIPO_CLI))
      WHERE c.COD_CLT = ? AND c.COD_ZON = ?`,
    [cliente, ruta]
  );
  if (!c) return null;

  const dias = await db.getAllAsync(
    'SELECT DISTINCT DIA FROM alFAC_RUTA_ORDEN WHERE COD_CLT = ? AND COD_ZON = ? ORDER BY DIA',
    [cliente, ruta]
  );
  const pendientes = await db.getFirstAsync(
    // Por cliente, sin la ruta: el documento puede venir con otra de las rutas del cliente.
    `SELECT COUNT(DISTINCT COD_TIP_DC || '|' || NUM_DOC) AS n FROM alCXC_PEN_COB
      WHERE COD_CLT = ?
        AND (COALESCE(SALDO_LOCAL, 0) > 0 OR COALESCE(SALDO_DOLAR, 0) > 0)`,
    [cliente]
  );

  return {
    codigo: c.COD_CLT,
    nombre: c.NOM_CLT,
    alias: c.ALIAS,
    direccion: c.DIR_CLT,
    // false: el cliente no tiene fila en CLIENTE_CIA (sus datos comerciales no están disponibles).
    tieneDatosComerciales: c.CIA_CLT != null,
    contacto: c.NOM_CTO,
    telefono: c.NUM_TEL,
    // Correo al que se envían las facturas (CLIENTE_CIA.CORREO); null = sin correo.
    correo: c.CORREO,
    // Cliente potencial (CLIENTE.POTENCIAL = 'S'): solo visitas y cotizaciones.
    potencial: String(c.POTENCIAL ?? '').trim().toUpperCase() === 'S',
    tipoCliente: c.DES_TIP_CL,
    // Códigos crudos para editar (Consultar > Cliente): tipo de cliente y días de visita (1-7).
    tipoClienteCodigo: c.COD_TIP_CL,
    // Tipo de cliente de la web (CLIENTE_CIA.TIPO_CLI, catálogo alFAC_TIPO_CLI); null = sin tipo.
    tipoCli: c.TIPO_CLI ? String(c.TIPO_CLI).trim() : null,
    tipoCliDescripcion: c.DES_TIPO_CLI ?? null,
    diasVisitaCodigos: dias.map((d) => Number(d.DIA)),
    nivelPrecio: c.NIVEL_PRECIO,
    diasVisita: dias.map((d) => NOMBRE_DIA[Number(d.DIA) - 1] ?? String(d.DIA)),
    diasCredito: c.DIA_CRE,
    limiteCredito: c.LIM_CRE,
    exentoVentas: c.POR_EXC_VT,
    exentoSelectivo: c.POR_EXC_CS,
    facturasPendientes: (pendientes?.n ?? 0) > 0,
    moneda: c.IND_MON,
    descuento: c.DESCUENTO,
    // Actividad: codActividad / desActividad de CLIENTE_CIA; si desActividad viene vacío, la descripción
    // del catálogo ACTIVIDAD_COMERCIAL para ese codActividad. Encargados: null mientras el ERP no los tenga
    // (la vista muestra "No disponible").
    actividadCodigo: c.COD_ACTIVIDAD,
    actividadDescripcion: c.DES_ACTIVIDAD,
    // Valores propios de CLIENTE_CIA (sin el respaldo del catálogo): los que se editan.
    // Divisiones geográficas dentro del país del cliente (catálogos de Softland, migración v38):
    // division1 = departamento, division2 = municipio, division3 = distrito.
    // Etiqueta del departamento del país (alFAC_PAIS) si la tiene.
    pais: c.COD_PAIS,
    // País con que se filtran y unen las divisiones (paisGeografico); `pais` sigue siendo COD_PAIS.
    paisDivision: c.PAIS_DIVISION,
    etiquetaDivision1: c.ETIQUETA_DIV_GEO1,
    division1: c.DIVISION_GEOGRAFICA1,
    nombreDivision1: c.NOM_DIV1,
    division2: c.DIVISION_GEOGRAFICA2,
    nombreDivision2: c.NOM_DIV2,
    division3: c.DIVISION_GEOGRAFICA3,
    nombreDivision3: c.NOM_DIV3,
    actividadCodigoPropio: c.codActividad,
    actividadDescripcionPropia: c.desActividad,
    encargadoCompras: c.nomEncargadoCompras,
    telefonoCompras: c.telEncargadoCompras,
    encargadoPagos: c.nomEncargadoPagos,
    telefonoPagos: c.telEncargadoPagos,
  };
}

export async function getUltimaSincronizacion() {
  const db = await getDatabase();
  const row = await db.getFirstAsync("SELECT value FROM app_meta WHERE key = 'sync_clientes_at'");
  return row?.value ?? null;
}

export async function contarClientes() {
  const db = await getDatabase();
  const row = await db.getFirstAsync('SELECT COUNT(*) AS n FROM CLIENTE');
  return row?.n ?? 0;
}

// Coordenadas guardadas de un cliente en una ruta (tabla CLIENTE_UBICACION). null si no hay.
export async function getUbicacionCliente(ruta, cliente) {
  const db = await getDatabase();
  const row = await db.getFirstAsync(
    'SELECT LATITUD, LONGITUD, ALTITUD FROM CLIENTE_UBICACION WHERE RUTA = ? AND CLIENTE = ?',
    [ruta, cliente]
  );
  if (!row || row.LATITUD == null || row.LONGITUD == null) return null;
  return { latitud: row.LATITUD, longitud: row.LONGITUD, altitud: row.ALTITUD };
}

// Coordenadas asignadas en el equipo: quedan pendientes de enviar al servidor (ENVIADO = 0).
export async function guardarUbicacionCliente(ruta, cliente, { latitud, longitud, altitud = null }) {
  const db = await getDatabase();
  await db.runAsync(
    `INSERT INTO CLIENTE_UBICACION (RUTA, CLIENTE, LATITUD, LONGITUD, ALTITUD, ENVIADO)
     VALUES (?, ?, ?, ?, ?, 0)
     ON CONFLICT (RUTA, CLIENTE) DO UPDATE SET
       LATITUD = excluded.LATITUD, LONGITUD = excluded.LONGITUD, ALTITUD = excluded.ALTITUD,
       ENVIADO = 0, FECHA_ENVIO = NULL, ERROR_ENVIO = NULL`,
    [ruta, cliente, latitud, longitud, altitud]
  );
}
