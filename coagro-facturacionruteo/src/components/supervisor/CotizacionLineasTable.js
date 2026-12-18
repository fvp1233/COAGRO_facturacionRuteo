import { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import DataTable from '../ui/DataTable';
import { formatCantidad, formatMonto } from '../../utils/formato';
import { colors, radius } from '../../theme';

// Líneas de una cotización o pedido (detalle de aprobaciones y pedidos del día del supervisor, solo consulta). Las bonificadas
// (BONIFICADA true) llevan la etiqueta "Bonificada".
const COLUMNS = [
  { key: 'COD_ART', title: 'Código', width: 80 },
  {
    key: 'descripcion',
    title: 'Descripción',
    width: 190,
    grow: true,
    render: (l) => (
      <View style={styles.descripcion}>
        <Text style={styles.texto} numberOfLines={2}>{l.descripcion}</Text>
        {l.BONIFICADA ? (
          <View style={styles.etiqueta}>
            <Text style={styles.etiquetaTexto}>Bonificada</Text>
          </View>
        ) : null}
      </View>
    ),
  },
  { key: 'cantidad', title: 'Cantidad', width: 80, align: 'right' },
  { key: 'precio', title: 'Precio', width: 90, align: 'right' },
  { key: 'descuento', title: 'Descuento', width: 90, align: 'right' },
  { key: 'total', title: 'Total', width: 100, align: 'right' },
];

export default function CotizacionLineasTable({ lineas, emptyText = 'La cotización no tiene líneas' }) {
  const filas = useMemo(
    () =>
      lineas.map((l, i) => ({
        ...l,
        _key: `${l.COD_ART ?? ''}|${i}`,
        descripcion: l.DES_ART || '—',
        cantidad: formatCantidad(l.CNT_MAX),
        precio: formatMonto(l.MON_PRC_MX ?? 0),
        descuento: Number(l.MON_DSC) ? formatMonto(l.MON_DSC) : '—',
        total: formatMonto(l.MON_TOT ?? 0),
      })),
    [lineas]
  );
  return (
    <DataTable columns={COLUMNS} data={filas} keyExtractor={(l) => l._key} emptyText={emptyText} />
  );
}

const styles = StyleSheet.create({
  descripcion: { gap: 2, alignItems: 'flex-start' },
  texto: { fontSize: 13, color: colors.text },
  etiqueta: { backgroundColor: '#E3F2EC', borderRadius: radius.pill, paddingHorizontal: 6, paddingVertical: 1 },
  etiquetaTexto: { fontSize: 10, fontWeight: '700', color: colors.success },
});
