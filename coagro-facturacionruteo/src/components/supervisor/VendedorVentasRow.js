import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';

import BarraVsPromedio from './BarraVsPromedio';
import { colorVsPromedio, textoPct } from './formato';
import { formatCantidad } from '../../utils/formato';
import { colors, radius, spacing } from '../../theme';

// Fila de un vendedor en Ventas: nombre, unidades vendidas (netas de devoluciones), facturas y clientes,
// su participación en las unidades del equipo (participacion, %) con su barra frente al promedio por
// vendedor y, si estuvo solo parte del periodo en el equipo, "Parcial: del X al Y".
// (Sin montos en dinero: el supervisor no los ve.)
export default function VendedorVentasRow({ vendedor: v, participacion, promedio, escala, parcial, onPress }) {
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
          <Text style={styles.venta}>
            {formatCantidad(v.unidades ?? 0)} <Text style={styles.unidad}>unid.</Text>
          </Text>
          <Text style={styles.sub}>
            {v.facturas ?? 0} {v.facturas === 1 ? 'factura' : 'facturas'} · {v.clientes ?? 0} clientes
          </Text>
        </View>
        <Feather name="chevron-right" size={18} color={colors.textMuted} />
      </View>
      <View style={styles.filaBarra}>
        <View style={styles.flex}>
          <BarraVsPromedio valor={participacion} promedio={promedio} escala={escala} />
        </View>
        <Text style={[styles.participacion, { color: colorVsPromedio(participacion, promedio) }]}>{textoPct(participacion)}</Text>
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
  unidad: { fontSize: 12, fontWeight: '600', color: colors.textMuted },
  filaBarra: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  participacion: { width: 64, textAlign: 'right', fontSize: 13, fontWeight: '800' },
  parcial: { fontSize: 11, fontWeight: '600', color: colors.warning },
  pressed: { opacity: 0.75 },
});
