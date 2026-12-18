import { getDatabase } from '../db/database';
import { toSqlLocal } from './visitas';
import { esCorreoValido } from '../utils/validators';

// Campos del cliente que se pueden cambiar en Consultar > Cliente. La llave es el nombre del campo
// que se envía al servidor (CAMPO en CLIENTE_CAMBIO). tabla/columna = dónde está en la base local
// (los mismos nombres que en erpadmin). tipo:
//  - 'texto': texto libre (requerido = no puede quedar vacío; teclado = keyboardType).
//  - 'entero' / 'numero': número >= 0; 'porcentaje': número entre 0 y 100.
//  - 'opciones': se elige de un catálogo local (ver getOpcionesEdicion).
// Las columnas NOT NULL de la base local guardan '' cuando un texto queda vacío.
export const CAMPOS_CLIENTE = {
  NOM_CLT: { etiqueta: 'Nombre', tabla: 'CLIENTE', tipo: 'texto', requerido: true },
  // largo: máximo de caracteres que acepta el servidor (erpadmin.cliente.ALIAS, 80).
  ALIAS: { etiqueta: 'Alias', tabla: 'CLIENTE', tipo: 'texto', largo: 80 },
  DIR_CLT: { etiqueta: 'Dirección', tabla: 'CLIENTE', tipo: 'texto', multilinea: true },
  NOM_CTO: { etiqueta: 'Contacto', tabla: 'CLIENTE_CIA', tipo: 'texto', noNulo: true },
  NUM_TEL: { etiqueta: 'Teléfono', tabla: 'CLIENTE_CIA', tipo: 'texto', teclado: 'phone-pad', noNulo: true },
  // Correo al que se envían las facturas: un solo correo válido, o vacío para quitarlo ('' al servidor).
  // El oficial vive en Softland: la carga diaria lo vuelve a poner si nadie lo corrige allá.
  CORREO: { etiqueta: 'Correo', tabla: 'CLIENTE_CIA', tipo: 'texto', teclado: 'email-address', largo: 200, correo: true },
  codActividad: { etiqueta: 'Código de actividad', tabla: 'CLIENTE_CIA', tipo: 'texto' },
  desActividad: { etiqueta: 'Descripción de actividad', tabla: 'CLIENTE_CIA', tipo: 'texto', multilinea: true },
  nomEncargadoCompras: { etiqueta: 'Encargado de compras', tabla: 'CLIENTE_CIA', tipo: 'texto' },
  telEncargadoCompras: { etiqueta: 'Teléfono encargado de compras', tabla: 'CLIENTE_CIA', tipo: 'texto', teclado: 'phone-pad' },
  nomEncargadoPagos: { etiqueta: 'Encargado de pagos', tabla: 'CLIENTE_CIA', tipo: 'texto' },
  telEncargadoPagos: { etiqueta: 'Teléfono encargado de pagos', tabla: 'CLIENTE_CIA', tipo: 'texto', teclado: 'phone-pad' },
  COD_TIP_CL: { etiqueta: 'Tipo cliente', tabla: 'CLIENTE_CIA', tipo: 'opciones', catalogo: 'tiposCliente' },
  // Tipo de cliente de la web (catálogo alFAC_TIPO_CLI, no el de COD_TIP_CL). Define las promociones
  // con DESTINO 'K'. Obligatorio: si el cliente no lo tiene se pide al validarlo (ver getTipoCliCliente)
  // y en la ficha no se puede dejar vacío.
  TIPO_CLI: { etiqueta: 'Tipo de cliente', tabla: 'CLIENTE_CIA', tipo: 'opciones', catalogo: 'tiposCli' },
  NIVEL_PRECIO: { etiqueta: 'Nivel de precio', tabla: 'CLIENTE', tipo: 'opciones', catalogo: 'niveles' },
  // Divisiones geográficas (catálogos de Softland, ver migración v38): listas encadenadas, nada de
  // texto libre. Departamento (DIVISION_GEOGRAFICA1) -> Municipio (DIVISION_GEOGRAFICA2) ->
  // Distrito (DIVISION_GEOGRAFICA3). padre: al cambiarlo se limpia este campo.
  DIVISION_GEOGRAFICA1: { etiqueta: 'Departamento', tabla: 'CLIENTE_CIA', tipo: 'opciones', catalogo: 'departamentos' },
  DIVISION_GEOGRAFICA2: {
    etiqueta: 'Municipio',
    tabla: 'CLIENTE_CIA',
    tipo: 'opciones',
    catalogo: 'municipios',
    padre: 'DIVISION_GEOGRAFICA1',
  },
  DIVISION_GEOGRAFICA3: {
    etiqueta: 'Distrito',
    tabla: 'CLIENTE_CIA',
    tipo: 'opciones',
    catalogo: 'distritos',
    padre: 'DIVISION_GEOGRAFICA2',
  },
  DIA_CRE: { etiqueta: 'Días de crédito', tabla: 'CLIENTE_CIA', tipo: 'entero' },
  LIM_CRE: { etiqueta: 'Límite de crédito', tabla: 'CLIENTE_CIA', tipo: 'numero' },
  POR_EXC_VT: { etiqueta: 'Exento imp. ventas', tabla: 'CLIENTE_CIA', tipo: 'porcentaje' },
  POR_EXC_CS: { etiqueta: 'Exento imp. selec. cons.', tabla: 'CLIENTE_CIA', tipo: 'porcentaje' },
  IND_MON: { etiqueta: 'Tipo de moneda', tabla: 'CLIENTE_CIA', tipo: 'opciones', catalogo: 'monedas' },
  DESCUENTO: { etiqueta: 'Desc. general', tabla: 'CLIENTE_CIA', tipo: 'porcentaje' },
};

// Catálogos para los campos de tipo 'opciones': { tiposCliente, tiposCli, niveles, monedas, departamentos,
// municipios, distritos }, cada uno [{ codigo, descripcion }]. Las divisiones traen además con qué
// filtrarlas: departamentos { pais }, municipios { pais, division1 }, distritos { pais, division1, division2 }.
export async function getOpcionesEdicion() {
  const db = await getDatabase();
  const [tiposCliente, tiposCli, niveles, departamentos, municipios, distritos] = await Promise.all([
    db.getAllAsync(
      `SELECT COD_TIP_CL AS codigo, MIN(DES_TIP_CL) AS descripcion
         FROM alFAC_TIP_CLT GROUP BY COD_TIP_CL ORDER BY MIN(DES_TIP_CL)`
    ),
    db.getAllAsync('SELECT TRIM(CODIGO) AS codigo, DESCRIPCION AS descripcion FROM alFAC_TIPO_CLI ORDER BY CODIGO'),
    db.getAllAsync(
      'SELECT DISTINCT NIVEL_PRECIO AS codigo, NIVEL_PRECIO AS descripcion FROM NIVEL_LISTA ORDER BY NIVEL_PRECIO'
    ),
    db.getAllAsync(
      `SELECT PAIS AS pais, DIVISION_GEOGRAFICA1 AS codigo, NOMBRE AS descripcion
         FROM DIVISION_GEOGRAFICA1 ORDER BY NOMBRE`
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
  return {
    tiposCliente,
    tiposCli,
    niveles,
    departamentos,
    municipios,
    distritos,
    monedas: [
      { codigo: 'L', descripcion: 'Local' },
      { codigo: 'D', descripcion: 'Dólar' },
    ],
  };
}

// Al validar un cliente: su tipo de cliente (CLIENTE_CIA.TIPO_CLI) y el catálogo para elegirlo si no
// lo tiene. Devuelve { tieneDatosComerciales, tipoCli (null = sin tipo), tipos: [{ codigo, descripcion }] }.
// Sin fila en CLIENTE_CIA no se puede guardar el tipo (tieneDatosComerciales = false).
export async function getTipoCliCliente(cliente) {
  const db = await getDatabase();
  const [fila, tipos] = await Promise.all([
    db.getFirstAsync('SELECT TIPO_CLI FROM CLIENTE_CIA WHERE COD_CLT = ?', [cliente]),
    db.getAllAsync('SELECT TRIM(CODIGO) AS codigo, DESCRIPCION AS descripcion FROM alFAC_TIPO_CLI ORDER BY CODIGO'),
  ]);
  const tipoCli = fila?.TIPO_CLI ? String(fila.TIPO_CLI).trim() : '';
  return { tieneDatosComerciales: Boolean(fila), tipoCli: tipoCli || null, tipos };
}

// Campos con cambios sin enviar del cliente: Map CAMPO -> ERROR_ENVIO (el último rechazo del
// servidor; null si aún no se ha intentado o falló la red). Volver a editar el campo reemplaza el
// pendiente y limpia el error (ver aplicarCambio).
export async function getCamposPendientes(cliente) {
  const db = await getDatabase();
  const rows = await db.getAllAsync('SELECT CAMPO, ERROR_ENVIO FROM CLIENTE_CAMBIO WHERE COD_CLT = ? AND ENVIADO = 0', [
    cliente,
  ]);
  return new Map(rows.map((r) => [r.CAMPO, r.ERROR_ENVIO ?? null]));
}

// Los tres niveles de la división territorial: si cambia uno, se guardan y envían los tres juntos
// (con sus valores finales) para que el servidor valide la combinación completa en el mismo envío.
export const CAMPOS_DIVISION = ['DIVISION_GEOGRAFICA1', 'DIVISION_GEOGRAFICA2', 'DIVISION_GEOGRAFICA3'];

// Valida y normaliza el valor capturado. Devuelve { valor } (texto, número o lista de días) o
// { error } con el mensaje para el usuario.
export function validarValor(campo, entrada) {
  const def = CAMPOS_CLIENTE[campo];
  if (def.tipo === 'opciones') {
    // Vacío = '' (el servidor lo guarda como NULL): así un hijo limpiado no conserva el valor viejo.
    if (!entrada && def.opcional) return { valor: '' };
    return entrada ? { valor: String(entrada) } : { error: `Selecciona ${def.etiqueta.toLowerCase()}.` };
  }
  const texto = String(entrada ?? '').trim();
  if (def.tipo === 'texto') {
    if (def.requerido && !texto) return { error: `${def.etiqueta} no puede quedar vacío.` };
    if (def.largo && texto.length > def.largo) return { error: `${def.etiqueta}: máximo ${def.largo} caracteres.` };
    if (def.correo && texto && !esCorreoValido(texto)) {
      return { error: `${def.etiqueta}: escribe un solo correo válido (p. ej. pagos@cliente.com).` };
    }
    return { valor: texto };
  }
  // Numéricos: se acepta coma como separador decimal.
  const n = Number(texto.replace(',', '.'));
  if (!texto || !Number.isFinite(n)) return { error: `Escribe un número válido en ${def.etiqueta.toLowerCase()}.` };
  if (n < 0) return { error: `${def.etiqueta} no puede ser negativo.` };
  if (def.tipo === 'entero' && !Number.isInteger(n)) return { error: `${def.etiqueta} debe ser un número entero.` };
  if (def.tipo === 'porcentaje' && n > 100) return { error: `${def.etiqueta} no puede ser mayor que 100.` };
  return { valor: n };
}

const aTexto = (v) => (v == null ? null : String(v));

// Aplica los cambios en la base local y los deja pendientes de enviar. cambios: [{ campo, valor }]
// con el valor ya validado (validarValor). Todo en una transacción: o quedan todos, o ninguno.
export async function guardarCambiosCliente(cliente, cambios) {
  for (const { campo } of cambios) {
    if (!CAMPOS_CLIENTE[campo]) throw new Error(`Campo no editable: ${campo}`);
  }
  const db = await getDatabase();
  await db.withTransactionAsync(async () => {
    for (const { campo, valor } of cambios) await aplicarCambio(db, cliente, campo, valor);
  });
}

async function aplicarCambio(db, cliente, campo, valor) {
  const def = CAMPOS_CLIENTE[campo];
  const cia = await db.getFirstAsync('SELECT COD_CIA FROM CLIENTE_CIA WHERE COD_CLT = ?', [cliente]);

  // CLIENTE tiene una fila por ruta: los datos del cliente se cambian en todas.
  const fila = await db.getFirstAsync(`SELECT ${campo} AS v FROM ${def.tabla} WHERE COD_CLT = ?`, [cliente]);
  if (!fila) throw new Error('El cliente no tiene datos comerciales en la base local.');
  const anterior = fila.v;
  const guardado = (def.tipo === 'texto' || def.tipo === 'opciones') && valor === '' && !def.noNulo && def.tabla === 'CLIENTE_CIA' ? null : valor;
  await db.runAsync(`UPDATE ${def.tabla} SET ${campo} = ? WHERE COD_CLT = ?`, [guardado, cliente]);

  // Cliente potencial cuya alta aún no se envía: el alta se arma con los datos actuales de CLIENTE /
  // CLIENTE_CIA (enviarDatos), así que el cambio viaja en ella y no hace falta un cambiosCliente.
  const alta = await db.getFirstAsync('SELECT ENVIADO FROM CLIENTE_POTENCIAL WHERE COD_CLT = ?', [cliente]);
  if (alta && alta.ENVIADO === 0) return;

  // Si el campo ya tenía un cambio sin enviar, se conserva su VALOR_ANTERIOR (el del servidor).
  await db.runAsync(
    `INSERT INTO CLIENTE_CAMBIO (COD_CLT, CAMPO, RUTA, COD_CIA, TABLA, VALOR_ANTERIOR, VALOR_NUEVO, FECHA, ENVIADO)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)
     ON CONFLICT (COD_CLT, CAMPO, RUTA) DO UPDATE SET
       VALOR_ANTERIOR = CASE WHEN ENVIADO = 1 THEN excluded.VALOR_ANTERIOR ELSE VALOR_ANTERIOR END,
       VALOR_NUEVO = excluded.VALOR_NUEVO, FECHA = excluded.FECHA, COD_CIA = excluded.COD_CIA,
       ENVIADO = 0, FECHA_ENVIO = NULL, ERROR_ENVIO = NULL`,
    [
      cliente,
      campo,
      '',
      cia?.COD_CIA ?? null,
      def.tabla,
      aTexto(anterior),
      aTexto(valor),
      toSqlLocal(new Date()),
    ]
  );
}
