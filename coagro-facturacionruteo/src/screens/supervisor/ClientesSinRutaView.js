import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Feather } from '@expo/vector-icons';

import Checkbox from '../../components/ui/Checkbox';
import RutaDiaModal from '../../components/supervisor/RutaDiaModal';
import { fechaDe } from '../../components/supervisor/formato';
import { nombreDia } from '../../components/supervisor/planificacion';
import { isNetworkError } from '../../services/api';
import { asignarCliente, getClientesSinRuta } from '../../services/supervisorPlanificacion';
import { colors, radius, spacing } from '../../theme';

const DIAS_NUEVOS = 90;
const AVISO_CARGA = 'La handheld lo verá después de su siguiente carga de datos.';
const ALCANCES = [
  { id: 'equipo', label: 'Mi equipo' },
  { id: 'todos', label: 'Todos' },
];
const ESTADO_INICIAL = { items: [], page: 0, totalPages: 1, total: null, cargando: true, cargandoMas: false, refrescando: false, error: '' };

// Supervisor > Rutas > Sin ruta (GET /fr/supervisor/clientesSinRuta): clientes activos del ERP que no
// están en ninguna ruta, de 20 en 20 con scroll infinito. Filtros: Mi equipo (vendedor del cliente en el
// equipo) / Todos, "Nuevos (90 días)" y búsqueda por código, nombre o alias (al pulsar buscar).
// Asignar: se elige ruta y día (y posición opcional) y se llama POST /planificacion/:ruta/cliente; el
// cliente sale de la lista. Siempre en línea (sin caché).
// Se monta la primera vez que se abre la sección. rutas: rutas de la planificación. onCambio(): se asignó un cliente (la lista de rutas se actualiza).
export default function ClientesSinRutaView({ rutas, onAuthError, onCambio }) {
  const [alcance, setAlcance] = useState('equipo');
  const [nuevos, setNuevos] = useState(false);
  const [texto, setTexto] = useState('');
  const [buscar, setBuscar] = useState('');
  const [estado, setEstado] = useState(ESTADO_INICIAL);
  const estadoRef = useRef(ESTADO_INICIAL);
  const generacion = useRef(0);
  const [asignar, setAsignar] = useState(null);
  const [guardando, setGuardando] = useState(false);
  const [errorAsignar, setErrorAsignar] = useState('');

  const actualizar = useCallback((cambio) => {
    setEstado((s) => {
      const nuevo = typeof cambio === 'function' ? cambio(s) : { ...s, ...cambio };
      estadoRef.current = nuevo;
      return nuevo;
    });
  }, []);

  const filtros = { alcance, diasNuevos: nuevos ? DIAS_NUEVOS : null, buscar };

  const cargarPrimera = useCallback(
    async (refrescando = false) => {
      const gen = ++generacion.current;
      actualizar((s) => ({ ...(refrescando ? s : ESTADO_INICIAL), cargando: !refrescando, refrescando, error: '' }));
      try {
        const r = await getClientesSinRuta({ alcance, diasNuevos: nuevos ? DIAS_NUEVOS : null, buscar, page: 1 });
        if (gen !== generacion.current) return;
        actualizar({ ...ESTADO_INICIAL, items: r.items, page: 1, totalPages: r.totalPages, total: r.total, cargando: false });
      } catch (e) {
        if (gen !== generacion.current || onAuthError(e)) return;
        actualizar({
          cargando: false,
          refrescando: false,
          error: isNetworkError(e) ? 'Sin conexión: los clientes sin ruta se consultan en línea.' : e?.message || 'No se pudo consultar.',
        });
      }
    },
    [alcance, nuevos, buscar, actualizar, onAuthError]
  );

  // Al montarse (la primera vez que se abre la sección) y al cambiar los filtros.
  useEffect(() => {
    cargarPrimera();
  }, [cargarPrimera]);

  const cargarMas = async () => {
    const s = estadoRef.current;
    if (s.cargando || s.cargandoMas || s.refrescando || s.page < 1 || s.page >= s.totalPages) return;
    const gen = generacion.current;
    const page = s.page + 1;
    actualizar({ cargandoMas: true });
    try {
      const r = await getClientesSinRuta({ ...filtros, page });
      if (gen !== generacion.current) return;
      actualizar((x) => {
        const vistos = new Set(x.items.map((c) => c.CLIENTE));
        return { ...x, items: [...x.items, ...r.items.filter((c) => !vistos.has(c.CLIENTE))], page, totalPages: r.totalPages, cargandoMas: false };
      });
    } catch (e) {
      if (gen !== generacion.current || onAuthError(e)) return;
      actualizar({ cargandoMas: false, error: e?.message || 'No se pudo cargar más.' });
    }
  };

  const confirmarAsignar = async ({ ruta, dia, posicion }) => {
    const c = asignar;
    setGuardando(true);
    setErrorAsignar('');
    try {
      const r = await asignarCliente(ruta, { cliente: c.CLIENTE, dia, posicion });
      setAsignar(null);
      actualizar((x) => ({
        ...x,
        items: x.items.filter((i) => i.CLIENTE !== c.CLIENTE),
        total: x.total != null ? Math.max(0, x.total - 1) : x.total,
      }));
      onCambio?.();
      Alert.alert(
        'Cliente asignado',
        `${c.NOMBRE || c.CLIENTE} quedó en la ruta ${ruta}, ${nombreDia(r?.DIA ?? dia)}${r?.ORDEN ? `, posición ${r.ORDEN}` : ''}.\n\n${AVISO_CARGA}`
      );
    } catch (e) {
      if (onAuthError(e)) return;
      setErrorAsignar(e?.message || 'No se pudo asignar el cliente.');
    } finally {
      setGuardando(false);
    }
  };

  const { items, total, cargando, cargandoMas, refrescando, error } = estado;

  return (
    <View style={styles.root}>
      <View style={styles.filtros}>
        <View style={styles.fila}>
          {ALCANCES.map((a) => (
            <Pressable
              key={a.id}
              onPress={() => setAlcance(a.id)}
              style={({ pressed }) => [styles.chip, alcance === a.id && styles.chipActivo, pressed && styles.pressed]}
            >
              <Text style={[styles.chipTexto, alcance === a.id && styles.chipTextoActivo]}>{a.label}</Text>
            </Pressable>
          ))}
          <Checkbox label={`Nuevos (${DIAS_NUEVOS} días)`} checked={nuevos} onChange={setNuevos} singleLine style={styles.nuevos} />
        </View>
        <View style={styles.busqueda}>
          <Feather name="search" size={16} color={colors.textMuted} />
          <TextInput
            value={texto}
            onChangeText={setTexto}
            onSubmitEditing={() => setBuscar(texto.trim())}
            placeholder="Código, nombre o alias"
            placeholderTextColor={colors.textDisabled}
            returnKeyType="search"
            style={styles.input}
          />
          {texto ? (
            <Pressable
              hitSlop={8}
              onPress={() => {
                setTexto('');
                setBuscar('');
              }}
            >
              <Feather name="x" size={16} color={colors.textMuted} />
            </Pressable>
          ) : null}
          <Pressable onPress={() => setBuscar(texto.trim())} style={({ pressed }) => [styles.buscar, pressed && styles.pressed]}>
            <Text style={styles.buscarTexto}>Buscar</Text>
          </Pressable>
        </View>
        {!cargando && total != null ? (
          <Text style={styles.resumen}>
            <Text style={styles.fuerte}>{total}</Text> {total === 1 ? 'cliente' : 'clientes'} sin ruta
          </Text>
        ) : null}
      </View>

      <FlatList
        data={items}
        keyExtractor={(c) => String(c.CLIENTE)}
        contentContainerStyle={styles.contenido}
        keyboardShouldPersistTaps="handled"
        renderItem={({ item }) => (
          <FilaCliente
            cliente={item}
            onAsignar={() => {
              setErrorAsignar('');
              setAsignar(item);
            }}
            sinRutas={!rutas.length}
          />
        )}
        onEndReached={cargarMas}
        onEndReachedThreshold={0.4}
        refreshControl={<RefreshControl refreshing={refrescando} onRefresh={() => cargarPrimera(true)} colors={[colors.primary]} />}
        ListHeaderComponent={
          error ? (
            <View style={styles.error}>
              <Text style={styles.errorTexto}>{error}</Text>
            </View>
          ) : null
        }
        ListEmptyComponent={
          cargando ? (
            <ActivityIndicator color={colors.primary} style={styles.cargando} />
          ) : error ? null : (
            <Text style={styles.vacio}>No hay clientes sin ruta con estos filtros.</Text>
          )
        }
        ListFooterComponent={cargandoMas ? <ActivityIndicator color={colors.primary} style={styles.mas} /> : null}
      />

      <RutaDiaModal
        visible={Boolean(asignar)}
        titulo="Asignar a una ruta"
        subtitulo={asignar ? `${asignar.NOMBRE || asignar.CLIENTE} (${asignar.CLIENTE})` : ''}
        rutas={rutas}
        inicial={{ ruta: null, dia: null }}
        textoBoton="Asignar"
        aviso={AVISO_CARGA}
        guardando={guardando}
        error={errorAsignar}
        onConfirmar={confirmarAsignar}
        onClose={() => setAsignar(null)}
      />
    </View>
  );
}

function FilaCliente({ cliente: c, onAsignar, sinRutas }) {
  return (
    <View style={styles.tarjeta}>
      <View style={styles.filaTitulo}>
        <View style={styles.flex}>
          <Text style={styles.nombre} numberOfLines={2}>
            {c.NOMBRE || c.CLIENTE}
            {c.ALIAS && c.ALIAS !== c.NOMBRE ? <Text style={styles.alias}> ({c.ALIAS})</Text> : null}
          </Text>
          <Text style={styles.codigo}>
            {c.CLIENTE}
            {c.VENDEDOR ? ` · Vendedor ${c.VENDEDOR}` : ''}
            {c.ZONA ? ` · Zona ${c.ZONA}` : ''}
          </Text>
        </View>
        <Pressable
          onPress={onAsignar}
          disabled={sinRutas}
          style={({ pressed }) => [styles.asignar, sinRutas && styles.deshabilitado, pressed && styles.pressed]}
        >
          <Feather name="plus" size={15} color={colors.onPrimary} />
          <Text style={styles.asignarTexto}>Asignar</Text>
        </Pressable>
      </View>
      {c.DIRECCION ? <Text style={styles.detalle} numberOfLines={2}>{c.DIRECCION}</Text> : null}
      {c.TELEFONO ? <Text style={styles.detalle}>Tel. {c.TELEFONO}</Text> : null}
      <Text style={styles.detalle}>
        Ingreso: <Text style={styles.fuerte}>{c.FECHA_INGRESO ? fechaDe(c.FECHA_INGRESO) : '—'}</Text>
        {'  ·  '}Última compra: <Text style={styles.fuerte}>{c.ULTIMA_COMPRA ? fechaDe(c.ULTIMA_COMPRA) : 'Sin compras'}</Text>
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  filtros: { paddingHorizontal: spacing.md, paddingTop: spacing.sm, paddingBottom: spacing.sm, gap: spacing.sm },
  fila: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  chip: {
    paddingHorizontal: spacing.sm + 4,
    paddingVertical: 6,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
  },
  chipActivo: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipTexto: { fontSize: 13, fontWeight: '700', color: colors.textMuted },
  chipTextoActivo: { color: colors.onPrimary },
  nuevos: { flex: 1, marginLeft: spacing.sm },
  busqueda: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.background,
    borderRadius: radius.sm + 2,
    borderWidth: 1,
    borderColor: colors.border,
    paddingLeft: spacing.sm + 2,
  },
  input: { flex: 1, fontSize: 14, color: colors.text, paddingVertical: spacing.sm },
  buscar: { backgroundColor: colors.primary, paddingHorizontal: spacing.sm + 4, paddingVertical: spacing.sm + 2, borderTopRightRadius: radius.sm, borderBottomRightRadius: radius.sm },
  buscarTexto: { fontSize: 13, fontWeight: '700', color: colors.onPrimary },
  resumen: { fontSize: 13, color: colors.text },
  fuerte: { fontWeight: '800', color: colors.text },
  contenido: { paddingHorizontal: spacing.md, paddingBottom: spacing.lg, gap: spacing.sm },
  tarjeta: {
    backgroundColor: colors.background,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    padding: spacing.sm + 4,
    gap: 3,
  },
  filaTitulo: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  nombre: { fontSize: 15, fontWeight: '700', color: colors.text },
  alias: { fontWeight: '500', color: colors.textMuted },
  codigo: { fontSize: 12, color: colors.textMuted },
  detalle: { fontSize: 12, color: colors.textMuted },
  asignar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.primary,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.sm + 4,
    paddingVertical: 6,
  },
  asignarTexto: { fontSize: 13, fontWeight: '700', color: colors.onPrimary },
  deshabilitado: { opacity: 0.4 },
  cargando: { marginVertical: spacing.xl },
  mas: { marginVertical: spacing.md },
  vacio: { fontSize: 13, color: colors.textMuted, textAlign: 'center', paddingVertical: spacing.lg },
  error: { backgroundColor: colors.errorSoft, borderRadius: radius.sm, padding: spacing.sm + 2, marginBottom: spacing.sm },
  errorTexto: { fontSize: 13, color: colors.error },
  pressed: { opacity: 0.75 },
});
