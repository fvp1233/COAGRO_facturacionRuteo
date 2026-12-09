import { StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';

import { AVISO_TIEMPO_REAL, fechaHoraDe, horaDe } from './formato';
import { colors, spacing } from '../../theme';

// Aviso fijo del tablero y del detalle de ruta: los datos no son en tiempo real. Con sinConexion se
// marca que es la copia guardada, con la hora en que la generó el servidor.
export default function AvisoTiempoReal({ aviso, generado, sinConexion = false }) {
  return (
    <View style={[styles.root, sinConexion && styles.rootSinConexion]}>
      <Feather
        name={sinConexion ? 'wifi-off' : 'info'}
        size={14}
        color={sinConexion ? colors.error : colors.textMuted}
        style={styles.icono}
      />
      <View style={styles.textos}>
        {sinConexion ? (
          <Text style={styles.sinConexion}>
            Sin conexión, datos de las {horaDe(generado) || '--:--'}
          </Text>
        ) : null}
        <Text style={styles.aviso}>{aviso || AVISO_TIEMPO_REAL}</Text>
        {generado ? <Text style={styles.generado}>Actualizado: {fechaHoraDe(generado)}</Text> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flexDirection: 'row',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    backgroundColor: '#FFF6DB',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  rootSinConexion: { backgroundColor: colors.errorSoft },
  icono: { marginTop: 2 },
  textos: { flex: 1, gap: 1 },
  sinConexion: { fontSize: 12, fontWeight: '700', color: colors.error },
  aviso: { fontSize: 12, color: colors.textMuted },
  generado: { fontSize: 11, fontWeight: '600', color: colors.textMuted },
});
