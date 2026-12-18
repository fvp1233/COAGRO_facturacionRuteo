import { useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';

import BottomTabBar from '../../components/ui/BottomTabBar';
import ValidarView from './ValidarView';
import ConsultaView from './ConsultaView';
import ClienteOpcionesView from './ClienteOpcionesView';
import VisitaRegistroView from './VisitaRegistroView';
import CobrosView from './CobrosView';
import CobroDocumentosView from './CobroDocumentosView';
import PagoView from './PagoView';
import ReciboView from './ReciboView';
import ConsultaCobrosView from './ConsultaCobrosView';
import ConsultaPedidosView from './ConsultaPedidosView';
import ConsultaPedidosCotizacionesView from './ConsultaPedidosCotizacionesView';
import ConsultaFacturasView from './ConsultaFacturasView';
import ConsultaClienteView from './ConsultaClienteView';
import PedidoView from './PedidoView';
import PedidoArticulosView from './PedidoArticulosView';
import CotizacionesView from './CotizacionesView';
import DescuentosView from './DescuentosView';
import PromocionalesView from './PromocionalesView';
import AnularDocumentoView from './AnularDocumentoView';
import NotaCreditoView from './NotaCreditoView';
import NotaCreditoCapturaView from './NotaCreditoCapturaView';
import ConsultaNotasCreditoView from './ConsultaNotasCreditoView';
import ConsultaInventariosView from './ConsultaInventariosView';
import ClientePotencialView from './ClientePotencialView';
import TipoClienteModal from '../../components/clientes/TipoClienteModal';
import { CONSULTAS } from '../../constants/consultas';
import { OPCIONES_CLIENTE } from '../../constants/opcionesCliente';
import { MENSAJE_POTENCIAL } from '../../repositories/clientesPotenciales';
import { getTipoCliCliente, guardarCambiosCliente } from '../../repositories/clienteCambios';
import { getPromocionesTipoCliente } from '../../repositories/promociones';
import { registrarVisita } from '../../repositories/visitas';
import { getUbicacionCliente } from '../../repositories/clientes';
import { getDocumentosCobro } from '../../repositories/cobros';
import { encabezadoPorDefecto, getPedidoParaEditar, TIPOS_PEDIDO } from '../../repositories/pedidos';
import { formatMonto } from '../../utils/formato';
import { colors } from '../../theme';

// Fecha y hora local de un ISO (app_meta guarda la última carga en UTC): "02/12/2026 08:15".
const formatFechaHora = (iso) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso ?? '');
  const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
};

// Opciones prohibidas para un cliente potencial (solo visitas y cotizaciones; el servidor también lo valida).
const OPCIONES_NO_POTENCIAL = ['pedido', 'cobros', 'notaCredito', 'promocionales'];

// Estado de visita (EFECT_VISITA_RT) con que se registra la visita al guardar un pedido.
const ESTADO_VISITA_EFECTIVA = '01';

const TABS = [
  {
    key: 'validar',
    label: 'Validar',
    icon: { family: 'MaterialCommunityIcons', name: 'clipboard-check-outline' },
    activeIcon: { family: 'Feather', name: 'check' },
  },
  { key: 'consulta', label: 'Consulta', icon: { family: 'Feather', name: 'search' } },
];

// Contenedor del módulo Clientes: el menú inferior cambia la vista activa.
export default function ClientesScreen({ onBack }) {
  const insets = useSafeAreaInsets();
  const [activeTab, setActiveTab] = useState('validar');
  // Sube cada vez que termina una sincronización para que Validar vuelva a leer la base.
  const [refreshKey, setRefreshKey] = useState(0);
  // Cliente que se está validando ({ cliente, ruta }); abre la página de opciones.
  const [validando, setValidando] = useState(null);
  // Registro de visita en curso ({ cliente, ruta, inicio, fin }), tras confirmar al salir de Validar.
  const [registro, setRegistro] = useState(null);
  // Último cliente seleccionado en la tabla ({ cliente, ruta }).
  const [seleccion, setSeleccion] = useState(null);
  // Opción abierta desde las opciones del cliente ('cobros' | 'pedido' | 'cotizacion' | 'descuentos' |
  // 'notaCredito' | 'consultar'...); null = menú.
  const [opcionActiva, setOpcionActiva] = useState(null);
  // Cobro en curso ({ moneda, tipoPago }) tras continuar desde Cobros; abre la tabla de documentos.
  const [cobro, setCobro] = useState(null);
  // Pago en curso ({ documentos, saldoTotal }) tras tocar Pagar en uno o varios documentos; cada
  // documento lleva saldo y aPagar en la moneda del cobro.
  const [pago, setPago] = useState(null);
  // Recibo abierto (ID de COBRO_PAGO) tras guardar un pago o desde los abonos anteriores.
  const [reciboVer, setReciboVer] = useState(null);
  // Filtro de Documentos a cobrar ('pendientes' | 'abonos'); se conserva al volver de un recibo.
  const [filtroCobro, setFiltroCobro] = useState('pendientes');
  // Encabezado del pedido (o cotización) en curso tras continuar desde Pedido; abre la tabla de artículos.
  const [pedido, setPedido] = useState(null);
  // En Cotización: true = captura de una nueva; false = lista de cotizaciones del cliente.
  const [nuevaCotizacion, setNuevaCotizacion] = useState(false);
  // Atajo desde Descuentos y promociones: artículo con el que se abrió el pedido o la cotización
  // ({ codigo, cantMin }), saltando el encabezado. null = flujo normal.
  const [atajoDescuento, setAtajoDescuento] = useState(null);
  // Pestaña abierta en Descuentos y promociones ('descuentos' | 'promociones'), para volver a ella.
  const [tabDescuentos, setTabDescuentos] = useState('descuentos');
  // Consulta abierta desde el Menú Consultar del cliente (p. ej. 'cobros'); null = menú.
  const [consulta, setConsulta] = useState(null);
  // Consulta abierta desde la pestaña Consulta (lupa) sobre el cliente seleccionado en la tabla.
  const [consultaTab, setConsultaTab] = useState(null);
  // Notas de crédito: CCF elegido (de getCcfCliente) sobre el que se captura la NC; null = lista de CCF.
  const [ccfNota, setCcfNota] = useState(null);
  // Pedido o cotización SIN ENVIAR que se edita desde Consulta > Pedidos y cotizaciones
  // ({ cliente, ruta, ...getPedidoParaEditar }); null = no se edita nada.
  const [edicionPedido, setEdicionPedido] = useState(null);
  // Pestaña de Consulta > Pedidos y cotizaciones a la que se vuelve después de editar.
  const [tabPedidosConsulta, setTabPedidosConsulta] = useState('pedido');
  // Cliente sin tipo de cliente (TIPO_CLI) que se quiere validar: { cliente, ruta, tipos }. Abre el
  // selector obligatorio; al guardar se valida. null = cerrado.
  const [pideTipo, setPideTipo] = useState(null);
  // Formulario de cliente potencial abierto: { codigo } corrige el alta sin enviar de ese cliente; {} = alta
  // nueva. null = cerrado.
  const [potencialForm, setPotencialForm] = useState(null);
  // Día (1-7) con que se abre el filtro de Validar: el del potencial recién creado. null = hoy.
  const [diaInicial, setDiaInicial] = useState(null);

  // Alta de cliente potencial guardada en el equipo: queda seleccionado en su ruta y día.
  const handlePotencialGuardado = ({ codigo, nombre, ruta, dia }) => {
    const edicion = Boolean(potencialForm?.codigo);
    setPotencialForm(null);
    setRefreshKey((k) => k + 1);
    if (edicion) {
      // El nombre pudo cambiar: se actualiza en el cliente abierto.
      const renombrar = (sel) =>
        sel && sel.cliente.codigo === codigo ? { ...sel, cliente: { ...sel.cliente, nombre } } : sel;
      setSeleccion(renombrar);
      setValidando(renombrar);
      Alert.alert('Alta corregida', 'Los datos del cliente potencial se corrigieron. Envíalos con Datos > Enviar datos.');
      return;
    }
    setActiveTab('validar');
    setConsultaTab(null);
    setDiaInicial(dia);
    setSeleccion({ cliente: { codigo, nombre, potencial: true }, ruta });
    Alert.alert(
      'Cliente potencial guardado',
      `${nombre} quedó en la ruta ${ruta} con el código provisional ${codigo}. Se envía al servidor con Datos > Enviar datos.\n\n${MENSAJE_POTENCIAL}.`
    );
  };

  const abrirEdicionPedido = async ({ cliente, ruta }, doc, tab) => {
    try {
      const datos = await getPedidoParaEditar(ruta, doc.numero);
      setTabPedidosConsulta(tab);
      setEdicionPedido({ cliente, ruta, ...datos });
    } catch (e) {
      Alert.alert('No se puede editar', e?.message || 'No se pudo leer el documento.');
    }
  };

  // Aviso informativo al validar: el cliente tiene documentos pendientes de cobro (no bloquea nada).
  const avisarDocumentosPendientes = ({ cliente, ruta }) => {
    getDocumentosCobro({ cliente: cliente.codigo, ruta })
      .then((docs) => {
        if (!docs.length) return;
        Alert.alert(
          'Documentos pendientes',
          `${cliente.nombre} tiene ${docs.length} ${docs.length === 1 ? 'documento pendiente' : 'documentos pendientes'} de cobro.`
        );
      })
      .catch(() => {});
  };

  // inicio = hora en que se abre el módulo Validar del cliente. avisar = false: el aviso de documentos
  // pendientes lo muestra quien llama (para no encimar dos avisos).
  const abrirValidar = (sel, avisar = true) => {
    setDiaInicial(null);
    setValidando({ ...sel, inicio: new Date() });
    if (avisar) avisarDocumentosPendientes(sel);
  };

  // Después de asignar el tipo de cliente: qué promociones de ese tipo le aplican YA (están en el equipo:
  // el servidor manda todas las de tipo de cliente en cada Cargar datos). Si no hay ninguna, puede que
  // se hayan creado después de la última carga: se pide Cargar datos (envía el tipo y trae lo nuevo).
  // alCerrar: se llama al cerrar el aviso.
  const avisarPromocionesTipo = async ({ cliente, tipo, descripcion }, alCerrar) => {
    const nombreTipo = descripcion ? `${tipo} - ${descripcion}` : tipo;
    const quien = cliente.nombre || cliente.codigo;
    const envio = 'El tipo de cliente se envía al servidor con Datos > Enviar datos (o al hacer Cargar datos).';
    const cerrar = [{ text: 'Entendido', onPress: alCerrar }];
    let r;
    try {
      r = await getPromocionesTipoCliente(tipo);
    } catch (e) {
      Alert.alert(
        'Tipo de cliente guardado',
        `${quien} ahora es ${nombreTipo}, pero no se pudieron revisar sus promociones en el equipo.\n\n` +
          'Haz Datos > Cargar datos para que se envíe el tipo y se actualicen los descuentos. Si sigue igual, ' +
          `reporta este mensaje a soporte.\n\nDetalle: ${e?.message || String(e)} (FR_PROMOCION / FR_PROMOCION_DESTINO)`,
        cerrar
      );
      return;
    }
    if (!r.descargado) {
      Alert.alert(
        'Tipo de cliente guardado',
        `${quien} ahora es ${nombreTipo}, pero este equipo nunca ha descargado promociones.\n\n` +
          'Haz Datos > Cargar datos para que se envíe el tipo y se descarguen los descuentos de su tipo de cliente.',
        cerrar
      );
      return;
    }
    const cargadas = ` (promociones descargadas el ${formatFechaHora(r.descargado)})`;
    const vigentes = r.promociones.filter((p) => p.vigencia === 'vigente');
    const proximas = r.promociones.length - vigentes.length;
    if (!r.promociones.length) {
      Alert.alert(
        'Tipo de cliente guardado',
        `${quien} ahora es ${nombreTipo}. En el equipo no hay promociones para este tipo de cliente${cargadas}.\n\n` +
          'Si en la web se creó una después de esa fecha, haz Datos > Cargar datos: envía el tipo del cliente y ' +
          `descarga las promociones al día.\n\n${envio}`,
        cerrar
      );
      return;
    }
    const lista = vigentes
      .slice(0, 5)
      .map((p) => `• «${p.titulo}»`)
      .join('\n');
    const mas = vigentes.length > 5 ? `\n… y ${vigentes.length - 5} más` : '';
    Alert.alert(
      'Tipo de cliente guardado',
      `${quien} ahora es ${nombreTipo}. ` +
        (vigentes.length
          ? `Ya le aplican ${vigentes.length} ${vigentes.length === 1 ? 'promoción' : 'promociones'} de su tipo:\n${lista}${mas}\n\n` +
            'Las ves en Descuentos y promociones > Descuentos, y en el pedido al agregar sus artículos.'
          : 'Su tipo aún no tiene promociones vigentes hoy.') +
        (proximas ? ` Tiene ${proximas} ${proximas === 1 ? 'próxima' : 'próximas'}.` : '') +
        `\n\nSi falta alguna que se creó en la web después de la última carga${cargadas}, haz Datos > Cargar datos.\n\n${envio}`,
      cerrar
    );
  };

  // Antes de validar, el cliente debe tener tipo de cliente (CLIENTE_CIA.TIPO_CLI): define las
  // promociones 'K'. Si no lo tiene se abre el selector obligatorio. Si no se puede pedir, NO se valida:
  // se explica qué falta (para el vendedor) y el detalle técnico (para soporte).
  const validarCliente = async (sel) => {
    const { codigo, nombre } = sel.cliente;
    const quien = `${nombre || 'El cliente'} (${codigo}, ruta ${sel.ruta})`;
    let estado;
    try {
      estado = await getTipoCliCliente(codigo);
    } catch (e) {
      Alert.alert(
        'No se pudo validar el cliente',
        `No se pudo leer el tipo de cliente de ${quien} en la base del equipo.\n\n` +
          'Haz Datos > Cargar datos y vuelve a intentar. Si el problema sigue, reporta este mensaje a soporte.\n\n' +
          `Detalle: ${e?.message || String(e)} (CLIENTE_CIA.TIPO_CLI / alFAC_TIPO_CLI)`
      );
      return;
    }
    if (!estado.tieneDatosComerciales) {
      Alert.alert(
        'No se puede validar el cliente',
        `${quien} no tiene datos comerciales en el equipo, por eso no se le puede asignar el tipo de cliente.\n\n` +
          'Haz Datos > Cargar datos. Si después de cargar sigue igual, reporta este mensaje a soporte.\n\n' +
          'Detalle: el cliente no tiene fila en CLIENTE_CIA (no vino en GET /fr/sync/clientes con COD_CIA).'
      );
      return;
    }
    if (!estado.tipoCli) {
      if (!estado.tipos.length) {
        Alert.alert(
          'Faltan datos en el equipo',
          `${quien} no tiene tipo de cliente y el catálogo de tipos de cliente no está descargado.\n\n` +
            'Haz Datos > Cargar datos para descargarlo y vuelve a validar. Si después de cargar sigue igual, reporta este mensaje a soporte.\n\n' +
            'Detalle: la tabla local alFAC_TIPO_CLI está vacía (GET /fr/sync/tipoCliente no trajo tipos).'
        );
        return;
      }
      setPideTipo({ ...sel, tipos: estado.tipos });
      return;
    }
    abrirValidar(sel);
  };

  // Guarda el tipo elegido como un cambio del cliente pendiente de enviar (CLIENTE_CAMBIO, CAMPO
  // 'TIPO_CLI') y en CLIENTE_CIA.TIPO_CLI, para que ya le apliquen las promociones 'K'. NO se envía aquí:
  // sube con Datos > Enviar datos en cambiosCliente (POST /fr/sync/enviar). Un rechazo del servidor se
  // ve en el resultado del envío y en Consultar > Cliente.
  const guardarTipo = async (tipo) => {
    const sel = pideTipo;
    const { codigo, nombre } = sel.cliente;
    try {
      await guardarCambiosCliente(codigo, [{ campo: 'TIPO_CLI', valor: tipo }]);
    } catch (e) {
      Alert.alert(
        'No se guardó el tipo de cliente',
        `No se pudo guardar el tipo ${tipo} para ${nombre || 'el cliente'} (${codigo}) en la base del equipo. ` +
          'Vuelve a intentar; si el problema sigue, reporta este mensaje a soporte.\n\n' +
          `Detalle: ${e?.message || String(e)} (CLIENTE_CIA.TIPO_CLI / CLIENTE_CAMBIO)`
      );
      throw e;
    }
    setPideTipo(null);
    const validado = { cliente: sel.cliente, ruta: sel.ruta };
    abrirValidar(validado, false);
    const descripcion = sel.tipos.find((t) => String(t.codigo).trim() === String(tipo).trim())?.descripcion ?? null;
    // Primero qué promociones le aplican con su tipo; al cerrar, el aviso de documentos pendientes.
    avisarPromocionesTipo({ cliente: sel.cliente, tipo, descripcion }, () => avisarDocumentosPendientes(validado));
  };

  // El botón Validar del menú inferior abre las opciones del cliente seleccionado.
  const handleTab = (key) => {
    setConsultaTab(null);
    if (key === 'validar') {
      if (!seleccion) {
        setActiveTab('validar');
        Alert.alert('Validar', 'Selecciona un cliente de la tabla primero.');
        return;
      }
      validarCliente(seleccion);
      return;
    }
    setActiveTab(key);
  };

  const renderTab = () => {
    switch (activeTab) {
      case 'validar':
        return (
          <ValidarView
            onBack={onBack}
            refreshKey={refreshKey}
            onSelectCliente={(cliente, ruta) => setSeleccion(cliente ? { cliente, ruta } : null)}
            onNuevoPotencial={() => setPotencialForm({ ruta: seleccion?.ruta ?? null })}
            initialRutaCodigo={seleccion?.ruta ?? null}
            initialSelectedCodigo={seleccion?.cliente.codigo ?? null}
            initialDia={diaInicial}
          />
        );
      case 'consulta':
        return (
          <ConsultaView
            onBack={() => setActiveTab('validar')}
            onOpenConsulta={(opcion) => {
              if (!['cliente', 'inventario', 'cobros', 'documentos', 'pedidos', 'notas-credito'].includes(opcion.id)) {
                Alert.alert(opcion.title, 'Próximamente.');
              } else if (!seleccion) {
                Alert.alert(opcion.title, 'Selecciona un cliente de la tabla primero.');
              } else {
                setConsultaTab(opcion.id);
              }
            }}
          />
        );
      default:
        return null;
    }
  };

  // Al guardar un pedido (o cotización) la visita se registra sola como "Visita Efectiva" (tipo Real),
  // con el inicio de Validar, y se vuelve al menú del cliente. Al salir de Validar ya no se pregunta.
  const handlePedidoGuardado = async (numero) => {
    const tipo = TIPOS_PEDIDO[opcionActiva];
    setAtajoDescuento(null);
    setPedido(null);
    setNuevaCotizacion(false);
    setOpcionActiva(null);
    await registrarVisitaEfectiva(`${tipo.titulo} ${numero}`);
  };

  // Atajo desde Descuentos y promociones: arma el encabezado con los valores del cliente (sin pasar por
  // PedidoView) y abre la captura de artículos con el artículo del descuento ya seleccionado.
  // tipoKey: 'pedido' | 'cotizacion'. Si al cliente le faltan datos del encabezado, se avisa y se abre
  // el encabezado normal para completarlos (el artículo queda guardado y se selecciona igual).
  const hacerDesdeDescuento = async (tipoKey, descuento) => {
    if (tipoKey === 'pedido' && validando.cliente.potencial) {
      Alert.alert('Pedido no disponible', `${MENSAJE_POTENCIAL}. Puedes hacer una cotización.`);
      return;
    }
    let encabezado = null;
    let error = null;
    try {
      encabezado = await encabezadoPorDefecto(validando.cliente.codigo, validando.ruta);
    } catch (e) {
      error = e;
    }
    // Un descuento ({ articulo, cantMin }) o varios marcados en Descuentos: cola [{ codigo, cantMin, descripcion }]
    // que la captura abre uno tras otro.
    setAtajoDescuento(
      Array.isArray(descuento)
        ? descuento
        : { codigo: descuento.articulo, cantMin: descuento.cantMin, beneficio: descuento.beneficio ?? null }
    );
    setNuevaCotizacion(tipoKey === 'cotizacion');
    setPedido(encabezado);
    setOpcionActiva(tipoKey);
    if (error) {
      Alert.alert(
        `Datos ${TIPOS_PEDIDO[tipoKey].del}`,
        `${error?.message || 'No se pudo armar el encabezado.'} Completa el encabezado para continuar.`
      );
    }
  };

  // Al salir de la captura abierta con el atajo se vuelve a Descuentos y promociones.
  const volverADescuentos = () => {
    setAtajoDescuento(null);
    setPedido(null);
    setNuevaCotizacion(false);
    setOpcionActiva('descuentos');
  };

  // Registra la visita efectiva de la validación en curso (una sola vez por visita).
  const registrarVisitaEfectiva = async (notas) => {
    if (validando.visitaRegistrada) return; // otro documento en la misma visita: ya quedó registrada
    try {
      // Ubicación de la visita: las coordenadas del cliente (Validar > Ubicación > Asignar coordenadas).
      const ubicacion = await getUbicacionCliente(validando.ruta, validando.cliente.codigo);
      await registrarVisita({
        cliente: validando.cliente.codigo,
        ruta: validando.ruta,
        inicio: validando.inicio,
        fin: new Date(),
        tipo: 'R',
        razon: ESTADO_VISITA_EFECTIVA,
        notas,
        ubicacion,
      });
      setValidando((v) => (v ? { ...v, visitaRegistrada: true } : v));
      setRefreshKey((k) => k + 1); // la tabla marca al cliente como visitado
    } catch (e) {
      Alert.alert('No se pudo registrar la visita', e?.message || 'Error al insertar en la base local.');
    }
  };

  // Al salir de Validar se pregunta si se registra la visita (salvo que ya se registró con un pedido).
  const handleSalirValidar = () => {
    if (validando?.visitaRegistrada) {
      setOpcionActiva(null);
      setValidando(null);
      return;
    }
    Alert.alert('Registro de visita', '¿Desea registrar la visita del cliente?', [
      {
        text: 'No',
        style: 'cancel',
        onPress: () => {
          setOpcionActiva(null);
          setValidando(null);
        },
      },
      {
        text: 'Sí',
        onPress: () => {
          setOpcionActiva(null);
          setRegistro({ ...validando, fin: new Date() });
        },
      },
    ]);
  };

  // Inserta la visita en VISITA y VISITA_UBICACION (SQLite local; se subirá al servidor después).
  // `visita`: cliente, ruta, inicio, fin, tipo ('R'|'T'), razon (EFECT_VISITA), notas, ubicacion.
  const handleGuardarVisita = async (visita) => {
    try {
      await registrarVisita(visita);
    } catch (e) {
      Alert.alert('No se pudo guardar la visita', e?.message || 'Error al insertar en la base local.');
      return;
    }
    setRegistro(null);
    setValidando(null);
    setRefreshKey((k) => k + 1); // la tabla vuelve a leer para marcar al cliente como visitado
    Alert.alert('Visita registrada', 'La visita se guardó correctamente.');
  };

  if (potencialForm) {
    return (
      <ClientePotencialView
        codigo={potencialForm.codigo ?? null}
        rutaInicial={potencialForm.ruta ?? null}
        onBack={() => setPotencialForm(null)}
        onGuardado={handlePotencialGuardado}
      />
    );
  }

  if (registro) {
    return (
      <VisitaRegistroView
        cliente={registro.cliente}
        ruta={registro.ruta}
        inicio={registro.inicio}
        fin={registro.fin}
        onBack={() => {
          setRegistro(null);
          setValidando(null);
        }}
        onGuardar={handleGuardarVisita}
      />
    );
  }

  // Recibo de un pago: recién guardado (vuelve a la lista de documentos) o de un abono anterior
  // abierto desde la pantalla de pago (vuelve a ella).
  if (validando && opcionActiva === 'cobros' && cobro && reciboVer) {
    return <ReciboView idPago={reciboVer} onBack={() => setReciboVer(null)} />;
  }

  if (validando && opcionActiva === 'cobros' && cobro && pago) {
    return (
      <PagoView
        cliente={validando.cliente}
        ruta={validando.ruta}
        documentos={pago.documentos}
        moneda={cobro.moneda}
        saldoTotal={pago.saldoTotal}
        onBack={() => setPago(null)}
        onVerRecibo={setReciboVer}
        onPagado={({ idPago, recibo, pagado, saldoPendiente, documentos }) => {
          // El pago ya quedó en COBRO_PAGO; al volver, la lista de documentos lo descuenta del saldo.
          const numeros = documentos.join(', ');
          const varios = documentos.length > 1;
          setPago(null);
          setReciboVer(idPago);
          Alert.alert(
            `Recibo ${recibo}`,
            saldoPendiente > 0
              ? `Se abonaron ${formatMonto(pagado)} ${varios ? 'a los documentos' : 'al documento'} ${numeros}. Quedan pendientes ${formatMonto(saldoPendiente)}.`
              : `${varios ? 'Los documentos' : 'El documento'} ${numeros} ${varios ? 'quedaron pagados' : 'quedó pagado'} por completo (${formatMonto(pagado)}).`
          );
        }}
      />
    );
  }

  if (validando && opcionActiva === 'cobros' && cobro) {
    return (
      <CobroDocumentosView
        cliente={validando.cliente}
        ruta={validando.ruta}
        moneda={cobro.moneda}
        tipoPago={cobro.tipoPago}
        onBack={() => {
          setCobro(null);
          setFiltroCobro('pendientes');
        }}
        onPagar={(documentos, totales) => setPago({ documentos, ...totales })}
        onVerRecibo={setReciboVer}
        filtro={filtroCobro}
        onFiltroChange={setFiltroCobro}
      />
    );
  }

  if (validando && opcionActiva === 'cobros') {
    return (
      <CobrosView
        cliente={validando.cliente}
        ruta={validando.ruta}
        onBack={() => setOpcionActiva(null)}
        onContinuar={setCobro}
      />
    );
  }

  // Validar > Cotización > Editar: la captura con la cotización sin enviar; al guardar o salir se
  // vuelve a la lista. Es una corrección: no registra visita (eso lo hacen crear o aprobar).
  if (validando && opcionActiva === 'cotizacion' && edicionPedido) {
    return (
      <PedidoArticulosView
        cliente={edicionPedido.cliente}
        ruta={edicionPedido.ruta}
        encabezado={edicionPedido.encabezado}
        tipo={TIPOS_PEDIDO[edicionPedido.tipoKey]}
        edicion={edicionPedido}
        onBack={() => setEdicionPedido(null)}
        onGuardado={() => setEdicionPedido(null)}
      />
    );
  }

  // Pedido y Cotización usan las mismas pantallas de captura; solo cambia el tipo (TIP_DOC 'F' o 'C').
  // Cotización abre primero la lista del cliente (aprobar o crear una nueva).
  if (validando && TIPOS_PEDIDO[opcionActiva] && pedido) {
    return (
      <PedidoArticulosView
        cliente={validando.cliente}
        ruta={validando.ruta}
        encabezado={pedido}
        tipo={TIPOS_PEDIDO[opcionActiva]}
        articuloInicial={atajoDescuento}
        onBack={() => (atajoDescuento ? volverADescuentos() : setPedido(null))}
        onGuardado={handlePedidoGuardado}
      />
    );
  }

  if (validando && opcionActiva === 'cotizacion' && !nuevaCotizacion) {
    return (
      <CotizacionesView
        cliente={validando.cliente}
        ruta={validando.ruta}
        onBack={() => setOpcionActiva(null)}
        onNueva={() => setNuevaCotizacion(true)}
        onAprobada={(numero) => registrarVisitaEfectiva(`Pedido ${numero} (cotización aprobada)`)}
        bloqueoAprobar={validando.cliente.potencial ? `${MENSAJE_POTENCIAL}: la cotización se podrá aprobar cuando facturación lo convierta en cliente.` : null}
        onEditar={(cotizacion) => abrirEdicionPedido(validando, cotizacion, 'cotizacion')}
      />
    );
  }

  if (validando && TIPOS_PEDIDO[opcionActiva]) {
    return (
      <PedidoView
        cliente={validando.cliente}
        ruta={validando.ruta}
        tipo={TIPOS_PEDIDO[opcionActiva]}
        onBack={() =>
          atajoDescuento
            ? volverADescuentos()
            : opcionActiva === 'cotizacion'
              ? setNuevaCotizacion(false)
              : setOpcionActiva(null)
        }
        onContinuar={setPedido}
      />
    );
  }

  // Notas de crédito: lista de CCF del cliente y captura sobre el elegido.
  if (validando && opcionActiva === 'notaCredito' && ccfNota) {
    return (
      <NotaCreditoCapturaView
        cliente={validando.cliente}
        ruta={validando.ruta}
        ccf={ccfNota}
        onBack={() => setCcfNota(null)}
        onGuardada={(numero) => {
          setCcfNota(null);
          setOpcionActiva(null);
          Alert.alert(
            'Nota de crédito guardada',
            `Se guardó la nota de crédito ${numero} en el equipo. Envíala en Datos > Enviar Datos.`
          );
        }}
      />
    );
  }

  if (validando && opcionActiva === 'notaCredito') {
    return (
      <NotaCreditoView
        cliente={validando.cliente}
        ruta={validando.ruta}
        onBack={() => setOpcionActiva(null)}
        onElegir={setCcfNota}
      />
    );
  }

  if (validando && opcionActiva === 'promocionales') {
    return (
      <PromocionalesView cliente={validando.cliente} ruta={validando.ruta} onBack={() => setOpcionActiva(null)} />
    );
  }

  // Menú Anular: pedidos y cotizaciones del día en pestañas.
  if (validando && opcionActiva === 'anular') {
    return (
      <AnularDocumentoView cliente={validando.cliente} ruta={validando.ruta} onBack={() => setOpcionActiva(null)} />
    );
  }

  if (validando && opcionActiva === 'descuentos') {
    return (
      <DescuentosView
        cliente={validando.cliente}
        ruta={validando.ruta}
        onBack={() => setOpcionActiva(null)}
        onHacerDocumento={hacerDesdeDescuento}
        tab={tabDescuentos}
        onTabChange={setTabDescuentos}
      />
    );
  }

  if (validando && opcionActiva === 'consultar' && consulta === 'cliente') {
    return (
      <ConsultaClienteView
        cliente={validando.cliente}
        ruta={validando.ruta}
        onBack={() => setConsulta(null)}
        onCorregirAlta={() => setPotencialForm({ codigo: validando.cliente.codigo })}
      />
    );
  }

  if (!validando && activeTab === 'consulta' && consultaTab === 'cliente' && seleccion) {
    return (
      <ConsultaClienteView
        cliente={seleccion.cliente}
        ruta={seleccion.ruta}
        onBack={() => setConsultaTab(null)}
        onCorregirAlta={() => setPotencialForm({ codigo: seleccion.cliente.codigo })}
      />
    );
  }

  if (!validando && activeTab === 'consulta' && consultaTab === 'inventario' && seleccion) {
    return (
      <ConsultaInventariosView cliente={seleccion.cliente} ruta={seleccion.ruta} onBack={() => setConsultaTab(null)} />
    );
  }

  // Menú Consultar > Inventario (cliente validado): los inventarios del cliente y el botón para hacer
  // uno nuevo (un cliente potencial no admite inventarios: solo se consultan). En la pestaña Consulta (sin validar) es solo para ver.
  if (validando && opcionActiva === 'consultar' && consulta === 'inventario') {
    return (
      <ConsultaInventariosView
        cliente={validando.cliente}
        ruta={validando.ruta}
        permiteCapturar={!validando.cliente.potencial}
        onBack={() => setConsulta(null)}
      />
    );
  }

  if (!validando && activeTab === 'consulta' && consultaTab === 'notas-credito' && seleccion) {
    return (
      <ConsultaNotasCreditoView cliente={seleccion.cliente} ruta={seleccion.ruta} onBack={() => setConsultaTab(null)} />
    );
  }

  if (validando && opcionActiva === 'consultar' && consulta === 'notas-credito') {
    return (
      <ConsultaNotasCreditoView cliente={validando.cliente} ruta={validando.ruta} onBack={() => setConsulta(null)} />
    );
  }

  if (!validando && activeTab === 'consulta' && consultaTab === 'cobros' && seleccion) {
    return (
      <ConsultaCobrosView cliente={seleccion.cliente} ruta={seleccion.ruta} onBack={() => setConsultaTab(null)} />
    );
  }

  // Consulta > Documentos: documentos vencidos del cliente seleccionado (sin registrar visita).
  if (!validando && activeTab === 'consulta' && consultaTab === 'documentos' && seleccion) {
    return (
      <ConsultaCobrosView
        cliente={seleccion.cliente}
        ruta={seleccion.ruta}
        soloVencidos
        onBack={() => setConsultaTab(null)}
      />
    );
  }

  // Consulta > Pedidos y cotizaciones: los del cliente que están en el equipo (sin registrar visita).
  // Editar abre la misma captura con el documento; al guardar o salir se vuelve a la consulta (no se
  // registra otra visita: la del documento ya quedó al crearlo).
  if (!validando && activeTab === 'consulta' && consultaTab === 'pedidos' && seleccion) {
    if (edicionPedido) {
      return (
        <PedidoArticulosView
          cliente={edicionPedido.cliente}
          ruta={edicionPedido.ruta}
          encabezado={edicionPedido.encabezado}
          tipo={TIPOS_PEDIDO[edicionPedido.tipoKey]}
          edicion={edicionPedido}
          onBack={() => setEdicionPedido(null)}
          onGuardado={() => setEdicionPedido(null)}
        />
      );
    }
    return (
      <ConsultaPedidosCotizacionesView
        cliente={seleccion.cliente}
        ruta={seleccion.ruta}
        tabInicial={tabPedidosConsulta}
        onEditar={(doc, tab) => abrirEdicionPedido(seleccion, doc, tab)}
        onBack={() => {
          setTabPedidosConsulta('pedido');
          setConsultaTab(null);
        }}
      />
    );
  }

  if (validando && opcionActiva === 'consultar' && consulta === 'pedidos') {
    return (
      <ConsultaPedidosView cliente={validando.cliente} ruta={validando.ruta} onBack={() => setConsulta(null)} />
    );
  }

  if (validando && opcionActiva === 'consultar' && consulta === 'documentos') {
    return (
      <ConsultaFacturasView cliente={validando.cliente} ruta={validando.ruta} onBack={() => setConsulta(null)} />
    );
  }

  if (validando && opcionActiva === 'consultar' && consulta === 'cobros') {
    return (
      <ConsultaCobrosView
        cliente={validando.cliente}
        ruta={validando.ruta}
        onBack={() => setConsulta(null)}
      />
    );
  }

  if (validando && opcionActiva === 'consultar') {
    return (
      <ClienteOpcionesView
        title="Menú Consultar"
        info="Consulta la información del cliente: su ficha, inventarios, documentos por cobrar, facturas, notas de crédito y pedidos."
        opciones={CONSULTAS}
        columns={2}
        cliente={validando.cliente}
        ruta={validando.ruta}
        onBack={() => setOpcionActiva(null)}
        onOpcion={(opcion) => {
          if (['cobros', 'cliente', 'inventario', 'pedidos', 'documentos', 'notas-credito'].includes(opcion.id)) {
            setConsulta(opcion.id);
          } else Alert.alert(opcion.title, 'Próximamente.');
        }}
      />
    );
  }

  if (validando) {
    // Cliente potencial: sin pedidos, cobros, notas de crédito ni promocionales.
    const potencial = Boolean(validando.cliente.potencial);
    return (
      <ClienteOpcionesView
        cliente={validando.cliente}
        ruta={validando.ruta}
        onBack={handleSalirValidar}
        opciones={potencial ? OPCIONES_CLIENTE.filter((o) => !OPCIONES_NO_POTENCIAL.includes(o.id)) : OPCIONES_CLIENTE}
        info={
          potencial
            ? `${MENSAJE_POTENCIAL}. Al salir, la app te pregunta si registras la visita.`
            : undefined
        }
        onOpcion={(opcion) => {
          if (potencial && OPCIONES_NO_POTENCIAL.includes(opcion.id)) {
            Alert.alert(opcion.title, `${MENSAJE_POTENCIAL}.`);
            return;
          }
          if (
            [
              'cobros',
              'pedido',
              'cotizacion',
              'descuentos',
              'promocionales',
              'notaCredito',
              'anular',
              'consultar',
            ].includes(opcion.id)
          ) {
            setNuevaCotizacion(false);
            setCcfNota(null);
            setAtajoDescuento(null);
            setTabDescuentos('descuentos');
            setOpcionActiva(opcion.id);
          }
          else Alert.alert(opcion.title, 'Próximamente.');
        }}
      />
    );
  }

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <StatusBar style="dark" />
      {renderTab()}
      <BottomTabBar items={TABS} activeKey={activeTab} onChange={handleTab} />
      <TipoClienteModal
        visible={pideTipo != null}
        cliente={pideTipo?.cliente}
        tipos={pideTipo?.tipos}
        onGuardar={guardarTipo}
        onCancelar={() => setPideTipo(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.surface,
  },
});
