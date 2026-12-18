import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';

import { DIAS_CORTOS, LISTA_DIAS, textoReasignacion, textoSemanas } from './planificacion';
import { colors, radius, spacing } from '../../theme';

// Tarjeta de una ruta en Supervisor > Rutas: código y descripción, vendedor, handheld, total de clientes,
// clientes por día (Lun..Dom; los días sin clientes en gris) y semanas del mes (null = todas).
// Si tiene reasignaciones (vigentes o futuras), una etiqueta por cada una. Al tocarla, onPress.
export default function RutaPlanCard({ ruta: r, onPress }) {
  const porDia = r.clientesPorDia ?? {};
  const reasignaciones = r.reasignaciones ?? [];

  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.tarjeta, pressed && styles.pressed]}>
      <View style={styles.fila}>
        <View style={styles.flex}>
          <Text style={styles.ruta} numberOfLines={1}>
            {r.RUTA}
            {r.DESCRIPCION ? <Text style={styles.descripcion}> · {r.DESCRIPCION}</Text> : null}
          </Text>
          <Text style={styles.sub} numberOfLines={1}>
            {r.NOMBRE_VENDEDOR || r.VENDEDOR || 'Sin vendedor'} · HH {r.HANDHELD || '—'}
          </Text>
        </View>
        <View style={styles.total}>
          <Text style={styles.totalValor}>{r.totalClientes ?? 0}</Text>
          <Text style={styles.totalTexto}>clientes</Text>
        </View>
        <Feather name="chevron-right" size={18} color={colors.textDisabled} />
      </View>

      <View style={styles.dias}>
        {LISTA_DIAS.map((d) => {
          const n = Number(porDia[d] ?? porDia[String(d)]) || 0;
          return (
            <View key={d} style={[styles.dia, !n && styles.diaVacio]}>
              <Text style={[styles.diaNombre, !n && styles.gris]}>{DIAS_CORTOS[d]}</Text>
              <Text style={[styles.diaValor, !n && styles.gris]}>{n}</Text>
            </View>
          );
        })}
      </View>

      <View style={styles.etiquetas}>
        <View style={styles.etiqueta}>
          <Feather name="calendar" size={12} color={colors.textMuted} />
          <Text style={styles.etiquetaTexto}>{textoSemanas(r.semanas)}</Text>
        </View>
        {reasignaciones.map((x) => (
          <View key={x.ID} style={[styles.etiqueta, styles.reasignada]}>
            <Feather name="repeat" size={12} color={colors.warning} />
            <Text style={[styles.etiquetaTexto, styles.reasignadaTexto]}>{textoReasignacion(x)}</Text>
          </View>
        ))}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  tarjeta: {
    backgroundColor: colors.background,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    padding: spacing.sm + 4,
    gap: spacing.sm,
  },
  fila: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  flex: { flex: 1 },
  ruta: { fontSize: 15, fontWeight: '800', color: colors.text },
  descripcion: { fontWeight: '600', color: colors.textMuted },
  sub: { fontSize: 12, color: colors.textMuted },
  total: { alignItems: 'center' },
  totalValor: { fontSize: 18, fontWeight: '800', color: colors.text },
  totalTexto: { fontSize: 10, color: colors.textMuted },
  dias: { flexDirection: 'row', gap: 4 },
  dia: {
    flex: 1,
    alignItems: 'center',
    borderRadius: radius.sm,
    backgroundColor: colors.primarySoft,
    paddingVertical: 4,
  },
  diaVacio: { backgroundColor: colors.surface },
  diaNombre: { fontSize: 10, fontWeight: '700', color: colors.primaryDark },
  diaValor: { fontSize: 14, fontWeight: '800', color: colors.text },
  gris: { color: colors.textDisabled },
  etiquetas: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  etiqueta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
  },
  etiquetaTexto: { fontSize: 11, fontWeight: '700', color: colors.textMuted },
  reasignada: { backgroundColor: '#FEF1E0' },
  reasignadaTexto: { color: colors.warning },
  pressed: { opacity: 0.75 },
});
