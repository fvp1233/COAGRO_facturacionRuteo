import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  BackHandler,
  FlatList,
  Linking,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Feather } from '@expo/vector-icons';

import CenteredHeader from '../../components/ui/CenteredHeader';
import SelectField from '../../components/ui/SelectField';
import { fechaDe } from '../../components/supervisor/formato';
import { isNetworkError } from '../../services/api';
import { getClientesDesatendidos } from '../../services/supervisor';
import { colors, radius, spacing } from '../../theme';

const OPCIONES_DIAS = [15, 30, 60, 90];
const TODOS_VENDEDORES = 'Todos los vendedores';
const TODAS_RUTAS = 'Todas las rutas';
const etiquetaVendedor = (v) => (v.NOMBRE ? `${v.NOMBRE} (${v.VENDEDOR})` : String(v.VENDEDOR));
const etiquetaRuta = (r) => (r.DESCRIPCION ? `${r.RUTA} · ${r.DESCRIPCION}` : String(r.RUTA));
const ESTADO_INICIAL = { items: [], page: 0, totalPages: 1, resumen: null, total: null, sinConexion: false, cargando: true, cargandoMas: false, refrescando: false, error: '' };

// Supervisor > Clientes sin visita (GET /fr/supervisor/clientesDesatendidos): clientes de las rutas del
// equipo sin visita en más de N días (15 / 30 / 60 / 90), de 20 en 20 con scroll infinito. Filtros de
// vendedor y ruta (del alcance). Cada fila: nombre, código, "Nunca visitado" o "Hace N días", rutas con
// sus días de visita y botón para llamar. La primera página queda en caché por filtros.
// inicial: { vendedor, ruta } con que se abre (p. ej. desde el mapa).
export default function DesatendidosView({ alcance, inicial, onBack, onAuthError }) {
  const [dias, setDias] = useState(30);
  const [vendedor, setVendedor] = useState(inicial?.vendedor ?? null);
  const [ruta, setRuta] = useState(inicial?.ruta ?? null);
  const [estado, setEstado] = useState(ESTADO_INICIAL);
  const estadoRef = useRef(ESTADO_INICIAL);
  const generacion = useRef(0);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onBack();
      return true;
    });
    return () => sub.remove();
  }, [onBack]);

  const vendedores = useMemo(() => {
    const vistos = new Set();
    return (alcance?.vendedores ?? []).filter((v) => !vistos.has(v.VENDEDOR) && vistos.add(v.VENDEDOR));
  }, [alcance]);
  const nombreVendedor = (codigo) =>
    vendedores.find((v) => String(v.VENDEDOR) === String(codigo))?.NOMBRE || String(codigo ?? '');
  const rutas = useMemo(
    () => (alcance?.rutas ?? []).filter((r) => vendedor == null || String(r.VENDEDOR) === String(vendedor)),
    [alcance, vendedor]
  );

  const actualizar = useCallback((cambio) => {
    setEstado((s) => {
      const nuevo = typeof cambio === 'function' ? cambio(s) : { ...s, ...cambio };
      estadoRef.current = nuevo;
      return nuevo;
    });
  }, []);

  const cargarPrimera = useCallback(
    async (refrescando = false) => {
      const gen = ++generacion.current;
      actualizar((s) => ({
        ...(refrescando ? s : ESTADO_INICIAL),
        cargando: !refrescando,
        refrescando,
        error: '',
      }));
      try {
        const r = await getClientesDesatendidos({ dias, vendedor, ruta, page: 1 });
        if (gen !== generacion.current) return;
        actualizar({
          ...ESTADO_INICIAL,
          items: r.items,
          page: 1,
          totalPages: r.totalPages,
          resumen: r.result,
          total: r.total,
          sinConexion: r.sinConexion,
          cargando: false,
        });
      } catch (e) {
        if (gen !== generacion.current || onAuthError(e)) return;
        actualizar({
          cargando: false,
          refrescando: false,
          error: isNetworkError(e) ? 'Sin conexión y sin datos guardados.' : e?.message || 'No se pudo consultar.',
        });
      }
    },
    [dias, vendedor, ruta, actualizar, onAuthError]
  );

  useEffect(() => {
    cargarPrimera();
  }, [cargarPrimera]);

  const cargarMas = async () => {
    const s = estadoRef.current;
    if (s.cargando || s.cargandoMas || s.refrescando || s.sinConexion || s.page < 1 || s.page >= s.totalPages) return;
    const gen = generacion.current;
    const page = s.page + 1;
    actualizar({ cargandoMas: true });
    try {
      const r = await getClientesDesatendidos({ dias, vendedor, ruta, page });
      if (gen !== generacion.current) return;
      actualizar((x) => {
        const vistos = new Set(x.items.map((c) => c.CLIENTE));
        return {
          ...x,
          items: [...x.items, ...r.items.filter((c) => !vistos.has(c.CLIENTE))],
          page,
          totalPages: r.totalPages,
          cargandoMas: false,
        };
      });
    } catch (e) {
      if (gen !== generacion.current || onAuthError(e)) return;
      actualizar({ cargandoMas: false, error: e?.message || 'No se pudo cargar más.' });
    }
  };

  const { items, resumen, total, sinConexion, cargando, cargandoMas, refrescando, error } = estado;
  const vendedorSel = vendedores.find((v) => String(v.VENDEDOR) === String(vendedor));
  const rutaSel = rutas.find((r) => String(r.RUTA) === String(ruta));
  const diasResumen = resumen?.dias ?? dias;

  return (
    <View style={styles.root}>
      <CenteredHeader title="Clientes sin visita" subtitle="SUPERVISOR" onBack={onBack} />
      {sinConexion ? (
        <View style={styles.sinConexion}>
          <Feather name="wifi-off" size={14} color={colors.error} />
          <Text style={styles.sinConexionTexto}>Sin conexión: se muestra la última lista guardada.</Text>
        </View>
      ) : null}
      <View style={styles.filtros}>
        <View style={styles.diasFila}>
          {OPCIONES_DIAS.map((d) => (
            <Pressable
              key={d}
              onPress={() => setDias(d)}
              style={({ pressed }) => [styles.chip, dias === d && styles.chipActivo, pressed && styles.pressed]}
            >
              <Text style={[styles.chipTexto, dias === d && styles.chipTextoActivo]}>{d} días</Text>
            </Pressable>
          ))}
        </View>
        <View style={styles.fila}>
          <SelectField
            label="Vendedor"
            style={styles.flex}
            value={vendedorSel ? etiquetaVendedor(vendedorSel) : TODOS_VENDEDORES}
            options={[TODOS_VENDEDORES, ...vendedores.map(etiquetaVendedor)]}
            onChange={(op) => {
              setVendedor(vendedores.find((v) => etiquetaVendedor(v) === op)?.VENDEDOR ?? null);
              setRuta(null);
            }}
          />
          <SelectField
            label="Ruta"
            style={styles.flex}
            value={rutaSel ? etiquetaRuta(rutaSel) : TODAS_RUTAS}
            options={[TODAS_RUTAS, ...rutas.map(etiquetaRuta)]}
            onChange={(op) => setRuta(rutas.find((r) => etiquetaRuta(r) === op)?.RUTA ?? null)}
          />
        </View>
        {resumen ? (
          <Text style={styles.resumen}>
            <Text style={styles.resumenFuerte}>{total ?? items.length}</Text> de {resumen.totalClientes ?? '—'} clientes
            sin visita en más de {diasResumen} días
            {resumen.nuncaVisitados != null ? ` (${resumen.nuncaVisitados} nunca visitados)` : ''}
          </Text>
        ) : null}
      </View>

      <FlatList
        data={items}
        keyExtractor={(c) => String(c.CLIENTE)}
        contentContainerStyle={styles.contenido}
        renderItem={({ item }) => <FilaCliente cliente={item} nombreVendedor={nombreVendedor} />}
        onEndReached={cargarMas}
        onEndReachedThreshold={0.4}
        refreshControl={
          <RefreshControl refreshing={refrescando} onRefresh={() => cargarPrimera(true)} colors={[colors.primary]} />
        }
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
            <Text style={styles.vacio}>Todos los clientes tuvieron visita en los últimos {dias} días.</Text>
          )
        }
        ListFooterComponent={cargandoMas ? <ActivityIndicator color={colors.primary} style={styles.mas} /> : null}
      />
    </View>
  );
}

function FilaCliente({ cliente: c, nombreVendedor }) {
  const telefono = String(c.TELEFONO ?? '').trim();
  const llamar = () => {
    const numero = telefono.replace(/[^\d+]/g, '');
    Linking.openURL(`tel:${numero}`).catch(() => Alert.alert('No se pudo llamar', `Teléfono: ${telefono}`));
  };
  const nunca = Boolean(c.nuncaVisitado);

  return (
    <View style={styles.tarjeta}>
      <View style={styles.filaTitulo}>
        <View style={styles.flex}>
          <Text style={styles.nombre} numberOfLines={2}>{c.NOMBRE || c.CLIENTE}</Text>
          <Text style={styles.codigo}>{c.CLIENTE}</Text>
        </View>
        {telefono ? (
          <Pressable onPress={llamar} hitSlop={8} style={({ pressed }) => [styles.llamar, pressed && styles.pressed]}>
            <Feather name="phone" size={18} color={colors.onPrimary} />
          </Pressable>
        ) : null}
      </View>
      {nunca ? (
        <Text style={styles.nunca}>Nunca visitado</Text>
      ) : (
        <Text style={styles.hace}>
          Hace {c.DIAS_SIN_VISITA ?? '—'} días
          {c.ULTIMA_VISITA ? <Text style={styles.codigo}>  ·  última: {fechaDe(c.ULTIMA_VISITA)}</Text> : null}
        </Text>
      )}
      {(c.rutas ?? []).map((r, i) => (
        <Text key={`${r.RUTA}|${i}`} style={styles.ruta} numberOfLines={2}>
          <Text style={styles.rutaCodigo}>{r.RUTA}</Text>
          {r.VENDEDOR ? ` · ${nombreVendedor(r.VENDEDOR)}` : ''}
          {r.dias?.length ? ` · ${r.dias.join(', ')}` : ''}
        </Text>
      ))}
      {telefono ? <Text style={styles.codigo}>Tel. {telefono}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
  flex: { flex: 1 },
  sinConexion: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    backgroundColor: colors.errorSoft,
  },
  sinConexionTexto: { flex: 1, fontSize: 12, fontWeight: '600', color: colors.error },
  filtros: { padding: spacing.md, paddingBottom: spacing.sm, gap: spacing.sm },
  diasFila: { flexDirection: 'row', gap: spacing.xs },
  chip: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: spacing.sm,
    borderRadius: radius.sm + 2,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
  },
  chipActivo: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipTexto: { fontSize: 13, fontWeight: '700', color: colors.textMuted },
  chipTextoActivo: { color: colors.onPrimary },
  fila: { flexDirection: 'row', gap: spacing.sm },
  resumen: { fontSize: 13, color: colors.text },
  resumenFuerte: { fontWeight: '800' },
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
  codigo: { fontSize: 12, color: colors.textMuted },
  nunca: { fontSize: 13, fontWeight: '800', color: '#D32F2F' },
  hace: { fontSize: 13, fontWeight: '700', color: colors.warning },
  ruta: { fontSize: 12, color: colors.text },
  rutaCodigo: { fontWeight: '700' },
  llamar: {
    width: 40,
    height: 40,
    borderRadius: radius.pill,
    backgroundColor: colors.success,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cargando: { marginVertical: spacing.xl },
  mas: { marginVertical: spacing.md },
  vacio: { fontSize: 13, color: colors.textMuted, textAlign: 'center', paddingVertical: spacing.lg },
  error: { backgroundColor: colors.errorSoft, borderRadius: radius.sm, padding: spacing.sm + 2 },
  errorTexto: { fontSize: 13, color: colors.error },
  pressed: { opacity: 0.75 },
});
