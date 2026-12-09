import { StyleSheet, View } from 'react-native';

import { colorMargen } from './formato';
import { colors, radius } from '../../theme';

const GUIONES = [0, 1, 2, 3];

// Barra del margen de un vendedor (0 a `escala` %), con el color según el promedio del equipo
// (formato.colorMargen) y una línea punteada vertical en el promedio. Un margen negativo o sin dato
// deja la barra vacía.
export default function MargenBarra({ margen, promedio, escala }) {
  const pct = (v) => `${Math.max(0, Math.min(100, (Number(v) / escala) * 100))}%`;
  return (
    <View style={styles.root}>
      <View style={styles.pista}>
        {margen != null && Number(margen) > 0 ? (
          <View style={[styles.relleno, { width: pct(margen), backgroundColor: colorMargen(margen, promedio) }]} />
        ) : null}
      </View>
      {promedio != null ? (
        // Guiones sueltos: el borde "dashed" de un solo lado no se dibuja bien en Android.
        <View style={[styles.marca, { left: pct(promedio) }]}>
          {GUIONES.map((i) => (
            <View key={i} style={styles.guion} />
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { height: 18, justifyContent: 'center' },
  pista: { height: 8, borderRadius: radius.pill, backgroundColor: colors.surface, overflow: 'hidden' },
  relleno: { height: '100%', borderRadius: radius.pill },
  marca: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 2,
    marginLeft: -1,
    justifyContent: 'space-between',
  },
  guion: { height: 3, backgroundColor: colors.text },
});
