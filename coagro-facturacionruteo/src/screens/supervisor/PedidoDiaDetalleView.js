import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  BackHandler,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Feather } from '@expo/vector-icons';

import CenteredHeader from '../../components/ui/CenteredHeader';
import CotizacionLineasTable from '../../components/supervisor/CotizacionLineasTable';
import { horaDe, textoFecha } from '../../components/supervisor/formato';
import { getPedidoDia } from '../../services/supervisor';
import { abrirPedidoPdf } from '../../services/supervisorAprobaciones';
import { formatMonto } from '../../utils/formato';
import { colors, radius, spacing } from '../../theme';

// Supervisor > Tablero > Pedidos / Cotizaciones > un documento: encabezado (cliente, vendedor, ruta, hora, montos,
// observaciones), sus líneas (GET /fr/supervisor/pedidos/:cia/:pedido) y el PDF.
// pedido: el de la lista (PedidosDiaView); se muestra mientras llega el detalle.
export default function PedidoDiaDetalleView({ pedido, onBack, onAuthError }) {
  const [estado, setEstado] = useState({ datos: null, cargando: true, refrescando: false, error: '' });
  const [abriendoPdf, setAbriendoPdf] = useState(false);
  const consulta = useRef(0);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onBack();
      return true;
    });
    return () => sub.remove();
  }, [onBack]);

  const cargar = useCallback(
    async (refrescando = false) => {
      const id = ++consulta.current;
      setEstado((s) => ({ ...s, cargando: !refrescando, refrescando, error: '' }));
      try {
        const { result } = await getPedidoDia(pedido.COD_CIA, pedido.NUM_PED);
        if (id !== consulta.current) return;
        setEstado({ datos: result, cargando: false, refrescando: false, error: '' });
      } catch (e) {
        if (id !== consulta.current || onAuthError(e)) return;
        setEstado((s) => ({ ...s, cargando: false, refrescando: false, error: e?.message || 'No se pudo consultar el documento.' }));
      }
    },
    [pedido.COD_CIA, pedido.NUM_PED, onAuthError]
  );

  useEffect(() => {
    cargar();
  }, [cargar]);

  const verPdf = async () => {
    setAbriendoPdf(true);
    try {
      await abrirPedidoPdf(pedido);
    } catch (e) {
      if (onAuthError(e)) return;
      Alert.alert('No se pudo abrir el PDF', e?.message || 'Intenta de nuevo.');
    } finally {
      setAbriendoPdf(false);
    }
  };

  const { datos, cargando, refrescando, error } = estado;
  // Lo de la lista primero; encima el encabezado del detalle.
  const e = { ...pedido, ...(datos?.encabezado ?? {}) };
  const lineas = datos?.lineas ?? [];
  const inicio = horaDe(pedido.HOR_INI ?? e.HOR_INI);
  const fin = horaDe(pedido.HOR_FIN ?? e.HOR_FIN);
  const esCotizacion = pedido.TIP_DOC === 'C';
  const pendienteErp = !esCotizacion && pedido.DOC_PRO && pedido.DOC_PRO !== 'S';

  return (
    <View style={styles.root}>
      <CenteredHeader title={`${esCotizacion ? 'Cotización' : 'Pedido'} ${pedido.NUM_PED}`} subtitle={textoFecha(String(pedido.FEC_PED ?? '').slice(0, 10)).toUpperCase()} onBack={onBack} />
      <ScrollView
        contentContainerStyle={styles.contenido}
        refreshControl={
          <RefreshControl refreshing={refrescando} onRefresh={() => cargar(true)} colors={[colors.primary]} />
        }
      >
        <View style={styles.tarjeta}>
          <View style={styles.filaMonto}>
            <Text style={styles.montoEtiqueta}>Total con IVA</Text>
            <Text style={styles.monto}>{formatMonto(pedido.MON_CIV ?? e.MON_CIV ?? 0)}</Text>
          </View>
          <Dato etiqueta="Cliente" valor={[pedido.COD_CLT, pedido.NOM_CLT ?? e.CLIENTE_NOMBRE].filter(Boolean).join(' · ')} />
          <Dato etiqueta="Vendedor" valor={pedido.NOMBRE_VENDEDOR || pedido.VENDEDOR} />
          <Dato etiqueta="Ruta" valor={[pedido.RUTA, pedido.DESCRIPCION_RUTA ?? e.RUTA_DESCRIPCION].filter(Boolean).join(' · ')} />
          {inicio || fin ? <Dato etiqueta="Hora" valor={[inicio, fin].filter(Boolean).join(' – ')} /> : null}
          <Dato etiqueta="Sin IVA" valor={formatMonto(pedido.MON_SIV ?? e.MON_SIV ?? 0)} />
          {Number(pedido.MON_DSC) ? <Dato etiqueta="Descuento" valor={formatMonto(pedido.MON_DSC)} /> : null}
          {!esCotizacion ? (
            <Dato etiqueta="Estado en ERP" valor={pendienteErp ? 'Sin procesar' : 'Procesado'} resaltar={pendienteErp} />
          ) : null}
          {e.OBS_PED && String(e.OBS_PED).trim() ? <Text style={styles.notas}>{String(e.OBS_PED).trim()}</Text> : null}
        </View>

        <Pressable
          onPress={verPdf}
          disabled={abriendoPdf}
          style={({ pressed }) => [styles.boton, pressed && styles.pressed]}
        >
          {abriendoPdf ? (
            <ActivityIndicator size="small" color={colors.primary} />
          ) : (
            <Feather name="file" size={16} color={colors.primary} />
          )}
          <Text style={styles.botonTexto}>Ver PDF</Text>
        </Pressable>

        {error ? (
          <View style={styles.error}>
            <Text style={styles.errorTexto}>{error}</Text>
          </View>
        ) : null}

        <Text style={styles.seccion}>Artículos{datos ? ` (${lineas.length})` : ''}</Text>
        {cargando ? (
          <ActivityIndicator color={colors.primary} style={styles.cargando} />
        ) : datos ? (
          <CotizacionLineasTable lineas={lineas} emptyText={esCotizacion ? 'La cotización no tiene líneas' : 'El pedido no tiene líneas'} />
        ) : null}
      </ScrollView>
    </View>
  );
}

function Dato({ etiqueta, valor, resaltar }) {
  if (valor == null || valor === '') return null;
  return (
    <View style={styles.dato}>
      <Text style={styles.datoEtiqueta}>{etiqueta}</Text>
      <Text style={[styles.datoValor, resaltar && styles.datoResaltado]}>{valor}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
  contenido: { padding: spacing.md, gap: spacing.sm + 2 },
  tarjeta: {
    backgroundColor: colors.background,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    padding: spacing.sm + 4,
    gap: 4,
  },
  filaMonto: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    paddingBottom: spacing.xs,
    marginBottom: spacing.xs,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  montoEtiqueta: { fontSize: 13, color: colors.textMuted },
  monto: { fontSize: 22, fontWeight: '800', color: colors.text },
  dato: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.md },
  datoEtiqueta: { fontSize: 13, color: colors.textMuted },
  datoValor: { flexShrink: 1, fontSize: 13, fontWeight: '600', color: colors.text, textAlign: 'right' },
  datoResaltado: { color: colors.warning, fontWeight: '800' },
  notas: { fontSize: 13, color: colors.textMuted, fontStyle: 'italic', marginTop: spacing.xs },
  boton: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    height: 38,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: colors.primary,
    backgroundColor: colors.background,
  },
  botonTexto: { fontSize: 14, fontWeight: '700', color: colors.primary },
  pressed: { opacity: 0.75 },
  seccion: { fontSize: 14, fontWeight: '700', color: colors.text, marginTop: spacing.sm },
  cargando: { marginVertical: spacing.xl },
  error: { backgroundColor: colors.errorSoft, borderRadius: radius.sm, padding: spacing.sm + 2 },
  errorTexto: { fontSize: 13, color: colors.error },
});
