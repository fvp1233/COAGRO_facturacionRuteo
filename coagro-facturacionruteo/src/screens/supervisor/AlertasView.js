import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Feather } from '@expo/vector-icons';

import CenteredHeader from '../../components/ui/CenteredHeader';
import AlertaCard, { COLOR_PRIORIDAD, IconoAlerta, textoUmbrales } from '../../components/supervisor/AlertaCard';
import { fechaHoraDe } from '../../components/supervisor/formato';
import { PRIORIDADES, TIPOS_ALERTA } from '../../services/supervisorAlertas';
import { colors, radius, spacing } from '../../theme';

const LABEL_PRIORIDAD = { ALTA: 'Alta', MEDIA: 'Media', BAJA: 'Baja' };

// Supervisor > Alertas (se abre con la campana del inicio). La consulta la hace SupervisorHomeScreen
// (la misma que alimenta la campana): aquí solo se filtra en el equipo, por prioridad y por tipo, la
// lista ya descargada. Pull-to-refresh pide recalcular (refrescar=1). No hay "marcar como leída": las
// alertas desaparecen cuando el problema se corrige.
// estado: { datos, cargando, refrescando, error }. onNavegar(alerta): va al módulo de su accion.
export default function AlertasView({ estado, onRefrescar, onNavegar, onBack }) {
  const [prioridad, setPrioridad] = useState(null);
  const [tipo, setTipo] = useState(null);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onBack();
      return true;
    });
    return () => sub.remove();
  }, [onBack]);

  const { datos, cargando, refrescando, error } = estado;
  const conteo = datos?.conteo ?? {};
  const porTipo = conteo.porTipo ?? {};
  const alertas = useMemo(() => datos?.alertas ?? [], [datos]);
  const visibles = useMemo(
    () => alertas.filter((a) => (!prioridad || a.prioridad === prioridad) && (!tipo || a.tipo === tipo)),
    [alertas, prioridad, tipo]
  );
  // Tipos con alertas (y el elegido, aunque ya no tenga).
  const tipos = Object.keys(TIPOS_ALERTA).filter((t) => Number(porTipo[t]) > 0 || t === tipo);
  const fuentesConError = datos?.fuentesConError ?? [];
  const umbrales = textoUmbrales(datos?.parametros);

  return (
    <View style={styles.root}>
      <CenteredHeader title="Alertas" subtitle="SUPERVISOR" onBack={onBack} />
      <ScrollView
        contentContainerStyle={styles.contenido}
        refreshControl={<RefreshControl refreshing={refrescando} onRefresh={onRefrescar} colors={[colors.primary]} />}
      >
        <View style={styles.chips}>
          <Chip texto="Todas" valor={conteo.total ?? alertas.length} activo={!prioridad} onPress={() => setPrioridad(null)} />
          {PRIORIDADES.map((p) => (
            <Chip
              key={p}
              texto={LABEL_PRIORIDAD[p]}
              valor={conteo[p] ?? 0}
              punto={COLOR_PRIORIDAD[p]}
              activo={prioridad === p}
              onPress={() => setPrioridad(prioridad === p ? null : p)}
            />
          ))}
        </View>
        {tipos.length ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsTipo}>
            <Chip texto="Todos los tipos" activo={!tipo} onPress={() => setTipo(null)} />
            {tipos.map((t) => (
              <Chip
                key={t}
                texto={TIPOS_ALERTA[t].label}
                valor={porTipo[t] ?? 0}
                tipo={t}
                activo={tipo === t}
                onPress={() => setTipo(tipo === t ? null : t)}
              />
            ))}
          </ScrollView>
        ) : null}

        {fuentesConError.length ? (
          <View style={styles.aviso}>
            <Feather name="alert-triangle" size={13} color={colors.warning} />
            <Text style={styles.avisoTexto}>
              Algunas alertas no se pudieron calcular ({fuentesConError.join(', ')})
            </Text>
          </View>
        ) : null}

        {error ? (
          <View style={styles.error}>
            <Text style={styles.errorTexto}>{error}</Text>
          </View>
        ) : null}

        {cargando && !datos ? (
          <ActivityIndicator color={colors.primary} style={styles.cargando} />
        ) : datos ? (
          visibles.length ? (
            visibles.map((a, i) => (
              <AlertaCard key={a.id ?? i} alerta={a} generado={datos.generado} onPress={() => onNavegar(a)} />
            ))
          ) : (
            <View style={styles.vacio}>
              <Feather name="check-circle" size={28} color={colors.success} />
              <Text style={styles.vacioTexto}>
                {alertas.length ? 'No hay alertas con estos filtros.' : 'Sin alertas por ahora.'}
              </Text>
            </View>
          )
        ) : null}

        {datos ? (
          <View style={styles.pie}>
            {umbrales ? <Text style={styles.pieTexto}>{umbrales}</Text> : null}
            {datos.generado ? (
              <Text style={styles.pieTexto}>Calculadas: {fechaHoraDe(datos.generado)}</Text>
            ) : null}
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}

function Chip({ texto, valor, punto, tipo, activo, onPress }) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.chip, activo && styles.chipActivo, pressed && styles.pressed]}
    >
      {punto ? <View style={[styles.punto, { backgroundColor: punto }]} /> : null}
      {tipo ? <IconoAlerta tipo={tipo} size={14} color={activo ? colors.onPrimary : colors.textMuted} /> : null}
      <Text style={[styles.chipTexto, activo && styles.chipTextoActivo]}>
        {texto}
        {valor != null ? <Text style={[styles.chipValor, activo && styles.chipTextoActivo]}> {valor}</Text> : null}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
  contenido: { padding: spacing.md, gap: spacing.sm + 2 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chipsTipo: { gap: 6 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: radius.pill,
    backgroundColor: colors.background,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    paddingHorizontal: spacing.sm + 4,
    paddingVertical: 6,
  },
  chipActivo: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipTexto: { fontSize: 13, fontWeight: '600', color: colors.textMuted },
  chipTextoActivo: { color: colors.onPrimary },
  chipValor: { fontWeight: '800', color: colors.text },
  punto: { width: 9, height: 9, borderRadius: radius.pill },
  aviso: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  avisoTexto: { flex: 1, fontSize: 12, color: colors.textMuted },
  error: { backgroundColor: colors.errorSoft, borderRadius: radius.sm, padding: spacing.sm + 2 },
  errorTexto: { fontSize: 13, color: colors.error },
  cargando: { marginVertical: spacing.xl },
  vacio: { alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.xl },
  vacioTexto: { fontSize: 13, color: colors.textMuted },
  pie: {
    marginTop: spacing.sm,
    paddingTop: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    gap: 2,
  },
  pieTexto: { fontSize: 11, color: colors.textMuted, textAlign: 'center' },
  pressed: { opacity: 0.75 },
});
