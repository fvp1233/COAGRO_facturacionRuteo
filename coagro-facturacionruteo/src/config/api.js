// Configuración de la API. Si una ruta no responde (404), el mensaje de error de la app
// muestra la URL completa que se intentó: ajusta aquí el prefijo o la ruta.

// Las rutas de tu backend cuelgan de "/api/v1" (confirmado:
// http://localhost:5000/api/v1/fr/sync/clientes).
export const API_PREFIX = '/api/v1';

// Servidor a usar (protocolo + host + puerto, sin "/api/v1"). Deja activa solo una línea.
// Con null se usa el servidor guardado en la pantalla de Conexión.
export const BASE_URL = 'http://190.5.130.250:5000';   // En línea (IP pública del servidor)
//export const BASE_URL = 'http://192.168.1.4:5000';            // Local (IP de esta PC por cable, Ethernet)
//export const BASE_URL = null;
//export const BASE_URL = 'http://192.168.58.107:5000';

// /fr/mobile/registro y /fr/mobile/login no llevan token; el resto exige el token de la app
// (Authorization: Bearer) y rol RUTA. Las rutas de la sync salen del token (no se manda ?ruta=).
export const PATHS = {
  registro: '/fr/mobile/registro',
  login: '/fr/mobile/login',
  sesion: '/fr/mobile/sesion',
  // PDF de un DTE generado por el backend: /fr/mobile/dte/<numero>/pdf
  dtePdf: (numero) => `/fr/mobile/dte/${encodeURIComponent(numero)}/pdf`,
  // PDF de una cotización (o pedido) de alFAC_ENC_PED: /fr/mobile/cotizacion/<cia>/<pedido>/pdf.
  // Se arma con los datos del servidor: la cotización tiene que estar enviada.
  cotizacionPdf: (cia, pedido) =>
    `/fr/mobile/cotizacion/${encodeURIComponent(cia)}/${encodeURIComponent(pedido)}/pdf`,
  // PDF del recibo de cobro (alCXC_ENC_DEP + alCXC_DET_DEP) ya enviado:
  // /fr/mobile/recibo/<numDep>/pdf?ctaBco=<cuenta>&numDoc=<documento>.
  reciboPdf: (numDep, ctaBco, numDoc) =>
    `/fr/mobile/recibo/${encodeURIComponent(numDep)}/pdf?ctaBco=${encodeURIComponent(ctaBco ?? '')}&numDoc=${encodeURIComponent(numDoc ?? '')}`,
  // Comprobante (foto o PDF) de la transferencia / depósito de una parte del recibo (NUM_DEP + cuenta).
  // POST multipart (campo "archivo") para subirlo; GET para bajarlo.
  reciboComprobante: (numDep, ctaBco) =>
    `/fr/mobile/recibo/${encodeURIComponent(numDep)}/comprobante?ctaBco=${encodeURIComponent(ctaBco ?? '')}`,
  // Fichas técnicas de artículos: lista (ARTICULO + FECHA, sin PDF) y el PDF de un artículo.
  fichaArticulo: '/fr/mobile/fichaArticulo',
  fichaArticuloPdf: (articulo) => `/fr/mobile/fichaArticulo/${encodeURIComponent(articulo)}/pdf`,
  syncClientes: '/fr/sync/clientes',
  syncArticulos: '/fr/sync/articulos',
  syncCobros: '/fr/sync/cobros',
  // Pendientes de cobro solo del agente (vendedor) del token.
  syncCobrosAgente: '/fr/sync/cobrosAgente',
  // Abonos de OTRAS handhelds a documentos de las rutas de esta, que control aún no aplica (Calendario).
  syncCobrosOtros: '/fr/sync/cobrosOtros',
  syncConsecutivos: '/fr/sync/consecutivos',
  // Cotizaciones (TIP_DOC 'C') de las rutas de la handheld, para aprobarlas desde la app.
  syncCotizaciones: '/fr/sync/cotizaciones',
  // Notas de crédito de las rutas de la handheld: pendientes de procesar y las de los últimos ?dias.
  syncNotasCredito: '/fr/sync/notasCredito?dias=30',
  // Inventarios de clientes de las rutas de la handheld: pendientes de procesar y los de los últimos ?dias (máx. 180).
  syncInventarios: '/fr/sync/inventarios?dias=30',
  // Existencias por lote (ARTICULO_EXISTENCIA_LOTE) de las bodegas de la handheld.
  syncLotes: '/fr/sync/lotes',
  // Historial de PEDIDOS y de FACTURAS del ERP de TODOS los clientes de las rutas de la handheld
  // (últimos meses), para Cargar datos (consulta sin conexión).
  syncHistorialPedidosRuta: '/fr/sync/historialPedidosRuta',
  syncHistorialFacturasRuta: '/fr/sync/historialFacturasRuta',
  // Cuentas bancarias de la empresa (alCXC_CTA_BCO) donde se deposita / transfiere lo cobrado.
  syncCuentasBanco: '/fr/sync/cuentasBanco',
  // Recibos de cobro de la handheld que control aún no aplica en el ERP (DOC_PRO = 'N').
  syncRecibosPendientes: '/fr/sync/recibosPendientes',
  // Recibos (de esta handheld) y notas de crédito (de sus rutas) APROBADOS por la oficina en la web
  // en los últimos 60 días. No es DOC_PRO.
  syncAprobaciones: '/fr/sync/aprobaciones',
  // Metas de venta por artículo del agente del token. Sin parámetros = mes actual del servidor;
  // ?anio=&mes= un mes; ?anio= todo el año. El vendedor NO se manda: sale del token.
  syncMetas: '/fr/sync/metas',
  // Descuentos por cliente y artículo (DESCUENTO_CLIART) para pedidos y cotizaciones.
  syncDescuentos: '/fr/sync/descuentos',
  // Promociones de la web (FR_PROMOCION, FR_PROMOCION_PRODUCTO, FR_PROMOCION_DESTINO y
  // FR_PROMOCION_BONIFICADO = artículos que regala una promoción tipo 'B').
  syncPromociones: '/fr/sync/promociones',
  syncPromocionesProductos: '/fr/sync/promocionesProductos',
  syncPromocionesDestinos: '/fr/sync/promocionesDestinos',
  syncPromocionesBonificados: '/fr/sync/promocionesBonificados',
  // Condiciones comerciales por cliente (FR_CONDICION_CLIENTE): descuento máximo o precio especial.
  syncCondicionesCliente: '/fr/sync/condicionesCliente',
  // Catálogo de tipos de cliente de la web (alFAC_TIPO_CLI) para CLIENTE_CIA.TIPO_CLI. No es el de
  // COD_TIP_CL (alFAC_TIP_CLT), que llega dentro de /fr/sync/clientes.
  syncTipoCliente: '/fr/sync/tipoCliente',
  // Solicitudes de promocionales (tabla PROMOCIONAL) de las rutas de la handheld.
  syncPromocionales: '/fr/sync/promocionales',
  // División territorial (catálogos de Softland, país 'ESA'): departamentos, municipios y distritos.
  syncMunicipios: '/fr/sync/municipios',
  // Datos públicos del emisor (dte.dbo.empresa) para armar el PDF del pedido sin conexión.
  syncEmpresa: '/fr/sync/empresa',
  // Subida de lo registrado en el equipo (ubicaciones, visitas, pedidos y consecutivos).
  syncEnviar: '/fr/sync/enviar',
};

// Tiempo máximo de espera por petición.
export const TIMEOUT_MS = 15000;
// El envío lleva todo lo pendiente en un solo request: se le da más tiempo.
export const TIMEOUT_ENVIO_MS = 60000;
