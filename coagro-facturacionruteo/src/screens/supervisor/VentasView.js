import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';

import SelectField from '../../components/ui/SelectField';
import PeriodoSelector from '../../components/supervisor/PeriodoSelector';
import VendedorVentasRow from '../../components/supervisor/VendedorVentasRow';
import { fechaDe, textoParcial, textoPct } from '../../components/supervisor/formato';
import VentasVendedorView from './VentasVendedorView';
import { getVentas } from '../../services/supervisor';
import { colors, radius, spacing } from '../../theme';

const TODOS_EQUIPOS = 'Todos los equipos';
const FUENTE = 'Unidades facturadas en el ERP, menos devoluciones. No incluye pedidos aún no facturados.';
const ORDENES = [
  { id: 'unidades', label: 'Unidades' },
  { id: 'facturas', label: 'Facturas' },
];
const etiquetaEquipo = (e) => e.NOMBRE || `Equipo ${e.ID}`;

// Supervisor > Ventas: lo facturado en el ERP por los vendedores del equipo en un periodo
// (GET /fr/supervisor/ventas), en UNIDADES: lista de vendedores con sus unidades vendidas y su
// participación en las unidades del equipo frente al promedio (línea punteada). Sin montos en dinero:
// el supervisor no los ve (solo el dueño). Al tocar un vendedor se abre su
// detalle con el mismo periodo. Cada combinación de periodo + filtros queda en la caché (sin red se
// muestra la última). Al abrir la pestaña (activa) y con pull-to-refresh se vuelve a consultar.
// onDetalle(abierto): avisa si hay un detalle abierto (la pantalla padre oculta su encabezado).
// abrirVendedor: { vendedor, n } (desde una alerta): abre el detalle de ese vendedor con periodo=mes;
// n cambia en cada pedido, para reabrirlo aunque sea el mismo vendedor.
export default function VentasView({ alcance, activa, onDetalle, onAuthError, abrirVendedor }) {
  const [filtro, setFiltro] = useState({ periodo: 'mes', desde: null, hasta: null });
  const [equipoId, setEquipoId] = useState(null);
  const [orden, setOrden] = useState('unidades');
  const [estado, setEstado] = useState({ datos: null, sinConexion: false, cargando: false, refrescando: false, error: '' });
  const [detalle, setDetalle] = useState(null);
  const consulta = useRef(0);

  const equipos = useMemo(() => alcance?.equipos ?? [], [alcance]);
  // Rango sin las dos fechas: aún no se consulta.
  const listo = filtro.periodo !== 'rango' || (filtro.desde && filtro.hasta);

  const cargar = useCallback(
    async (refrescando = false) => {
      if (!listo) return;
      const id = ++consulta.current;
      setEstado((s) => ({ ...s, cargando: !refrescando, refrescando, error: '' }));
      try {
        const { result, sinConexion } = await getVentas({ ...filtro, equipoId, orden });
        if (id !== consulta.current) return;
        setEstado({ datos: result, sinConexion, cargando: false, refrescando: false, error: '' });
      } catch (e) {
        if (id !== consulta.current || onAuthError(e)) return;
        setEstado((s) => ({ ...s, cargando: false, refrescando: false, error: e?.message || 'No se pudo consultar las ventas.' }));
      }
    },
    [listo, filtro, equipoId, orden, onAuthError]
  );

  useEffect(() => {
    if (activa) cargar();
  }, [activa, cargar]);

  useEffect(() => {
    onDetalle?.(Boolean(detalle));
  }, [detalle, onDetalle]);

  useEffect(() => {
    if (abrirVendedor?.vendedor == null) return;
    const codigo = abrirVendedor.vendedor;
    const v = (alcance?.vendedores ?? []).find((x) => String(x.VENDEDOR) === String(codigo));
    setDetalle({
      vendedor: { VENDEDOR: codigo, NOMBRE: v?.NOMBRE },
      periodo: { periodo: 'mes', desde: null, hasta: null },
    });
    // solo cuando llega un pedido nuevo
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abrirVendedor]);

  const cerrarDetalle = useCallback(() => setDetalle(null), []);

  const { datos, sinConexion, cargando, refrescando, error } = estado;
  const t = datos?.totales ?? {};
  const vendedores = datos?.vendedores ?? [];
  // Participación de cada vendedor en las unidades del equipo (%) y el promedio (100 / vendedores).
  const totalUnidades = Number(t.unidades) || 0;
  const participacion = (v) =>
    totalUnidades > 0 ? Math.round(((Number(v.unidades) || 0) / totalUnidades) * 1000) / 10 : null;
  const promedio = vendedores.length && totalUnidades > 0 ? Math.round((100 / vendedores.length) * 10) / 10 : null;
  // Escala de las barras: la participación más alta (o el promedio), con un poco de aire.
  const escala = Math.max(10, Number(promedio) || 0, ...vendedores.map((v) => participacion(v) || 0)) * 1.15;
  const equipoSel = equipos.find((e) => String(e.ID) === String(equipoId));

  return (
    <View style={styles.root}>
      <View style={[styles.root, detalle && styles.oculto]}>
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
          <PeriodoSelector {...filtro} onChange={setFiltro} />
          <SelectField
            label="Equipo"
            value={equipoSel ? etiquetaEquipo(equipoSel) : TODOS_EQUIPOS}
            options={[TODOS_EQUIPOS, ...equipos.map(etiquetaEquipo)]}
            onChange={(op) => setEquipoId(equipos.find((e) => etiquetaEquipo(e) === op)?.ID ?? null)}
          />

          {!listo ? <Text style={styles.vacio}>Elige las dos fechas del rango.</Text> : null}

          {error ? (
            <View style={styles.error}>
              <Text style={styles.errorTexto}>{error}</Text>
            </View>
          ) : null}

          {cargando && !datos ? (
            <ActivityIndicator color={colors.primary} style={styles.cargando} />
          ) : datos && listo ? (
            <>
              {datos.desde || datos.hasta ? (
                <Text style={styles.periodo}>
                  Del {fechaDe(datos.desde)} al {fechaDe(datos.hasta)}
                  {cargando ? '  ·  actualizando…' : ''}
                </Text>
              ) : null}
              <Text style={styles.fuente}>{datos.fuente || FUENTE}</Text>

              <View style={styles.encabezadoLista}>
                <Text style={styles.seccion}>Vendedores ({vendedores.length})</Text>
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
              {promedio != null ? (
                <View style={styles.leyenda}>
                  <View style={styles.leyendaLinea} />
                  <Text style={styles.leyendaTexto}>
                    Participación en las unidades del equipo. Promedio: <Text style={{ fontWeight: '800' }}>{textoPct(promedio)}</Text>
                  </Text>
                </View>
              ) : null}

              {vendedores.length ? (
                vendedores.map((v) => (
                  <VendedorVentasRow
                    key={`${v.EQUIPO_ID}|${v.VENDEDOR}`}
                    vendedor={v}
                    participacion={participacion(v)}
                    promedio={promedio}
                    escala={escala}
                    parcial={textoParcial(v.dias, datos.desde, datos.hasta)}
                    onPress={() => setDetalle({ vendedor: v, periodo: filtro, desdeServidor: datos.desde, hastaServidor: datos.hasta })}
                  />
                ))
              ) : (
                <Text style={styles.vacio}>Sin ventas facturadas en el periodo.</Text>
              )}
            </>
          ) : null}
        </ScrollView>
      </View>

      {detalle ? (
        <VentasVendedorView
          vendedor={detalle.vendedor}
          periodo={detalle.periodo}
          desdeServidor={detalle.desdeServidor}
          hastaServidor={detalle.hastaServidor}
          onBack={cerrarDetalle}
          onAuthError={onAuthError}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  oculto: { display: 'none' },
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
  periodo: { fontSize: 12, fontWeight: '600', color: colors.textMuted },
  fuente: { fontSize: 11, color: colors.textDisabled, fontStyle: 'italic' },
  encabezadoLista: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: spacing.sm },
  seccion: { fontSize: 14, fontWeight: '700', color: colors.text },
  ordenes: { flexDirection: 'row', gap: 4 },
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
  leyenda: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  leyendaLinea: { width: 2, height: 12, backgroundColor: colors.text },
  leyendaTexto: { fontSize: 12, color: colors.textMuted },
  cargando: { marginVertical: spacing.xl },
  vacio: { fontSize: 13, color: colors.textMuted, textAlign: 'center', paddingVertical: spacing.lg },
  error: { backgroundColor: colors.errorSoft, borderRadius: radius.sm, padding: spacing.sm + 2 },
  errorTexto: { fontSize: 13, color: colors.error },
});
