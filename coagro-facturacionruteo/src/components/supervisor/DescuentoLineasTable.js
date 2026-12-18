import { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import DataTable from '../ui/DataTable';
import { formatCantidad, formatMonto } from '../../utils/formato';
import { colors, radius } from '../../theme';

const AMBAR = '#B85F00';
const FONDO_AMBAR = '#FEEBD3';

// SOBRE_TOPE puede venir como true, 1 o 'S'.
export const lineaSobreTope = (l) => l?.SOBRE_TOPE === true || l?.SOBRE_TOPE === 1 || String(l?.SOBRE_TOPE ?? '').toUpperCase() === 'S';

const pct = (v) => (v == null || v === '' ? '—' : `${formatCantidad(Math.round(Number(v) * 100) / 100)} %`);

// Líneas del pedido / cotización con descuento sobre el tope (detalle de aprobaciones del supervisor).
// Las que pasan del tope (SOBRE_TOPE) van resaltadas en ámbar, con el % pedido, el tope y el exceso.
const COLUMNS = [
  { key: 'COD_ART', title: 'Código', width: 80 },
  {
    key: 'descripcion',
    title: 'Descripción',
    width: 180,
    grow: true,
    render: (l) => (
      <View style={styles.descripcion}>
        <Text style={styles.texto} numberOfLines={2}>{l.descripcion}</Text>
        {l.sobreTope ? (
          <View style={styles.etiqueta}>
            <Text style={styles.etiquetaTexto}>Sobre el tope</Text>
          </View>
        ) : null}
      </View>
    ),
  },
  { key: 'cantidad', title: 'Cantidad', width: 80, align: 'right' },
  { key: 'total', title: 'Total', width: 95, align: 'right' },
  {
    key: 'porcPedido',
    title: '% pedido',
    width: 80,
    align: 'right',
    render: (l) => <Text style={[styles.numero, l.sobreTope && styles.resaltado]}>{l.porcPedido}</Text>,
  },
  { key: 'tope', title: 'Tope', width: 75, align: 'right' },
  {
    key: 'exceso',
    title: 'Exceso',
    width: 90,
    align: 'right',
    render: (l) => <Text style={[styles.numero, l.sobreTope && styles.resaltado]}>{l.exceso}</Text>,
  },
];

export default function DescuentoLineasTable({ lineas }) {
  const filas = useMemo(
    () =>
      lineas.map((l, i) => {
        const sobreTope = lineaSobreTope(l);
        return {
          ...l,
          _key: `${l.NUM_LN ?? ''}|${l.COD_ART ?? ''}|${i}`,
          sobreTope,
          descripcion: l.DES_ART || '—',
          cantidad: l.CNT_MAX != null ? formatCantidad(l.CNT_MAX) : '—',
          total: l.MON_TOT != null ? formatMonto(l.MON_TOT) : '—',
          porcPedido: pct(l.POR_DSC_AP),
          tope: pct(l.TOPE),
          exceso: sobreTope && l.EXCESO_MONTO != null ? formatMonto(l.EXCESO_MONTO) : '—',
        };
      }),
    [lineas]
  );
  return (
    <DataTable
      columns={COLUMNS}
      data={filas}
      keyExtractor={(l) => l._key}
      rowStyle={(l) => (l.sobreTope ? styles.filaSobreTope : null)}
      emptyText="El documento no tiene líneas"
    />
  );
}

const styles = StyleSheet.create({
  descripcion: { gap: 2, alignItems: 'flex-start' },
  texto: { fontSize: 13, color: colors.text },
  numero: { fontSize: 13, color: colors.text, textAlign: 'right' },
  resaltado: { fontWeight: '800', color: AMBAR },
  filaSobreTope: { backgroundColor: FONDO_AMBAR },
  etiqueta: { backgroundColor: FONDO_AMBAR, borderRadius: radius.pill, paddingHorizontal: 6, paddingVertical: 1 },
  etiquetaTexto: { fontSize: 10, fontWeight: '700', color: AMBAR },
});
