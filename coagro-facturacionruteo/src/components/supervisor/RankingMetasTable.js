import { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import DataTable from '../ui/DataTable';
import { colorEstadoMeta, textoPct } from './formato';
import { colors, radius } from '../../theme';

const COLUMNAS = [
  {
    key: 'posicion',
    title: '#',
    width: 44,
    render: (f) => (
      <View style={styles.posicion}>
        <View style={[styles.punto, { backgroundColor: colorEstadoMeta(f.estado) }]} />
        <Text style={styles.textoFuerte}>{f.posicion ?? '—'}</Text>
      </View>
    ),
  },
  {
    key: 'NOMBRE',
    title: 'Vendedor',
    width: 150,
    grow: true,
    render: (f) => (
      <Text style={styles.texto} numberOfLines={2}>
        {f.NOMBRE || `Vendedor ${f.VENDEDOR}`}
      </Text>
    ),
  },
  { key: 'cumplimiento', title: 'Cumpl.', width: 70, align: 'right', render: (f) => <Text style={[styles.texto, styles.der]}>{textoPct(f.cumplimiento)}</Text> },
  {
    key: 'cumplimientoProyectado',
    title: 'Proyectado',
    width: 85,
    align: 'right',
    render: (f) => (
      <Text style={[styles.textoFuerte, styles.der, { color: colorEstadoMeta(f.estado) }]}>
        {textoPct(f.cumplimientoProyectado)}
      </Text>
    ),
  },
  {
    key: 'articulos',
    title: 'Art. mín.',
    width: 70,
    align: 'right',
    render: (f) => (
      <Text style={[styles.texto, styles.der]}>
        {f.articulosConMinimo ?? 0}/{f.articulos ?? 0}
      </Text>
    ),
  },
];

// Ranking de vendedores en metas (ranking[] de GET /fr/supervisor/metas): posición, cumplimiento a hoy,
// proyectado al cierre (en el color de su estado) y artículos que alcanzan el mínimo. Tocar una fila
// abre el detalle del vendedor (onPress).
export default function RankingMetasTable({ filas, onPress }) {
  const data = useMemo(() => (Array.isArray(filas) ? filas : []), [filas]);
  return (
    <DataTable
      columns={COLUMNAS}
      data={data}
      keyExtractor={(f) => String(f.VENDEDOR)}
      onRowPress={onPress}
      emptyText="Ningún vendedor tiene metas este mes"
    />
  );
}

const styles = StyleSheet.create({
  posicion: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  punto: { width: 10, height: 10, borderRadius: radius.pill },
  texto: { fontSize: 13, color: colors.text },
  textoFuerte: { fontSize: 13, fontWeight: '800', color: colors.text },
  der: { textAlign: 'right' },
});
