import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';

import { horaDe } from './formato';
import { formatMonto } from '../../utils/formato';
import { colors, radius, spacing } from '../../theme';

// Un pedido o cotización del día (GET /fr/supervisor/pedidos): cliente, número y hora, monto con IVA, cuántas líneas,
// el descuento y, en los pedidos, si todavía no está procesado en el ERP (DOC_PRO distinto de 'S'). Al tocarla se llama
// onPress (abre el detalle con sus líneas).
export default function PedidoDiaCard({ pedido: p, onPress }) {
  const hora = horaDe(p.HOR_INI) || horaDe(p.FEC_PED);
  const lineas = Number(p.LINEAS) || 0;
  const descuento = Number(p.MON_DSC) || 0;
  // En las cotizaciones DOC_PRO no dice nada útil (suele venir vacío): solo se marca en pedidos.
  const pendienteErp = p.TIP_DOC !== 'C' && p.DOC_PRO && p.DOC_PRO !== 'S';

  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.card, pressed && styles.pressed]}>
      <View style={styles.fila}>
        <View style={styles.cuerpo}>
          <Text style={styles.cliente} numberOfLines={2}>{p.NOM_CLT || p.COD_CLT}</Text>
          <Text style={styles.sub} numberOfLines={1}>
            {p.NUM_PED} · {hora || '--:--'} · Ruta {p.RUTA}
          </Text>
        </View>
        <Text style={styles.monto}>{formatMonto(p.MON_CIV ?? 0)}</Text>
      </View>

      <View style={styles.fila}>
        <View style={styles.etiquetas}>
          <Etiqueta icono="list" texto={`${lineas} ${lineas === 1 ? 'artículo' : 'artículos'}`} />
          {descuento > 0 ? <Etiqueta icono="tag" texto={`Desc. ${formatMonto(descuento)}`} /> : null}
          {pendienteErp ? <Etiqueta icono="clock" texto="Sin procesar en ERP" aviso /> : null}
        </View>
        <Feather name="chevron-right" size={16} color={colors.textMuted} />
      </View>
    </Pressable>
  );
}

function Etiqueta({ icono, texto, aviso = false }) {
  return (
    <View style={[styles.etiqueta, aviso && styles.etiquetaAviso]}>
      <Feather name={icono} size={11} color={aviso ? colors.warning : colors.textMuted} />
      <Text style={[styles.etiquetaTexto, aviso && styles.etiquetaAvisoTexto]}>{texto}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.background,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    padding: spacing.sm + 4,
    gap: 8,
  },
  pressed: { opacity: 0.6 },
  fila: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  cuerpo: { flex: 1 },
  cliente: { fontSize: 14, fontWeight: '700', color: colors.text },
  sub: { fontSize: 12, color: colors.textMuted },
  monto: { fontSize: 15, fontWeight: '800', color: colors.primaryDark },
  etiquetas: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  etiqueta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.surface,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
  },
  etiquetaTexto: { fontSize: 11, fontWeight: '600', color: colors.textMuted },
  etiquetaAviso: { backgroundColor: '#FFF1D6' },
  etiquetaAvisoTexto: { color: colors.warning },
});
