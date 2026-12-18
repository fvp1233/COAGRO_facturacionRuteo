import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, AppState, BackHandler, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Feather } from '@expo/vector-icons';

import BottomTabBar from '../components/ui/BottomTabBar';
import CenteredHeader from '../components/ui/CenteredHeader';
import PrimaryButton from '../components/ui/PrimaryButton';
import TableroView from './supervisor/TableroView';
import RutaDetalleView from './supervisor/RutaDetalleView';
import FueraProgramacionView from './supervisor/FueraProgramacionView';
import PedidosDiaView from './supervisor/PedidosDiaView';
import PedidoDiaDetalleView from './supervisor/PedidoDiaDetalleView';
import HandheldsTableroView from './supervisor/HandheldsTableroView';
import AprobacionesView from './supervisor/AprobacionesView';
import DispositivosView from './supervisor/DispositivosView';
import VentasView from './supervisor/VentasView';
import MapaView from './supervisor/MapaView';
import DesatendidosView from './supervisor/DesatendidosView';
import AlertasView from './supervisor/AlertasView';
import MetasView from './supervisor/MetasView';
import RutasView from './supervisor/RutasView';
import { COLOR_PRIORIDAD, MODULOS_ALERTA } from '../components/supervisor/AlertaCard';
import { isAuthError } from '../services/api';
import { readConfig } from '../services/localConfig';
import { refrescarSesion } from '../services/mobileAuth';
import { getAlcance } from '../services/supervisor';
import { getAlertas, INTERVALO_ALERTAS_MS } from '../services/supervisorAlertas';
import { colors, radius, spacing } from '../theme';

const TABS = [
  { key: 'tablero', label: 'Tablero', icon: { family: 'Feather', name: 'bar-chart-2' } },
  { key: 'ventas', label: 'Ventas', icon: { family: 'Feather', name: 'trending-up' } },
  { key: 'metas', label: 'Metas', icon: { family: 'Feather', name: 'target' } },
  { key: 'rutas', label: 'Rutas', icon: { family: 'MaterialCommunityIcons', name: 'routes' } },
  { key: 'aprobaciones', label: 'Aprobaciones', icon: { family: 'Feather', name: 'check-square' } },
  { key: 'dispositivos', label: 'Dispositivos', icon: { family: 'Feather', name: 'tablet' } },
];
const ALCANCE_VACIO = {};

// Inicio del supervisor. Trabaja EN LÍNEA: no abre la base local ni llama a /fr/sync/*.
// Al entrar valida la sesión con GET /fr/mobile/sesion (sin mostrar errores: sin red se sigue con lo
// guardado; avisa si el rol cambió) y trae el alcance (GET /fr/supervisor/alcance: equipos, vendedores
// y rutas que puede ver), que se guarda en caché para usarlo sin red.
// Pestañas: Tablero (TableroView, y al tocar una ruta su detalle), Ventas (VentasView: lo facturado
// en el ERP por vendedor, con su detalle), Metas (MetasView: cumplimiento del equipo en el mes,
// ranking y detalle por vendedor), Rutas (RutasView: planificación de clientes por día, clientes sin ruta
// y reasignaciones temporales), Aprobaciones (AprobacionesView; el
// badge es lo pendiente de aprobar) y Dispositivos (DispositivosView: handhelds, versión y liberar).
// Todas quedan montadas al cambiar de pestaña: conservan filtros, listas y lo que se estaba viendo.
// Entradas aparte, con íconos del encabezado: Mapa de visitas (MapaView: visitas del día con su GPS) y
// Clientes sin visita (DesatendidosView; también se abre desde el mapa y al volver regresa a él).
// Alertas: campana del encabezado con badge = ALTA + MEDIA (rojo si hay ALTA, naranja si solo MEDIA);
// abre AlertasView. Se consultan (GET /fr/supervisor/alertas, sin refrescar) al entrar y cada 5 minutos
// mientras la app está en primer plano; pull-to-refresh en Alertas pide recalcular (refrescar=1). La
// primera alerta ALTA se muestra en una franja del Tablero. Tocar una alerta navega según accion.modulo
// (navegarAlerta).
// Un 401 en cualquier consulta (el token no se pudo renovar) cierra la sesión y lleva al login
// (onSesionVencida).
// onVerComoVendedor: DEMO (temporal) para enseñar a los vendedores: abre la vista de vendedor con la
// base local del equipo (App.js).
export default function SupervisorHomeScreen({ onLogout, onSesionVencida, onRolCambiado, onVerComoVendedor }) {
  const insets = useSafeAreaInsets();
  const [nombre, setNombre] = useState('');
  const [tab, setTab] = useState('tablero');
  const [alcance, setAlcance] = useState({ datos: null, cargando: true, error: '' });
  // Ruta abierta desde el tablero: { RUTA, DESCRIPCION, HANDHELD, sync, fecha, esHoy, aviso }.
  const [ruta, setRuta] = useState(null);
  // Visitas fuera de programación abiertas desde el tablero: { fecha, esHoy, aviso, equipoId, vendedor }.
  // Una ruta abierta desde esa lista se muestra encima y al volver se regresa a la lista.
  const [fueraProg, setFueraProg] = useState(null);
  // Pedidos o cotizaciones del día abiertos desde el tablero ({ ...filtros, tipo: 'F' | 'C' }) y el
  // documento abierto encima de esa lista.
  const [pedidosDia, setPedidosDia] = useState(null);
  const [pedidoDia, setPedidoDia] = useState(null);
  // Lo que espera aprobación (badge de la pestaña) y si hay un documento abierto en Aprobaciones.
  const [pendientes, setPendientes] = useState(0);
  const [detalleAprobacion, setDetalleAprobacion] = useState(false);
  const [detalleVentas, setDetalleVentas] = useState(false);
  const [detalleMetas, setDetalleMetas] = useState(false);
  const [detalleRutas, setDetalleRutas] = useState(false);
  // Clientes sin visita abierto: { vendedor, ruta } con que se abrió.
  const [desatendidos, setDesatendidos] = useState(null);
  // Mapa abierto; una vez abierto queda montado (oculto) para conservar fecha, filtros y encuadre.
  const [mapaAbierto, setMapaAbierto] = useState(false);
  const [mapaMontado, setMapaMontado] = useState(false);
  // Alertas: la misma consulta alimenta la campana, la franja del tablero y la pantalla de alertas.
  const [alertas, setAlertas] = useState({ datos: null, cargando: false, refrescando: false, error: '' });
  const [alertasAbierto, setAlertasAbierto] = useState(false);
  const consultaAlertas = useRef(0);
  const ultimaAlertas = useRef(0);
  // Pedidos de navegación desde una alerta (n cambia en cada uno).
  const [resaltarHandheld, setResaltarHandheld] = useState(null);
  const [abrirVendedorVentas, setAbrirVendedorVentas] = useState(null);
  const [abrirVendedorMetas, setAbrirVendedorMetas] = useState(null);
  const [mapaInicial, setMapaInicial] = useState(null);
  const [abrirAprobacion, setAbrirAprobacion] = useState(null);
  // Handhelds abiertas desde el tablero, encima de él ({ vendedor } del tablero).
  const [handhelds, setHandhelds] = useState(null);

  // true si el error es de sesión (401): se cierra la sesión y la pantalla deja de mostrarse.
  const manejarAuth = useCallback(
    (e) => {
      if (!isAuthError(e)) return false;
      onSesionVencida?.(e.message);
      return true;
    },
    [onSesionVencida]
  );

  useEffect(() => {
    let cancelado = false;
    readConfig().then((config) => {
      if (!cancelado) setNombre((n) => n || config?.user?.nombres || config?.user?.email || '');
    });
    refrescarSesion()
      .then((sesion) => {
        if (cancelado || !sesion) return;
        if (sesion.usuario?.nombres) setNombre(sesion.usuario.nombres);
        if (sesion.rolCambiado) onRolCambiado?.();
      })
      .catch(() => {
        // sin red o sesión del servidor vencida: se sigue con lo guardado en el equipo
      });
    return () => {
      cancelado = true;
    };
  }, [onRolCambiado]);

  const cargarAlcance = useCallback(async () => {
    setAlcance((a) => ({ ...a, cargando: true, error: '' }));
    try {
      const { result } = await getAlcance();
      setAlcance({ datos: result ?? {}, cargando: false, error: '' });
      if (result?.usuario?.nombres) setNombre(result.usuario.nombres);
    } catch (e) {
      if (manejarAuth(e)) return;
      setAlcance({ datos: null, cargando: false, error: e?.message || 'No se pudo consultar el alcance.' });
    }
  }, [manejarAuth]);

  useEffect(() => {
    cargarAlcance();
  }, [cargarAlcance]);

  // refrescar = true solo con pull-to-refresh (el servidor recalcula; si no, usa su caché de 2 min).
  const cargarAlertas = useCallback(
    async (refrescar = false) => {
      const id = ++consultaAlertas.current;
      ultimaAlertas.current = Date.now();
      setAlertas((s) => ({ ...s, cargando: !refrescar, refrescando: refrescar, error: '' }));
      try {
        const datos = await getAlertas({ refrescar });
        if (id !== consultaAlertas.current) return;
        setAlertas({ datos, cargando: false, refrescando: false, error: '' });
      } catch (e) {
        if (id !== consultaAlertas.current || manejarAuth(e)) return;
        // Se conserva la última lista; el mensaje es errors[0] del servidor o el de red.
        setAlertas((s) => ({
          ...s,
          cargando: false,
          refrescando: false,
          error: e?.message || 'No se pudieron consultar las alertas.',
        }));
      }
    },
    [manejarAuth]
  );

  // Al entrar y cada 5 minutos, solo con la app en primer plano. Al volver a primer plano se consulta
  // si ya pasaron los 5 minutos.
  useEffect(() => {
    cargarAlertas();
    const timer = setInterval(() => {
      if (AppState.currentState === 'active') cargarAlertas();
    }, INTERVALO_ALERTAS_MS);
    const sub = AppState.addEventListener('change', (estado) => {
      if (estado === 'active' && Date.now() - ultimaAlertas.current >= INTERVALO_ALERTAS_MS) cargarAlertas();
    });
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, [cargarAlertas]);

  const cerrarRuta = useCallback(() => setRuta(null), []);
  const cerrarFueraProg = useCallback(() => setFueraProg(null), []);
  const cerrarPedidosDia = useCallback(() => setPedidosDia(null), []);
  const cerrarPedidoDia = useCallback(() => setPedidoDia(null), []);
  const abrirRuta = useCallback((r, contexto) => setRuta({ ...r, ...contexto }), []);
  const cerrarHandhelds = useCallback(() => setHandhelds(null), []);
  const cerrarDesatendidos = useCallback(() => setDesatendidos(null), []);
  const abrirMapa = () => {
    setMapaMontado(true);
    setMapaAbierto(true);
  };
  const cerrarMapa = useCallback(() => setMapaAbierto(false), []);
  const cambiarTab = (key) => {
    setDesatendidos(null);
    setMapaAbierto(false);
    setAlertasAbierto(false);
    setTab(key);
  };
  const cerrarAlertas = useCallback(() => setAlertasAbierto(false), []);
  const refrescarAlertas = useCallback(() => cargarAlertas(true), [cargarAlertas]);

  // Lleva al módulo de accion.modulo con sus params (si faltan, los datos de la alerta).
  const navegarAlerta = useCallback((a) => {
    const { modulo, params: p = {} } = a?.accion ?? {};
    const n = Date.now();
    const vendedor = p.vendedor ?? p.VENDEDOR ?? a.VENDEDOR ?? null;
    if (!MODULOS_ALERTA.includes(modulo)) return;
    setAlertasAbierto(false);
    if (modulo === 'clientesDesatendidos') {
      setDesatendidos({ vendedor });
      return;
    }
    setDesatendidos(null);
    if (modulo === 'mapa') {
      setMapaInicial({ vendedor, fecha: p.fecha ?? p.FECHA ?? a.fecha ?? null, n });
      setMapaMontado(true);
      setMapaAbierto(true);
      return;
    }
    setMapaAbierto(false);
    if (modulo === 'dispositivos') {
      setTab('dispositivos');
      setResaltarHandheld({ handheld: p.handheld ?? p.HANDHELD ?? a.HANDHELD, n });
    } else if (modulo === 'metas') {
      // META_EN_RIESGO: { vendedor, anio, mes } -> detalle de metas de ese vendedor en ese mes.
      setTab('metas');
      setAbrirVendedorMetas({ vendedor, anio: p.anio ?? p.ANIO, mes: p.mes ?? p.MES, n });
    } else if (modulo === 'aprobaciones') {
      // p. ej. DESCUENTO_SOBRE_TOPE: { tipo: 'descuento', id } -> detalle de ese documento.
      setTab('aprobaciones');
      setAbrirAprobacion({ tipo: p.tipo, id: p.id ?? p.ID, n });
    } else {
      setTab('ventas');
      setAbrirVendedorVentas({ vendedor, n });
    }
  }, []);

  // Atrás de Android cierra el mapa (Clientes sin visita maneja el suyo cuando está encima).
  useEffect(() => {
    if (!mapaAbierto || desatendidos) return undefined;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      cerrarMapa();
      return true;
    });
    return () => sub.remove();
  }, [mapaAbierto, desatendidos, cerrarMapa]);

  const confirmarSalir = () =>
    Alert.alert('Cerrar sesión', '¿Deseas cerrar la sesión?', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Cerrar sesión', style: 'destructive', onPress: onLogout },
    ]);

  const renderTablero = () => {
    const { datos, cargando, error } = alcance;
    if (!datos) {
      return cargando ? (
        <View style={styles.centro}>
          <ActivityIndicator color={colors.primary} />
        </View>
      ) : (
        <Mensaje icono="alert-circle" texto={error} onReintentar={cargarAlcance} />
      );
    }
    if (!datos.equipos?.length) {
      return (
        <Mensaje
          icono="users"
          texto="No tiene equipos asignados; contacte al administrador"
          onReintentar={cargarAlcance}
          cargando={cargando}
        />
      );
    }
    return (
      <>
        {/* El tablero sigue montado (oculto) mientras se ve una ruta: conserva fecha, filtros y datos. */}
        <View style={[styles.flex, (ruta || fueraProg || pedidosDia || handhelds) && styles.oculto]}>
          <TableroView
            alcance={datos}
            onAuthError={manejarAuth}
            onAbrirRuta={abrirRuta}
            onVerFuera={setFueraProg}
            onVerPedidos={setPedidosDia}
            onVerHandhelds={setHandhelds}
            alertaAlta={alertaAlta}
            onAbrirAlerta={navegarAlerta}
          />
        </View>
        {fueraProg ? (
          <View style={[styles.flex, ruta && styles.oculto]}>
            <FueraProgramacionView
              filtros={fueraProg}
              activa={!ruta}
              onBack={cerrarFueraProg}
              onAbrirRuta={abrirRuta}
              onAuthError={manejarAuth}
            />
          </View>
        ) : null}
        {handhelds ? (
          <HandheldsTableroView alcance={datos} filtros={handhelds} onBack={cerrarHandhelds} onAuthError={manejarAuth} />
        ) : null}
        {pedidosDia ? (
          <View style={[styles.flex, pedidoDia && styles.oculto]}>
            <PedidosDiaView
              filtros={pedidosDia}
              activa={!pedidoDia}
              onBack={cerrarPedidosDia}
              onAbrirPedido={setPedidoDia}
              onAuthError={manejarAuth}
            />
          </View>
        ) : null}
        {pedidoDia ? <PedidoDiaDetalleView pedido={pedidoDia} onBack={cerrarPedidoDia} onAuthError={manejarAuth} /> : null}
        {ruta ? <RutaDetalleView ruta={ruta} onBack={cerrarRuta} onAuthError={manejarAuth} /> : null}
      </>
    );
  };

  const conteoAlertas = alertas.datos?.conteo ?? {};
  const alertasAltas = Number(conteoAlertas.ALTA) || 0;
  const badgeAlertas = alertasAltas + (Number(conteoAlertas.MEDIA) || 0);
  const alertaAlta = (alertas.datos?.alertas ?? []).find((a) => a.prioridad === 'ALTA') ?? null;

  const enDetalle =
    alertasAbierto ||
    Boolean(desatendidos) ||
    mapaAbierto ||
    (tab === 'tablero' && (ruta || fueraProg || pedidosDia || handhelds)) ||
    (tab === 'ventas' && detalleVentas) ||
    (tab === 'metas' && detalleMetas) ||
    (tab === 'rutas' && detalleRutas) ||
    (tab === 'aprobaciones' && detalleAprobacion);
  const tabs = TABS.map((t) => (t.key === 'aprobaciones' ? { ...t, badge: pendientes } : t));

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <StatusBar style="dark" />
      {!enDetalle ? (
        <View style={styles.header}>
          <View style={styles.headerIcono}>
            <Feather name="user-check" size={20} color={colors.primary} />
          </View>
          <View style={styles.flex}>
            <Text style={styles.headerTitulo}>Supervisor</Text>
            <Text style={styles.headerNombre} numberOfLines={1}>{nombre}</Text>
          </View>
          <Pressable onPress={() => setAlertasAbierto(true)} hitSlop={10} style={styles.headerBoton}>
            <Feather name="bell" size={22} color={colors.text} />
            {badgeAlertas > 0 ? (
              <View
                style={[
                  styles.campanaBadge,
                  { backgroundColor: alertasAltas > 0 ? COLOR_PRIORIDAD.ALTA : COLOR_PRIORIDAD.MEDIA },
                ]}
              >
                <Text style={styles.campanaBadgeTexto}>{badgeAlertas > 99 ? '99+' : badgeAlertas}</Text>
              </View>
            ) : null}
          </Pressable>
          <Pressable onPress={abrirMapa} hitSlop={10} style={styles.headerBoton}>
            <Feather name="map" size={22} color={colors.text} />
          </Pressable>
          <Pressable onPress={() => setDesatendidos({})} hitSlop={10} style={styles.headerBoton}>
            <Feather name="user-x" size={22} color={colors.text} />
          </Pressable>
          {onVerComoVendedor ? (
            <Pressable onPress={onVerComoVendedor} hitSlop={10} style={styles.headerBoton}>
              <Feather name="eye" size={22} color={colors.text} />
            </Pressable>
          ) : null}
          <Pressable onPress={confirmarSalir} hitSlop={10} style={styles.headerBoton}>
            <Feather name="log-out" size={22} color={colors.text} />
          </Pressable>
        </View>
      ) : null}

      {alertasAbierto ? (
        <AlertasView
          estado={alertas}
          onRefrescar={refrescarAlertas}
          onNavegar={navegarAlerta}
          onBack={cerrarAlertas}
        />
      ) : null}
      {desatendidos ? (
        <DesatendidosView
          alcance={alcance.datos ?? ALCANCE_VACIO}
          inicial={desatendidos}
          onBack={cerrarDesatendidos}
          onAuthError={manejarAuth}
        />
      ) : null}
      {mapaMontado ? (
        <View style={[styles.flex, (!mapaAbierto || desatendidos || alertasAbierto) && styles.oculto]}>
          <CenteredHeader title="Mapa de visitas" subtitle="SUPERVISOR" onBack={cerrarMapa} />
          <MapaView
            alcance={alcance.datos ?? ALCANCE_VACIO}
            activa={mapaAbierto && !desatendidos && !alertasAbierto}
            onAuthError={manejarAuth}
            onAbrirDesatendidos={(filtros) => setDesatendidos(filtros ?? {})}
            inicial={mapaInicial}
          />
        </View>
      ) : null}
      <View style={[styles.flex, (desatendidos || mapaAbierto || alertasAbierto) && styles.oculto]}>
        <View style={[styles.flex, tab !== 'tablero' && styles.oculto]}>{renderTablero()}</View>
        <View style={[styles.flex, tab !== 'ventas' && styles.oculto]}>
          <VentasView
            alcance={alcance.datos ?? ALCANCE_VACIO}
            activa={tab === 'ventas'}
            onDetalle={setDetalleVentas}
            onAuthError={manejarAuth}
            abrirVendedor={abrirVendedorVentas}
          />
        </View>
        <View style={[styles.flex, tab !== 'metas' && styles.oculto]}>
          <MetasView
            activa={tab === 'metas'}
            onDetalle={setDetalleMetas}
            onAuthError={manejarAuth}
            abrir={abrirVendedorMetas}
          />
        </View>
        <View style={[styles.flex, tab !== 'rutas' && styles.oculto]}>
          <RutasView activa={tab === 'rutas'} onDetalle={setDetalleRutas} onAuthError={manejarAuth} />
        </View>
        <View style={[styles.flex, tab !== 'aprobaciones' && styles.oculto]}>
          <AprobacionesView
            alcance={alcance.datos ?? ALCANCE_VACIO}
            activa={tab === 'aprobaciones'}
            onBadge={setPendientes}
            onDetalle={setDetalleAprobacion}
            onAuthError={manejarAuth}
            abrir={abrirAprobacion}
          />
        </View>
        <View style={[styles.flex, tab !== 'dispositivos' && styles.oculto]}>
          <DispositivosView
            alcance={alcance.datos ?? ALCANCE_VACIO}
            activa={tab === 'dispositivos'}
            onAuthError={manejarAuth}
            resaltar={resaltarHandheld}
          />
        </View>
      </View>

      <BottomTabBar items={tabs} activeKey={tab} onChange={cambiarTab} />
    </View>
  );
}

function Mensaje({ icono, texto, onReintentar, cargando = false }) {
  return (
    <View style={styles.centro}>
      <Feather name={icono} size={32} color={colors.textMuted} />
      <Text style={styles.mensaje}>{texto}</Text>
      <PrimaryButton
        title="Reintentar"
        icon="refresh"
        onPress={onReintentar}
        loading={cargando}
        style={styles.reintentar}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
  flex: { flex: 1 },
  oculto: { display: 'none' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm + 4,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    backgroundColor: colors.background,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  headerIcono: {
    width: 38,
    height: 38,
    borderRadius: radius.pill,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitulo: { fontSize: 11, fontWeight: '700', letterSpacing: 0.5, color: colors.textMuted, textTransform: 'uppercase' },
  headerNombre: { fontSize: 16, fontWeight: '700', color: colors.text },
  headerBoton: { padding: spacing.xs },
  campanaBadge: {
    position: 'absolute',
    top: -2,
    right: -4,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 4,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: colors.background,
  },
  campanaBadgeTexto: { fontSize: 10, fontWeight: '800', color: '#FFFFFF' },
  centro: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.md, padding: spacing.lg },
  mensaje: { fontSize: 15, color: colors.text, textAlign: 'center' },
  reintentar: { alignSelf: 'stretch' },
});
