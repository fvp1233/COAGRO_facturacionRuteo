import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Feather } from '@expo/vector-icons';
import { descargarClientes } from '../services/syncClientes';
import { descargarArticulos } from '../services/syncArticulos';
import { descargarCobros, descargarCobrosAgente } from '../services/syncCobros';
import { descargarCobrosOtros, sinCobrosOtros } from '../services/syncCobrosOtros';
import { descargarConsecutivos } from '../services/syncConsecutivos';
import { descargarCotizaciones } from '../services/syncCotizaciones';
import { descargarLotes } from '../services/syncLotes';
import { descargarCuentasBanco } from '../services/syncCuentasBanco';
import { descargarHistorialPedidosRuta } from '../services/historialPedidos';
import { descargarHistorialFacturasRuta } from '../services/historialFacturas';
import { getDatabase } from '../db/database';
import { refrescarSesion } from '../services/mobileAuth';
import { PANTALLA_RUTA, pantallaInicial } from '../services/navegacion';
import {
  apartadoDelError,
  contarPendientes,
  enviarPendientes,
  enviarPorApartado,
  limpiarEnviados,
  puedeEnviarPorApartado,
} from '../services/enviarDatos';
import { descargarRecibosPendientes } from '../services/syncRecibos';
import { descargarAprobaciones } from '../services/syncAprobaciones';
import { subirColaComprobantes } from '../services/comprobantes';
import { limpiarComprobantesHuerfanos } from '../repositories/comprobantes';
import { descargarMetasRecientes } from '../services/syncMetas';
import { descargarDescuentos } from '../services/syncDescuentos';
import { descargarPromociones } from '../services/syncPromociones';
import { descargarCondicionesCliente } from '../services/syncCondicionesCliente';
import { descargarTiposCliente } from '../services/syncTipoCliente';
import { descargarPromocionales } from '../services/syncPromocionales';
import { descargarEmpresa } from '../services/syncEmpresa';
import { descargarMunicipios } from '../services/syncMunicipios';
import { descargarFichasArticulo, limpiarCopiasFichas } from '../services/fichaArticulo';
import { descargarNotasCredito } from '../services/syncNotasCredito';
import { descargarInventarios } from '../services/syncInventarios';
import { isAuthError, isNetworkError } from '../services/api';
import { esErrorVinculada } from '../services/deviceFirma';
import FirmaEquipo from '../components/ui/FirmaEquipo';
import Copyright from '../components/ui/Copyright';
import { contarClientes, getUltimaSincronizacion } from '../repositories/clientes';
import { contarArticulos } from '../repositories/articulos';
import { colors, radius, spacing } from '../theme';

const ACCENT = colors.primary;

const ACTIONS = [
  { id: 'cargar', title: 'Cargar datos', subtitle: 'Descargar datos desde el servidor', icon: 'download-cloud' },
  { id: 'enviar', title: 'Enviar Datos', subtitle: 'Enviar al servidor lo registrado', icon: 'upload-cloud' },
];

function formatFecha(iso) {
  if (!iso) return 'Nunca';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Nunca';
  return d.toLocaleString('es', { dateStyle: 'medium', timeStyle: 'short' });
}

// Sincronización de datos.
// - "Enviar Datos" sube lo registrado en el equipo (ubicaciones, visitas, pedidos, aprobaciones de
//   cotizaciones y consecutivos).
// - "Cargar datos" primero envía lo pendiente y SOLO si ya no queda nada por enviar borra lo enviado
//   (pedidos y visitas anteriores) y vuelve a llenar las tablas con las del sistema en línea (si no,
//   lo pendiente se perdería). Primero descarga TODO a memoria y después lo guarda en UNA
//   transacción: si se corta la red o falla una descarga, la base queda como estaba.
// onRolCambiado: el servidor respondió que el usuario ya no es RUTA; App vuelve a decidir la pantalla.
export default function DatosScreen({ module, onBack, onRolCambiado }) {
  const insets = useSafeAreaInsets();
  const [ultima, setUltima] = useState(null);
  const [total, setTotal] = useState(0);
  const [totalArticulos, setTotalArticulos] = useState(0);
  const [pendientes, setPendientes] = useState(0);
  // Acción en curso: 'cargar' | 'enviar' | null.
  const [accion, setAccion] = useState(null);
  const [resumen, setResumen] = useState(null);
  const [envio, setEnvio] = useState('');
  const [errores, setErrores] = useState([]);
  const [error, setError] = useState('');
  // Avisos de descargas que fallaron sin detener la carga (metas, empresa).
  const [avisos, setAvisos] = useState([]);
  // ok = true: aviso de éxito (verde, como el del envío); si no, de error (rojo).
  const agregarAviso = (texto, ok = false) => setAvisos((lista) => [...lista, { texto, ok }]);
  const [vinculada, setVinculada] = useState(false);

  const refrescar = useCallback(async () => {
    try {
      setUltima(await getUltimaSincronizacion());
      setTotal(await contarClientes());
      setTotalArticulos(await contarArticulos());
      setPendientes((await contarPendientes()).total);
    } catch {
      // si la base falla, el error se mostrará al cargar datos
    }
  }, []);

  useEffect(() => {
    refrescar();
  }, [refrescar]);

  const limpiar = () => {
    setError('');
    setVinculada(false);
    setResumen(null);
    setEnvio('');
    setErrores([]);
    setAvisos([]);
  };

  const mostrarError = (e, sinRed) => {
    // La renovación del token se intenta una sola vez; si la handheld ya está ligada a otro
    // equipo, se detiene aquí y se muestra la firma de este equipo.
    setVinculada(esErrorVinculada(e));
    setError(isNetworkError(e) ? sinRed : e?.message || 'Ocurrió un error.');
  };

  // Alerta cuando el servidor rechaza TODO el envío: dice qué falló y ofrece enviar por separado lo
  // que está bien. Resuelve true si el usuario elige enviar lo que está bien.
  const confirmarEnvioParcial = (e) =>
    new Promise((resolve) => {
      const apartado = apartadoDelError(e);
      Alert.alert(
        'No se pudo enviar',
        `${e?.message || 'El servidor rechazó el envío.'}\n\n` +
          (apartado ? `El problema está en: ${apartado}.\n\n` : '') +
          '¿Quieres enviar lo que está bien? Cada apartado se envía por separado; el que tenga error se queda en el equipo, sin enviarse, para que lo corrijas.',
        [
          { text: 'Cancelar', style: 'cancel', onPress: () => resolve(false) },
          { text: 'Enviar lo que está bien', onPress: () => resolve(true) },
        ],
        { cancelable: true, onDismiss: () => resolve(false) }
      );
    });

  // Envía lo pendiente. Devuelve { todo: true si todo quedó en el servidor, enviados, noEnviados }.
  // Si el servidor rechaza el envío completo, ofrece enviar por apartado (lo que falla queda en el equipo).
  const enviar = async () => {
    let resultado;
    try {
      resultado = { ...(await enviarPendientes()), noEnviados: [] };
    } catch (e) {
      if (!puedeEnviarPorApartado(e) || !(await confirmarEnvioParcial(e))) throw e;
      resultado = await enviarPorApartado();
    }
    const { enviados, errores: fallidos, noEnviados } = resultado;
    // Descuentos sobre el tope pendientes / rechazados por el supervisor (se enviaron igual).
    for (const aviso of resultado.avisos ?? []) agregarAviso(aviso);
    setErrores([
      ...noEnviados.map((n) => ({
        tipo: n.nombre,
        registro: n.registro ? `${n.registro} (quedó en el equipo)` : '(no se envió; quedó en el equipo)',
        error: n.error,
      })),
      ...fallidos,
    ]);
    if (enviados) setEnvio(`Se enviaron ${enviados} ${enviados === 1 ? 'registro' : 'registros'} al servidor.`);
    if (noEnviados.length) {
      Alert.alert(
        'Envío parcial',
        `${enviados ? `Se enviaron ${enviados} ${enviados === 1 ? 'registro' : 'registros'}.` : 'No se envió ningún registro.'}\n\n` +
          'Quedaron en el equipo sin enviar:\n' +
          noEnviados.map((n) => `• ${n.nombre}${n.registro ? ` ${n.registro}` : ''}: ${n.error}`).join('\n') +
          '\n\nCorrígelos (o descártalos) desde la consulta del cliente y vuelve a usar Enviar Datos.'
      );
    }
    return { todo: fallidos.length === 0 && noEnviados.length === 0, enviados, noEnviados };
  };

  // Sube la cola de comprobantes de transferencia / depósito (después de /enviar: el recibo ya debe
  // estar en el servidor). Nunca lanza ni detiene la sincronización: lo que falle queda en cola.
  const subirComprobantes = async () => {
    const r = await subirColaComprobantes({ forzar: true });
    if (r.subidos) {
      agregarAviso(`Se ${r.subidos === 1 ? 'subió 1 comprobante' : `subieron ${r.subidos} comprobantes`} de cobro.`, true);
    }
    for (const x of r.rechazados) {
      agregarAviso(`El comprobante del recibo ${x.recibo} (cuenta ${x.cuenta}) fue rechazado: ${x.error}`);
    }
    if (r.pendientes) {
      agregarAviso(
        `${r.pendientes === 1 ? 'Quedó 1 comprobante' : `Quedaron ${r.pendientes} comprobantes`} en cola; se reintentará después` +
          (r.ultimoError ? ` (${r.ultimoError})` : '.')
      );
    }
  };

  const enviarDatos = async () => {
    if (accion) return;
    setAccion('enviar');
    limpiar();
    try {
      const { todo, enviados, noEnviados } = await enviar();
      await subirComprobantes();
      if (todo && !enviados) setEnvio('No hay datos pendientes de enviar.');
      if (noEnviados.length) {
        setError(
          `No se enviaron: ${noEnviados
            .map((n) => (n.registro ? `${n.nombre} ${n.registro}` : n.nombre))
            .join(', ')}. Quedaron en el equipo: corrígelos y vuelve a enviar.`
        );
      } else if (!todo) {
        setError('Algunos registros no se enviaron. Revisa los errores e intenta de nuevo.');
      }
    } catch (e) {
      mostrarError(e, 'No se pudo enviar, intenta de nuevo. Revisa tu conexión a internet.');
    } finally {
      await refrescar();
      setAccion(null);
    }
  };

  const cargarDatos = async () => {
    if (accion) return;
    setAccion('cargar');
    limpiar();
    try {
      // Valida el token (renovándolo si venció) y actualiza las rutas de la handheld antes de bajar datos.
      const sesion = await refrescarSesion();
      // Si el usuario dejó de ser RUTA no se llama a /fr/sync/*: se vuelve a navegar según el rol nuevo.
      if (sesion?.rolCambiado && pantallaInicial({ rol: sesion.usuario?.rol }) !== PANTALLA_RUTA) {
        onRolCambiado?.();
        return;
      }
      // Primero se sube lo pendiente: la carga borra las tablas locales.
      const resultadoEnvio = await enviar();
      // Comprobantes: después de /enviar y antes de recibosPendientes (que trae COMPROBANTE = 'S').
      await subirComprobantes();
      if (!resultadoEnvio.todo) {
        setError(
          'No se cargaron los datos: el servidor rechazó algunos registros. Corrígelos y vuelve a intentar; la carga borraría lo que está pendiente.'
        );
        return;
      }
      // Se vuelve a contar en la base: nada se borra si quedó algo sin marcar como enviado.
      const { total: quedan } = await contarPendientes();
      if (quedan) {
        setError(
          `No se cargaron los datos: quedan ${quedan} ${quedan === 1 ? 'registro pendiente' : 'registros pendientes'} de enviar. Usa Enviar Datos y vuelve a intentar.`
        );
        return;
      }
      // Cuando haya más tablas, se descargan aquí una tras otra. Nada se escribe todavía.
      const descargas = {
        clientes: await descargarClientes(),
        articulos: await descargarArticulos(),
        lotes: await descargarLotes(),
        cobros: await descargarCobros(),
        cobrosAgente: await descargarCobrosAgente(),
        // Después de articulos: guarda en ARTICULO los artículos de flete (articulos borra la tabla).
        consecutivos: await descargarConsecutivos(),
        cotizaciones: await descargarCotizaciones(),
        historialPedidos: await descargarHistorialPedidosRuta(),
        historialFacturas: await descargarHistorialFacturasRuta(),
        cuentasBanco: await descargarCuentasBanco(),
        descuentos: await descargarDescuentos(),
        promociones: await descargarPromociones(),
        condicionesCliente: await descargarCondicionesCliente(),
        tiposCli: await descargarTiposCliente(),
        promocionales: await descargarPromocionales(),
        // Metas de venta (mes actual del servidor y los 3 anteriores, para consultarlas sin conexión). Un error de negocio (p. ej. la handheld
        // sin agente asignado) no detiene la carga: se avisa y las metas guardadas no se tocan.
        // Sesión vencida o sin red sí detienen la carga, como en las demás descargas.
        metas: await descargarMetasRecientes().catch((e) => {
          if (isAuthError(e) || isNetworkError(e)) throw e;
          agregarAviso(`No se actualizaron las metas: ${e?.message || 'error del servidor'}`);
          return { guardar: async () => {}, resumen: { metas: null, omitidos: 0 } };
        }),
        // Datos del emisor para el PDF del pedido sin conexión. Igual que metas: un error del servidor
        // (p. ej. el endpoint aún no existe) no detiene la carga; se conservan los datos guardados.
        empresa: await descargarEmpresa().catch((e) => {
          if (isAuthError(e) || isNetworkError(e)) throw e;
          agregarAviso(`No se actualizaron los datos de la empresa: ${e?.message || 'error del servidor'}`);
          return { guardar: async () => {}, resumen: { empresa: 0, omitidos: 0 } };
        }),
        // Departamentos, municipios y distritos (catálogos de Softland): igual, si el servidor falla
        // se conservan los guardados.
        municipios: await descargarMunicipios().catch((e) => {
          if (isAuthError(e) || isNetworkError(e)) throw e;
          agregarAviso(`No se actualizaron los departamentos, municipios y distritos: ${e?.message || 'error del servidor'}`);
          return { guardar: async () => {}, resumen: { departamentos: 0, municipios: 0, distritos: 0, omitidos: 0 } };
        }),
        // Lista de fichas técnicas de artículos (sin PDF). Igual: si falla se conserva la guardada.
        fichas: await descargarFichasArticulo().catch((e) => {
          if (isAuthError(e) || isNetworkError(e)) throw e;
          agregarAviso(`No se actualizaron las fichas técnicas: ${e?.message || 'error del servidor'}`);
          return { guardar: async () => {}, resumen: { fichas: 0, omitidos: 0 } };
        }),
        // Notas de crédito de las rutas (pendientes de procesar y de los últimos 30 días). Si el servidor
        // falla se conservan las guardadas; las que aún no se envían nunca se tocan.
        notasCredito: await descargarNotasCredito().catch((e) => {
          if (isAuthError(e) || isNetworkError(e)) throw e;
          agregarAviso(`No se actualizaron las notas de crédito: ${e?.message || 'error del servidor'}`);
          return { guardar: async () => {}, resumen: { notasCredito: null, omitidos: 0 } };
        }),
        // Inventarios de clientes de las rutas (pendientes de procesar y de los últimos 30 días). Igual:
        // si el servidor falla se conservan los guardados; los que aún no se envían nunca se tocan.
        inventarios: await descargarInventarios().catch((e) => {
          if (isAuthError(e) || isNetworkError(e)) throw e;
          agregarAviso(`No se actualizaron los inventarios de clientes: ${e?.message || 'error del servidor'}`);
          return { guardar: async () => {}, resumen: { inventarios: null, omitidos: 0 } };
        }),
        // Abonos de otros vendedores (otras handhelds) pendientes de aplicar, para el Calendario. Si el
        // servidor falla se vacían (no se marca nada como cobrado con datos viejos) y se avisa.
        cobrosOtros: await descargarCobrosOtros().catch((e) => {
          if (isAuthError(e) || isNetworkError(e)) throw e;
          agregarAviso(`No se actualizaron los cobros de otros vendedores: ${e?.message || 'error del servidor'}`);
          return sinCobrosOtros;
        }),
        // Va al final: cuadra los recibos del equipo con los pendientes del servidor (DOC_PRO = 'N').
        recibos: await descargarRecibosPendientes(),
        // Recibos y notas de crédito aprobados en la web (no es DOC_PRO). Va después del envío para que
        // lo recién enviado ya exista en el servidor. Cualquier error (success = false, red, formato) no
        // detiene la carga: se avisa y la tabla de aprobaciones conserva lo anterior.
        aprobaciones: await descargarAprobaciones()
          .then((d) => {
            // Descuento sobre el tope rechazado por el supervisor: no se puede editar ni reenviar.
            for (const num of d.resumen.rechazadosNuevos ?? []) {
              agregarAviso(`El supervisor rechazó el descuento del documento ${num}. Debes hacer un pedido nuevo.`);
            }
            return d;
          })
          .catch((e) => {
            agregarAviso(`No se actualizaron las aprobaciones de cobros y notas de crédito: ${e?.message || 'error del servidor'}`);
            return { guardar: async () => {}, resumen: { recibos: null, notasCredito: null, omitidos: 0 } };
          }),
      };
      const db = await getDatabase();
      await db.withTransactionAsync(async () => {
        await limpiarEnviados(db);
        for (const d of Object.values(descargas)) await d.guardar(db);
      });
      // Fuera de la transacción: borra las copias de fichas que ya no están en la lista.
      await limpiarCopiasFichas().catch(() => {});
      // Y los comprobantes de recibos que ya no están en el equipo (procesados y borrados).
      await limpiarComprobantesHuerfanos().catch(() => {});
      const { clientes, articulos, lotes, cobros, cobrosAgente, cobrosOtros, consecutivos, cotizaciones, historialPedidos, historialFacturas, cuentasBanco, descuentos, promociones, condicionesCliente, tiposCli, promocionales, recibos, metas, notasCredito, inventarios } =
        Object.fromEntries(
        Object.entries(descargas).map(([k, d]) => [k, d.resumen])
      );
      setResumen({
        ...clientes,
        articulos: articulos.articulos,
        precios: articulos.precios,
        lotes: lotes.lotes,
        documentos: cobros.documentos,
        documentosAgente: cobrosAgente.documentos,
        consecutivos: consecutivos.consecutivos,
        cotizaciones: cotizaciones.cotizaciones,
        historialPedidos: historialPedidos.pedidos,
        historialFacturas: historialFacturas.facturas,
        cuentasBanco: cuentasBanco.cuentas,
        descuentos: descuentos.descuentos,
        promociones: promociones.promociones,
        condicionesCliente: condicionesCliente.condiciones,
        tiposCli: tiposCli.tipos,
        promocionales: promocionales.promocionales,
        recibosPendientes: recibos.recibos,
        metas: metas.metas,
        notasCredito: notasCredito.notasCredito,
        inventarios: inventarios.inventarios,
        omitidos:
          clientes.omitidos +
          articulos.omitidos +
          lotes.omitidos +
          cobros.omitidos +
          cobrosAgente.omitidos +
          cobrosOtros.omitidos +
          consecutivos.omitidos +
          cotizaciones.omitidos +
          historialPedidos.omitidos +
          historialFacturas.omitidos +
          cuentasBanco.omitidos +
          descuentos.omitidos +
          promociones.omitidos +
          condicionesCliente.omitidos +
          tiposCli.omitidos +
          promocionales.omitidos +
          recibos.omitidos +
          metas.omitidos +
          notasCredito.omitidos +
          inventarios.omitidos,
      });
    } catch (e) {
      mostrarError(e, 'Debes estar conectado a internet para enviar y descargar los datos. Revisa tu conexión e intenta de nuevo.');
    } finally {
      // Si algo falló, la transacción no guardó nada: los contadores siguen mostrando lo anterior.
      await refrescar();
      setAccion(null);
    }
  };

  const handlePress = (action) => {
    if (action.id === 'cargar') {
      cargarDatos();
    } else if (action.id === 'enviar') {
      enviarDatos();
    }
  };

  return (
    <View style={[styles.root, { paddingTop: insets.top + spacing.sm, paddingBottom: insets.bottom + spacing.md }]}>
      <StatusBar style="dark" />

      <View style={styles.header}>
        <Pressable onPress={onBack} hitSlop={8} style={styles.back}>
          <Feather name="arrow-left" size={20} color={colors.text} />
        </Pressable>
        <Text style={styles.title}>{module?.title ?? 'Datos'}</Text>
      </View>

      <ScrollView contentContainerStyle={styles.list}>
        <View style={styles.statusCard}>
          <Text style={styles.line}>
            Última carga: <Text style={styles.bold}>{formatFecha(ultima)}</Text>
          </Text>
          <Text style={styles.line}>
            Clientes guardados: <Text style={styles.bold}>{total}</Text>
          </Text>
          <Text style={styles.line}>
            Artículos guardados: <Text style={styles.bold}>{totalArticulos}</Text>
          </Text>
          <Text style={styles.line}>
            Pendientes de enviar: <Text style={[styles.bold, pendientes > 0 && styles.pendiente]}>{pendientes}</Text>
          </Text>
        </View>

        {ACTIONS.map((action) => (
          <Pressable
            key={action.id}
            onPress={() => handlePress(action)}
            style={({ pressed }) => [styles.button, pressed && styles.pressed]}
          >
            <View style={styles.iconWrap}>
              <Feather name={action.icon} size={24} color={colors.onPrimary} />
            </View>
            <View style={styles.texts}>
              <Text style={styles.buttonTitle}>{action.title}</Text>
              <Text style={styles.buttonSubtitle}>{action.subtitle}</Text>
            </View>
            {accion === action.id ? (
              <ActivityIndicator color={ACCENT} />
            ) : (
              <Feather name="chevron-right" size={20} color={colors.textDisabled} />
            )}
          </Pressable>
        ))}

        {envio ? (
          <View style={[styles.message, styles.ok]}>
            <Text style={styles.okText}>{envio}</Text>
          </View>
        ) : null}

        {resumen ? (
          <View style={[styles.message, styles.ok]}>
            <Text style={styles.okText}>
              Carga completa: {resumen.clientes} clientes, {resumen.clientesCia} datos comerciales, {resumen.rutas} rutas, {resumen.asignaciones} asignaciones, {resumen.articulos} artículos, {resumen.precios} precios, {resumen.lotes} lotes, {resumen.documentos} documentos por cobrar ({resumen.documentosAgente} tuyos), {resumen.consecutivos} consecutivos de ruta, {resumen.cotizaciones} cotizaciones, historial de {resumen.historialPedidos} pedidos y {resumen.historialFacturas} facturas, {resumen.cuentasBanco} cuentas de banco, {resumen.descuentos} descuentos, {resumen.promociones} promociones, {resumen.condicionesCliente} condiciones de cliente, {resumen.tiposCli} tipos de cliente, {resumen.promocionales} solicitudes de promocionales, {resumen.recibosPendientes} recibos pendientes de aplicar{resumen.metas != null ? `, ${resumen.metas} metas de venta del mes` : ''}{resumen.notasCredito != null ? `, ${resumen.notasCredito} notas de crédito` : ''}{resumen.inventarios != null ? `, ${resumen.inventarios} inventarios de clientes` : ''}.
              {resumen.omitidos > 0 ? ` (${resumen.omitidos} filas omitidas por datos incompletos)` : ''}
            </Text>
          </View>
        ) : null}

        {avisos.map((aviso) => (
          <View key={aviso.texto} style={[styles.message, aviso.ok ? styles.ok : styles.fail]}>
            <Text style={aviso.ok ? styles.okText : styles.failText}>{aviso.texto}</Text>
          </View>
        ))}

        {error ? (
          <View style={[styles.message, styles.fail]}>
            <Text style={styles.failText}>{error}</Text>
            {errores.map((e, i) => (
              <Text key={i} style={styles.failItem}>
                • {e.tipo} {e.registro}: {e.error}
              </Text>
            ))}
          </View>
        ) : null}

        {vinculada ? <FirmaEquipo label="Firma de este equipo (compártela con soporte)" /> : null}
      </ScrollView>

      <Copyright version />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.md,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginBottom: spacing.lg,
  },
  back: {
    width: 38,
    height: 38,
    borderRadius: radius.pill,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 20,
    fontWeight: '800',
    color: colors.text,
  },
  list: {
    gap: spacing.md,
  },
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.background,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.primarySoft,
    padding: spacing.md,
    gap: spacing.md,
  },
  pressed: {
    opacity: 0.85,
    transform: [{ scale: 0.99 }],
  },
  iconWrap: {
    width: 48,
    height: 48,
    borderRadius: radius.md,
    backgroundColor: ACCENT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  texts: {
    flex: 1,
  },
  buttonTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.text,
  },
  statusCard: {
    backgroundColor: colors.background,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: spacing.xs,
  },
  line: { fontSize: 13, color: colors.textMuted },
  bold: { fontWeight: '700', color: colors.text },
  message: { borderRadius: radius.md, padding: spacing.md },
  ok: { backgroundColor: colors.surface },
  okText: { fontSize: 13, color: colors.success },
  fail: { backgroundColor: colors.errorSoft },
  failText: { fontSize: 13, color: colors.error },
  failItem: { fontSize: 12, color: colors.error, marginTop: 4 },
  pendiente: { color: colors.warning },
  buttonSubtitle: {
    fontSize: 12,
    color: colors.textMuted,
    marginTop: 2,
  },
});
