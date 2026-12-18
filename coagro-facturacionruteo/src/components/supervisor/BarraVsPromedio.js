import { StyleSheet, View } from 'react-native';

import { colorVsPromedio } from './formato';
import { colors, radius } from '../../theme';

const GUIONES = [0, 1, 2, 3];

// Barra de un valor de un vendedor (0 a `escala`), con el color según el promedio del equipo
// (formato.colorVsPromedio) y una línea punteada vertical en el promedio. Un valor negativo o sin dato
// deja la barra vacía. Se usa con la participación de cada vendedor en la venta del equipo.
export default function BarraVsPromedio({ valor, promedio, escala }) {
  const pct = (v) => `${Math.max(0, Math.min(100, (Number(v) / escala) * 100))}%`;
  return (
    <View style={styles.root}>
      <View style={styles.pista}>
        {valor != null && Number(valor) > 0 ? (
          <View style={[styles.relleno, { width: pct(valor), backgroundColor: colorVsPromedio(valor, promedio) }]} />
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
