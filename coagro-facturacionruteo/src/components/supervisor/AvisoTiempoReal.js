import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';

import { AVISO_TIEMPO_REAL, fechaHoraDe, horaDe } from './formato';
import { colors, spacing } from '../../theme';

// Aviso fijo del tablero y del detalle de ruta: los datos no son en tiempo real. Con sinConexion se
// marca que es la copia guardada, con la hora en que la generó el servidor.
// Con la X se oculta en TODAS las pantallas hasta que se cierre la app (ocupa espacio). El aviso de
// "Sin conexión" se muestra siempre: ahí los datos son una copia guardada y eso sí hay que verlo.
let cerrado = false;
const suscritos = new Set();

function cerrarAviso() {
  cerrado = true;
  suscritos.forEach((fn) => fn(true));
}

export default function AvisoTiempoReal({ aviso, generado, sinConexion = false }) {
  const [oculto, setOculto] = useState(cerrado);

  useEffect(() => {
    suscritos.add(setOculto);
    return () => suscritos.delete(setOculto);
  }, []);

  if (oculto && !sinConexion) return null;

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
      {!sinConexion ? (
        <Pressable onPress={cerrarAviso} hitSlop={10} style={({ pressed }) => [styles.cerrar, pressed && styles.pressed]}>
          <Feather name="x" size={16} color={colors.textMuted} />
        </Pressable>
      ) : null}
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
  cerrar: { alignSelf: 'flex-start', paddingTop: 1 },
  pressed: { opacity: 0.5 },
  sinConexion: { fontSize: 12, fontWeight: '700', color: colors.error },
  aviso: { fontSize: 12, color: colors.textMuted },
  generado: { fontSize: 11, fontWeight: '600', color: colors.textMuted },
});
