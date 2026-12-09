import { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';

import { claveFecha, sumarDias, textoFecha } from './formato';
import { colors, radius, spacing } from '../../theme';

const DIAS_SEMANA = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];
const MESES = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
];

// Celdas del mes (semana de lunes a domingo); null = hueco antes del día 1 o después del último.
function celdasMes(anio, mes) {
  const primerDia = (new Date(anio, mes, 1).getDay() + 6) % 7;
  const totalDias = new Date(anio, mes + 1, 0).getDate();
  const celdas = Array(primerDia).fill(null);
  for (let d = 1; d <= totalDias; d += 1) celdas.push(d);
  while (celdas.length % 7) celdas.push(null);
  return celdas;
}

// Selector de fecha del tablero ('YYYY-MM-DD'): flechas día anterior / siguiente, la fecha (al tocarla
// abre un calendario del mes) y "Hoy". No deja pasar de `max` (hoy).
// Es propio (no @react-native-community/datetimepicker) porque ese es nativo y los APK instalados no
// lo traen.
export default function FechaSelector({ value, max, esHoy, onChange, onHoy }) {
  const [abierto, setAbierto] = useState(false);
  const puedeAvanzar = value < max;

  return (
    <View style={styles.root}>
      <Pressable onPress={() => onChange(sumarDias(value, -1))} hitSlop={8} style={styles.flecha}>
        <Feather name="chevron-left" size={22} color={colors.text} />
      </Pressable>
      <Pressable
        onPress={() => setAbierto(true)}
        style={({ pressed }) => [styles.fecha, pressed && styles.pressed]}
      >
        <Feather name="calendar" size={16} color={colors.primary} />
        <Text style={styles.fechaTexto} numberOfLines={1}>{textoFecha(value)}</Text>
      </Pressable>
      <Pressable
        onPress={() => onChange(sumarDias(value, 1))}
        disabled={!puedeAvanzar}
        hitSlop={8}
        style={styles.flecha}
      >
        <Feather name="chevron-right" size={22} color={puedeAvanzar ? colors.text : colors.border} />
      </Pressable>
      <Pressable
        onPress={onHoy}
        disabled={esHoy}
        style={({ pressed }) => [styles.hoy, esHoy && styles.hoyActivo, pressed && styles.pressed]}
      >
        <Text style={[styles.hoyTexto, esHoy && styles.hoyTextoActivo]}>Hoy</Text>
      </Pressable>

      <CalendarioModal
        visible={abierto}
        value={value}
        max={max}
        onClose={() => setAbierto(false)}
        onSelect={(clave) => {
          setAbierto(false);
          onChange(clave);
        }}
      />
    </View>
  );
}

// max / min ('YYYY-MM-DD', opcionales): no se pueden elegir días fuera de ese rango.
export function CalendarioModal({ visible, value, max, min, onClose, onSelect }) {
  const [anio, mes] = value.split('-').map(Number);
  const [vista, setVista] = useState({ anio, mes: mes - 1 });

  // Cada vez que se abre, muestra el mes de la fecha elegida.
  useEffect(() => {
    if (visible) setVista({ anio, mes: mes - 1 });
  }, [visible, anio, mes]);

  const moverMes = (delta) => {
    const d = new Date(vista.anio, vista.mes + delta, 1);
    setVista({ anio: d.getFullYear(), mes: d.getMonth() });
  };
  const puedeSiguiente = !max || claveFecha(new Date(vista.anio, vista.mes + 1, 1)) <= max;
  const puedeAnterior = !min || claveFecha(new Date(vista.anio, vista.mes, 0)) >= min;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.sheet} onPress={() => {}}>
          <View style={styles.mesFila}>
            <Pressable onPress={() => moverMes(-1)} disabled={!puedeAnterior} hitSlop={10}>
              <Feather name="chevron-left" size={22} color={puedeAnterior ? colors.text : colors.border} />
            </Pressable>
            <Text style={styles.mesTitulo}>{MESES[vista.mes]} {vista.anio}</Text>
            <Pressable onPress={() => moverMes(1)} disabled={!puedeSiguiente} hitSlop={10}>
              <Feather name="chevron-right" size={22} color={puedeSiguiente ? colors.text : colors.border} />
            </Pressable>
          </View>
          <View style={styles.semana}>
            {DIAS_SEMANA.map((d, i) => (
              <Text key={i} style={styles.diaSemana}>{d}</Text>
            ))}
          </View>
          <View style={styles.grid}>
            {celdasMes(vista.anio, vista.mes).map((dia, i) => {
              if (!dia) return <View key={i} style={styles.celda} />;
              const clave = claveFecha(new Date(vista.anio, vista.mes, dia));
              const futuro = Boolean((max && clave > max) || (min && clave < min));
              const elegido = clave === value;
              return (
                <Pressable
                  key={i}
                  disabled={futuro}
                  onPress={() => onSelect(clave)}
                  style={styles.celda}
                >
                  <View style={[styles.dia, elegido && styles.diaElegido, clave === max && !elegido && styles.diaHoy]}>
                    <Text style={[styles.diaTexto, futuro && styles.diaFuturo, elegido && styles.diaTextoElegido]}>
                      {dia}
                    </Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  flecha: { padding: spacing.xs },
  fecha: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    height: 42,
    borderRadius: radius.sm + 2,
    backgroundColor: colors.background,
    paddingHorizontal: spacing.sm,
  },
  fechaTexto: { fontSize: 14, fontWeight: '700', color: colors.text, textTransform: 'capitalize' },
  hoy: {
    height: 42,
    paddingHorizontal: spacing.md,
    borderRadius: radius.sm + 2,
    borderWidth: 1,
    borderColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hoyActivo: { backgroundColor: colors.primary },
  hoyTexto: { fontSize: 13, fontWeight: '700', color: colors.primary },
  hoyTextoActivo: { color: colors.onPrimary },
  pressed: { opacity: 0.7 },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  sheet: {
    backgroundColor: colors.background,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: spacing.sm,
  },
  mesFila: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  mesTitulo: { fontSize: 16, fontWeight: '700', color: colors.text },
  semana: { flexDirection: 'row' },
  diaSemana: { flex: 1, textAlign: 'center', fontSize: 12, fontWeight: '700', color: colors.textMuted },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  celda: { width: `${100 / 7}%`, aspectRatio: 1, alignItems: 'center', justifyContent: 'center' },
  dia: { width: 36, height: 36, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  diaElegido: { backgroundColor: colors.primary },
  diaHoy: { borderWidth: 1, borderColor: colors.primary },
  diaTexto: { fontSize: 14, color: colors.text },
  diaTextoElegido: { color: colors.onPrimary, fontWeight: '700' },
  diaFuturo: { color: colors.border },
});
