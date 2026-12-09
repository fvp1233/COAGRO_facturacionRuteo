import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';

import { CalendarioModal } from './FechaSelector';
import { fechaDe, hoyDispositivo } from './formato';
import { colors, radius, spacing } from '../../theme';

export const PERIODOS = [
  { id: 'hoy', label: 'Hoy' },
  { id: 'semana', label: 'Semana' },
  { id: 'mes', label: 'Mes' },
  { id: 'anio', label: 'Año' },
  { id: 'rango', label: 'Rango' },
];

// Selector del periodo de ventas. Con "Rango" muestra dos fechas (desde / hasta, 'YYYY-MM-DD') que se
// eligen en el calendario; al entrar a Rango empieza del día 1 del mes a hoy. Nunca pasa de hoy ni deja
// desde > hasta.
// onChange({ periodo, desde, hasta }).
export default function PeriodoSelector({ periodo, desde, hasta, onChange }) {
  const [eligiendo, setEligiendo] = useState(null); // 'desde' | 'hasta'
  const hoy = hoyDispositivo();

  const elegirPeriodo = (id) => {
    if (id === 'rango') {
      onChange({ periodo: id, desde: desde ?? `${hoy.slice(0, 8)}01`, hasta: hasta ?? hoy });
    } else {
      onChange({ periodo: id, desde, hasta });
    }
  };

  const elegirFecha = (clave) => {
    const campo = eligiendo;
    setEligiendo(null);
    if (campo === 'desde') onChange({ periodo, desde: clave, hasta: hasta && hasta < clave ? clave : hasta });
    else onChange({ periodo, desde: desde && desde > clave ? clave : desde, hasta: clave });
  };

  return (
    <View style={styles.root}>
      <View style={styles.chips}>
        {PERIODOS.map((p) => {
          const activo = p.id === periodo;
          return (
            <Pressable
              key={p.id}
              onPress={() => elegirPeriodo(p.id)}
              style={({ pressed }) => [styles.chip, activo && styles.chipActivo, pressed && styles.pressed]}
            >
              <Text style={[styles.chipTexto, activo && styles.chipTextoActivo]}>{p.label}</Text>
            </Pressable>
          );
        })}
      </View>

      {periodo === 'rango' ? (
        <View style={styles.rango}>
          <Fecha etiqueta="Desde" valor={desde} onPress={() => setEligiendo('desde')} />
          <Fecha etiqueta="Hasta" valor={hasta} onPress={() => setEligiendo('hasta')} />
        </View>
      ) : null}

      <CalendarioModal
        visible={Boolean(eligiendo)}
        value={(eligiendo === 'desde' ? desde : hasta) ?? hoy}
        max={hoy}
        onClose={() => setEligiendo(null)}
        onSelect={elegirFecha}
      />
    </View>
  );
}

function Fecha({ etiqueta, valor, onPress }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.fecha, pressed && styles.pressed]}>
      <Feather name="calendar" size={15} color={colors.primary} />
      <View>
        <Text style={styles.fechaEtiqueta}>{etiqueta}</Text>
        <Text style={styles.fechaValor}>{fechaDe(valor) || 'Elegir'}</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { gap: spacing.sm },
  chips: {
    flexDirection: 'row',
    backgroundColor: colors.background,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    padding: 3,
    gap: 3,
  },
  chip: { flex: 1, alignItems: 'center', paddingVertical: spacing.sm, borderRadius: radius.sm + 2 },
  chipActivo: { backgroundColor: colors.primary },
  chipTexto: { fontSize: 13, fontWeight: '700', color: colors.textMuted },
  chipTextoActivo: { color: colors.onPrimary },
  rango: { flexDirection: 'row', gap: spacing.sm },
  fecha: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.background,
    borderRadius: radius.sm + 2,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: spacing.sm,
  },
  fechaEtiqueta: { fontSize: 11, color: colors.textMuted },
  fechaValor: { fontSize: 14, fontWeight: '700', color: colors.text },
  pressed: { opacity: 0.75 },
});
