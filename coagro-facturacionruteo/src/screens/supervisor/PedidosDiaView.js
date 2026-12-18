import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';

import CenteredHeader from '../../components/ui/CenteredHeader';
import AvisoTiempoReal from '../../components/supervisor/AvisoTiempoReal';
import PedidoDiaCard from '../../components/supervisor/PedidoDiaCard';
import { textoFecha } from '../../components/supervisor/formato';
import { getPedidosDia } from '../../services/supervisor';
import { formatMonto } from '../../utils/formato';
import { colors, radius, spacing } from '../../theme';

// Agrupa los pedidos por vendedor (el servidor ya los manda ordenados por vendedor y hora), con su
// cantidad, monto y rutas.
function porVendedor(pedidos) {
  const grupos = new Map();
  for (const p of pedidos) {
    const clave = p.VENDEDOR ?? '—';
    if (!grupos.has(clave)) {
      grupos.set(clave, { VENDEDOR: p.VENDEDOR, NOMBRE: p.NOMBRE_VENDEDOR, pedidos: [], monto: 0, rutas: new Set() });
    }
    const g = grupos.get(clave);
    g.pedidos.push(p);
    g.monto += Number(p.MON_CIV) || 0;
    if (p.RUTA) g.rutas.add(p.RUTA);
  }
  return [...grupos.values()];
}

// Supervisor > Tablero > Pedidos / Cotizaciones: los documentos del día (GET /fr/supervisor/pedidos)
// agrupados por vendedor, para revisar qué hizo cada uno. Mismos filtros que el tablero. Tocar uno abre
// su detalle (onAbrirPedido). filtros: { fecha, esHoy, aviso, equipoId, vendedor, tipo: 'F' | 'C' }.
const TEXTOS = {
  F: { titulo: 'Pedidos del día', resumen: 'Pedidos', uno: 'pedido', varios: 'pedidos', vacio: 'No hay pedidos para este día.', error: 'No se pudieron consultar los pedidos.' },
  C: { titulo: 'Cotizaciones del día', resumen: 'Cotizaciones', uno: 'cotización', varios: 'cotizaciones', vacio: 'No hay cotizaciones para este día.', error: 'No se pudieron consultar las cotizaciones.' },
};

export default function PedidosDiaView({ filtros, onBack, onAbrirPedido, onAuthError, activa = true }) {
  const [estado, setEstado] = useState({ datos: null, sinConexion: false, cargando: true, refrescando: false, error: '' });
  const consulta = useRef(0);

  // Con un pedido abierto encima, el atrás lo maneja esa pantalla.
  useEffect(() => {
    if (!activa) return undefined;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onBack();
      return true;
    });
    return () => sub.remove();
  }, [activa, onBack]);

  const { fecha, equipoId, vendedor } = filtros;
  const tipo = filtros.tipo === 'C' ? 'C' : 'F';
  const textos = TEXTOS[tipo];
  const cargar = useCallback(
    async (refrescando = false) => {
      const id = ++consulta.current;
      setEstado((s) => ({ ...s, cargando: !refrescando, refrescando, error: '' }));
      try {
        const { result, sinConexion } = await getPedidosDia({ fecha, equipoId, vendedor, tipo });
        if (id !== consulta.current) return;
        setEstado({ datos: result, sinConexion, cargando: false, refrescando: false, error: '' });
      } catch (e) {
        if (id !== consulta.current || onAuthError(e)) return;
        setEstado((s) => ({
          ...s,
          cargando: false,
          refrescando: false,
          error: e?.message || textos.error,
        }));
      }
    },
    [fecha, equipoId, vendedor, tipo, textos, onAuthError]
  );

  useEffect(() => {
    cargar();
  }, [cargar]);

  const { datos, sinConexion, cargando, refrescando, error } = estado;
  const pedidos = useMemo(() => datos?.pedidos ?? [], [datos]);
  const grupos = useMemo(() => porVendedor(pedidos), [pedidos]);
  const fechaVista = datos?.fecha ?? fecha;

  return (
    <View style={styles.root}>
      <CenteredHeader
        title={textos.titulo}
        subtitle={fechaVista ? textoFecha(fechaVista).toUpperCase() : undefined}
        onBack={onBack}
      />
      <AvisoTiempoReal aviso={datos?.aviso ?? filtros.aviso} generado={datos?.generado} sinConexion={sinConexion} />
      <ScrollView
        contentContainerStyle={styles.contenido}
        refreshControl={
          <RefreshControl refreshing={refrescando} onRefresh={() => cargar(true)} colors={[colors.primary]} />
        }
      >
        {datos ? (
          <View style={styles.resumen}>
            <Resumen etiqueta={textos.resumen} valor={String(datos.total ?? pedidos.length)} />
            <Resumen etiqueta="Monto (con IVA)" valor={formatMonto(datos.monto ?? 0)} />
            <Resumen etiqueta="Vendedores" valor={String(grupos.length)} />
          </View>
        ) : null}

        {error ? (
          <View style={styles.error}>
            <Text style={styles.errorTexto}>{error}</Text>
          </View>
        ) : null}

        {cargando ? (
          <ActivityIndicator color={colors.primary} style={styles.cargando} />
        ) : datos ? (
          grupos.length ? (
            grupos.map((g) => (
              <View key={g.VENDEDOR ?? '—'} style={styles.grupo}>
                <View style={styles.vendedor}>
                  <Feather name="user" size={14} color={colors.primary} />
                  <View style={styles.flex}>
                    <Text style={styles.vendedorNombre} numberOfLines={1}>
                      {g.NOMBRE || (g.VENDEDOR ? `Vendedor ${g.VENDEDOR}` : 'Sin vendedor')}
                    </Text>
                    <Text style={styles.vendedorSub} numberOfLines={1}>
                      {g.pedidos.length} {g.pedidos.length === 1 ? textos.uno : textos.varios}
                      {g.rutas.size ? ` · Ruta ${[...g.rutas].join(', ')}` : ''}
                    </Text>
                  </View>
                  <Text style={styles.vendedorMonto}>{formatMonto(g.monto)}</Text>
                </View>
                {g.pedidos.map((p) => (
                  <PedidoDiaCard key={`${p.COD_CIA}|${p.NUM_PED}`} pedido={p} onPress={() => onAbrirPedido(p)} />
                ))}
              </View>
            ))
          ) : (
            <Text style={styles.vacio}>{textos.vacio}</Text>
          )
        ) : null}
      </ScrollView>
    </View>
  );
}

function Resumen({ etiqueta, valor }) {
  return (
    <View style={styles.resumenItem}>
      <Text style={styles.resumenEtiqueta}>{etiqueta}</Text>
      <Text style={styles.resumenValor} numberOfLines={1}>{valor}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
  contenido: { padding: spacing.md, gap: spacing.sm + 4 },
  flex: { flex: 1 },
  resumen: {
    flexDirection: 'row',
    gap: spacing.sm,
    backgroundColor: colors.background,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    padding: spacing.sm + 4,
  },
  resumenItem: { flex: 1, gap: 2 },
  resumenEtiqueta: { fontSize: 11, color: colors.textMuted },
  resumenValor: { fontSize: 16, fontWeight: '800', color: colors.text },
  grupo: { gap: spacing.sm },
  vendedor: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.xs },
  vendedorNombre: { fontSize: 14, fontWeight: '700', color: colors.text },
  vendedorSub: { fontSize: 12, color: colors.textMuted },
  vendedorMonto: { fontSize: 14, fontWeight: '800', color: colors.text },
  vacio: { fontSize: 13, color: colors.textMuted, textAlign: 'center', paddingVertical: spacing.lg },
  cargando: { marginVertical: spacing.xl },
  error: { backgroundColor: colors.errorSoft, borderRadius: radius.sm, padding: spacing.sm + 2 },
  errorTexto: { fontSize: 13, color: colors.error },
});
