import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  BackHandler,
  Linking,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Feather } from '@expo/vector-icons';

import CenteredHeader from '../../components/ui/CenteredHeader';
import Checkbox from '../../components/ui/Checkbox';
import Toast, { useToast } from '../../components/ui/Toast';
import ListaArrastrable from '../../components/supervisor/ListaArrastrable';
import RutaDiaModal from '../../components/supervisor/RutaDiaModal';
import { fechaDe } from '../../components/supervisor/formato';
import { DIAS_CORTOS, SEMANAS, nombreDia, textoReasignacion, textoSemanas } from '../../components/supervisor/planificacion';
import { getPlanRuta, guardarSemanas, moverCliente, ordenarDia, quitarCliente } from '../../services/supervisorPlanificacion';
import { colors, radius, spacing } from '../../theme';

const AVISO_CARGA = 'Los cambios los verá la handheld después de su siguiente carga de datos.';
const igualesSemanas = (a, b) => [...(a ?? [])].sort().join(',') === [...(b ?? [])].sort().join(',');

// Supervisor > Rutas > Ruta (GET /fr/supervisor/planificacion/:ruta?dia=): selector de días (Lun..Dom
// con su conteo; al entrar, el día de hoy del servidor), semanas del mes de la ruta (SEM1..SEM4;
// ninguna = todas) y los clientes del día en su orden: nombre, dirección, teléfono, última visita,
// última compra y en qué otras rutas está.
// - Arrastrar la manija reordena: PUT .../dia/:dia/orden con TODOS los códigos del día.
// - Mover: a otro día, otra ruta o posición (PUT .../cliente/:cliente).
// - Quitar: con confirmación (DELETE); si queda sin ruta, se avisa.
// Sin conexión se muestra la copia guardada y no se permiten cambios.
// ruta: tarjeta de la lista (RUTA, DESCRIPCION, reasignaciones...). rutas: todas las de la planificación
// (destinos para Mover). onCambio(): algo cambió (la lista de rutas vuelve a consultar sus conteos).
export default function RutaPlanDetalleView({ ruta: base, rutas, onBack, onAuthError, onCambio }) {
  // Día que se pide al servidor (null = hoy del servidor). El que se muestra es el de la respuesta.
  const [diaPedido, setDiaPedido] = useState(null);
  const [estado, setEstado] = useState({ datos: null, sinConexion: false, cargando: true, refrescando: false, error: '' });
  const [clientes, setClientes] = useState([]);
  const [semanas, setSemanas] = useState([]);
  const [guardando, setGuardando] = useState(false);
  const [arrastrando, setArrastrando] = useState(false);
  const [mover, setMover] = useState(null); // cliente que se mueve
  const [errorMover, setErrorMover] = useState('');
  const [toast, mostrarToast] = useToast(2500);
  const consulta = useRef(0);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (mover) return false;
      onBack();
      return true;
    });
    return () => sub.remove();
  }, [onBack, mover]);

  const cargar = useCallback(
    async (refrescando = false) => {
      const id = ++consulta.current;
      setEstado((s) => ({ ...s, cargando: !refrescando, refrescando, error: '' }));
      try {
        const { result, sinConexion } = await getPlanRuta(base.RUTA, diaPedido);
        if (id !== consulta.current) return;
        setEstado({ datos: result ?? {}, sinConexion, cargando: false, refrescando: false, error: '' });
        setClientes(result?.clientes ?? []);
        setSemanas(result?.semanas ?? []);
      } catch (e) {
        if (id !== consulta.current || onAuthError(e)) return;
        setEstado((s) => ({ ...s, cargando: false, refrescando: false, error: e?.message || 'No se pudo consultar la ruta.' }));
      }
    },
    [base.RUTA, diaPedido, onAuthError]
  );

  useEffect(() => {
    cargar();
  }, [cargar]);

  const { datos, sinConexion, cargando, refrescando, error } = estado;
  const soloLectura = sinConexion || guardando;
  const diaActual = Number(datos?.dia ?? diaPedido) || null;
  const dias = datos?.dias ?? [];
  const reasignaciones = base.reasignaciones ?? [];

  // Error de un cambio: 401 cierra la sesión; si no, se muestra el mensaje del servidor.
  const avisarError = (e, titulo) => {
    if (onAuthError(e)) return;
    Alert.alert(titulo, e?.message || 'No se pudo guardar el cambio.');
  };

  const ordenar = async (nueva) => {
    const anterior = clientes;
    setClientes(nueva);
    setGuardando(true);
    try {
      await ordenarDia(base.RUTA, diaActual, nueva.map((c) => c.CLIENTE));
      mostrarToast('Orden guardado');
      await cargar(true);
    } catch (e) {
      setClientes(anterior);
      avisarError(e, 'No se guardó el orden');
    } finally {
      setGuardando(false);
    }
  };

  const confirmarMover = async ({ ruta, dia: diaNuevo, posicion }) => {
    const c = mover;
    const mismaRuta = String(ruta) === String(base.RUTA);
    const mismoDia = Number(diaNuevo) === diaActual;
    if (mismaRuta && mismoDia && !posicion) {
      setErrorMover('Elige otro día, otra ruta o una posición.');
      return;
    }
    setGuardando(true);
    setErrorMover('');
    try {
      await moverCliente(base.RUTA, c.CLIENTE, {
        dia: mismoDia && mismaRuta ? null : diaNuevo,
        rutaDestino: mismaRuta ? null : ruta,
        posicion,
      });
      setMover(null);
      mostrarToast(mismaRuta && mismoDia ? 'Posición cambiada' : 'Cliente movido');
      onCambio?.();
      await cargar(true);
    } catch (e) {
      if (onAuthError(e)) return;
      setErrorMover(e?.message || 'No se pudo mover el cliente.');
    } finally {
      setGuardando(false);
    }
  };

  const quitar = (c) => {
    Alert.alert(
      'Quitar de la ruta',
      `¿Quitar a ${c.NOMBRE || c.CLIENTE} de la ruta ${base.RUTA} (${nombreDia(diaActual)})?`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Quitar',
          style: 'destructive',
          onPress: async () => {
            setGuardando(true);
            try {
              const r = await quitarCliente(base.RUTA, c.CLIENTE);
              onCambio?.();
              if (r?.sinRuta) {
                Alert.alert(
                  'Cliente sin ruta',
                  `${c.NOMBRE || c.CLIENTE} quedó sin ruta: ya no está en ninguna. Puedes asignarlo desde "Sin ruta".`
                );
              } else {
                mostrarToast('Cliente quitado de la ruta');
              }
              await cargar(true);
            } catch (e) {
              avisarError(e, 'No se quitó el cliente');
            } finally {
              setGuardando(false);
            }
          },
        },
      ]
    );
  };

  const cambiarSemana = (s, marcada) =>
    setSemanas((l) => (marcada ? [...new Set([...l, s])].sort() : l.filter((x) => x !== s)));

  const grabarSemanas = async () => {
    setGuardando(true);
    try {
      const r = await guardarSemanas(base.RUTA, semanas);
      const nuevas = r?.semanas ?? [];
      setSemanas(nuevas);
      setEstado((s) => ({ ...s, datos: s.datos ? { ...s.datos, semanas: r?.semanas ?? null } : s.datos }));
      mostrarToast(`Semanas guardadas: ${textoSemanas(nuevas)}`);
      onCambio?.();
    } catch (e) {
      avisarError(e, 'No se guardaron las semanas');
    } finally {
      setGuardando(false);
    }
  };

  // Al cambiar de día no se muestran los clientes del anterior mientras llegan los nuevos.
  const elegirDia = (d) => {
    consulta.current += 1;
    setEstado((s) => ({ ...s, datos: s.datos ? { ...s.datos, dia: d, clientes: [] } : s.datos, cargando: true }));
    setClientes([]);
    setDiaPedido(d);
  };

  const semanasCambiadas = datos && !igualesSemanas(semanas, datos.semanas);

  return (
    <View style={styles.root}>
      <CenteredHeader
        title={`Ruta ${base.RUTA}`}
        subtitle={(base.DESCRIPCION || 'PLANIFICACIÓN').toUpperCase()}
        onBack={onBack}
      />
      {sinConexion ? (
        <View style={styles.sinConexion}>
          <Feather name="wifi-off" size={14} color={colors.error} />
          <Text style={styles.sinConexionTexto}>Sin conexión: se muestran los últimos datos guardados; no se pueden hacer cambios.</Text>
        </View>
      ) : null}
      <ScrollView
        scrollEnabled={!arrastrando}
        contentContainerStyle={styles.contenido}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl refreshing={refrescando} onRefresh={() => cargar(true)} colors={[colors.primary]} enabled={!arrastrando} />
        }
      >
        <View style={styles.tarjeta}>
          <Text style={styles.sub}>
            {base.NOMBRE_VENDEDOR || base.VENDEDOR || 'Sin vendedor'} · HH {datos?.HANDHELD ?? base.HANDHELD ?? '—'}
          </Text>
          {reasignaciones.map((x) => (
            <View key={x.ID} style={styles.reasignada}>
              <Feather name="repeat" size={12} color={colors.warning} />
              <Text style={styles.reasignadaTexto}>{textoReasignacion(x)}</Text>
            </View>
          ))}
          <Text style={styles.seccionTitulo}>Semanas del mes</Text>
          <View style={styles.semanas}>
            {SEMANAS.map((s) => (
              <Checkbox
                key={s}
                label={`SEM${s}`}
                checked={semanas.includes(s)}
                onChange={(v) => !soloLectura && cambiarSemana(s, v)}
                singleLine
              />
            ))}
          </View>
          <Text style={styles.ayuda}>
            {semanas.length ? textoSemanas(semanas) : 'Ninguna marcada = se visita todas las semanas'}
          </Text>
          {semanasCambiadas ? (
            <View style={styles.filaBotones}>
              <Pressable
                onPress={() => setSemanas(datos?.semanas ?? [])}
                disabled={soloLectura}
                style={({ pressed }) => [styles.boton, pressed && styles.pressed]}
              >
                <Text style={styles.botonTexto}>Deshacer</Text>
              </Pressable>
              <Pressable
                onPress={grabarSemanas}
                disabled={soloLectura}
                style={({ pressed }) => [styles.boton, styles.botonPrimario, soloLectura && styles.deshabilitado, pressed && styles.pressed]}
              >
                <Text style={[styles.botonTexto, styles.botonTextoPrimario]}>Guardar semanas</Text>
              </Pressable>
            </View>
          ) : null}
        </View>

        <View style={styles.dias}>
          {(dias.length ? dias : Object.keys(DIAS_CORTOS).map((d) => ({ dia: Number(d) }))).map((d) => {
            const activo = Number(d.dia) === diaActual;
            return (
              <Pressable
                key={d.dia}
                onPress={() => !arrastrando && !activo && elegirDia(Number(d.dia))}
                style={({ pressed }) => [styles.dia, activo && styles.diaActivo, pressed && styles.pressed]}
              >
                <Text style={[styles.diaNombre, activo && styles.diaTextoActivo]}>{DIAS_CORTOS[d.dia] ?? d.nombre}</Text>
                <Text style={[styles.diaConteo, activo && styles.diaTextoActivo, !d.clientes && !activo && styles.gris]}>
                  {d.clientes ?? '—'}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {error ? (
          <View style={styles.error}>
            <Text style={styles.errorTexto}>{error}</Text>
          </View>
        ) : null}

        {cargando && !datos ? (
          <ActivityIndicator color={colors.primary} style={styles.cargando} />
        ) : datos ? (
          <>
            <View style={styles.encabezadoLista}>
              <Text style={styles.seccion}>
                {nombreDia(diaActual)} · {clientes.length} {clientes.length === 1 ? 'cliente' : 'clientes'}
              </Text>
              {guardando || cargando ? <ActivityIndicator color={colors.primary} size="small" /> : null}
            </View>
            {clientes.length > 1 && !sinConexion ? (
              <Text style={styles.ayuda}>Arrastra ≡ para cambiar el orden de visita. {AVISO_CARGA}</Text>
            ) : (
              <Text style={styles.ayuda}>{AVISO_CARGA}</Text>
            )}
            {clientes.length ? (
              <ListaArrastrable
                items={clientes}
                keyOf={(c) => String(c.CLIENTE)}
                deshabilitada={soloLectura || clientes.length < 2}
                onArrastre={setArrastrando}
                onOrdenar={ordenar}
                renderItem={(c, i, manija) => (
                  <FilaCliente
                    cliente={c}
                    posicion={i + 1}
                    manija={manija}
                    soloLectura={soloLectura}
                    onMover={() => {
                      setErrorMover('');
                      setMover(c);
                    }}
                    onQuitar={() => quitar(c)}
                  />
                )}
              />
            ) : cargando ? null : (
              <Text style={styles.vacio}>Sin clientes programados este día.</Text>
            )}
          </>
        ) : null}
      </ScrollView>

      <RutaDiaModal
        visible={Boolean(mover)}
        titulo="Mover cliente"
        subtitulo={mover ? `${mover.NOMBRE || mover.CLIENTE} (${mover.CLIENTE}) · hoy en ${base.RUTA}, ${nombreDia(diaActual)}` : ''}
        rutas={rutas}
        inicial={{ ruta: base.RUTA, dia: diaActual }}
        textoBoton="Mover"
        aviso={AVISO_CARGA}
        guardando={guardando}
        error={errorMover}
        onConfirmar={confirmarMover}
        onClose={() => setMover(null)}
      />
      <Toast mensaje={toast} />
    </View>
  );
}

function FilaCliente({ cliente: c, posicion, manija, soloLectura, onMover, onQuitar }) {
  const telefono = String(c.TELEFONO ?? '').trim();
  const otras = c.otrasRutas ?? [];
  const llamar = () => {
    Linking.openURL(`tel:${telefono.replace(/[^\d+]/g, '')}`).catch(() => Alert.alert('No se pudo llamar', `Teléfono: ${telefono}`));
  };

  return (
    <View style={styles.cliente}>
      {manija ?? <View style={styles.sinManija} />}
      <View style={styles.orden}>
        <Text style={styles.ordenTexto}>{posicion}</Text>
      </View>
      <View style={styles.flex}>
        <Text style={styles.nombre} numberOfLines={2}>
          {c.NOMBRE || c.CLIENTE}
          {c.ALIAS && c.ALIAS !== c.NOMBRE ? <Text style={styles.alias}> ({c.ALIAS})</Text> : null}
        </Text>
        <Text style={styles.codigo}>{c.CLIENTE}</Text>
        {c.DIRECCION ? <Text style={styles.detalle} numberOfLines={2}>{c.DIRECCION}</Text> : null}
        {telefono ? (
          <Pressable onPress={llamar} hitSlop={6} style={styles.telefono}>
            <Feather name="phone" size={12} color={colors.primary} />
            <Text style={styles.telefonoTexto}>{telefono}</Text>
          </Pressable>
        ) : null}
        <Text style={styles.detalle}>
          Visita: <Text style={styles.fuerte}>{c.ULTIMA_VISITA ? fechaDe(c.ULTIMA_VISITA) : 'Nunca'}</Text>
          {'  ·  '}Compra: <Text style={styles.fuerte}>{c.ULTIMA_COMPRA ? fechaDe(c.ULTIMA_COMPRA) : 'Sin compras'}</Text>
        </Text>
        {otras.length ? (
          <View style={styles.otras}>
            <Feather name="layers" size={12} color="#1E6FD9" />
            <Text style={styles.otrasTexto} numberOfLines={2}>
              También en: {otras.map((o) => `${o.RUTA} (${DIAS_CORTOS[o.DIA] ?? o.DIA})`).join(', ')}
            </Text>
          </View>
        ) : null}
      </View>
      {!soloLectura ? (
        <View style={styles.acciones}>
          <Pressable onPress={onMover} hitSlop={6} style={({ pressed }) => [styles.accion, pressed && styles.pressed]}>
            <Feather name="corner-up-right" size={18} color={colors.primary} />
          </Pressable>
          <Pressable onPress={onQuitar} hitSlop={6} style={({ pressed }) => [styles.accion, pressed && styles.pressed]}>
            <Feather name="trash-2" size={18} color={colors.error} />
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
  flex: { flex: 1 },
  contenido: { padding: spacing.md, gap: spacing.sm + 2 },
  sinConexion: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    backgroundColor: colors.errorSoft,
  },
  sinConexionTexto: { flex: 1, fontSize: 12, fontWeight: '600', color: colors.error },
  tarjeta: {
    backgroundColor: colors.background,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    padding: spacing.sm + 4,
    gap: spacing.sm,
  },
  sub: { fontSize: 13, color: colors.textMuted },
  reasignada: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 4,
    borderRadius: radius.pill,
    backgroundColor: '#FEF1E0',
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
  },
  reasignadaTexto: { fontSize: 11, fontWeight: '700', color: colors.warning },
  seccionTitulo: { fontSize: 14, fontWeight: '800', color: colors.text },
  semanas: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  ayuda: { fontSize: 12, color: colors.textMuted },
  filaBotones: { flexDirection: 'row', gap: spacing.sm },
  boton: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 40,
    borderRadius: radius.sm + 2,
    borderWidth: 1,
    borderColor: colors.border,
  },
  botonPrimario: { backgroundColor: colors.primary, borderColor: colors.primary },
  botonTexto: { fontSize: 13, fontWeight: '700', color: colors.text },
  botonTextoPrimario: { color: colors.onPrimary },
  deshabilitado: { opacity: 0.5 },
  dias: { flexDirection: 'row', gap: 4 },
  dia: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: spacing.sm,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
  },
  diaActivo: { backgroundColor: colors.primary, borderColor: colors.primary },
  diaNombre: { fontSize: 12, fontWeight: '700', color: colors.text },
  diaConteo: { fontSize: 13, fontWeight: '800', color: colors.text },
  diaTextoActivo: { color: colors.onPrimary },
  gris: { color: colors.textDisabled },
  encabezadoLista: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: spacing.sm },
  seccion: { fontSize: 14, fontWeight: '700', color: colors.text },
  cliente: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    backgroundColor: colors.background,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    paddingVertical: spacing.sm,
    paddingRight: spacing.sm,
  },
  sinManija: { width: spacing.sm },
  orden: {
    width: 26,
    height: 26,
    borderRadius: radius.pill,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.xs,
  },
  ordenTexto: { fontSize: 12, fontWeight: '800', color: colors.primaryDark },
  nombre: { fontSize: 14, fontWeight: '700', color: colors.text },
  alias: { fontWeight: '500', color: colors.textMuted },
  codigo: { fontSize: 11, color: colors.textMuted },
  detalle: { fontSize: 12, color: colors.textMuted },
  fuerte: { fontWeight: '700', color: colors.text },
  telefono: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start' },
  telefonoTexto: { fontSize: 12, fontWeight: '600', color: colors.primary },
  otras: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  otrasTexto: { flex: 1, fontSize: 11, fontWeight: '700', color: '#1E6FD9' },
  acciones: { gap: spacing.sm },
  accion: { padding: 6 },
  cargando: { marginVertical: spacing.xl },
  vacio: { fontSize: 13, color: colors.textMuted, textAlign: 'center', paddingVertical: spacing.lg },
  error: { backgroundColor: colors.errorSoft, borderRadius: radius.sm, padding: spacing.sm + 2 },
  errorTexto: { fontSize: 13, color: colors.error },
  pressed: { opacity: 0.75 },
});
