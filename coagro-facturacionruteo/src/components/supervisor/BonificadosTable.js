import { useMemo } from 'react';

import DataTable from '../ui/DataTable';
import { formatCantidad } from '../../utils/formato';

// Productos bonificados (regalados) de un vendedor en el periodo: unidades y en cuántas facturas.
// (Sin costo: el supervisor no ve utilidades.)
const COLUMNS = [
  { key: 'ARTICULO', title: 'Código', width: 80 },
  { key: 'descripcion', title: 'Descripción', width: 180, grow: true },
  { key: 'unidadesTexto', title: 'Unidades', width: 80, align: 'right' },
  { key: 'facturasTexto', title: 'Facturas', width: 70, align: 'right' },
];

export default function BonificadosTable({ filas }) {
  const data = useMemo(
    () =>
      filas.map((f, i) => ({
        ...f,
        _key: `${f.ARTICULO ?? ''}|${i}`,
        descripcion: f.DESCRIPCION || '—',
        unidadesTexto: formatCantidad(f.unidades),
        facturasTexto: formatCantidad(f.facturas),
      })),
    [filas]
  );
  return <DataTable columns={COLUMNS} data={data} keyExtractor={(f) => f._key} emptyText="Sin bonificados" />;
}
