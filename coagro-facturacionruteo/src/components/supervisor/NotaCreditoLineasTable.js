import { useMemo } from 'react';

import DataTable from '../ui/DataTable';
import { formatCantidad, formatMonto } from '../../utils/formato';

// Líneas de la nota de crédito (detalle de aprobaciones del supervisor): artículo, estado de lo
// devuelto (bueno / malo), cantidades (almacén y detalle), precio y total.
const COLUMNS = [
  { key: 'COD_ART', title: 'Código', width: 80 },
  { key: 'descripcion', title: 'Descripción', width: 180, grow: true, numberOfLines: 2 },
  { key: 'estado', title: 'Estado', width: 90 },
  { key: 'almacen', title: 'Cant. alm.', width: 80, align: 'right' },
  { key: 'detalle', title: 'Cant. det.', width: 80, align: 'right' },
  { key: 'precio', title: 'Precio', width: 90, align: 'right' },
  { key: 'total', title: 'Total', width: 100, align: 'right' },
];

const cantidad = (n) => (Number(n) ? formatCantidad(n) : '—');
const total = (l) => l.MON_TOT ?? l.MONTO ?? l.MON_SIV ?? null;

export default function NotaCreditoLineasTable({ lineas }) {
  const filas = useMemo(
    () =>
      lineas.map((l, i) => ({
        ...l,
        _key: `${l.COD_ART ?? ''}|${i}`,
        descripcion: l.DES_ART || '—',
        estado: l.IND_DEV_DESCRIPCION || l.IND_DEV || '—',
        almacen: cantidad(l.CNT_MAX),
        detalle: cantidad(l.CNT_MIN),
        precio: l.MON_PRC_MX != null ? formatMonto(l.MON_PRC_MX) : '—',
        total: total(l) != null ? formatMonto(total(l)) : '—',
      })),
    [lineas]
  );
  return (
    <DataTable columns={COLUMNS} data={filas} keyExtractor={(l) => l._key} emptyText="La nota de crédito no tiene líneas" />
  );
}
