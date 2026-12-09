import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';

import { colors, radius, spacing } from '../../theme';

// Aviso breve que se quita solo (p. ej. "Aprobado"). Uso:
//   const [toast, mostrarToast] = useToast();  ...  mostrarToast('Aprobado');  ...  <Toast mensaje={toast} />
export function useToast(duracion = 2000) {
  const [mensaje, setMensaje] = useState('');
  const timer = useRef(null);

  useEffect(() => () => clearTimeout(timer.current), []);

  const mostrar = useCallback(
    (texto) => {
      clearTimeout(timer.current);
      setMensaje(texto);
      timer.current = setTimeout(() => setMensaje(''), duracion);
    },
    [duracion]
  );

  return [mensaje, mostrar];
}

export default function Toast({ mensaje, icono = 'check-circle' }) {
  if (!mensaje) return null;
  return (
    <View pointerEvents="none" style={styles.root}>
      <View style={styles.caja}>
        <Feather name={icono} size={18} color={colors.onPrimary} />
        <Text style={styles.texto}>{mensaje}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { position: 'absolute', left: 0, right: 0, bottom: spacing.xl, alignItems: 'center' },
  caja: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: 'rgba(19, 16, 16, 0.88)',
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md + 4,
    paddingVertical: spacing.sm + 2,
  },
  texto: { fontSize: 14, fontWeight: '700', color: colors.onPrimary },
});
