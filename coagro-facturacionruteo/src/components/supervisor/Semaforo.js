import { StyleSheet, Text, View } from 'react-native';

import { SEMAFOROS } from './formato';
import { colors, radius } from '../../theme';

// Punto de color del semáforo (AL_DIA verde, ATRASADA amarillo, SIN_SINCRONIZAR rojo); con conTexto
// también la etiqueta. Si el valor es null (días que no son hoy) o desconocido, no dibuja nada.
export default function Semaforo({ valor, conTexto = false, size = 12 }) {
  const s = SEMAFOROS[valor];
  if (!s) return null;
  const punto = (
    <View style={[styles.punto, { width: size, height: size, backgroundColor: s.color }]} />
  );
  if (!conTexto) return punto;
  return (
    <View style={styles.fila}>
      {punto}
      <Text style={styles.texto}>{s.label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  punto: {
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.12)',
  },
  fila: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  texto: { fontSize: 12, fontWeight: '600', color: colors.textMuted },
});
