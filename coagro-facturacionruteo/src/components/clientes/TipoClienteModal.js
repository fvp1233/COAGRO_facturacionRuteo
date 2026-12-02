import { useState } from 'react';
import { FlatList, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import PrimaryButton from '../ui/PrimaryButton';
import { colors, radius, spacing } from '../../theme';

// Al validar un cliente sin tipo de cliente (CLIENTE_CIA.TIPO_CLI): obliga a elegir uno del catálogo
// alFAC_TIPO_CLI antes de abrir su menú. No se cierra tocando fuera ni con el botón atrás; Cancelar no
// valida al cliente.
//   visible, cliente ({ codigo, nombre }), tipos ([{ codigo, descripcion }]).
//   onGuardar(codigo): async, guarda el tipo (si lanza, se queda abierto para reintentar).
//   onCancelar(): cierra sin validar.
export default function TipoClienteModal({ visible, cliente, tipos = [], onGuardar, onCancelar }) {
  const [elegido, setElegido] = useState(null);
  const [guardando, setGuardando] = useState(false);

  const cerrar = () => {
    if (guardando) return;
    setElegido(null);
    onCancelar?.();
  };

  const guardar = async () => {
    if (!elegido || guardando) return;
    setGuardando(true);
    try {
      await onGuardar?.(elegido);
      setElegido(null);
    } catch {
      // onGuardar ya avisó; el selector sigue abierto para reintentar.
    } finally {
      setGuardando(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={() => {}}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <Text style={styles.title}>Tipo de cliente</Text>
          <Text style={styles.info}>
            {cliente?.nombre || cliente?.codigo} no tiene tipo de cliente. Elige uno para continuar: define las
            promociones y descuentos que le aplican.
          </Text>
          <FlatList
            data={tipos}
            keyExtractor={(t) => t.codigo}
            style={styles.lista}
            renderItem={({ item }) => {
              const sel = item.codigo === elegido;
              return (
                <Pressable
                  onPress={() => !guardando && setElegido(item.codigo)}
                  style={({ pressed }) => [styles.option, sel && styles.optionSel, pressed && styles.pressed]}
                >
                  <Text style={[styles.optionText, sel && styles.optionTextSel]}>
                    {item.codigo} - {item.descripcion}
                  </Text>
                  {sel ? <Ionicons name="checkmark" size={18} color={colors.primary} /> : null}
                </Pressable>
              );
            }}
          />
          <View style={styles.botones}>
            <Pressable onPress={cerrar} style={({ pressed }) => [styles.cancelar, pressed && styles.pressed]}>
              <Text style={styles.cancelarText}>Cancelar</Text>
            </Pressable>
            <View style={styles.guardar}>
              {/* Sin tipo elegido el botón se ve apagado y no hace nada (guardar lo ignora). */}
              <PrimaryButton
                title="Guardar y continuar"
                onPress={guardar}
                loading={guardando}
                style={!elegido && styles.apagado}
              />
            </View>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  sheet: {
    backgroundColor: colors.background,
    borderRadius: radius.md,
    paddingVertical: spacing.md,
    maxHeight: '80%',
  },
  title: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.text,
    paddingHorizontal: spacing.md,
  },
  info: {
    fontSize: 13,
    color: colors.textMuted,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.xs,
    paddingBottom: spacing.sm,
  },
  lista: {
    flexGrow: 0,
  },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 4,
  },
  optionSel: {
    backgroundColor: colors.surface,
  },
  optionText: {
    fontSize: 15,
    color: colors.text,
    flexShrink: 1,
  },
  optionTextSel: {
    fontWeight: '700',
    color: colors.primary,
  },
  pressed: {
    opacity: 0.7,
  },
  botones: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
  },
  cancelar: {
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
  },
  cancelarText: {
    fontSize: 14,
    color: colors.textMuted,
    fontWeight: '600',
  },
  guardar: {
    flex: 1,
    alignItems: 'stretch',
  },
  apagado: {
    opacity: 0.5,
  },
});
