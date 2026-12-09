import { StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';

import { porcentajeAvance } from './formato';
import { formatMonto } from '../../utils/formato';
import { colors, spacing } from '../../theme';

// Contadores de un vendedor o una ruta en una línea compacta: visitados/programados (%), fuera de
// programación, pedidos con su monto y cotizaciones (si hay).
// c: { programados, visitadosProgramados, fueraProgramacion, pedidos, montoPedidos, cotizaciones, montoCotizaciones }
export default function ConteosRuta({ c }) {
  const fuera = c?.fueraProgramacion ?? 0;
  return (
    <View style={styles.root}>
      <Dato icono="map-pin">
        {c?.visitadosProgramados ?? 0}/{c?.programados ?? 0} visitados ({porcentajeAvance(c)}%)
        {fuera ? ` +${fuera} fuera` : ''}
      </Dato>
      <Dato icono="shopping-cart">
        {c?.pedidos ?? 0} pedidos · {formatMonto(c?.montoPedidos ?? 0)}
      </Dato>
      {c?.cotizaciones ? (
        <Dato icono="file-text">
          {c.cotizaciones} cotizaciones · {formatMonto(c.montoCotizaciones ?? 0)}
        </Dato>
      ) : null}
    </View>
  );
}

function Dato({ icono, children }) {
  return (
    <View style={styles.dato}>
      <Feather name={icono} size={12} color={colors.textMuted} />
      <Text style={styles.texto}>{children}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.md, rowGap: 2 },
  dato: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  texto: { fontSize: 12, color: colors.textMuted },
});
