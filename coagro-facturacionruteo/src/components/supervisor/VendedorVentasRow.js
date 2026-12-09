import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';

import MargenBarra from './MargenBarra';
import { colorMargen, textoPct } from './formato';
import { formatMonto } from '../../utils/formato';
import { colors, radius, spacing } from '../../theme';

// Fila de un vendedor en Ventas: nombre, venta neta, ganancia, margen con su barra frente al promedio
// del equipo y, si estuvo solo parte del periodo en el equipo, "Parcial: del X al Y".
export default function VendedorVentasRow({ vendedor: v, promedio, escala, parcial, onPress }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.tarjeta, pressed && styles.pressed]}>
      <View style={styles.fila}>
        <View style={styles.flex}>
          <Text style={styles.nombre} numberOfLines={1}>{v.NOMBRE || `Vendedor ${v.VENDEDOR}`}</Text>
          <Text style={styles.sub} numberOfLines={1}>
            {v.VENDEDOR}{v.EQUIPO ? ` · ${v.EQUIPO}` : ''}
          </Text>
        </View>
        <View style={styles.derecha}>
          <Text style={styles.venta}>{formatMonto(v.ventaNeta ?? 0)}</Text>
          <Text style={styles.sub}>Ganancia {formatMonto(v.ganancia ?? 0)}</Text>
        </View>
        <Feather name="chevron-right" size={18} color={colors.textMuted} />
      </View>
      <View style={styles.filaMargen}>
        <View style={styles.flex}>
          <MargenBarra margen={v.margen} promedio={promedio} escala={escala} />
        </View>
        <Text style={[styles.margen, { color: colorMargen(v.margen, promedio) }]}>{textoPct(v.margen)}</Text>
      </View>
      {parcial ? <Text style={styles.parcial}>{parcial}</Text> : null}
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
    gap: 4,
  },
  flex: { flex: 1 },
  fila: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  nombre: { fontSize: 15, fontWeight: '700', color: colors.text },
  sub: { fontSize: 12, color: colors.textMuted },
  derecha: { alignItems: 'flex-end' },
  venta: { fontSize: 15, fontWeight: '800', color: colors.text },
  filaMargen: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  margen: { width: 64, textAlign: 'right', fontSize: 13, fontWeight: '800' },
  parcial: { fontSize: 11, fontWeight: '600', color: colors.warning },
  pressed: { opacity: 0.75 },
});
