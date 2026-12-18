import { useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import SelectField from '../ui/SelectField';
import { DIAS_CORTOS, LISTA_DIAS, etiquetaRutaPlan, nombreDia } from './planificacion';
import { colors, radius, spacing } from '../../theme';

// Ventana para elegir ruta, día (1..7) y posición opcional. La usan "Mover" (detalle de la ruta) y
// "Asignar" (clientes sin ruta).
// - rutas: rutas de la planificación ({ RUTA, DESCRIPCION, ... }); inicial: { ruta, dia }.
// - onConfirmar({ ruta, dia, posicion }): posicion es un número >= 1 o null.
// - guardando / error: estado del guardado (lo maneja quien abre la ventana).
export default function RutaDiaModal({
  visible,
  titulo,
  subtitulo,
  rutas = [],
  inicial,
  textoBoton = 'Guardar',
  aviso,
  guardando = false,
  error = '',
  onConfirmar,
  onClose,
}) {
  const [ruta, setRuta] = useState(null);
  const [dia, setDia] = useState(null);
  const [posicion, setPosicion] = useState('');
  const [errorLocal, setErrorLocal] = useState('');

  useEffect(() => {
    if (!visible) return;
    setRuta(inicial?.ruta ?? rutas[0]?.RUTA ?? null);
    setDia(inicial?.dia ?? null);
    setPosicion('');
    setErrorLocal('');
    // solo al abrir
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const rutaSel = rutas.find((r) => String(r.RUTA) === String(ruta));

  const confirmar = () => {
    if (!ruta) return setErrorLocal('Elige la ruta.');
    if (!dia) return setErrorLocal('Elige el día.');
    const p = posicion.trim();
    if (p && (!/^\d+$/.test(p) || Number(p) < 1)) return setErrorLocal('La posición debe ser un número desde 1.');
    setErrorLocal('');
    return onConfirmar({ ruta, dia, posicion: p ? Number(p) : null });
  };

  const cerrar = () => {
    if (!guardando) onClose();
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={cerrar}>
      <Pressable style={styles.fondo} onPress={cerrar}>
        <Pressable style={styles.caja} onPress={() => {}}>
          <ScrollView contentContainerStyle={styles.contenido} keyboardShouldPersistTaps="handled">
            <Text style={styles.titulo}>{titulo}</Text>
            {subtitulo ? <Text style={styles.subtitulo}>{subtitulo}</Text> : null}

            <SelectField
              label="Ruta"
              value={rutaSel ? etiquetaRutaPlan(rutaSel) : 'Elegir ruta'}
              options={rutas.map(etiquetaRutaPlan)}
              onChange={(op) => setRuta(rutas.find((r) => etiquetaRutaPlan(r) === op)?.RUTA ?? null)}
            />

            <Text style={styles.label}>Día{dia ? `: ${nombreDia(dia)}` : ''}</Text>
            <View style={styles.dias}>
              {LISTA_DIAS.map((d) => {
                const n = rutaSel?.clientesPorDia?.[d] ?? rutaSel?.clientesPorDia?.[String(d)];
                const activo = Number(dia) === d;
                return (
                  <Pressable
                    key={d}
                    onPress={() => setDia(d)}
                    style={({ pressed }) => [styles.dia, activo && styles.diaActivo, pressed && styles.pressed]}
                  >
                    <Text style={[styles.diaTexto, activo && styles.diaTextoActivo]}>{DIAS_CORTOS[d]}</Text>
                    {n != null ? <Text style={[styles.diaConteo, activo && styles.diaTextoActivo]}>{n}</Text> : null}
                  </Pressable>
                );
              })}
            </View>

            <Text style={styles.label}>Posición en el día (opcional)</Text>
            <TextInput
              value={posicion}
              onChangeText={setPosicion}
              keyboardType="number-pad"
              placeholder="Al final"
              placeholderTextColor={colors.textDisabled}
              style={styles.input}
              maxLength={4}
            />

            {aviso ? <Text style={styles.aviso}>{aviso}</Text> : null}
            {errorLocal || error ? <Text style={styles.error}>{errorLocal || error}</Text> : null}

            <View style={styles.botones}>
              <Pressable onPress={cerrar} disabled={guardando} style={({ pressed }) => [styles.boton, pressed && styles.pressed]}>
                <Text style={styles.botonTexto}>Cancelar</Text>
              </Pressable>
              <Pressable
                onPress={confirmar}
                disabled={guardando}
                style={({ pressed }) => [styles.boton, styles.botonPrimario, pressed && styles.pressed]}
              >
                {guardando ? (
                  <ActivityIndicator color={colors.onPrimary} />
                ) : (
                  <Text style={[styles.botonTexto, styles.botonTextoPrimario]}>{textoBoton}</Text>
                )}
              </Pressable>
            </View>
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  fondo: { flex: 1, backgroundColor: 'rgba(15, 23, 42, 0.45)', justifyContent: 'center', padding: spacing.lg },
  caja: { backgroundColor: colors.background, borderRadius: radius.md, maxHeight: '85%' },
  contenido: { padding: spacing.md, gap: spacing.sm },
  titulo: { fontSize: 16, fontWeight: '800', color: colors.text },
  subtitulo: { fontSize: 13, color: colors.textMuted },
  label: { fontSize: 12, fontWeight: '700', color: colors.textMuted, marginTop: spacing.xs },
  dias: { flexDirection: 'row', gap: 4 },
  dia: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: spacing.sm,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
  },
  diaActivo: { backgroundColor: colors.primary, borderColor: colors.primary },
  diaTexto: { fontSize: 12, fontWeight: '700', color: colors.text },
  diaConteo: { fontSize: 10, color: colors.textMuted },
  diaTextoActivo: { color: colors.onPrimary },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: spacing.sm,
    fontSize: 15,
    color: colors.text,
  },
  aviso: { fontSize: 12, color: colors.textMuted, fontStyle: 'italic' },
  error: { fontSize: 13, color: colors.error },
  botones: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm },
  boton: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 44,
    borderRadius: radius.sm + 2,
    borderWidth: 1,
    borderColor: colors.border,
  },
  botonPrimario: { backgroundColor: colors.primary, borderColor: colors.primary },
  botonTexto: { fontSize: 14, fontWeight: '700', color: colors.text },
  botonTextoPrimario: { color: colors.onPrimary },
  pressed: { opacity: 0.75 },
});
