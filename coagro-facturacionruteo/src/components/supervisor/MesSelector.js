import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';

import { mesActual, textoMes } from './formato';
import { colors, radius, spacing } from '../../theme';

const indice = ({ anio, mes }) => anio * 12 + (mes - 1);
const deIndice = (i) => ({ anio: Math.floor(i / 12), mes: (i % 12) + 1 });

// Selector de mes (‹ Diciembre 2026 ›). No pasa del mes actual. Tocar el nombre vuelve al mes actual.
// valor: { anio, mes }. onChange({ anio, mes }).
export default function MesSelector({ valor, onChange }) {
  const actual = mesActual();
  const i = indice(valor);
  const esActual = i >= indice(actual);

  return (
    <View style={styles.root}>
      <Pressable onPress={() => onChange(deIndice(i - 1))} hitSlop={8} style={({ pressed }) => [styles.boton, pressed && styles.pressed]}>
        <Feather name="chevron-left" size={22} color={colors.primary} />
      </Pressable>
      <Pressable onPress={() => !esActual && onChange(actual)} style={styles.centro}>
        <Feather name="calendar" size={15} color={colors.primary} />
        <Text style={styles.texto}>{textoMes(valor)}</Text>
      </Pressable>
      <Pressable
        onPress={() => !esActual && onChange(deIndice(i + 1))}
        disabled={esActual}
        hitSlop={8}
        style={({ pressed }) => [styles.boton, pressed && styles.pressed]}
      >
        <Feather name="chevron-right" size={22} color={esActual ? colors.textDisabled : colors.primary} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.background,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    padding: 3,
  },
  boton: { paddingHorizontal: spacing.sm, paddingVertical: spacing.sm },
  centro: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  texto: { fontSize: 15, fontWeight: '800', color: colors.text },
  pressed: { opacity: 0.6 },
});
