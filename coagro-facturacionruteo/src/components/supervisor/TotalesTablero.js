import { StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';

import { porcentajeAvance, SEMAFOROS, textoPct } from './formato';
import { formatMonto } from '../../utils/formato';
import { colors, radius, spacing } from '../../theme';

// Tarjetas con los totales del tablero: visitas (con % de avance), pedidos, cotizaciones y handhelds
// por semáforo. Si el día no es hoy, el servidor manda el semáforo en null y solo se muestra el total
// de handhelds.
export default function TotalesTablero({ totales: t = {}, esHoy }) {
  const avance = porcentajeAvance(t);
  const fuera = t.fueraProgramacion ?? 0;

  return (
    <View style={styles.grid}>
      <Tarjeta icono="map-pin" titulo="Visitas">
        <Text style={styles.valor}>
          {t.visitadosProgramados ?? 0}
          <Text style={styles.valorSec}> / {t.programados ?? 0}</Text>
        </Text>
        <View style={styles.barra}>
          <View style={[styles.barraAvance, { width: `${Math.min(avance, 100)}%` }]} />
        </View>
        <Text style={styles.detalle}>{avance}% de avance</Text>
        {fuera ? <Text style={styles.detalle}>+{fuera} fuera de programación</Text> : null}
        <Text style={styles.nota}>Programados de las rutas con actividad del día</Text>
      </Tarjeta>

      <Tarjeta icono="shopping-cart" titulo="Pedidos">
        <Text style={styles.valor}>{t.pedidos ?? 0}</Text>
        <Text style={styles.monto}>{formatMonto(t.montoPedidos ?? 0)}</Text>
        {'margenEstimado' in t ? (
          <>
            <Text style={styles.detalle}>
              Margen estimado {textoPct(t.margenEstimado)}
              {t.lineasSinCosto > 0 ? ` (${t.lineasSinCosto} artículos sin costo)` : ''}
            </Text>
            <Text style={styles.nota}>Estimado con costo promedio; los pedidos aún no están facturados</Text>
          </>
        ) : null}
      </Tarjeta>

      <Tarjeta icono="file-text" titulo="Cotizaciones">
        <Text style={styles.valor}>{t.cotizaciones ?? 0}</Text>
        <Text style={styles.monto}>{formatMonto(t.montoCotizaciones ?? 0)}</Text>
      </Tarjeta>

      <Tarjeta icono="tablet" titulo={`Handhelds (${t.handhelds ?? 0})`}>
        {esHoy ? (
          <>
            <FilaSemaforo valor="AL_DIA" cantidad={t.alDia} />
            <FilaSemaforo valor="ATRASADA" cantidad={t.atrasadas} />
            <FilaSemaforo valor="SIN_SINCRONIZAR" cantidad={t.sinSincronizar} />
          </>
        ) : (
          <Text style={styles.detalle}>El estado de sincronización solo se muestra para hoy.</Text>
        )}
      </Tarjeta>
    </View>
  );
}

function Tarjeta({ icono, titulo, children }) {
  return (
    <View style={styles.tarjeta}>
      <View style={styles.tarjetaTitulo}>
        <Feather name={icono} size={14} color={colors.primary} />
        <Text style={styles.titulo} numberOfLines={1}>{titulo}</Text>
      </View>
      {children}
    </View>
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
  nota: { fontSize: 10, color: colors.textDisabled, fontStyle: 'italic', marginTop: 2 },
  barra: { height: 6, borderRadius: radius.pill, backgroundColor: colors.surface, overflow: 'hidden' },
  barraAvance: { height: '100%', backgroundColor: colors.success },
  filaSemaforo: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  punto: { width: 10, height: 10, borderRadius: radius.pill },
  semaforoTexto: { flex: 1, fontSize: 12, color: colors.text },
  semaforoCantidad: { fontSize: 14, fontWeight: '800', color: colors.text },
});
