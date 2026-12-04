import { StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';

import { colors } from '../../theme';

// Ícono + texto del estado del comprobante de transferencia / depósito de un recibo.
export const ESTADOS_COMPROBANTE = {
  sin: { icono: 'paperclip', texto: 'Sin comprobante', color: colors.textMuted },
  cola: { icono: 'clock', texto: 'Comprobante en cola', color: '#B85F00' },
  subido: { icono: 'check-circle', texto: 'Comprobante subido', color: colors.success },
  rechazado: { icono: 'x-circle', texto: 'Comprobante rechazado', color: colors.error },
};

// estado: 'sin' | 'cola' | 'subido' | 'rechazado'. motivo: se muestra si es rechazado (o en cola con error).
export default function EstadoComprobante({ estado, motivo, conMotivo = false, style }) {
  const e = ESTADOS_COMPROBANTE[estado];
  if (!e) return null;
  return (
    <View style={style}>
      <View style={styles.fila}>
        <Feather name={e.icono} size={12} color={e.color} />
        <Text style={[styles.texto, { color: e.color }]}>{e.texto}</Text>
      </View>
      {conMotivo && motivo ? (
        <Text style={[styles.motivo, estado === 'rechazado' && { color: colors.error }]}>{motivo}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  fila: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  texto: { fontSize: 11, fontWeight: '600' },
  motivo: { fontSize: 11, color: colors.textMuted, marginTop: 2 },
});
