import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';

import CenteredHeader from '../../components/ui/CenteredHeader';
import BonificadosTable from '../../components/supervisor/BonificadosTable';
import CascadaVentas from '../../components/supervisor/CascadaVentas';
import VentasDetalleTable from '../../components/supervisor/VentasDetalleTable';
import { colorMargen, fechaDe, textoParcial, textoPct } from '../../components/supervisor/formato';
import { getVentasVendedor } from '../../services/supervisor';
import { formatMonto } from '../../utils/formato';
import { colors, radius, spacing } from '../../theme';

const ORDENES = [
  { id: 'venta', label: 'Venta' },
  { id: 'ganancia', label: 'Ganancia' },
  { id: 'margen', label: 'Margen' },
  { id: 'descuento', label: 'Descuento' },
];
const PESTANAS = [
  { id: 'articulos', label: 'Artículos' },
  { id: 'clientes', label: 'Clientes' },
];

// Supervisor > Ventas > Vendedor (GET /fr/supervisor/ventas/:VENDEDOR, mismo periodo de la lista):
// la cascada de la venta a la ganancia, la comparación contra el equipo, las ventas por artículo y por
// cliente (los 50 primeros según el orden elegido) y los productos bonificados.
// vendedor: fila de la lista. periodo: { periodo, desde, hasta } de la lista.
export default function VentasVendedorView({ vendedor: base, periodo, desdeServidor, hastaServidor, onBack, onAuthError }) {
  const [orden, setOrden] = useState('venta');
  const [pestana, setPestana] = useState('articulos');
  const [estado, setEstado] = useState({ datos: null, sinConexion: false, cargando: true, refrescando: false, error: '' });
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
        const { result, sinConexion } = await getVentasVendedor(base.VENDEDOR, { ...periodo, orden, limit: 50 });
        if (id !== consulta.current) return;
        setEstado({ datos: result, sinConexion, cargando: false, refrescando: false, error: '' });
      } catch (e) {
        if (id !== consulta.current || onAuthError(e)) return;
        setEstado((s) => ({ ...s, cargando: false, refrescando: false, error: e?.message || 'No se pudo consultar el vendedor.' }));
      }
    },
    [base.VENDEDOR, periodo, orden, onAuthError]
  );

  useEffect(() => {
    cargar();
  }, [cargar]);

  const { datos, sinConexion, cargando, refrescando, error } = estado;
  const v = { ...base, ...(datos?.vendedor ?? {}) };
  const t = datos?.totales ?? base;
  const vs = datos?.vsEquipo ?? null;
  const tabla = pestana === 'articulos' ? datos?.porArticulo : datos?.porCliente;
  const filas = tabla?.filas ?? [];
  const bonificados = datos?.bonificados ?? [];
  const desde = datos?.desde ?? desdeServidor;
  const hasta = datos?.hasta ?? hastaServidor;
  const parcial = textoParcial(v.dias, desde, hasta);

  return (
    <View style={styles.root}>
      <CenteredHeader
        title={v.NOMBRE || `Vendedor ${v.VENDEDOR}`}
        subtitle={desde && hasta ? `VENTAS · ${fechaDe(desde)} AL ${fechaDe(hasta)}` : 'VENTAS'}
        onBack={onBack}
      />
      {sinConexion ? (
        <View style={styles.sinConexion}>
          <Feather name="wifi-off" size={14} color={colors.error} />
          <Text style={styles.sinConexionTexto}>Sin conexión: se muestran los últimos datos guardados.</Text>
        </View>
      ) : null}
      <ScrollView
        contentContainerStyle={styles.contenido}
        refreshControl={
          <RefreshControl refreshing={refrescando} onRefresh={() => cargar(true)} colors={[colors.primary]} />
        }
      >
        <View style={styles.tarjeta}>
          <View style={styles.resumen}>
            <Resumen titulo="Venta neta" valor={formatMonto(t.ventaNeta ?? 0)} />
            <Resumen titulo="Ganancia" valor={formatMonto(t.ganancia ?? 0)} />
            <Resumen titulo="Margen" valor={textoPct(t.margen)} />
          </View>
          <Text style={styles.sub}>
            {v.facturas ?? t.facturas ?? 0} facturas · {v.devolucionesDocs ?? 0} devoluciones · {v.clientes ?? 0} clientes
          </Text>
          {parcial ? <Text style={styles.parcial}>{parcial}</Text> : null}
        </View>

        {error ? (
          <View style={styles.error}>
            <Text style={styles.errorTexto}>{error}</Text>
          </View>
        ) : null}

        {cargando && !datos ? (
          <ActivityIndicator color={colors.primary} style={styles.cargando} />
        ) : datos ? (
          <>
            {datos.cascada?.length ? (
              <Seccion titulo="De la venta a la ganancia">
                <CascadaVentas cascada={datos.cascada} />
              </Seccion>
            ) : null}

            {vs ? (
              <Seccion titulo={`Contra el equipo${vs.vendedores ? ` (${vs.vendedores} vendedores)` : ''}`}>
                <Comparacion
                  etiqueta="Margen"
                  vendedor={textoPct(vs.margenVendedor)}
                  equipo={textoPct(vs.margenEquipo)}
                  color={colorMargen(vs.margenVendedor, vs.margenEquipo)}
                  dif={vs.difMargen != null ? `${Number(vs.difMargen) > 0 ? '+' : ''}${textoPct(vs.difMargen).replace(' %', ' pts')}` : ''}
                />
                <Comparacion
                  etiqueta="% de descuento"
                  vendedor={textoPct(vs.porcDescuentoVendedor)}
                  equipo={textoPct(vs.porcDescuentoEquipo)}
                  // Más descuento que el equipo es lo que se vigila.
                  color={
                    vs.porcDescuentoVendedor != null && vs.porcDescuentoEquipo != null &&
                    Number(vs.porcDescuentoVendedor) > Number(vs.porcDescuentoEquipo)
                      ? colors.warning
                      : colors.text
                  }
                />
                <Comparacion
                  etiqueta="Venta neta"
                  vendedor={formatMonto(vs.ventaNetaVendedor ?? 0)}
                  equipo={formatMonto(vs.ventaNetaPromedioEquipo ?? 0)}
                  equipoEtiqueta="Promedio"
                  dif={textoVsPromedio(vs.ventaNetaVendedor, vs.ventaNetaPromedioEquipo)}
                />
              </Seccion>
            ) : null}

            <View style={styles.pestanas}>
              {PESTANAS.map((p) => (
                <Pressable
                  key={p.id}
                  onPress={() => setPestana(p.id)}
                  style={[styles.pestana, pestana === p.id && styles.pestanaActiva]}
                >
                  <Text style={[styles.pestanaTexto, pestana === p.id && styles.pestanaTextoActiva]}>{p.label}</Text>
                </Pressable>
              ))}
            </View>
            <View style={styles.ordenFila}>
              <Text style={styles.sub}>Ordenar por</Text>
              <View style={styles.ordenes}>
                {ORDENES.map((o) => (
                  <Pressable
                    key={o.id}
                    onPress={() => setOrden(o.id)}
                    style={[styles.orden, orden === o.id && styles.ordenActivo]}
                  >
                    <Text style={[styles.ordenTexto, orden === o.id && styles.ordenTextoActivo]}>{o.label}</Text>
                  </Pressable>
                ))}
              </View>
            </View>
            <Text style={styles.sub}>
              Mostrando {filas.length} de {tabla?.total ?? filas.length}
              {cargando ? '  ·  actualizando…' : ''}
            </Text>
            <VentasDetalleTable tipo={pestana === 'articulos' ? 'articulo' : 'cliente'} filas={filas} />

            {bonificados.length ? (
              <Seccion titulo="Productos bonificados">
                <BonificadosTable filas={bonificados} />
              </Seccion>
            ) : null}
          </>
        ) : null}
      </ScrollView>
    </View>
  );
}

// "+12.5 % sobre el promedio" / "-8.0 % bajo el promedio".
function textoVsPromedio(valor, promedio) {
  if (valor == null || !Number(promedio)) return '';
  const pct = ((Number(valor) - Number(promedio)) / Math.abs(Number(promedio))) * 100;
  const texto = Math.abs(pct).toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  return pct >= 0 ? `+${texto} % sobre el promedio` : `-${texto} % bajo el promedio`;
}

function Seccion({ titulo, children }) {
  return (
    <View style={styles.tarjeta}>
      <Text style={styles.seccionTitulo}>{titulo}</Text>
      {children}
    </View>
  );
}

function Resumen({ titulo, valor }) {
  return (
    <View style={styles.resumenItem}>
      <Text style={styles.resumenTitulo}>{titulo}</Text>
      <Text style={styles.resumenValor} numberOfLines={1} adjustsFontSizeToFit>{valor}</Text>
    </View>
  );
}

function Comparacion({ etiqueta, vendedor, equipo, equipoEtiqueta = 'Equipo', color = colors.text, dif }) {
  return (
    <View style={styles.comparacion}>
      <Text style={styles.compEtiqueta}>{etiqueta}</Text>
      <View style={styles.compValores}>
        <View style={styles.compCol}>
          <Text style={styles.compMini}>Vendedor</Text>
          <Text style={[styles.compValor, { color }]}>{vendedor}</Text>
        </View>
        <View style={styles.compCol}>
          <Text style={styles.compMini}>{equipoEtiqueta}</Text>
          <Text style={styles.compValor}>{equipo}</Text>
        </View>
      </View>
      {dif ? <Text style={[styles.compDif, { color }]}>{dif}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
  contenido: { padding: spacing.md, gap: spacing.sm + 2 },
  sinConexion: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    backgroundColor: colors.errorSoft,
  },
  sinConexionTexto: { flex: 1, fontSize: 12, fontWeight: '600', color: colors.error },
  tarjeta: {
    backgroundColor: colors.background,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    padding: spacing.sm + 4,
    gap: spacing.sm,
  },
  resumen: { flexDirection: 'row', gap: spacing.sm },
  resumenItem: { flex: 1 },
  resumenTitulo: { fontSize: 11, fontWeight: '700', color: colors.textMuted, textTransform: 'uppercase' },
  resumenValor: { fontSize: 16, fontWeight: '800', color: colors.text },
  sub: { fontSize: 12, color: colors.textMuted },
  parcial: { fontSize: 12, fontWeight: '600', color: colors.warning },
  seccionTitulo: { fontSize: 14, fontWeight: '800', color: colors.text },
  comparacion: { gap: 2, paddingBottom: spacing.sm, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  compEtiqueta: { fontSize: 12, fontWeight: '700', color: colors.textMuted },
  compValores: { flexDirection: 'row', gap: spacing.md },
  compCol: { flex: 1 },
  compMini: { fontSize: 11, color: colors.textDisabled },
  compValor: { fontSize: 15, fontWeight: '800', color: colors.text },
  compDif: { fontSize: 12, fontWeight: '700' },
  pestanas: {
    flexDirection: 'row',
    backgroundColor: colors.background,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    padding: 3,
    gap: 3,
    marginTop: spacing.sm,
  },
  pestana: { flex: 1, alignItems: 'center', paddingVertical: spacing.sm, borderRadius: radius.sm + 2 },
  pestanaActiva: { backgroundColor: colors.primary },
  pestanaTexto: { fontSize: 13, fontWeight: '700', color: colors.textMuted },
  pestanaTextoActiva: { color: colors.onPrimary },
  ordenFila: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm, flexWrap: 'wrap' },
  ordenes: { flexDirection: 'row', gap: 4, flexWrap: 'wrap' },
  orden: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
  },
  ordenActivo: { backgroundColor: colors.primary, borderColor: colors.primary },
  ordenTexto: { fontSize: 12, fontWeight: '700', color: colors.textMuted },
  ordenTextoActivo: { color: colors.onPrimary },
  cargando: { marginVertical: spacing.xl },
  error: { backgroundColor: colors.errorSoft, borderRadius: radius.sm, padding: spacing.sm + 2 },
  errorTexto: { fontSize: 13, color: colors.error },
});
