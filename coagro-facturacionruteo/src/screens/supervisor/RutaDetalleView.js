import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';

import CenteredHeader from '../../components/ui/CenteredHeader';
import AvisoTiempoReal from '../../components/supervisor/AvisoTiempoReal';
import ConteosRuta from '../../components/supervisor/ConteosRuta';
import Semaforo from '../../components/supervisor/Semaforo';
import { fechaHoraDe, haceTiempo, horaDe, textoFecha } from '../../components/supervisor/formato';
import { getTableroRuta } from '../../services/supervisor';
import { formatMonto } from '../../utils/formato';
import { colors, radius, spacing } from '../../theme';

const TIPO_DOC = { F: 'Pedido', C: 'Cotización' };

// Programados primero, en su ORDEN; después los fuera de programación (el servidor ya los manda así).
const ordenClientes = (a, b) =>
  Number(Boolean(b.programado)) - Number(Boolean(a.programado)) || (a.ORDEN ?? 0) - (b.ORDEN ?? 0);

// Supervisor > Tablero > Ruta: clientes de la ruta en el día (GET /fr/supervisor/tablero/:ruta), con
// sus visitas y documentos. ruta: { RUTA, DESCRIPCION, HANDHELD, sync, fecha, esHoy, aviso } (del tablero).
export default function RutaDetalleView({ ruta: base, onBack, onAuthError }) {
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
        const { result, sinConexion } = await getTableroRuta(base.RUTA, base.fecha);
        if (id !== consulta.current) return;
        setEstado({ datos: result, sinConexion, cargando: false, refrescando: false, error: '' });
      } catch (e) {
        if (id !== consulta.current || onAuthError(e)) return;
        setEstado((s) => ({ ...s, cargando: false, refrescando: false, error: e?.message || 'No se pudo consultar la ruta.' }));
      }
    },
    [base.RUTA, base.fecha, onAuthError]
  );

  useEffect(() => {
    cargar();
  }, [cargar]);

  const { datos, sinConexion, cargando, refrescando, error } = estado;
  const ruta = { ...base, ...(datos?.ruta ?? {}) };
  const sync = ruta.sync ?? null;
  const clientes = useMemo(() => [...(datos?.clientes ?? [])].sort(ordenClientes), [datos]);
  const programados = clientes.filter((c) => c.programado);
  const fuera = clientes.filter((c) => !c.programado);

  return (
    <View style={styles.root}>
      <CenteredHeader
        title={`Ruta ${ruta.RUTA}`}
        subtitle={textoFecha(base.fecha).toUpperCase()}
        onBack={onBack}
      />
      <AvisoTiempoReal aviso={datos?.aviso ?? base.aviso} generado={datos?.generado} sinConexion={sinConexion} />
      <ScrollView
        contentContainerStyle={styles.contenido}
        refreshControl={
          <RefreshControl refreshing={refrescando} onRefresh={() => cargar(true)} colors={[colors.primary]} />
        }
      >
        <View style={styles.tarjeta}>
          <View style={styles.filaTitulo}>
            <Text style={styles.titulo} numberOfLines={2}>{ruta.DESCRIPCION || ruta.RUTA}</Text>
            <Semaforo valor={base.esHoy ? sync?.SEMAFORO : null} conTexto />
          </View>
          <Dato etiqueta="Handheld" valor={ruta.HANDHELD || '—'} />
          <Dato etiqueta="Última sincronización" valor={haceTiempo(sync?.MINUTOS_DESDE_CONTACTO)} />
          <Dato etiqueta="Última descarga" valor={fechaHoraDe(sync?.ULT_DESCARGA) || '—'} />
          <Dato etiqueta="Último envío" valor={fechaHoraDe(sync?.ULT_ENVIO) || '—'} />
          <Dato etiqueta="Versión de la app" valor={sync?.VERSION_APP || '—'} />
          {datos?.resumen ? (
            <View style={styles.resumen}>
              <ConteosRuta c={datos.resumen} />
            </View>
          ) : null}
        </View>

        {error ? (
          <View style={styles.error}>
            <Text style={styles.errorTexto}>{error}</Text>
          </View>
        ) : null}

        {cargando ? (
          <ActivityIndicator color={colors.primary} style={styles.cargando} />
        ) : datos ? (
          <>
            <Text style={styles.seccion}>Programados ({programados.length})</Text>
            {programados.length ? (
              programados.map((c) => <Cliente key={c.CLIENTE} cliente={c} />)
            ) : (
              <Text style={styles.vacio}>No hay clientes programados para este día.</Text>
            )}
            {fuera.length ? (
              <>
                <Text style={styles.seccion}>Fuera de programación ({fuera.length})</Text>
                {fuera.map((c) => (
                  <Cliente key={c.CLIENTE} cliente={c} />
                ))}
              </>
            ) : null}
          </>
        ) : null}
      </ScrollView>
    </View>
  );
}

function Dato({ etiqueta, valor }) {
  return (
    <View style={styles.dato}>
      <Text style={styles.datoEtiqueta}>{etiqueta}</Text>
      <Text style={styles.datoValor} numberOfLines={1}>{valor}</Text>
    </View>
  );
}

// Cliente: visitado (check verde, hora de inicio y razón de cada visita) o no visitado (gris), con
// sus documentos del día.
function Cliente({ cliente: c }) {
  const visitado = Boolean(c.visitado);
  const visitas = c.visitas ?? [];
  const documentos = c.documentos ?? [];

  return (
    <View style={[styles.cliente, !visitado && styles.clienteNoVisitado]}>
      <View style={styles.clienteFila}>
        <Feather
          name={visitado ? 'check-circle' : 'circle'}
          size={20}
          color={visitado ? colors.success : colors.textDisabled}
        />
        <View style={styles.clienteCuerpo}>
          <Text style={[styles.clienteNombre, !visitado && styles.textoGris]} numberOfLines={2}>
            {c.programado && c.ORDEN != null ? `${c.ORDEN}. ` : ''}{c.NOMBRE || c.CLIENTE}
          </Text>
          <Text style={styles.clienteCodigo}>{c.CLIENTE}</Text>
        </View>
        {!c.programado ? (
          <View style={styles.etiqueta}>
            <Text style={styles.etiquetaTexto}>Fuera de programación</Text>
          </View>
        ) : null}
      </View>

      {visitado
        ? visitas.map((v, i) => (
            <View key={i} style={styles.visita}>
              <Text style={styles.visitaTexto}>
                <Text style={styles.visitaHora}>{horaDe(v.INICIO) || '--:--'}</Text>
                {v.RAZON_DESCRIPCION || v.RAZON ? ` · ${v.RAZON_DESCRIPCION || v.RAZON}` : ''}
              </Text>
              {v.NOTAS ? <Text style={styles.notas}>{v.NOTAS}</Text> : null}
            </View>
          ))
        : <Text style={[styles.visitaTexto, styles.textoGris, styles.visita]}>No visitado</Text>}

      {documentos.map((d) => (
        <View key={`${d.COD_CIA}|${d.NUM_PED}`} style={styles.documento}>
          <Feather name={d.TIP_DOC === 'C' ? 'file-text' : 'shopping-cart'} size={13} color={colors.textMuted} />
          <Text style={styles.documentoTexto} numberOfLines={1}>
            {TIPO_DOC[d.TIP_DOC] ?? d.TIP_DOC} {d.NUM_PED}
          </Text>
          <Text style={styles.documentoMonto}>{formatMonto(d.MONTO ?? 0)}</Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
  contenido: { padding: spacing.md, gap: spacing.sm },
  tarjeta: {
    backgroundColor: colors.background,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    padding: spacing.sm + 4,
    gap: 4,
  },
  filaTitulo: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: 4 },
  titulo: { flex: 1, fontSize: 16, fontWeight: '700', color: colors.text },
  dato: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.sm },
  datoEtiqueta: { fontSize: 13, color: colors.textMuted },
  datoValor: { flexShrink: 1, fontSize: 13, fontWeight: '600', color: colors.text },
  resumen: { marginTop: spacing.xs, paddingTop: spacing.sm, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  seccion: { fontSize: 14, fontWeight: '700', color: colors.text, marginTop: spacing.sm },
  vacio: { fontSize: 13, color: colors.textMuted, textAlign: 'center', paddingVertical: spacing.md },
  cargando: { marginVertical: spacing.xl },
  error: { backgroundColor: colors.errorSoft, borderRadius: radius.sm, padding: spacing.sm + 2 },
  errorTexto: { fontSize: 13, color: colors.error },
  cliente: {
    backgroundColor: colors.background,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    padding: spacing.sm + 4,
    gap: 6,
  },
  clienteNoVisitado: { backgroundColor: '#FAFAFA' },
  clienteFila: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  clienteCuerpo: { flex: 1 },
  clienteNombre: { fontSize: 14, fontWeight: '700', color: colors.text },
  clienteCodigo: { fontSize: 11, color: colors.textMuted },
  textoGris: { color: colors.textDisabled },
  etiqueta: {
    backgroundColor: '#FFF1D6',
    borderRadius: radius.pill,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
  },
  etiquetaTexto: { fontSize: 10, fontWeight: '700', color: colors.warning },
  visita: { marginLeft: 28 },
  visitaTexto: { fontSize: 13, color: colors.text },
  visitaHora: { fontWeight: '700' },
  notas: { fontSize: 12, color: colors.textMuted, fontStyle: 'italic' },
  documento: { flexDirection: 'row', alignItems: 'center', gap: 6, marginLeft: 28 },
  documentoTexto: { flex: 1, fontSize: 13, color: colors.text },
  documentoMonto: { fontSize: 13, fontWeight: '700', color: colors.text },
});
