import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';

import { porcentajeAvance, SEMAFOROS } from './formato';
import { formatMonto } from '../../utils/formato';
import { colors, radius, spacing } from '../../theme';

// Tarjetas con los totales del tablero: visitas (con % de avance), pedidos, cotizaciones y handhelds
// por semáforo. Si el día no es hoy, el servidor manda el semáforo en null y solo se muestra el total
// de handhelds.
// onVerFuera(): abre los clientes visitados fuera de programación (al tocar la tarjeta de Visitas).
// onVerPedidos() / onVerCotizaciones(): abren los pedidos / cotizaciones del día (al tocar su tarjeta).
// onVerHandhelds(): abre las handhelds encima del tablero (al tocar la tarjeta de Handhelds).
export default function TotalesTablero({ totales: t = {}, esHoy, onVerFuera, onVerPedidos, onVerCotizaciones, onVerHandhelds }) {
  const avance = porcentajeAvance(t);
  const fuera = t.fueraProgramacion ?? 0;
  // Toda la tarjeta de Visitas abre las visitas fuera de programación (si hay).
  const abrirFuera = fuera && onVerFuera ? onVerFuera : undefined;
  const abrirPedidos = t.pedidos && onVerPedidos ? onVerPedidos : undefined;
  const abrirCotizaciones = t.cotizaciones && onVerCotizaciones ? onVerCotizaciones : undefined;
  const abrirHandhelds = t.handhelds && onVerHandhelds ? onVerHandhelds : undefined;

  return (
    <View style={styles.grid}>
      <Tarjeta icono="map-pin" titulo="Visitas" onPress={abrirFuera}>
        {/* Grande: todos los clientes visitados. Debajo, el avance contra lo programado del día. */}
        <Text style={styles.valor}>
          {t.visitados ?? 0}
          <Text style={styles.valorSec}> {t.visitados === 1 ? 'cliente' : 'clientes'}</Text>
        </Text>
        <View style={styles.barra}>
          <View style={[styles.barraAvance, { width: `${Math.min(avance, 100)}%` }]} />
        </View>
        <Text style={styles.detalle}>
          {t.visitadosProgramados ?? 0} de {t.programados ?? 0} programados ({avance}%)
        </Text>
        {fuera ? (
          // La flecha va dentro del texto para que quede pegada a él aunque el texto ocupe dos líneas.
          <Text style={styles.detalle}>
            +{fuera} fuera de programación
            {abrirFuera ? <Feather name="chevron-right" size={12} color={colors.textMuted} /> : null}
          </Text>
        ) : null}
      </Tarjeta>

      <Tarjeta icono="shopping-cart" titulo="Pedidos" onPress={abrirPedidos}>
        <Text style={styles.valor}>
          {t.pedidos ?? 0}
          {abrirPedidos ? <Feather name="chevron-right" size={16} color={colors.textMuted} /> : null}
        </Text>
        <Text style={styles.monto}>{formatMonto(t.montoPedidos ?? 0)}</Text>
        {t.clientesConPedido != null ? (
          <Text style={styles.detalle}>
            {t.clientesConPedido} {t.clientesConPedido === 1 ? 'cliente' : 'clientes'} con pedido
          </Text>
        ) : null}
      </Tarjeta>

      <Tarjeta icono="file-text" titulo="Cotizaciones" onPress={abrirCotizaciones}>
        <Text style={styles.valor}>
          {t.cotizaciones ?? 0}
          {abrirCotizaciones ? <Feather name="chevron-right" size={16} color={colors.textMuted} /> : null}
        </Text>
        <Text style={styles.monto}>{formatMonto(t.montoCotizaciones ?? 0)}</Text>
      </Tarjeta>

      <Tarjeta icono="tablet" titulo={`Handhelds (${t.handhelds ?? 0})`} onPress={abrirHandhelds}>
        {esHoy ? (
          <>
            <FilaSemaforo valor="AL_DIA" cantidad={t.alDia} />
            <FilaSemaforo valor="ATRASADA" cantidad={t.atrasadas} />
            <FilaSemaforo valor="SIN_SINCRONIZAR" cantidad={t.sinSincronizar} />
          </>
        ) : (
          <Text style={styles.detalle}>El estado de sincronización solo se muestra para hoy.</Text>
        )}
        {abrirHandhelds ? (
          <Text style={styles.detalle}>
            Ver dispositivos
            <Feather name="chevron-right" size={12} color={colors.textMuted} />
          </Text>
        ) : null}
      </Tarjeta>
    </View>
  );
}

// onPress: si viene, toda la tarjeta es tocable.
function Tarjeta({ icono, titulo, children, onPress }) {
  const Contenedor = onPress ? Pressable : View;
  return (
    <Contenedor
      onPress={onPress}
      style={onPress ? ({ pressed }) => [styles.tarjeta, pressed && styles.pressed] : styles.tarjeta}
    >
      <View style={styles.tarjetaTitulo}>
        <Feather name={icono} size={14} color={colors.primary} />
        <Text style={styles.titulo} numberOfLines={1}>{titulo}</Text>
      </View>
      {children}
    </Contenedor>
  );
}

function FilaSemaforo({ valor, cantidad }) {
  const s = SEMAFOROS[valor];
  return (
    <View style={styles.filaSemaforo}>
      <View style={[styles.punto, { backgroundColor: s.color }]} />
      <Text style={styles.semaforoTexto} numberOfLines={1}>{s.label}</Text>
      <Text style={styles.semaforoCantidad}>{cantidad ?? 0}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  tarjeta: {
    flexGrow: 1,
    flexBasis: '45%',
    backgroundColor: colors.background,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    padding: spacing.sm + 4,
    gap: 4,
  },
  tarjetaTitulo: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 2 },
  titulo: { fontSize: 12, fontWeight: '700', color: colors.textMuted, textTransform: 'uppercase' },
  valor: { fontSize: 24, fontWeight: '800', color: colors.text },
  valorSec: { fontSize: 16, fontWeight: '600', color: colors.textMuted },
  monto: { fontSize: 15, fontWeight: '700', color: colors.primaryDark },
  detalle: { fontSize: 12, color: colors.textMuted },
  pressed: { opacity: 0.6 },
  barra: { height: 6, borderRadius: radius.pill, backgroundColor: colors.surface, overflow: 'hidden' },
  barraAvance: { height: '100%', backgroundColor: colors.success },
  filaSemaforo: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  punto: { width: 10, height: 10, borderRadius: radius.pill },
  semaforoTexto: { flex: 1, fontSize: 12, color: colors.text },
  semaforoCantidad: { fontSize: 14, fontWeight: '800', color: colors.text },
});
