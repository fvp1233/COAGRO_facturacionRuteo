import { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import DataTable from '../ui/DataTable';
import { formatCantidad, formatMonto } from '../../utils/formato';
import { colors } from '../../theme';

// vendedoresSinMinimo puede llegar como número o como lista (de nombres o de { NOMBRE }).
function vendedoresTexto(v) {
  if (!Array.isArray(v)) return { cantidad: Number(v) || 0, nombres: '' };
  const nombres = v.map((x) => (typeof x === 'object' && x ? x.NOMBRE || x.VENDEDOR : x)).filter(Boolean);
  return { cantidad: v.length, nombres: nombres.join(', ') };
}

const COLUMNAS = [
  {
    key: 'DES_ART',
    title: 'Artículo',
    width: 170,
    grow: true,
    render: (f) => (
      <View>
        <Text style={styles.texto} numberOfLines={2}>{f.DES_ART || '—'}</Text>
        {f.ARTICULO ? <Text style={styles.sub}>{f.ARTICULO}</Text> : null}
      </View>
    ),
  },
  {
    key: 'brechaUnidades',
    title: 'Faltan (unid.)',
    width: 95,
    align: 'right',
    render: (f) => <Text style={[styles.textoFuerte, styles.der]}>{formatCantidad(f.brechaUnidades)}</Text>,
  },
  {
    key: 'brechaValor',
    title: 'Faltan (valor)',
    width: 100,
    align: 'right',
    render: (f) => <Text style={[styles.texto, styles.der]}>{formatMonto(f.brechaValor ?? 0)}</Text>,
  },
  {
    key: 'vendedoresSinMinimo',
    title: 'Vend. sin mínimo',
    width: 130,
    render: (f) => {
      const { cantidad, nombres } = vendedoresTexto(f.vendedoresSinMinimo);
      return (
        <View>
          <Text style={styles.textoFuerte}>{cantidad}</Text>
          {nombres ? <Text style={styles.sub} numberOfLines={2}>{nombres}</Text> : null}
        </View>
      );
    },
  },
];

// "Qué empujar" (articulosBrecha[] de GET /fr/supervisor/metas): artículos con más brecha para llegar
// a la meta, cuánto falta en unidades y en valor, y cuántos vendedores no alcanzan su mínimo.
export default function BrechaArticulosTable({ filas }) {
  const data = useMemo(() => (Array.isArray(filas) ? filas : []), [filas]);
  return (
    <DataTable
      columns={COLUMNAS}
      data={data}
      keyExtractor={(f) => String(f.ARTICULO ?? f.DES_ART)}
      emptyText="Sin artículos con brecha"
    />
  );
}

const styles = StyleSheet.create({
  texto: { fontSize: 13, color: colors.text },
  textoFuerte: { fontSize: 13, fontWeight: '800', color: colors.text },
  sub: { fontSize: 11, color: colors.textMuted },
  der: { textAlign: 'right' },
});
