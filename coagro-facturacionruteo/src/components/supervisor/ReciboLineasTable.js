import { useMemo } from 'react';

import DataTable from '../ui/DataTable';
import { formatMonto } from '../../utils/formato';

// Líneas del recibo de cobro (detalle de aprobaciones del supervisor): documento cobrado, cliente y lo
// aplicado por forma de pago.
const COLUMNS = [
  { key: 'NUM_DOC', title: 'Documento', width: 110 },
  { key: 'cliente', title: 'Cliente', width: 180, grow: true, numberOfLines: 2 },
  { key: 'efectivo', title: 'Efectivo', width: 90, align: 'right' },
  { key: 'cheque', title: 'Cheque', width: 90, align: 'right' },
  { key: 'deposito', title: 'Depósito', width: 90, align: 'right' },
  { key: 'transferencia', title: 'Transf.', width: 90, align: 'right' },
  { key: 'ref', title: 'Referencia', width: 120 },
];

const monto = (n) => (Number(n) ? formatMonto(n) : '—');

export default function ReciboLineasTable({ lineas }) {
  const filas = useMemo(
    () =>
      lineas.map((l, i) => ({
        ...l,
        _key: `${l.NUM_DOC ?? ''}|${l.COD_CLT ?? ''}|${i}`,
        cliente: [l.COD_CLT, l.NOM_CLT].filter(Boolean).join(' · ') || '—',
        efectivo: monto(l.MON_EFE),
        cheque: monto(l.MON_CHE),
        deposito: monto(l.MON_DEP),
        transferencia: monto(l.MON_TRA),
        ref: l.REF || '—',
      })),
    [lineas]
  );
  return (
    <DataTable columns={COLUMNS} data={filas} keyExtractor={(l) => l._key} emptyText="El recibo no tiene líneas" />
  );
}
