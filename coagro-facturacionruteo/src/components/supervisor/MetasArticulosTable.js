import { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';

import DataTable from '../ui/DataTable';
import { ESTADOS_META, colorEstadoMeta, textoPct } from './formato';
import { formatCantidad } from '../../utils/formato';
import { colors, radius } from '../../theme';

const numero = (key) => (f) => <Text style={[styles.texto, styles.der]}>{formatCantidad(f[key])}</Text>;

const COLUMNAS = [
  {
    key: 'DES_ART',
    title: 'Artículo',
    width: 170,
    grow: true,
    render: (f) => (
      <View style={styles.articulo}>
        <View style={[styles.punto, { backgroundColor: colorEstadoMeta(f.estado) }]} />
        <View style={styles.flex}>
          <Text style={styles.texto} numberOfLines={2}>{f.DES_ART || '—'}</Text>
          {f.ARTICULO ? <Text style={styles.sub}>{f.ARTICULO}</Text> : null}
        </View>
      </View>
    ),
  },
  { key: 'meta', title: 'Meta', width: 75, align: 'right', render: numero('meta') },
  { key: 'vendido', title: 'Vendido', width: 75, align: 'right', render: numero('vendido') },
  { key: 'proyectado', title: 'Proyectado', width: 85, align: 'right', render: numero('proyectado') },
  {
    key: 'cumplimiento',
    title: 'Cumpl.',
    width: 70,
    align: 'right',
    render: (f) => (
      <Text style={[styles.textoFuerte, styles.der, { color: colorEstadoMeta(f.estado) }]}>{textoPct(f.cumplimiento)}</Text>
    ),
  },
  {
    key: 'alcanzaMinimo',
    title: 'Mínimo',
    width: 60,
    align: 'center',
    render: (f) => (
      <View style={styles.centro}>
        <Feather
          name={f.alcanzaMinimo ? 'check-circle' : 'x-circle'}
          size={16}
          color={f.alcanzaMinimo ? ESTADOS_META.VERDE.color : ESTADOS_META.ROJO.color}
        />
      </View>
    ),
  },
  {
    key: 'brecha',
    title: 'Brecha',
    width: 75,
    align: 'right',
    render: (f) => (
      <Text style={[styles.texto, styles.der, Number(f.brecha) > 0 && styles.textoFuerte]}>
        {Number(f.brecha) > 0 ? formatCantidad(f.brecha) : '—'}
      </Text>
    ),
  },
];

// Artículos de la meta de un vendedor (articulos[] de GET /fr/supervisor/metas/:vendedor): meta,
// vendido, proyectado al cierre, cumplimiento (en el color de su estado), si alcanza el mínimo y la
// brecha que le falta.
export default function MetasArticulosTable({ filas }) {
  const data = useMemo(() => (Array.isArray(filas) ? filas : []), [filas]);
  return (
    <DataTable
      columns={COLUMNAS}
      data={data}
      keyExtractor={(f) => String(f.ARTICULO ?? f.DES_ART)}
      emptyText="El vendedor no tiene artículos con meta este mes"
    />
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  articulo: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  punto: { width: 10, height: 10, borderRadius: radius.pill },
  centro: { alignItems: 'center' },
  texto: { fontSize: 13, color: colors.text },
  textoFuerte: { fontSize: 13, fontWeight: '800', color: colors.text },
  sub: { fontSize: 11, color: colors.textMuted },
  der: { textAlign: 'right' },
});
