import { getDatabase } from '../db/database';
import { readConfig } from '../services/localConfig';
import { esCorreoValido } from '../utils/validators';
import { PAIS_DIVISION_DEFECTO } from '../utils/divisiones';
import { toSqlLocal } from './visitas';

// Clientes potenciales: clientes provisionales que el vendedor registra en el equipo (sin conexión)
// mientras facturación revisa su papeleo. Con ellos SOLO se hacen visitas y cotizaciones.
//
// Al crearlo se guarda como cualquier cliente (CLIENTE con POTENCIAL = 'S', CLIENTE_CIA y
// alFAC_RUTA_ORDEN en la ruta y el día elegidos), así aparece de inmediato en la ruta. CLIENTE_POTENCIAL
// solo controla el envío: el alta (arreglo clientesPotenciales de POST /fr/sync/enviar) se arma con los
// datos ACTUALES de esas tablas, de modo que una corrección antes de enviarlo viaja en el alta.
// Cuando facturación lo convierte en cliente, la siguiente Cargar datos trae el cliente real (con su
// código) y el provisional deja de venir.

export const MENSAJE_POTENCIAL = 'Cliente potencial: solo visitas y cotizaciones';

// Días de visita: 1 = lunes … 7 = domingo.
export const DIAS_SEMANA = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];

// Campos del formulario (los nombres son los del alta en el servidor). largo = máximo de la base.
//   tabla: dónde se guarda en el equipo ('CLIENTE' | 'CLIENTE_CIA').
export const CAMPOS_POTENCIAL = {
  NOM_CLT: { etiqueta: 'Nombre', tabla: 'CLIENTE', largo: 150, requerido: true },
  DIR_CLT: { etiqueta: 'Dirección', tabla: 'CLIENTE', requerido: true, multilinea: true },
  ALIAS: { etiqueta: 'Nombre comercial (alias)', tabla: 'CLIENTE', largo: 80 },
  NOM_CTO: { etiqueta: 'Contacto', tabla: 'CLIENTE_CIA', largo: 30 },
  NUM_TEL: { etiqueta: 'Teléfono', tabla: 'CLIENTE_CIA', largo: 50, teclado: 'phone-pad' },
  CORREO: { etiqueta: 'Correo (facturas)', tabla: 'CLIENTE_CIA', largo: 200, teclado: 'email-address', correo: true },
  CONTRIBUYENTE: { etiqueta: 'NIT', tabla: 'CLIENTE_CIA', largo: 20 },
  CODIGO: { etiqueta: 'NRC', tabla: 'CLIENTE_CIA', largo: 20 },
  RAZONSOCIAL: { etiqueta: 'Razón social', tabla: 'CLIENTE_CIA', largo: 150 },
  // Subtipo de documento, actividad comercial y tipo de cliente NO se piden en el alta (ni se guardan ni
  // se envían): los define facturación al convertirlo en cliente.
  DIVISION_GEOGRAFICA1: { etiqueta: 'Departamento', tabla: 'CLIENTE_CIA', largo: 12, catalogo: true },
  DIVISION_GEOGRAFICA2: { etiqueta: 'Municipio', tabla: 'CLIENTE_CIA', largo: 12, catalogo: true },
  DIVISION_GEOGRAFICA3: { etiqueta: 'Distrito', tabla: 'CLIENTE_CIA', largo: 12, catalogo: true },
  nomEncargadoCompras: { etiqueta: 'Encargado de compras', tabla: 'CLIENTE_CIA', largo: 40 },
  telEncargadoCompras: { etiqueta: 'Teléfono encargado de compras', tabla: 'CLIENTE_CIA', largo: 40, teclado: 'phone-pad' },
  nomEncargadoPagos: { etiqueta: 'Encargado de pagos', tabla: 'CLIENTE_CIA', largo: 40 },
  telEncargadoPagos: { etiqueta: 'Teléfono encargado de pagos', tabla: 'CLIENTE_CIA', largo: 40, teclado: 'phone-pad' },
};

const CAMPOS_CLIENTE_TABLA = Object.keys(CAMPOS_POTENCIAL).filter((c) => CAMPOS_POTENCIAL[c].tabla === 'CLIENTE');
const CAMPOS_CIA_TABLA = Object.keys(CAMPOS_POTENCIAL).filter((c) => CAMPOS_POTENCIAL[c].tabla === 'CLIENTE_CIA');

// Nivel de precio con que el servidor crea el potencial si no se manda (no se pide en el formulario).
const NIVEL_PRECIO_DEFECTO = 'DISTRIBUIDOR';

const limpio = (v) => String(v ?? '').trim();
const vacioANull = (v) => (limpio(v) === '' ? null : limpio(v));

// ¿Es un cliente potencial? (CLIENTE.POTENCIAL = 'S' en cualquiera de sus rutas). db opcional.
export async function esClientePotencial(cliente, db = null) {
  const base = db ?? (await getDatabase());
  const fila = await base.getFirstAsync("SELECT 1 AS x FROM CLIENTE WHERE COD_CLT = ? AND POTENCIAL = 'S' LIMIT 1", [
    cliente,
  ]);
  return Boolean(fila);
}

// Catálogos del formulario: rutas de la handheld y divisiones geográficas (país 'ESA').
export async function getCatalogosPotencial() {
  const db = await getDatabase();
  const [rutas, departamentos, municipios, distritos] = await Promise.all([
    db.getAllAsync('SELECT RUTA AS codigo, DESCRIPCION AS descripcion FROM RUTA_RT ORDER BY RUTA'),
    db.getAllAsync(
      'SELECT PAIS AS pais, DIVISION_GEOGRAFICA1 AS codigo, NOMBRE AS descripcion FROM DIVISION_GEOGRAFICA1 ORDER BY NOMBRE'
    ),
    db.getAllAsync(
      `SELECT PAIS AS pais, DIVISION_GEOGRAFICA1 AS division1, DIVISION_GEOGRAFICA2 AS codigo, NOMBRE AS descripcion
         FROM DIVISION_GEOGRAFICA2 ORDER BY NOMBRE`
    ),
    db.getAllAsync(
      `SELECT PAIS AS pais, DIVISION_GEOGRAFICA1 AS division1, DIVISION_GEOGRAFICA2 AS division2,
              DIVISION_GEOGRAFICA3 AS codigo, NOMBRE AS descripcion
         FROM DIVISION_GEOGRAFICA3 ORDER BY NOMBRE`
    ),
  ]);
  // Sin catálogo de rutas, las de los clientes (como getRutas).
  const listaRutas = rutas.length
    ? rutas
    : await db.getAllAsync('SELECT DISTINCT COD_ZON AS codigo, NULL AS descripcion FROM CLIENTE ORDER BY COD_ZON');
  return { rutas: listaRutas, departamentos, municipios, distritos };
}

// Valida el formulario. valores: { RUTA, DIA, ...CAMPOS_POTENCIAL }. Devuelve { errores } (campo -> texto);
// vacío = válido.
export function validarPotencial(valores) {
  const errores = {};
  if (!limpio(valores.RUTA)) errores.RUTA = 'Elige la ruta.';
  const dia = Number(valores.DIA);
  if (!Number.isInteger(dia) || dia < 1 || dia > 7) errores.DIA = 'Elige el día de visita.';
  for (const [campo, def] of Object.entries(CAMPOS_POTENCIAL)) {
    const t = limpio(valores[campo]);
    if (def.requerido && !t) errores[campo] = `${def.etiqueta} es obligatorio.`;
    else if (def.largo && t.length > def.largo) errores[campo] = `${def.etiqueta}: máximo ${def.largo} caracteres.`;
    else if (def.correo && t && !esCorreoValido(t)) errores[campo] = 'Escribe un solo correo válido (p. ej. compras@cliente.com).';
  }
  // Divisiones: si va una de abajo, deben ir también las de arriba.
  if (limpio(valores.DIVISION_GEOGRAFICA2) && !limpio(valores.DIVISION_GEOGRAFICA1)) {
    errores.DIVISION_GEOGRAFICA1 = 'Elige el departamento del municipio.';
  }
  if (limpio(valores.DIVISION_GEOGRAFICA3) && !limpio(valores.DIVISION_GEOGRAFICA2)) {
    errores.DIVISION_GEOGRAFICA2 = 'Elige el municipio del distrito.';
  }
  return { errores };
}

// Código provisional: 'P' + HANDHELD + fecha y hora yyMMddHHmmss (p. ej. 'PH011261214093000').
// Si ya existe (dos en el mismo segundo), se le suma 1 a la parte numérica.
async function generarCodigo(db, fecha) {
  const config = await readConfig();
  const handheld = limpio(config?.connection?.handheld).toUpperCase();
  if (!handheld) throw new Error('El equipo no tiene código de handheld configurado.');
  const p = (n) => String(n).padStart(2, '0');
  const sello =
    p(fecha.getFullYear() % 100) +
    p(fecha.getMonth() + 1) +
    p(fecha.getDate()) +
    p(fecha.getHours()) +
    p(fecha.getMinutes()) +
    p(fecha.getSeconds());
  let numero = Number(sello);
  for (let i = 0; i < 1000; i += 1) {
    const codigo = `P${handheld}${String(numero).padStart(sello.length, '0')}`;
    if (codigo.length > 20) throw new Error(`El código provisional ${codigo} pasa de 20 caracteres.`);
    const existe = await db.getFirstAsync(
      `SELECT 1 AS x FROM CLIENTE WHERE COD_CLT = ?
       UNION SELECT 1 FROM CLIENTE_POTENCIAL WHERE COD_CLT = ? LIMIT 1`,
      [codigo, codigo]
    );
    if (!existe) return codigo;
    numero += 1;
  }
  throw new Error('No se pudo generar un código provisional libre.');
}

// Compañía con que se guarda CLIENTE_CIA: la de los clientes de la ruta (la más común).
async function companiaDeRuta(db, ruta) {
  const fila = await db.getFirstAsync(
    `SELECT cc.COD_CIA FROM CLIENTE_CIA cc
       JOIN CLIENTE c ON c.COD_CLT = cc.COD_CLT
      WHERE c.COD_ZON = ? AND COALESCE(TRIM(cc.COD_CIA), '') <> ''
      GROUP BY cc.COD_CIA ORDER BY COUNT(*) DESC LIMIT 1`,
    [ruta]
  );
  if (fila?.COD_CIA) return fila.COD_CIA;
  const otra = await db.getFirstAsync(
    "SELECT COD_CIA FROM CLIENTE_CIA WHERE COALESCE(TRIM(COD_CIA), '') <> '' GROUP BY COD_CIA ORDER BY COUNT(*) DESC LIMIT 1"
  );
  return otra?.COD_CIA ?? null;
}

// Crea el cliente potencial en el equipo (sin conexión). valores: { RUTA, DIA, ...CAMPOS_POTENCIAL };
// ubicacion: { latitud, longitud, altitud } del GPS al crearlo, o null. Devuelve
// { codigo, nombre, ruta, dia } para seleccionarlo en la ruta. Lanza Error si algo no es válido.
export async function crearClientePotencial(valores, ubicacion = null) {
  const { errores } = validarPotencial(valores);
  if (Object.keys(errores).length) throw new Error(Object.values(errores).join('\n'));
  const db = await getDatabase();
  const ruta = limpio(valores.RUTA);
  const dia = Number(valores.DIA);
  const ahora = new Date();
  let codigo = null;

  await db.withTransactionAsync(async () => {
    codigo = await generarCodigo(db, ahora);
    const nivel = await db.getFirstAsync('SELECT 1 AS x FROM NIVEL_LISTA WHERE NIVEL_PRECIO = ? LIMIT 1', [
      NIVEL_PRECIO_DEFECTO,
    ]);
    await db.runAsync(
      `INSERT INTO CLIENTE (COD_CLT, NOM_CLT, DIR_CLT, COD_ZON, NIVEL_PRECIO, ALIAS, POTENCIAL)
       VALUES (?, ?, ?, ?, ?, ?, 'S')`,
      [
        codigo,
        limpio(valores.NOM_CLT),
        limpio(valores.DIR_CLT),
        ruta,
        nivel ? NIVEL_PRECIO_DEFECTO : null,
        vacioANull(valores.ALIAS),
      ]
    );
    // Columnas NOT NULL de CLIENTE_CIA con sus valores por defecto (como en syncClientes). COD_PAIS 'ESA'
    // para que el pedido de cotización tenga país y las divisiones se filtren por él.
    await db.runAsync(
      `INSERT INTO CLIENTE_CIA (COD_CIA, COD_CLT, COD_PAIS, LIM_CRE, DIA_CRE, DESCUENTO, BODEGA_CONSIGNA, USA_MONTO_TOPE,
                                ${CAMPOS_CIA_TABLA.join(', ')})
       VALUES (?, ?, ?, 0, 0, 0, 'ND', 'N', ${CAMPOS_CIA_TABLA.map(() => '?').join(', ')})`,
      [
        await companiaDeRuta(db, ruta),
        codigo,
        PAIS_DIVISION_DEFECTO,
        ...CAMPOS_CIA_TABLA.map((c) => vacioANull(valores[c])),
      ]
    );
    const orden = await db.getFirstAsync(
      'SELECT COALESCE(MAX(ORDEN), 0) + 1 AS n FROM alFAC_RUTA_ORDEN WHERE COD_ZON = ? AND DIA = ?',
      [ruta, String(dia)]
    );
    await db.runAsync('INSERT INTO alFAC_RUTA_ORDEN (COD_ZON, COD_CLT, DIA, ORDEN) VALUES (?, ?, ?, ?)', [
      ruta,
      codigo,
      String(dia),
      orden?.n ?? 1,
    ]);
    // Las coordenadas viajan en el alta (LATITUD / LONGITUD / ALTITUD): aquí quedan como enviadas para que
    // sirvan en Ir al destino sin mandarlas dos veces. Si luego se reasignan, se envían como ubicación.
    if (ubicacion?.latitud != null && ubicacion?.longitud != null) {
      await db.runAsync(
        `INSERT OR REPLACE INTO CLIENTE_UBICACION (RUTA, CLIENTE, LATITUD, LONGITUD, ALTITUD, ENVIADO)
         VALUES (?, ?, ?, ?, ?, 1)`,
        [ruta, codigo, ubicacion.latitud, ubicacion.longitud, ubicacion.altitud ?? null]
      );
    }
    await db.runAsync('INSERT INTO CLIENTE_POTENCIAL (COD_CLT, RUTA, DIA, FECHA, ENVIADO) VALUES (?, ?, ?, ?, 0)', [
      codigo,
      ruta,
      dia,
      toSqlLocal(ahora),
    ]);
  });

  return { codigo, nombre: limpio(valores.NOM_CLT), ruta, dia };
}

// Alta del potencial en el equipo: { codigo, ruta, dia, enviado, error } o null si no es un alta hecha
// en este equipo (p. ej. un potencial que ya llegó del servidor).
export async function getAltaPotencial(cliente) {
  const db = await getDatabase();
  const fila = await db.getFirstAsync(
    'SELECT COD_CLT, RUTA, DIA, ENVIADO, ERROR_ENVIO FROM CLIENTE_POTENCIAL WHERE COD_CLT = ?',
    [cliente]
  );
  if (!fila) return null;
  return {
    codigo: fila.COD_CLT,
    ruta: fila.RUTA,
    dia: Number(fila.DIA),
    enviado: fila.ENVIADO === 1,
    error: fila.ERROR_ENVIO ?? null,
  };
}

// Valores actuales del alta SIN ENVIAR para corregirla en el formulario ({ RUTA, DIA, ...campos }).
export async function getValoresPotencial(cliente) {
  const db = await getDatabase();
  const alta = await db.getFirstAsync('SELECT RUTA, DIA, ENVIADO FROM CLIENTE_POTENCIAL WHERE COD_CLT = ?', [cliente]);
  if (!alta) throw new Error(`El cliente ${cliente} no es un alta de cliente potencial de este equipo.`);
  if (alta.ENVIADO === 1) throw new Error('El alta ya se envió al servidor: cambia sus datos en Consultar > Cliente.');
  const c = await db.getFirstAsync(
    `SELECT ${CAMPOS_CLIENTE_TABLA.join(', ')} FROM CLIENTE WHERE COD_CLT = ? AND COD_ZON = ?`,
    [cliente, alta.RUTA]
  );
  const cc = await db.getFirstAsync(`SELECT ${CAMPOS_CIA_TABLA.join(', ')} FROM CLIENTE_CIA WHERE COD_CLT = ?`, [cliente]);
  const valores = { RUTA: alta.RUTA, DIA: Number(alta.DIA) };
  for (const campo of Object.keys(CAMPOS_POTENCIAL)) valores[campo] = limpio((c ?? {})[campo] ?? (cc ?? {})[campo]);
  return valores;
}

// Corrige un alta SIN ENVIAR (p. ej. después de que el servidor la rechazó). La ruta no cambia (las
// visitas y cotizaciones ya registradas son de esa ruta); el día sí. Limpia el error del envío anterior.
export async function actualizarClientePotencial(cliente, valores) {
  const db = await getDatabase();
  const alta = await db.getFirstAsync('SELECT RUTA, DIA, ENVIADO FROM CLIENTE_POTENCIAL WHERE COD_CLT = ?', [cliente]);
  if (!alta) throw new Error(`El cliente ${cliente} no es un alta de cliente potencial de este equipo.`);
  if (alta.ENVIADO === 1) throw new Error('El alta ya se envió al servidor: cambia sus datos en Consultar > Cliente.');
  const final = { ...valores, RUTA: alta.RUTA };
  const { errores } = validarPotencial(final);
  if (Object.keys(errores).length) throw new Error(Object.values(errores).join('\n'));
  const dia = Number(final.DIA);

  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `UPDATE CLIENTE SET NOM_CLT = ?, DIR_CLT = ?, ALIAS = ? WHERE COD_CLT = ?`,
      [limpio(final.NOM_CLT), limpio(final.DIR_CLT), vacioANull(final.ALIAS), cliente]
    );
    await db.runAsync(
      `UPDATE CLIENTE_CIA SET ${CAMPOS_CIA_TABLA.map((c) => `${c} = ?`).join(', ')} WHERE COD_CLT = ?`,
      [...CAMPOS_CIA_TABLA.map((c) => vacioANull(final[c])), cliente]
    );
    if (dia !== Number(alta.DIA)) {
      const orden = await db.getFirstAsync(
        'SELECT COALESCE(MAX(ORDEN), 0) + 1 AS n FROM alFAC_RUTA_ORDEN WHERE COD_ZON = ? AND DIA = ?',
        [alta.RUTA, String(dia)]
      );
      await db.runAsync('DELETE FROM alFAC_RUTA_ORDEN WHERE COD_ZON = ? AND COD_CLT = ?', [alta.RUTA, cliente]);
      await db.runAsync('INSERT INTO alFAC_RUTA_ORDEN (COD_ZON, COD_CLT, DIA, ORDEN) VALUES (?, ?, ?, ?)', [
        alta.RUTA,
        cliente,
        String(dia),
        orden?.n ?? 1,
      ]);
    }
    await db.runAsync('UPDATE CLIENTE_POTENCIAL SET DIA = ?, ERROR_ENVIO = NULL WHERE COD_CLT = ?', [dia, cliente]);
  });
}

// Altas pendientes de enviar, como las espera el servidor (arreglo clientesPotenciales). Se arman con los
// datos actuales del cliente en el equipo; los vacíos no se mandan (NIVEL_PRECIO tampoco: el servidor
// usa DISTRIBUIDOR). Las coordenadas son las del cliente en su ruta (CLIENTE_UBICACION), si tiene.
export async function leerPotencialesPendientes(db) {
  const altas = await db.getAllAsync('SELECT COD_CLT, RUTA, DIA FROM CLIENTE_POTENCIAL WHERE ENVIADO = 0 ORDER BY FECHA');
  const lista = [];
  for (const a of altas) {
    const c = await db.getFirstAsync(
      `SELECT ${CAMPOS_CLIENTE_TABLA.join(', ')} FROM CLIENTE WHERE COD_CLT = ? AND COD_ZON = ?`,
      [a.COD_CLT, a.RUTA]
    );
    // TIPO_CLI no está en el formulario: se elige al validar el cliente (TipoClienteModal) y, como el alta
    // aún no se envía, viaja en ella (clienteCambios no genera un cambiosCliente para un alta sin enviar).
    const cc = await db.getFirstAsync(
      `SELECT ${[...CAMPOS_CIA_TABLA, 'TIPO_CLI'].join(', ')} FROM CLIENTE_CIA WHERE COD_CLT = ?`,
      [a.COD_CLT]
    );
    const u = await db.getFirstAsync(
      'SELECT LATITUD, LONGITUD, ALTITUD FROM CLIENTE_UBICACION WHERE RUTA = ? AND CLIENTE = ?',
      [a.RUTA, a.COD_CLT]
    );
    const alta = { COD_CLT: a.COD_CLT, RUTA: a.RUTA, DIA: Number(a.DIA) };
    for (const [campo, def] of Object.entries(CAMPOS_POTENCIAL)) {
      const v = vacioANull((def.tabla === 'CLIENTE' ? c : cc)?.[campo]);
      if (v != null) alta[campo] = def.largo ? v.slice(0, def.largo) : v;
    }
    const tipoCli = vacioANull(cc?.TIPO_CLI);
    if (tipoCli != null) alta.TIPO_CLI = tipoCli;
    if (u?.LATITUD != null && u?.LONGITUD != null) {
      alta.LATITUD = u.LATITUD;
      alta.LONGITUD = u.LONGITUD;
      if (u.ALTITUD != null) alta.ALTITUD = u.ALTITUD;
    }
    lista.push(alta);
  }
  return lista;
}
