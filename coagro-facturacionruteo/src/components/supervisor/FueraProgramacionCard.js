import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';

import { DIAS } from './planificacion';
import { horaDe } from './formato';
import { colors, radius, spacing } from '../../theme';

// Días en que el cliente sí está programado en su ruta ('Lunes y jueves'); vacío = no está en la ruta.
export function textoDias(dias) {
  const nombres = (dias ?? []).map((d) => DIAS[d] ?? String(d));
  if (nombres.length <= 1) return nombres[0] ?? '';
  const minus = nombres.map((n, i) => (i === 0 ? n : n.toLowerCase()));
  return `${minus.slice(0, -1).join(', ')} y ${minus[minus.length - 1]}`;
}

// "semana 1 y 3" de [1, 3].
const textoSemanas = (s) => {
  const l = (s ?? []).map(String);
  return l.length > 1 ? `semanas ${l.slice(0, -1).join(', ')} y ${l[l.length - 1]}` : l.length ? `semana ${l[0]}` : '';
};

// Un cliente visitado fuera de programación (GET /fr/supervisor/fueraProgramacion): nombre, hora de la
// visita, el día que le tocaba (o que su ruta no toca esta semana: FUERA_SEMANA) y el vendedor / ruta.
// Al tocarla se llama onPress (abre la ruta).
export default function FueraProgramacionCard({ cliente: c, onPress }) {
  const enRuta = Boolean(c.DIAS?.length);
  const otraSemana = Boolean(c.FUERA_SEMANA);
  const aviso = !enRuta || otraSemana;
  const texto = otraSemana
    ? `La ruta ${c.RUTA} no toca esta semana${c.SEMANAS_RUTA?.length ? ` (toca la ${textoSemanas(c.SEMANAS_RUTA)})` : ''}`
    : enRuta
      ? `Le tocaba: ${textoDias(c.DIAS)}`
      : 'No está en la ruta';
  const hora = horaDe(c.PRIMERA_VISITA);

  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.card, pressed && styles.pressed]}>
      <View style={styles.fila}>
        <View style={styles.cuerpo}>
          <Text style={styles.nombre} numberOfLines={2}>{c.NOMBRE || c.CLIENTE}</Text>
          <Text style={styles.codigo}>{c.CLIENTE}</Text>
        </View>
        <View style={styles.hora}>
          <Feather name="clock" size={12} color={colors.textMuted} />
          <Text style={styles.horaTexto}>{hora || '--:--'}</Text>
        </View>
      </View>

      <View style={[styles.etiqueta, aviso && styles.etiquetaSinRuta]}>
        <Feather name="calendar" size={12} color={aviso ? colors.warning : colors.primaryDark} />
        <Text style={[styles.etiquetaTexto, aviso && styles.etiquetaSinRutaTexto]}>{texto}</Text>
      </View>

      <View style={styles.fila}>
        <Text style={styles.detalle} numberOfLines={1}>
          {c.NOMBRE_VENDEDOR || c.VENDEDOR || '—'} · Ruta {c.RUTA}
          {c.VISITAS > 1 ? ` · ${c.VISITAS} visitas` : ''}
        </Text>
        <Feather name="chevron-right" size={16} color={colors.textMuted} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.background,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    padding: spacing.sm + 4,
    gap: 6,
  },
  pressed: { opacity: 0.6 },
  fila: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  cuerpo: { flex: 1 },
  nombre: { fontSize: 14, fontWeight: '700', color: colors.text },
  codigo: { fontSize: 11, color: colors.textMuted },
  hora: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  horaTexto: { fontSize: 13, fontWeight: '600', color: colors.text },
  etiqueta: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    backgroundColor: colors.surface,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
  },
  etiquetaTexto: { fontSize: 12, fontWeight: '700', color: colors.primaryDark },
  etiquetaSinRuta: { backgroundColor: '#FFF1D6' },
  etiquetaSinRutaTexto: { color: colors.warning },
  detalle: { flex: 1, fontSize: 12, color: colors.textMuted },
});
