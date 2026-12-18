import { Alert, StyleSheet, Text, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';

import CenteredHeader from '../../components/ui/CenteredHeader';
import OptionTile from '../../components/consulta/OptionTile';
import { PotencialBadge } from '../../components/clientes/ClientCardList';
import { MENSAJE_POTENCIAL } from '../../repositories/clientesPotenciales';
import { OPCIONES_CLIENTE } from '../../constants/opcionesCliente';
import { colors, radius, spacing } from '../../theme';

const ACCENT = colors.primary;

// Página que se abre al validar un cliente: muestra las operaciones disponibles para él.
// También sirve para submenús del cliente (p. ej. Menú Consultar) pasando title/opciones/columns.
export default function ClienteOpcionesView({
  cliente,
  ruta,
  onBack,
  onOpcion,
  title = 'Validar cliente',
  info = 'Operaciones disponibles para el cliente: pedidos, cotizaciones, cobros, notas de crédito y más. Al salir, la app te pregunta si registras la visita.',
  opciones = OPCIONES_CLIENTE,
  columns = 2,
}) {
  const insets = useSafeAreaInsets();

  const rows = [];
  for (let i = 0; i < opciones.length; i += columns) {
    const row = opciones.slice(i, i + columns);
    rows.push(row);
  }

  const handlePress = (opcion) => {
    if (onOpcion) onOpcion(opcion, cliente);
    else Alert.alert(opcion.title, 'Próximamente.');
  };

  return (
    <View style={[styles.root, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
      <StatusBar style="dark" />
      <CenteredHeader title={title} info={info} onBack={onBack} />

      <View style={styles.content}>
        <View style={styles.clientCard}>
          <View style={styles.clientIcon}>
            <MaterialCommunityIcons name="account-check" size={22} color={ACCENT} />
          </View>
          <View style={styles.clientTexts}>
            <Text style={styles.clientName} numberOfLines={1}>{cliente.nombre}</Text>
            <Text style={styles.clientMeta} numberOfLines={1}>
              {cliente.codigo}{ruta ? ` · Ruta ${ruta}` : ''}
            </Text>
          </View>
          {cliente.potencial ? <PotencialBadge /> : null}
        </View>

        {cliente.potencial ? <Text style={styles.potencial}>{MENSAJE_POTENCIAL}.</Text> : null}

        <View style={styles.grid}>
          {rows.map((row, index) => (
            <View key={index} style={styles.row}>
              {row.map((opcion) => (
                <OptionTile
                  key={opcion.id}
                  {...opcion}
                  style={styles.cell}
                  onPress={() => handlePress(opcion)}
                />
              ))}
              {Array.from({ length: columns - row.length }, (_, i) => (
                <View key={`vacio-${i}`} style={styles.cell} />
              ))}
            </View>
          ))}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.surface,
  },
  content: {
    flex: 1,
    padding: spacing.md,
    gap: spacing.md,
  },
  clientCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.background,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: spacing.md,
  },
  clientIcon: {
    width: 40,
    height: 40,
    borderRadius: radius.pill,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  clientTexts: { flex: 1 },
  clientName: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.text,
  },
  clientMeta: {
    fontSize: 12,
    color: colors.textMuted,
    marginTop: 2,
  },
  potencial: {
    fontSize: 13,
    fontWeight: '600',
    color: '#3730A3',
    backgroundColor: '#EEF2FF',
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  grid: {
    flex: 1,
    gap: spacing.sm + 2,
  },
  row: {
    flex: 1,
    flexDirection: 'row',
    gap: spacing.sm + 2,
  },
  cell: {
    flex: 1,
  },
});
