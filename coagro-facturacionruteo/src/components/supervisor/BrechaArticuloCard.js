import { StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';

import { ESTADOS_META, textoPct } from './formato';
import { formatCantidad } from '../../utils/formato';
import { colors, radius, spacing } from '../../theme';

// vendedoresSinMinimo puede llegar como número o como lista (de nombres o de { NOMBRE }).
function sinMinimoDe(v) {
  if (!Array.isArray(v)) return { cantidad: Number(v) || 0, nombres: '' };
  const nombres = v.map((x) => (typeof x === 'object' && x ? x.NOMBRE || x.VENDEDOR : x)).filter(Boolean);
  return { cantidad: v.length, nombres: nombres.join(', ') };
}

// "Qué empujar" (articulosBrecha[] de GET /fr/supervisor/metas): un artículo del equipo con brecha.
// Cuántas unidades faltan para la meta, meta / vendido / cumplimiento con su barra y cuántos vendedores
// no llegan a su mínimo. Solo unidades: el supervisor no ve montos en dinero.
export default function BrechaArticuloCard({ articulo: a }) {
  const cumplimiento = Number(a.cumplimiento) || 0;
  const { cantidad, nombres } = sinMinimoDe(a.vendedoresSinMinimo);

  return (
    <View style={styles.tarjeta}>
      <View style={styles.fila}>
        <View style={styles.flex}>
          <Text style={styles.nombre} numberOfLines={2}>{a.DES_ART || a.ARTICULO || '—'}</Text>
          {a.ARTICULO ? <Text style={styles.sub}>{a.ARTICULO}{a.LINEA ? ` · ${a.LINEA}` : ''}</Text> : null}
        </View>
        <View style={styles.faltan}>
          <Text style={styles.faltanValor}>{formatCantidad(a.brechaUnidades)}</Text>
          <Text style={styles.faltanEtiqueta}>unid. faltan</Text>
        </View>
      </View>

      <View style={styles.cifras}>
        <Cifra etiqueta="Meta" valor={formatCantidad(a.meta)} />
        <Cifra etiqueta="Vendido" valor={formatCantidad(a.vendido)} />
        <Cifra etiqueta="Cumpl." valor={textoPct(a.cumplimiento) || '—'} />
      </View>
      <View style={styles.pista}>
        <View style={[styles.barra, { width: `${Math.min(100, cumplimiento)}%` }]} />
      </View>

      {cantidad > 0 ? (
        <View style={styles.aviso}>
          <Feather name="alert-circle" size={13} color={ESTADOS_META.ROJO.color} />
          <Text style={styles.avisoTexto}>
            {cantidad} {cantidad === 1 ? 'vendedor no llega' : 'vendedores no llegan'} al mínimo
            {a.vendedores ? ` (de ${a.vendedores})` : ''}
            {nombres ? `: ${nombres}` : ''}
          </Text>
        </View>
      ) : (
        <View style={styles.aviso}>
          <Feather name="check-circle" size={13} color={ESTADOS_META.VERDE.color} />
          <Text style={styles.avisoTexto}>Todos los vendedores llegan al mínimo</Text>
        </View>
      )}
    </View>
  );
}

function Cifra({ etiqueta, valor }) {
  return (
    <View style={styles.cifra}>
      <Text style={styles.cifraEtiqueta}>{etiqueta}</Text>
      <Text style={styles.cifraValor}>{valor}</Text>
    </View>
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
  fila: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  flex: { flex: 1 },
  nombre: { fontSize: 14, fontWeight: '700', color: colors.text },
  sub: { fontSize: 12, color: colors.textMuted },
  faltan: { alignItems: 'flex-end' },
  faltanValor: { fontSize: 18, fontWeight: '800', color: colors.warning },
  faltanEtiqueta: { fontSize: 11, fontWeight: '600', color: colors.textMuted },
  cifras: { flexDirection: 'row', gap: spacing.sm },
  cifra: { flex: 1 },
  cifraEtiqueta: { fontSize: 11, fontWeight: '700', color: colors.textMuted, textTransform: 'uppercase' },
  cifraValor: { fontSize: 15, fontWeight: '800', color: colors.text },
  pista: { height: 6, borderRadius: radius.pill, backgroundColor: colors.surface, overflow: 'hidden' },
  barra: { height: '100%', borderRadius: radius.pill, backgroundColor: colors.primary },
  aviso: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
  avisoTexto: { flex: 1, fontSize: 12, color: colors.textMuted },
});
