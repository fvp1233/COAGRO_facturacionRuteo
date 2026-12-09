import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';

import RutaPlanCard from '../../components/supervisor/RutaPlanCard';
import RutaPlanDetalleView from './RutaPlanDetalleView';
import ClientesSinRutaView from './ClientesSinRutaView';
import ReasignacionesView from './ReasignacionesView';
import { getPlanificacion } from '../../services/supervisorPlanificacion';
import { colors, radius, spacing } from '../../theme';

const SECCIONES = [
  { id: 'rutas', label: 'Rutas' },
  { id: 'sinRuta', label: 'Sin ruta' },
  { id: 'reasignaciones', label: 'Reasignaciones' },
];
const SIN_RUTAS = [];

// Supervisor > Rutas (planificación, en línea). Tres secciones:
// - Rutas (GET /fr/supervisor/planificacion): una tarjeta por ruta del equipo con vendedor, handheld,
//   total de clientes, clientes por día, semanas del mes y sus reasignaciones. Al tocarla se abre su
//   detalle (RutaPlanDetalleView: ordenar, mover y quitar clientes, semanas de la ruta).
// - Sin ruta (ClientesSinRutaView): clientes del ERP sin ruta, con "Asignar".
// - Reasignaciones (ReasignacionesView): préstamos temporales de rutas a otra handheld.
// Las secciones se montan la primera vez que se abren y quedan montadas (conservan filtros y listas).
// La planificación se consulta al abrir la pestaña (activa) y después de cualquier cambio (onCambio).
// onDetalle(abierto): hay una ruta abierta (la pantalla padre oculta su encabezado).
export default function RutasView({ activa, onDetalle, onAuthError }) {
  const [seccion, setSeccion] = useState('rutas');
  const [montadas, setMontadas] = useState({ rutas: true });
  const [estado, setEstado] = useState({ datos: null, sinConexion: false, cargando: false, refrescando: false, error: '' });
  const [detalle, setDetalle] = useState(null);
  const consulta = useRef(0);

  const cargar = useCallback(
    async (refrescando = false) => {
      const id = ++consulta.current;
      setEstado((s) => ({ ...s, cargando: !refrescando, refrescando, error: '' }));
      try {
        const { result, sinConexion } = await getPlanificacion();
        if (id !== consulta.current) return;
        setEstado({ datos: result ?? {}, sinConexion, cargando: false, refrescando: false, error: '' });
      } catch (e) {
        if (id !== consulta.current || onAuthError(e)) return;
        setEstado((s) => ({ ...s, cargando: false, refrescando: false, error: e?.message || 'No se pudo consultar la planificación.' }));
      }
    },
    [onAuthError]
  );

  useEffect(() => {
    if (activa) cargar();
  }, [activa, cargar]);

  useEffect(() => {
    onDetalle?.(Boolean(detalle));
  }, [detalle, onDetalle]);

  const abrirSeccion = (id) => {
    setMontadas((m) => (m[id] ? m : { ...m, [id]: true }));
    setSeccion(id);
  };
  const cerrarDetalle = useCallback(() => setDetalle(null), []);
  const recargar = useCallback(() => cargar(true), [cargar]);

  const { datos, sinConexion, cargando, refrescando, error } = estado;
  const rutas = datos?.rutas ?? SIN_RUTAS;

  return (
    <View style={styles.root}>
      <View style={[styles.root, detalle && styles.oculto]}>
        <View style={styles.secciones}>
          {SECCIONES.map((s) => (
            <Pressable
              key={s.id}
              onPress={() => abrirSeccion(s.id)}
              style={[styles.seccionBoton, seccion === s.id && styles.seccionActiva]}
            >
              <Text style={[styles.seccionTexto, seccion === s.id && styles.seccionTextoActivo]} numberOfLines={1}>
                {s.label}
              </Text>
            </Pressable>
          ))}
        </View>
        {sinConexion ? (
          <View style={styles.sinConexion}>
            <Feather name="wifi-off" size={14} color={colors.error} />
            <Text style={styles.sinConexionTexto}>Sin conexión: se muestran los últimos datos guardados.</Text>
          </View>
        ) : null}

        <View style={[styles.root, seccion !== 'rutas' && styles.oculto]}>
          <ScrollView
            contentContainerStyle={styles.contenido}
            refreshControl={<RefreshControl refreshing={refrescando} onRefresh={recargar} colors={[colors.primary]} />}
          >
            {datos ? (
              <Text style={styles.resumen}>
                {rutas.length} {rutas.length === 1 ? 'ruta' : 'rutas'}
                {datos.semanaDelMes ? ` · Semana ${datos.semanaDelMes} del mes` : ''}
                {cargando ? '  ·  actualizando…' : ''}
              </Text>
            ) : null}
            {error ? (
              <View style={styles.error}>
                <Text style={styles.errorTexto}>{error}</Text>
              </View>
            ) : null}
            {cargando && !datos ? (
              <ActivityIndicator color={colors.primary} style={styles.cargando} />
            ) : datos ? (
              rutas.length ? (
                rutas.map((r) => <RutaPlanCard key={r.RUTA} ruta={r} onPress={() => setDetalle(r)} />)
              ) : (
                <Text style={styles.vacio}>No hay rutas en su equipo.</Text>
              )
            ) : null}
          </ScrollView>
        </View>

        {montadas.sinRuta ? (
          <View style={[styles.root, seccion !== 'sinRuta' && styles.oculto]}>
            <ClientesSinRutaView rutas={rutas} onAuthError={onAuthError} onCambio={recargar} />
          </View>
        ) : null}
        {montadas.reasignaciones ? (
          <View style={[styles.root, seccion !== 'reasignaciones' && styles.oculto]}>
            <ReasignacionesView
              rutas={rutas}
              hoy={datos?.hoy}
              habilitada={datos?.reasignacionHabilitada !== false}
              onAuthError={onAuthError}
              onCambio={recargar}
            />
          </View>
        ) : null}
      </View>

      {detalle ? (
        <RutaPlanDetalleView
          // Se toma la versión más reciente de la ruta (reasignaciones / semanas tras recargar).
          ruta={rutas.find((r) => r.RUTA === detalle.RUTA) ?? detalle}
          rutas={rutas}
          onBack={cerrarDetalle}
          onAuthError={onAuthError}
          onCambio={recargar}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  oculto: { display: 'none' },
  secciones: {
    flexDirection: 'row',
    backgroundColor: colors.background,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    padding: 3,
    gap: 3,
    marginHorizontal: spacing.md,
    marginTop: spacing.md,
    marginBottom: spacing.xs,
  },
  seccionBoton: { flex: 1, alignItems: 'center', paddingVertical: spacing.sm, borderRadius: radius.sm + 2 },
  seccionActiva: { backgroundColor: colors.primary },
  seccionTexto: { fontSize: 13, fontWeight: '700', color: colors.textMuted },
  seccionTextoActivo: { color: colors.onPrimary },
  sinConexion: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    backgroundColor: colors.errorSoft,
  },
  sinConexionTexto: { flex: 1, fontSize: 12, fontWeight: '600', color: colors.error },
  contenido: { padding: spacing.md, gap: spacing.sm + 2 },
  resumen: { fontSize: 12, fontWeight: '600', color: colors.textMuted },
  cargando: { marginVertical: spacing.xl },
  vacio: { fontSize: 13, color: colors.textMuted, textAlign: 'center', paddingVertical: spacing.lg },
  error: { backgroundColor: colors.errorSoft, borderRadius: radius.sm, padding: spacing.sm + 2 },
  errorTexto: { fontSize: 13, color: colors.error },
});
