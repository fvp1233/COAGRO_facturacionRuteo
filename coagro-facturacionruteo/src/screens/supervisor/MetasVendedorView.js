import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';

import CenteredHeader from '../../components/ui/CenteredHeader';
import ResumenMeta from '../../components/supervisor/ResumenMeta';
import GraficaMetas from '../../components/supervisor/GraficaMetas';
import MetaArticuloCard from '../../components/supervisor/MetaArticuloCard';
import { ESTADOS_META, textoMes, textoPct } from '../../components/supervisor/formato';
import { getMetasVendedor } from '../../services/supervisor';
import { colors, radius, spacing } from '../../theme';

const num = (v) => (v == null || Number.isNaN(Number(v)) ? null : Number(v));

// Promedio del equipo de vsEquipo: puede venir como número o como { cumplimiento, cumplimientoProyectado }.
function promedioEquipo(vs = {}) {
  const p = vs.promedioEquipo ?? vs.promedio;
  if (p && typeof p === 'object') {
    return { cumplimiento: num(p.cumplimiento), proyectado: num(p.cumplimientoProyectado) };
  }
  return {
    cumplimiento: num(p ?? vs.cumplimientoEquipo),
    proyectado: num(vs.cumplimientoProyectadoEquipo),
  };
}

// "+5.2 pts" / "-3.0 pts"; '' sin datos.
function textoDif(a, b) {
  if (a == null || b == null) return '';
  const d = a - b;
  return `${d > 0 ? '+' : ''}${textoPct(d).replace(' %', ' pts')}`;
}

// Supervisor > Metas > Vendedor (GET /fr/supervisor/metas/:vendedor?anio=&mes=): resumen de su meta
// (cumplimiento, proyectado con su estado, días hábiles), comparación con el equipo (posición entre los
// vendedores con metas y promedio del equipo), su gráfica de avance y sus artículos con meta.
// vendedor: fila del ranking (o { VENDEDOR } si se abrió desde una alerta). anio / mes: periodo.
export default function MetasVendedorView({ vendedor: base, anio, mes, onBack, onAuthError }) {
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
        const { result, sinConexion } = await getMetasVendedor(base.VENDEDOR, { anio, mes });
        if (id !== consulta.current) return;
        setEstado({ datos: result ?? {}, sinConexion, cargando: false, refrescando: false, error: '' });
      } catch (e) {
        if (id !== consulta.current || onAuthError(e)) return;
        setEstado((s) => ({ ...s, cargando: false, refrescando: false, error: e?.message || 'No se pudo consultar las metas del vendedor.' }));
      }
    },
    [base.VENDEDOR, anio, mes, onAuthError]
  );

  useEffect(() => {
    cargar();
  }, [cargar]);

  const { datos, sinConexion, cargando, refrescando, error } = estado;
  const info = datos?.vendedor && typeof datos.vendedor === 'object' ? datos.vendedor : {};
  // Resumen: el del servidor; mientras llega, la fila del ranking.
  const r = { ...base, ...info, ...(datos?.resumen ?? {}) };
  const periodo = datos?.periodo ?? {};
  const vs = datos?.vsEquipo ?? null;
  const prom = promedioEquipo(vs ?? {});
  const serie = datos?.serieDiaria ?? r.serieDiaria ?? [];
  const articulos = datos?.articulos ?? [];
  const conMinimo = r.articulosConMinimo ?? articulos.filter((a) => a.alcanzaMinimo).length;
  const totalArticulos = r.articulos ?? articulos.length;
  const colorVs = (a, b) =>
    a == null || b == null ? colors.text : a >= b ? ESTADOS_META.VERDE.color : ESTADOS_META.ROJO.color;

  return (
    <View style={styles.root}>
      <CenteredHeader
        title={r.NOMBRE || `Vendedor ${r.VENDEDOR}`}
        subtitle={`METAS · ${textoMes({ anio, mes }).toUpperCase()}`}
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
        {error ? (
          <View style={styles.error}>
            <Text style={styles.errorTexto}>{error}</Text>
          </View>
        ) : null}

        {r.sinMetas ? (
          <View style={styles.vacio}>
            <Feather name="target" size={30} color={colors.textMuted} />
            <Text style={styles.vacioTexto}>El vendedor no tiene metas cargadas para este mes</Text>
          </View>
        ) : (
          <>
            <ResumenMeta
              datos={r}
              periodo={periodo}
              extra={totalArticulos ? `Artículos que alcanzan el mínimo: ${conMinimo} de ${totalArticulos}` : ''}
            />

            {cargando && !datos ? (
              <ActivityIndicator color={colors.primary} style={styles.cargando} />
            ) : datos ? (
              <>
                {vs ? (
                  <Seccion titulo="Contra el equipo">
                    {vs.posicion != null ? (
                      <Text style={styles.posicion}>
                        Posición <Text style={styles.posicionValor}>{vs.posicion}</Text>
                        {vs.vendedoresConMetas != null ? ` de ${vs.vendedoresConMetas} vendedores con metas` : ''}
                      </Text>
                    ) : null}
                    <Comparacion
                      etiqueta="Cumplimiento a hoy"
                      vendedor={textoPct(r.cumplimiento)}
                      equipo={textoPct(prom.cumplimiento)}
                      color={colorVs(num(r.cumplimiento), prom.cumplimiento)}
                      dif={textoDif(num(r.cumplimiento), prom.cumplimiento)}
                    />
                    {prom.proyectado != null && periodo.cerrado === false ? (
                      <Comparacion
                        etiqueta="Proyectado al cierre"
                        vendedor={textoPct(r.cumplimientoProyectado)}
                        equipo={textoPct(prom.proyectado)}
                        color={colorVs(num(r.cumplimientoProyectado), prom.proyectado)}
                        dif={textoDif(num(r.cumplimientoProyectado), prom.proyectado)}
                      />
                    ) : null}
                  </Seccion>
                ) : null}

                <Seccion titulo="Avance">
                  <GraficaMetas
                    serie={serie}
                    desde={periodo.desde}
                    hasta={periodo.hasta}
                    proyectado={r.cumplimientoProyectado}
                    estado={r.estado}
                  />
                </Seccion>

                <Text style={styles.seccion}>Artículos ({articulos.length})</Text>
                {articulos.length ? (
                  articulos.map((a) => <MetaArticuloCard key={String(a.ARTICULO ?? a.DES_ART)} articulo={a} />)
                ) : (
                  <Text style={styles.vacioLista}>El vendedor no tiene artículos con meta este mes.</Text>
                )}
              </>
            ) : null}
          </>
        )}
      </ScrollView>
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

function Comparacion({ etiqueta, vendedor, equipo, color, dif }) {
  return (
    <View style={styles.comparacion}>
      <Text style={styles.compEtiqueta}>{etiqueta}</Text>
      <View style={styles.compValores}>
        <View style={styles.compCol}>
          <Text style={styles.compMini}>Vendedor</Text>
          <Text style={[styles.compValor, { color }]}>{vendedor}</Text>
        </View>
        <View style={styles.compCol}>
          <Text style={styles.compMini}>Total del equipo</Text>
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
  seccionTitulo: { fontSize: 14, fontWeight: '800', color: colors.text },
  seccion: { fontSize: 14, fontWeight: '700', color: colors.text, marginTop: spacing.sm },
  posicion: { fontSize: 13, color: colors.textMuted },
  posicionValor: { fontSize: 18, fontWeight: '800', color: colors.text },
  comparacion: { gap: 2, paddingBottom: spacing.sm, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  compEtiqueta: { fontSize: 12, fontWeight: '700', color: colors.textMuted },
  compValores: { flexDirection: 'row', gap: spacing.md },
  compCol: { flex: 1 },
  compMini: { fontSize: 11, color: colors.textDisabled },
  compValor: { fontSize: 15, fontWeight: '800', color: colors.text },
  compDif: { fontSize: 12, fontWeight: '700' },
  cargando: { marginVertical: spacing.xl },
  vacio: { alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.xl },
  vacioLista: { fontSize: 13, color: colors.textMuted, textAlign: 'center', paddingVertical: spacing.md },
  vacioTexto: { fontSize: 14, fontWeight: '600', color: colors.textMuted, textAlign: 'center' },
  error: { backgroundColor: colors.errorSoft, borderRadius: radius.sm, padding: spacing.sm + 2 },
  errorTexto: { fontSize: 13, color: colors.error },
});
