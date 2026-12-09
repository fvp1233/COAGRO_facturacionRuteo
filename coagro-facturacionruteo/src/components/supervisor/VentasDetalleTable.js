import { useMemo } from 'react';
import { StyleSheet, Text } from 'react-native';

import DataTable from '../ui/DataTable';
import { MARGEN_BAJO, textoPct } from './formato';
import { formatCantidad, formatMonto } from '../../utils/formato';
import { colors } from '../../theme';

const bajo = (l) => l.margen != null && Number(l.margen) < MARGEN_BAJO;

// Celda de texto que se pone roja cuando la fila tiene margen bajo.
const celda = (key, align) => (l) => (
  <Text style={[styles.texto, align && { textAlign: align }, bajo(l) && styles.rojo]} numberOfLines={2}>
    {l[key]}
  </Text>
);

const columnas = (tipo) => [
  { key: 'codigo', title: 'Código', width: 80, render: celda('codigo') },
  { key: 'nombre', title: tipo === 'cliente' ? 'Cliente' : 'Descripción', width: 170, grow: true, render: celda('nombre') },
  tipo === 'cliente'
    ? { key: 'cantidad', title: 'Facturas', width: 70, align: 'right', render: celda('cantidad', 'right') }
    : { key: 'cantidad', title: 'Unidades', width: 80, align: 'right', render: celda('cantidad', 'right') },
  { key: 'venta', title: 'Venta neta', width: 100, align: 'right', render: celda('venta', 'right') },
  { key: 'gananciaTexto', title: 'Ganancia', width: 100, align: 'right', render: celda('gananciaTexto', 'right') },
  { key: 'margenTexto', title: 'Margen', width: 75, align: 'right', render: celda('margenTexto', 'right') },
  { key: 'descuentoTexto', title: '% Desc.', width: 75, align: 'right', render: celda('descuentoTexto', 'right') },
];

const COLUMNAS = { articulo: columnas('articulo'), cliente: columnas('cliente') };

// Ventas de un vendedor por artículo o por cliente (porArticulo.filas / porCliente.filas): venta neta,
// ganancia, margen y % de descuento. Las filas con margen < 20 % van resaltadas en rojo.
// tipo: 'articulo' | 'cliente'.
export default function VentasDetalleTable({ tipo, filas }) {
  const data = useMemo(
    () =>
      filas.map((f, i) => ({
        ...f,
        _key: `${tipo === 'cliente' ? f.CLIENTE : f.ARTICULO}|${i}`,
        codigo: (tipo === 'cliente' ? f.CLIENTE : f.ARTICULO) ?? '—',
        nombre: (tipo === 'cliente' ? f.NOMBRE : f.DESCRIPCION) || '—',
        cantidad: formatCantidad(tipo === 'cliente' ? f.FACTURAS : f.unidades),
        venta: formatMonto(f.ventaNeta ?? 0),
        gananciaTexto: formatMonto(f.ganancia ?? 0),
        margenTexto: textoPct(f.margen),
        descuentoTexto: textoPct(f.porcDescuento),
      })),
    [filas, tipo]
  );
  return (
    <DataTable
      columns={COLUMNAS[tipo]}
      data={data}
      keyExtractor={(f) => f._key}
      rowStyle={(f) => (bajo(f) ? styles.filaBaja : null)}
      emptyText={tipo === 'cliente' ? 'Sin ventas a clientes en el periodo' : 'Sin artículos vendidos en el periodo'}
    />
  );
}

const styles = StyleSheet.create({
  texto: { fontSize: 13, color: colors.text },
  rojo: { color: '#C62828', fontWeight: '600' },
  filaBaja: { backgroundColor: '#FDECEC' },
});
