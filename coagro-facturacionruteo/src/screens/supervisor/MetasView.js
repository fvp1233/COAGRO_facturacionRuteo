import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';

import MesSelector from '../../components/supervisor/MesSelector';
import ResumenMeta from '../../components/supervisor/ResumenMeta';
import GraficaMetas from '../../components/supervisor/GraficaMetas';
import RankingMetaCard from '../../components/supervisor/RankingMetaCard';
import BrechaArticuloCard from '../../components/supervisor/BrechaArticuloCard';
import { fechaDe, mesActual } from '../../components/supervisor/formato';
import MetasVendedorView from './MetasVendedorView';
import { getMetas } from '../../services/supervisor';
import { colors, radius, spacing } from '../../theme';

// Supervisor > Metas (solo consulta, en línea): GET /fr/supervisor/metas?anio=&mes= del mes elegido
// (por defecto el actual). Encabezado con el cumplimiento del equipo a hoy, el proyectado al cierre con
// su estado y los días hábiles; gráfica del avance (acumulado diario, proyección punteada al fin del
// periodo y referencia de 100 %); ranking de vendedores (tocar uno abre su detalle) y "Qué empujar"
// (artículos con más brecha). Si equipo.sinMetas, solo el aviso. Cada mes queda en la caché del
// supervisor (sin red se muestra la última copia).
// onDetalle(abierto): avisa si hay un detalle abierto (la pantalla padre oculta su encabezado).
// abrir: { vendedor, anio, mes, n } (alerta META_EN_RIESGO): abre el detalle de ese vendedor en ese mes;
// n cambia en cada pedido.
export default function MetasView({ activa, onDetalle, onAuthError, abrir }) {
  const [mes, setMes] = useState(mesActual);
  const [estado, setEstado] = useState({ datos: null, sinConexion: false, cargando: false, refrescando: false, error: '' });
  const [detalle, setDetalle] = useState(null);
  const consulta = useRef(0);

  const cargar = useCallback(
    async (refrescando = false) => {
      const id = ++consulta.current;
      setEstado((s) => ({ ...s, cargando: !refrescando, refrescando, error: '' }));
      try {
        const { result, sinConexion } = await getMetas(mes);
        if (id !== consulta.current) return;
        setEstado({ datos: result ?? {}, sinConexion, cargando: false, refrescando: false, error: '' });
      } catch (e) {
        if (id !== consulta.current || onAuthError(e)) return;
        setEstado((s) => ({ ...s, cargando: false, refrescando: false, error: e?.message || 'No se pudieron consultar las metas.' }));
      }
    },
    [mes, onAuthError]
  );

  useEffect(() => {
    if (activa) cargar();
  }, [activa, cargar]);

  useEffect(() => {
    onDetalle?.(Boolean(detalle));
  }, [detalle, onDetalle]);

  useEffect(() => {
    if (abrir?.vendedor == null) return;
    const anio = Number(abrir.anio) || mes.anio;
    const m = Number(abrir.mes) || mes.mes;
    // La lista también pasa a ese mes: al volver del detalle se ve el mismo periodo.
    if (anio !== mes.anio || m !== mes.mes) setMes({ anio, mes: m });
    const fila = (estado.datos?.ranking ?? []).find((r) => String(r.VENDEDOR) === String(abrir.vendedor));
    setDetalle({ vendedor: fila ?? { VENDEDOR: abrir.vendedor }, anio, mes: m });
    // solo cuando llega un pedido nuevo
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abrir]);

  const cerrarDetalle = useCallback(() => setDetalle(null), []);
  const cambiarMes = (m) => {
    // Los datos del mes anterior no se muestran mientras llega el nuevo.
    consulta.current += 1;
    setEstado({ datos: null, sinConexion: false, cargando: true, refrescando: false, error: '' });
    setMes(m);
  };

  const { datos, sinConexion, cargando, refrescando, error } = estado;
  const equipo = datos?.equipo ?? {};
  const periodo = datos?.periodo ?? {};
  const ranking = datos?.ranking ?? [];
  const brecha = datos?.articulosBrecha ?? [];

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
          <MesSelector valor={mes} onChange={cambiarMes} />

          {error ? (
            <View style={styles.error}>
              <Text style={styles.errorTexto}>{error}</Text>
            </View>
          ) : null}

          {cargando && !datos ? (
            <ActivityIndicator color={colors.primary} style={styles.cargando} />
          ) : datos ? (
            equipo.sinMetas ? (
              <View style={styles.vacio}>
                <Feather name="target" size={30} color={colors.textMuted} />
                <Text style={styles.vacioTexto}>No hay metas cargadas para este mes</Text>
              </View>
            ) : (
              <>
                {periodo.desde || periodo.hasta ? (
                  <Text style={styles.periodo}>
                    Del {fechaDe(periodo.desde)} al {fechaDe(periodo.hasta)}
                    {cargando ? '  ·  actualizando…' : ''}
                  </Text>
                ) : null}
                <ResumenMeta datos={equipo} periodo={periodo} />

                <Seccion titulo="Avance del equipo">
                  <GraficaMetas
                    serie={equipo.serieDiaria}
                    desde={periodo.desde}
                    hasta={periodo.hasta}
                    proyectado={equipo.cumplimientoProyectado}
                    estado={equipo.estado}
                  />
                </Seccion>

                <Text style={styles.seccion}>Ranking ({ranking.length})</Text>
                <Text style={styles.ayuda}>Toca un vendedor para ver su detalle.</Text>
                {ranking.length ? (
                  ranking.map((v) => (
                    <RankingMetaCard
                      key={String(v.VENDEDOR)}
                      vendedor={v}
                      cerrado={periodo.cerrado === true}
                      onPress={() => setDetalle({ vendedor: v, anio: mes.anio, mes: mes.mes })}
                    />
                  ))
                ) : (
                  <Text style={styles.vacioLista}>Ningún vendedor tiene metas este mes.</Text>
                )}

                <Text style={styles.seccion}>Qué empujar</Text>
                <Text style={styles.ayuda}>Artículos con más unidades faltantes para llegar a la meta.</Text>
                {brecha.length ? (
                  brecha.map((a) => <BrechaArticuloCard key={String(a.ARTICULO ?? a.DES_ART)} articulo={a} />)
                ) : (
                  <Text style={styles.vacioLista}>Sin artículos con brecha.</Text>
                )}
              </>
            )
          ) : null}
        </ScrollView>
      </View>

      {detalle ? (
        <MetasVendedorView
          vendedor={detalle.vendedor}
          anio={detalle.anio}
          mes={detalle.mes}
          onBack={cerrarDetalle}
          onAuthError={onAuthError}
        />
      ) : null}
    </View>
  );
}

function Seccion({ titulo, children }) {
  return (
    <View style={styles.tarjeta}>
      <Text style={styles.seccionTitulo}>{titulo}</Text>
      {children}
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
  tarjeta: {
    backgroundColor: colors.background,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    padding: spacing.sm + 4,
  },
  seccionTitulo: { fontSize: 14, fontWeight: '800', color: colors.text },
  seccion: { fontSize: 14, fontWeight: '700', color: colors.text, marginTop: spacing.sm },
  ayuda: { fontSize: 12, color: colors.textMuted, marginTop: -spacing.xs },
  cargando: { marginVertical: spacing.xl },
  vacio: { alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.xl },
  vacioLista: { fontSize: 13, color: colors.textMuted, textAlign: 'center', paddingVertical: spacing.md },
  vacioTexto: { fontSize: 14, fontWeight: '600', color: colors.textMuted, textAlign: 'center' },
  error: { backgroundColor: colors.errorSoft, borderRadius: radius.sm, padding: spacing.sm + 2 },
  errorTexto: { fontSize: 13, color: colors.error },
});
