import { StyleSheet, Text } from 'react-native';

import { Etiqueta } from '../historial/HistorialComun';
import { ETIQUETA_DESCUENTO, MENSAJE_RECHAZADO } from '../../repositories/descuentoAprobacion';
import { colors } from '../../theme';

// Estado de la aprobación del supervisor de un pedido / cotización con descuento sobre el tope
// (repositories/descuentoAprobacion): Pendiente de aprobación (ámbar), Descuento aprobado (verde) o
// Descuento rechazado (rojo). estado null = no aplica: no se dibuja nada.
export function EtiquetaDescuento({ estado, style }) {
  const e = ETIQUETA_DESCUENTO[estado];
  return e ? <Etiqueta texto={e.texto} tono={e.tono} style={style} /> : null;
}

// Aviso de documento rechazado: hay que hacer un pedido nuevo (no se puede editar ni reenviar).
export function AvisoDescuentoRechazado({ estado, style }) {
  if (estado !== 'N') return null;
  return <Text style={[styles.rechazado, style]}>{MENSAJE_RECHAZADO}</Text>;
}

const styles = StyleSheet.create({
  rechazado: { fontSize: 11, fontWeight: '600', color: colors.error },
});
