import { StyleSheet, Text, View } from 'react-native';

import { formatMonto } from '../../utils/formato';
import { colors, radius, spacing } from '../../theme';

export const ETIQUETAS_CASCADA = {
  VENTA_BRUTA: 'Venta bruta',
  DESCUENTOS: 'Descuentos',
  DEVOLUCIONES: 'Devoluciones',
  VENTA_NETA: 'Venta neta',
  COSTO_VENDIDO: 'Costo de lo vendido',
  COSTO_BONIFICADOS: 'Costo de bonificados',
  GANANCIA: 'Ganancia',
};

// "De la venta a la ganancia": la cascada en el orden del servidor ([{ concepto, monto, subtotal? }]).
// Cada fila lleva una barra proporcional al monto más grande; los subtotales (Venta neta, Ganancia) van
// en negrita y los montos negativos en rojo.
export default function CascadaVentas({ cascada = [] }) {
  const maximo = Math.max(1, ...cascada.map((c) => Math.abs(Number(c.monto) || 0)));
  return (
    <View style={styles.root}>
      {cascada.map((c, i) => {
        const monto = Number(c.monto) || 0;
        const negativo = monto < 0;
        return (
          <View key={`${c.concepto}|${i}`} style={[styles.fila, c.subtotal && styles.filaSubtotal]}>
            <View style={styles.textos}>
              <Text style={[styles.concepto, c.subtotal && styles.negrita]} numberOfLines={1}>
                {ETIQUETAS_CASCADA[c.concepto] ?? c.concepto}
              </Text>
              <Text style={[styles.monto, c.subtotal && styles.negrita, negativo && styles.rojo]}>
                {formatMonto(monto)}
              </Text>
            </View>
            <View style={styles.pista}>
              <View
                style={[
                  styles.barra,
                  { width: `${(Math.abs(monto) / maximo) * 100}%` },
                  negativo ? styles.barraNegativa : c.subtotal ? styles.barraSubtotal : null,
                ]}
              />
            </View>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: spacing.sm },
  fila: { gap: 3 },
  filaSubtotal: { paddingTop: spacing.sm, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  textos: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.sm },
  concepto: { flex: 1, fontSize: 13, color: colors.text },
  monto: { fontSize: 13, color: colors.text },
  negrita: { fontWeight: '800' },
  rojo: { color: '#D32F2F' },
  pista: { height: 6, borderRadius: radius.pill, backgroundColor: colors.surface, overflow: 'hidden' },
  barra: { height: '100%', borderRadius: radius.pill, backgroundColor: colors.textDisabled },
  barraSubtotal: { backgroundColor: colors.success },
  barraNegativa: { backgroundColor: '#E57373' },
});
