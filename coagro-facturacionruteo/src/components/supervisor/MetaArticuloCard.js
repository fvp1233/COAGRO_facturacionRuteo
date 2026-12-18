import { StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';

import { ESTADOS_META, colorEstadoMeta, textoPct } from './formato';
import { formatCantidad } from '../../utils/formato';
import { colors, radius, spacing } from '../../theme';

// Un artículo de la meta de un vendedor (articulos[] de GET /fr/supervisor/metas/:vendedor): estado
// (borde y etiqueta), meta / vendido / cumplimiento con su barra sobre la meta, si alcanza el mínimo y
// cuánto le falta. Solo unidades: el supervisor no ve montos en dinero.
export default function MetaArticuloCard({ articulo: a }) {
  const color = colorEstadoMeta(a.estado);
  const estado = ESTADOS_META[a.estado];
  const cumplimiento = Number(a.cumplimiento) || 0;
  const brecha = Number(a.brecha ?? a.brechaUnidades) || 0;

  return (
    <View style={[styles.tarjeta, { borderLeftColor: color }]}>
      <View style={styles.fila}>
        <View style={styles.flex}>
          <Text style={styles.nombre} numberOfLines={2}>{a.DES_ART || a.ARTICULO || '—'}</Text>
          {a.ARTICULO ? <Text style={styles.sub}>{a.ARTICULO}</Text> : null}
        </View>
        {estado ? (
          <View style={[styles.chip, { backgroundColor: estado.fondo }]}>
            <Text style={[styles.chipTexto, { color: estado.color }]}>{estado.label}</Text>
          </View>
        ) : null}
      </View>

      <View style={styles.cifras}>
        <Cifra etiqueta="Meta" valor={formatCantidad(a.meta)} />
        <Cifra etiqueta="Vendido" valor={formatCantidad(a.vendido)} />
        <Cifra etiqueta="Cumpl." valor={textoPct(a.cumplimiento) || '—'} color={color} />
      </View>

      {/* Lo vendido sobre la meta. */}
      <View style={styles.pista}>
        <View style={[styles.barra, { width: `${Math.min(100, cumplimiento)}%`, backgroundColor: color }]} />
      </View>

      <View style={styles.pie}>
        <View style={styles.minimo}>
          <Feather
            name={a.alcanzaMinimo ? 'check-circle' : 'x-circle'}
            size={14}
            color={a.alcanzaMinimo ? ESTADOS_META.VERDE.color : ESTADOS_META.ROJO.color}
          />
          <Text style={styles.pieTexto}>
            {a.alcanzaMinimo ? 'Alcanza el mínimo' : 'No alcanza el mínimo'}
            {Number(a.minimo) ? ` (${formatCantidad(a.minimo)})` : ''}
          </Text>
        </View>
        <Text style={[styles.pieTexto, brecha > 0 && styles.faltan]}>
          {brecha > 0 ? `Faltan ${formatCantidad(brecha)}` : 'Meta cumplida'}
        </Text>
      </View>
    </View>
  );
}

function Cifra({ etiqueta, valor, color = colors.text }) {
  return (
    <View style={styles.cifra}>
      <Text style={styles.cifraEtiqueta}>{etiqueta}</Text>
      <Text style={[styles.cifraValor, { color }]}>{valor}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  tarjeta: {
    backgroundColor: colors.background,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    borderLeftWidth: 4,
    padding: spacing.sm + 4,
    gap: spacing.sm,
  },
  fila: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  flex: { flex: 1 },
  nombre: { fontSize: 14, fontWeight: '700', color: colors.text },
  sub: { fontSize: 12, color: colors.textMuted },
  chip: { paddingHorizontal: spacing.sm, paddingVertical: 3, borderRadius: radius.pill },
  chipTexto: { fontSize: 11, fontWeight: '800' },
  cifras: { flexDirection: 'row', gap: spacing.sm },
  cifra: { flex: 1 },
  cifraEtiqueta: { fontSize: 11, fontWeight: '700', color: colors.textMuted, textTransform: 'uppercase' },
  cifraValor: { fontSize: 15, fontWeight: '800' },
  pista: { height: 6, borderRadius: radius.pill, backgroundColor: colors.surface, overflow: 'hidden' },
  barra: { height: '100%', borderRadius: radius.pill },
  pie: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  minimo: { flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 },
  pieTexto: { fontSize: 12, color: colors.textMuted },
  faltan: { fontWeight: '800', color: colors.text },
});
