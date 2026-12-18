import { useMemo } from 'react';
import { StyleSheet, Text } from 'react-native';

import DataTable from '../ui/DataTable';
import { formatCantidad } from '../../utils/formato';
import { colors } from '../../theme';

const celda = (key, align) => (l) => (
  <Text style={[styles.texto, align && { textAlign: align }]} numberOfLines={2}>
    {l[key]}
  </Text>
);

const columnas = (tipo) => [
  { key: 'codigo', title: 'Código', width: 80, render: celda('codigo') },
  { key: 'nombre', title: tipo === 'cliente' ? 'Cliente' : 'Descripción', width: 170, grow: true, render: celda('nombre') },
  ...(tipo === 'cliente'
    ? [{ key: 'facturas', title: 'Facturas', width: 70, align: 'right', render: celda('facturas', 'right') }]
    : []),
  { key: 'unidadesTexto', title: 'Unidades', width: 80, align: 'right', render: celda('unidadesTexto', 'right') },
  { key: 'devueltasTexto', title: 'Devueltas', width: 80, align: 'right', render: celda('devueltasTexto', 'right') },
];

const COLUMNAS = { articulo: columnas('articulo'), cliente: columnas('cliente') };

// Ventas de un vendedor por artículo o por cliente (porArticulo.filas / porCliente.filas): unidades netas,
// y devueltas. (Sin montos ni % de descuento: el supervisor no los ve.)
// tipo: 'articulo' | 'cliente'.
export default function VentasDetalleTable({ tipo, filas }) {
  const data = useMemo(
    () =>
      filas.map((f, i) => ({
        ...f,
        _key: `${tipo === 'cliente' ? f.CLIENTE : f.ARTICULO}|${i}`,
        codigo: (tipo === 'cliente' ? f.CLIENTE : f.ARTICULO) ?? '—',
        nombre: (tipo === 'cliente' ? f.NOMBRE : f.DESCRIPCION) || '—',
        facturas: formatCantidad(f.FACTURAS),
        unidadesTexto: formatCantidad(f.unidades),
        devueltasTexto: Number(f.unidadesDevueltas) ? formatCantidad(f.unidadesDevueltas) : '—',
      })),
    [filas, tipo]
  );
  return (
    <DataTable
      columns={COLUMNAS[tipo]}
      data={data}
      keyExtractor={(f) => f._key}
      emptyText={tipo === 'cliente' ? 'Sin ventas a clientes en el periodo' : 'Sin artículos vendidos en el periodo'}
    />
  );
}

const styles = StyleSheet.create({
  texto: { fontSize: 13, color: colors.text },
});
