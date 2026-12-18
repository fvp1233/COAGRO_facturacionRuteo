import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';

import { ESTADOS_META, colorEstadoMeta, faltaParaMeta, textoPct } from './formato';
import { colors, radius, spacing } from '../../theme';

// Tarjeta de un vendedor en el ranking de metas (ranking[] de GET /fr/supervisor/metas): posición en un
// círculo del color de su estado, nombre, estado, cumplimiento contra la meta (100 %) con su barra,
// proyectado al cierre (mes en curso) o lo que faltó para la meta (mes cerrado: cerrado = true) y
// artículos que alcanzan el mínimo. Tocarla abre el detalle del vendedor (onPress).
export default function RankingMetaCard({ vendedor: f, cerrado = false, onPress }) {
  const color = colorEstadoMeta(f.estado);
  const estado = ESTADOS_META[f.estado];
  const cumplimiento = Number(f.cumplimiento) || 0;
  const falta = faltaParaMeta(f.cumplimiento);

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.tarjeta, { borderLeftColor: color }, pressed && styles.pressed]}
    >
      <View style={styles.fila}>
        <View style={[styles.posicion, { backgroundColor: color }]}>
          <Text style={styles.posicionTexto}>{f.posicion ?? '—'}</Text>
        </View>
        <View style={styles.flex}>
          <Text style={styles.nombre} numberOfLines={1}>{f.NOMBRE || `Vendedor ${f.VENDEDOR}`}</Text>
          <Text style={styles.sub} numberOfLines={1}>{f.VENDEDOR}</Text>
        </View>
        {estado ? (
          <View style={[styles.chip, { backgroundColor: estado.fondo }]}>
            <Text style={[styles.chipTexto, { color: estado.color }]}>{estado.label}</Text>
          </View>
        ) : null}
        <Feather name="chevron-right" size={18} color={colors.textMuted} />
      </View>

      <View style={styles.cifras}>
        <Cifra etiqueta="Cumplimiento" valor={textoPct(f.cumplimiento)} color={color} />
        {cerrado ? (
          <Cifra etiqueta="Faltó" valor={falta === 0 ? 'Cumplida' : falta != null ? textoPct(falta) : ''} />
        ) : (
          <Cifra etiqueta="Proyectado" valor={textoPct(f.cumplimientoProyectado)} color={color} />
        )}
        <Cifra etiqueta="Art. en mínimo" valor={`${f.articulosConMinimo ?? 0}/${f.articulos ?? 0}`} />
      </View>

      {/* Lo cumplido sobre la meta (100 %). */}
      <View style={styles.pista}>
        <View style={[styles.barra, { width: `${Math.min(100, cumplimiento)}%`, backgroundColor: color }]} />
      </View>
    </Pressable>
  );
}

function Cifra({ etiqueta, valor, color = colors.text }) {
  return (
    <View style={styles.cifra}>
      <Text style={styles.cifraEtiqueta}>{etiqueta}</Text>
      <Text style={[styles.cifraValor, { color }]}>{valor || '—'}</Text>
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
  pressed: { opacity: 0.75 },
  fila: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  flex: { flex: 1 },
  posicion: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  posicionTexto: { fontSize: 13, fontWeight: '800', color: '#FFFFFF' },
  nombre: { fontSize: 15, fontWeight: '700', color: colors.text },
  sub: { fontSize: 12, color: colors.textMuted },
  chip: { paddingHorizontal: spacing.sm, paddingVertical: 3, borderRadius: radius.pill },
  chipTexto: { fontSize: 11, fontWeight: '800' },
  cifras: { flexDirection: 'row', gap: spacing.sm },
  cifra: { flex: 1 },
  cifraEtiqueta: { fontSize: 11, fontWeight: '700', color: colors.textMuted, textTransform: 'uppercase' },
  cifraValor: { fontSize: 16, fontWeight: '800' },
  pista: { height: 6, borderRadius: radius.pill, backgroundColor: colors.surface, overflow: 'hidden' },
  barra: { height: '100%', borderRadius: radius.pill },
});
