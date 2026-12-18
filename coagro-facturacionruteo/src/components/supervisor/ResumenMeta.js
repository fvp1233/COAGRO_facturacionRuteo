import { StyleSheet, Text, View } from 'react-native';

import { ESTADOS_META, colorEstadoMeta, faltaParaMeta, textoPct } from './formato';
import { colors, radius, spacing } from '../../theme';

// Días hábiles del periodo; acepta los nombres largos y cortos de los campos.
export function diasHabiles(p = {}) {
  const transcurridos = p.diasHabilesTranscurridos ?? p.diasTranscurridos ?? null;
  const restantes = p.diasHabilesRestantes ?? p.diasRestantes ?? null;
  const total = p.diasHabiles ?? p.diasHabilesTotales ??
    (transcurridos != null && restantes != null ? Number(transcurridos) + Number(restantes) : null);
  return { transcurridos, restantes, total };
}

// Encabezado de metas: cumplimiento contra la meta (100 %) con su barra, el estado (VERDE / NARANJA /
// ROJO) y los días hábiles transcurridos y restantes. Segunda cifra: en el mes en curso, el proyectado al
// cierre; en un mes cerrado (donde el proyectado sería igual al cumplimiento), cuánto faltó para la meta.
// datos: { cumplimiento, cumplimientoProyectado, estado }. periodo: periodo del servidor. extra: texto
// opcional bajo los días (p. ej. artículos con mínimo).
export default function ResumenMeta({ datos = {}, periodo, extra }) {
  const estado = ESTADOS_META[datos.estado];
  const color = colorEstadoMeta(datos.estado);
  const { transcurridos, restantes, total } = diasHabiles(periodo ?? {});
  const cumplimiento = Number(datos.cumplimiento) || 0;
  const falta = faltaParaMeta(datos.cumplimiento);
  const cerrado = periodo?.cerrado === true;

  return (
    <View style={[styles.tarjeta, { borderLeftColor: color }]}>
      <View style={styles.fila}>
        <View style={styles.item}>
          <Text style={styles.titulo}>Cumplimiento</Text>
          <Text style={[styles.valor, { color }]}>{textoPct(datos.cumplimiento) || '—'}</Text>
          <Text style={styles.sub}>de la meta</Text>
        </View>
        <View style={styles.item}>
          {cerrado ? (
            <>
              <Text style={styles.titulo}>{falta === 0 ? 'Meta' : 'Faltó'}</Text>
              <Text style={styles.valor}>{falta === 0 ? 'Cumplida' : falta != null ? textoPct(falta) : '—'}</Text>
            </>
          ) : (
            <>
              <Text style={styles.titulo}>Proyectado</Text>
              <Text style={[styles.valor, { color }]}>{textoPct(datos.cumplimientoProyectado) || '—'}</Text>
            </>
          )}
          {estado ? (
            <View style={[styles.estado, { backgroundColor: estado.fondo }]}>
              <View style={[styles.punto, { backgroundColor: color }]} />
              <Text style={[styles.estadoTexto, { color }]}>{estado.label}</Text>
            </View>
          ) : (
            <Text style={styles.sub}>{cerrado ? 'para la meta' : 'al cierre'}</Text>
          )}
        </View>
      </View>
      <View style={styles.barra}>
        <View style={[styles.barraMeta, { width: `${Math.min(100, cumplimiento)}%`, backgroundColor: color }]} />
      </View>

      {transcurridos != null || restantes != null ? (
        <View style={styles.dias}>
          <Text style={styles.diasTexto}>
            Días hábiles: <Text style={styles.fuerte}>{transcurridos ?? '—'}</Text> transcurridos ·{' '}
            <Text style={styles.fuerte}>{restantes ?? '—'}</Text> restantes
            {total != null ? ` (de ${total})` : ''}
          </Text>
          {total ? (
            <View style={styles.barra}>
              <View style={[styles.barraLlena, { flex: Math.max(0, Number(transcurridos) || 0) }]} />
              <View style={{ flex: Math.max(0, Number(total) - (Number(transcurridos) || 0)) }} />
            </View>
          ) : null}
        </View>
      ) : null}
      {extra ? <Text style={styles.diasTexto}>{extra}</Text> : null}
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
  fila: { flexDirection: 'row', gap: spacing.sm },
  item: { flex: 1, gap: 2 },
  titulo: { fontSize: 11, fontWeight: '700', color: colors.textMuted, textTransform: 'uppercase' },
  valor: { fontSize: 24, fontWeight: '800', color: colors.text },
  sub: { fontSize: 11, color: colors.textMuted },
  estado: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 5,
    borderRadius: radius.pill,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  punto: { width: 8, height: 8, borderRadius: radius.pill },
  estadoTexto: { fontSize: 11, fontWeight: '800' },
  dias: { gap: 4 },
  diasTexto: { fontSize: 12, color: colors.textMuted },
  fuerte: { fontWeight: '800', color: colors.text },
  barra: { flexDirection: 'row', height: 6, borderRadius: 3, backgroundColor: colors.surface, overflow: 'hidden' },
  barraLlena: { backgroundColor: colors.primary },
  barraMeta: { height: '100%', borderRadius: 3 },
});
