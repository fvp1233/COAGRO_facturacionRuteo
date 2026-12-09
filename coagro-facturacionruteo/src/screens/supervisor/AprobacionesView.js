import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';

import SelectField from '../../components/ui/SelectField';
import Toast, { useToast } from '../../components/ui/Toast';
import AprobacionItem, { textoConfirmacion, textoRechazo } from '../../components/supervisor/AprobacionItem';
import AprobacionDetalleView from './AprobacionDetalleView';
import useConexion from '../../hooks/useConexion';
import { isNetworkError } from '../../services/api';
import {
  aprobarDocumento,
  claveItem,
  getConteoAprobaciones,
  getListaAprobaciones,
  getListaGuardada,
  guardarLista,
  OPCIONALES,
  rechazarDocumento,
  TIPOS,
} from '../../services/supervisorAprobaciones';
import { colors, radius, spacing } from '../../theme';

const SEGMENTOS = Object.keys(TIPOS);
// Con más de tres segmentos no caben a lo ancho: la fila se desliza.
const MAX_SEGMENTOS_FIJOS = 3;
// Se suman al badge de la pestaña (lo que espera una decisión del supervisor).
const TIPOS_BADGE = ['recibo', 'notaCredito', 'descuento'];
const TODOS_VENDEDORES = 'Todos los vendedores';
const LISTA_VACIA = { items: [], page: 0, totalPages: 1, cargando: false, cargandoMas: false, refrescando: false, error: '', sinRed: false, vendedor: undefined };

const etiquetaVendedor = (v) => (v.NOMBRE ? `${v.NOMBRE} (${v.VENDEDOR})` : String(v.VENDEDOR));

// Supervisor > Aprobaciones: bandeja de recibos, notas de crédito y descuentos sobre el tope por
// aprobar y de cotizaciones (solo consulta), en segmentos con su conteo.
// Descuentos solo se muestra si el servidor dice descuentoHabilitado = true (GET /fr/supervisor/aprobaciones?dias=30). Los descuentos se aprueban o
// rechazan desde el detalle; si el servidor responde yaResuelto, cuenta como hecho. Cada lista se
// pide por páginas de 20 con scroll infinito; filtro opcional de vendedor (del alcance).
// Al abrir la pestaña (activa) y con pull-to-refresh se vuelve a consultar; mientras tanto se muestra
// la última lista guardada del segmento. Aprobar requiere conexión: al aprobar, el documento sale de la
// lista y baja el conteo.
// onBadge(n): recibos + notas de crédito + descuentos por aprobar (badge de la pestaña).
// onDetalle(abierto): avisa si hay un detalle abierto (la pantalla padre oculta su encabezado).
// abrir: { tipo, id, n } (desde una alerta): abre el detalle de ese documento; n cambia en cada pedido.
export default function AprobacionesView({ alcance, activa, onBadge, onDetalle, onAuthError, abrir }) {
  const conectado = useConexion();
  const [toast, mostrarToast] = useToast();
  const [segmento, setSegmento] = useState('recibo');
  const [vendedor, setVendedor] = useState(null);
  const [conteo, setConteo] = useState(null);
  // Segmentos opcionales encendidos por el servidor ({ descuento }).
  const [habilitados, setHabilitados] = useState({});
  const [listas, setListas] = useState({});
  const listasRef = useRef({});
  // Consulta vigente de la página 1 de cada segmento: descarta respuestas viejas (y "cargar más" de
  // una lista que ya se reemplazó).
  const generacion = useRef({});
  const [detalle, setDetalle] = useState(null);
  const [aprobando, setAprobando] = useState(null);
  // La última consulta falló por falta de red (aunque NetInfo diga lo contrario).
  const [sinRed, setSinRed] = useState(false);
  const enLinea = conectado && !sinRed;

  // Vendedores del alcance sin repetir y nombre de un código.
  const vendedores = useMemo(() => {
    const vistos = new Set();
    return (alcance?.vendedores ?? []).filter((v) => !vistos.has(v.VENDEDOR) && vistos.add(v.VENDEDOR));
  }, [alcance]);
  const nombreVendedor = useCallback(
    (codigo) => vendedores.find((v) => String(v.VENDEDOR) === String(codigo))?.NOMBRE || String(codigo ?? ''),
    [vendedores]
  );

  const actualizar = useCallback((tipo, cambio) => {
    setListas((prev) => {
      const anterior = prev[tipo] ?? LISTA_VACIA;
      const nueva = typeof cambio === 'function' ? cambio(anterior) : { ...anterior, ...cambio };
      const next = { ...prev, [tipo]: nueva };
      listasRef.current = next;
      return next;
    });
  }, []);

  const cargarConteo = useCallback(async () => {
    try {
      const r = await getConteoAprobaciones({ vendedor });
      setConteo(r.conteo);
      setHabilitados((h) => {
        const next = { ...h };
        for (const [tipo, v] of Object.entries(r.habilitados ?? {})) if (v != null) next[tipo] = v;
        return next;
      });
      if (!r.sinConexion) setSinRed(false);
    } catch (e) {
      if (onAuthError(e)) return;
      if (isNetworkError(e)) setSinRed(true);
    }
  }, [vendedor, onAuthError]);

  // Página 1 del segmento. Si no hay nada en pantalla (o era de otro vendedor), muestra antes la copia
  // guardada.
  const cargarPrimera = useCallback(
    async (tipo, refrescando = false) => {
      const gen = (generacion.current[tipo] ?? 0) + 1;
      generacion.current[tipo] = gen;
      const actual = listasRef.current[tipo];
      if (!actual || actual.vendedor !== vendedor) {
        actualizar(tipo, { ...LISTA_VACIA, vendedor, cargando: true });
        const copia = await getListaGuardada(tipo, { vendedor });
        if (generacion.current[tipo] !== gen) return;
        if (copia) actualizar(tipo, { items: copia.items ?? [], page: 1, totalPages: copia.totalPages ?? 1 });
      }
      actualizar(tipo, (s) => ({ ...s, cargando: !refrescando && !s.items.length, refrescando, error: '' }));
      try {
        const r = await getListaAprobaciones(tipo, { page: 1, vendedor });
        if (generacion.current[tipo] !== gen) return;
        setSinRed(false);
        actualizar(tipo, { ...LISTA_VACIA, vendedor, items: r.items, page: 1, totalPages: r.totalPages });
      } catch (e) {
        if (generacion.current[tipo] !== gen || onAuthError(e)) return;
        const red = isNetworkError(e);
        if (red) setSinRed(true);
        actualizar(tipo, (s) => ({
          ...s,
          cargando: false,
          refrescando: false,
          sinRed: red,
          error: red
            ? s.items.length
              ? 'Sin conexión: se muestra la última lista guardada.'
              : 'Sin conexión y sin una lista guardada.'
            : e?.message || 'No se pudo consultar la bandeja.',
        }));
      }
    },
    [vendedor, actualizar, onAuthError]
  );

  // Siguiente página (scroll infinito), mientras haya según pagination.totalPages.
  const cargarMas = useCallback(
    async (tipo) => {
      const s = listasRef.current[tipo];
      if (!s || s.cargando || s.cargandoMas || s.refrescando || s.sinRed || s.page < 1 || s.page >= s.totalPages) return;
      const gen = generacion.current[tipo];
      const page = s.page + 1;
      actualizar(tipo, { cargandoMas: true });
      try {
        const r = await getListaAprobaciones(tipo, { page, vendedor });
        if (generacion.current[tipo] !== gen) return;
        actualizar(tipo, (x) => {
          const vistos = new Set(x.items.map((d) => claveItem(tipo, d)));
          const nuevos = r.items.filter((d) => !vistos.has(claveItem(tipo, d)));
          return { ...x, items: [...x.items, ...nuevos], page, totalPages: r.totalPages, cargandoMas: false };
        });
      } catch (e) {
        if (generacion.current[tipo] !== gen || onAuthError(e)) return;
        if (isNetworkError(e)) setSinRed(true);
        actualizar(tipo, { cargandoMas: false, error: e?.message || 'No se pudo cargar más.' });
      }
    },
    [vendedor, actualizar, onAuthError]
  );

  // Al abrir la pestaña, al cambiar de segmento o de vendedor: conteo y lista, siempre del servidor.
  useEffect(() => {
    if (!activa) return;
    cargarPrimera(segmento);
  }, [activa, segmento, cargarPrimera]);

  useEffect(() => {
    if (activa) cargarConteo();
  }, [activa, cargarConteo]);

  // El badge se ve desde que se entra al perfil, sin abrir la pestaña.
  useEffect(() => {
    cargarConteo();
    // solo al montar
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const visible = useCallback((tipo) => !(tipo in OPCIONALES) || habilitados[tipo] === true, [habilitados]);

  // Si se apaga un segmento opcional con él abierto, se vuelve a recibos. (No mientras se abre un
  // detalle desde una alerta: el conteo puede llegar después.)
  useEffect(() => {
    if (!visible(segmento) && !detalle) setSegmento('recibo');
  }, [visible, segmento, detalle]);

  useEffect(() => {
    const n = TIPOS_BADGE.filter(visible).reduce((s, t) => s + (Number(conteo?.[t]) || 0), 0);
    onBadge?.(n);
  }, [conteo, visible, onBadge]);

  // Desde una alerta: abre el detalle del documento en su segmento.
  useEffect(() => {
    if (!abrir?.tipo || abrir.id == null || !TIPOS[abrir.tipo]) return;
    setSegmento(abrir.tipo);
    setDetalle({ tipo: abrir.tipo, item: { ID: abrir.id } });
  }, [abrir]);

  useEffect(() => {
    onDetalle?.(Boolean(detalle));
  }, [detalle, onDetalle]);

  // Volvió la conexión (NetInfo) después de un fallo de red: se refresca solo.
  useEffect(() => {
    if (activa && conectado && sinRed) {
      cargarConteo();
      cargarPrimera(segmento);
    }
    // solo cuando cambia la conexión
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conectado]);

  const refrescar = () => {
    cargarConteo();
    cargarPrimera(segmento, true);
  };

  // Quita el documento aprobado de la lista (y de la copia guardada) y baja su conteo.
  const quitar = (tipo, d) => {
    const clave = claveItem(tipo, d);
    const s = listasRef.current[tipo];
    if (s) {
      const items = s.items.filter((x) => claveItem(tipo, x) !== clave);
      actualizar(tipo, { items });
      guardarLista(tipo, { vendedor, items, totalPages: s.totalPages }).catch(() => {});
    }
    setConteo((c) => ({ ...(c ?? {}), [tipo]: Math.max(0, (c?.[tipo] ?? 1) - 1) }));
  };

  // Aprobar o rechazar (accion 'aprobar' | 'rechazar'), con confirmación. Si el servidor responde
  // yaResuelto (otro supervisor ya lo resolvió) se trata como éxito.
  const resolver = (tipo, d, accion) => {
    if (!enLinea || aprobando) return;
    const rechazo = accion === 'rechazar';
    const titulo = rechazo ? 'Rechazar' : 'Aprobar';
    Alert.alert(titulo, rechazo ? textoRechazo(tipo, d) : textoConfirmacion(tipo, d), [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: titulo,
        style: rechazo ? 'destructive' : 'default',
        onPress: async () => {
          const clave = `${tipo}|${claveItem(tipo, d)}`;
          setAprobando(clave);
          try {
            const r = rechazo ? await rechazarDocumento(tipo, d) : await aprobarDocumento(tipo, d);
            quitar(tipo, d);
            setDetalle((x) => (x && x.tipo === tipo && claveItem(tipo, x.item) === claveItem(tipo, d) ? null : x));
            mostrarToast(r?.yaResuelto ? 'Ya estaba resuelto' : rechazo ? 'Rechazado' : 'Aprobado');
          } catch (e) {
            if (onAuthError(e)) return;
            if (isNetworkError(e)) {
              setSinRed(true);
              Alert.alert(`No se pudo ${titulo.toLowerCase()}`, 'Requiere conexión. Intenta de nuevo cuando tengas señal.');
            } else {
              Alert.alert(`No se pudo ${titulo.toLowerCase()}`, e?.message || 'Intenta de nuevo.');
            }
          } finally {
            setAprobando(null);
          }
        },
      },
    ]);
  };

  const aprobar = (tipo, d) => resolver(tipo, d, 'aprobar');
  const rechazar = (tipo, d) => resolver(tipo, d, 'rechazar');

  const cerrarDetalle = useCallback(() => setDetalle(null), []);
  const estaAprobando = (tipo, d) => aprobando === `${tipo}|${claveItem(tipo, d)}`;

  const segmentos = SEGMENTOS.filter(visible);
  const desliza = segmentos.length > MAX_SEGMENTOS_FIJOS;
  const lista = listas[segmento] ?? LISTA_VACIA;
  const vendedorSel = vendedores.find((v) => String(v.VENDEDOR) === String(vendedor));

  return (
    <View style={styles.root}>
      {/* La lista queda montada debajo del detalle: conserva el scroll y las páginas ya cargadas. */}
      <View style={[styles.root, detalle && styles.oculto]}>
        <View style={styles.cabecera}>
          <ScrollView
            horizontal
            scrollEnabled={desliza}
            showsHorizontalScrollIndicator={false}
            style={styles.segmentosMarco}
            contentContainerStyle={[styles.segmentos, !desliza && styles.segmentosFijos]}
          >
            {segmentos.map((tipo) => {
              const activo = tipo === segmento;
              const n = conteo?.[tipo];
              return (
                <Pressable
                  key={tipo}
                  onPress={() => setSegmento(tipo)}
                  style={({ pressed }) => [
                    styles.segmento,
                    !desliza && styles.segmentoFijo,
                    activo && styles.segmentoActivo,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text style={[styles.segmentoTexto, activo && styles.segmentoTextoActivo]} numberOfLines={1}>
                    {TIPOS[tipo].titulo}
                  </Text>
                  <View style={[styles.contador, activo && styles.contadorActivo]}>
                    <Text style={[styles.contadorTexto, activo && styles.contadorTextoActivo]}>{n ?? '–'}</Text>
                  </View>
                </Pressable>
              );
            })}
          </ScrollView>
          <SelectField
            label="Vendedor"
            value={vendedorSel ? etiquetaVendedor(vendedorSel) : TODOS_VENDEDORES}
            options={[TODOS_VENDEDORES, ...vendedores.map(etiquetaVendedor)]}
            onChange={(op) => setVendedor(vendedores.find((v) => etiquetaVendedor(v) === op)?.VENDEDOR ?? null)}
          />
          {!enLinea ? (
            <View style={styles.sinRed}>
              <Feather name="wifi-off" size={14} color={colors.error} />
              <Text style={styles.sinRedTexto}>Sin conexión: no se puede aprobar.</Text>
            </View>
          ) : null}
        </View>

        <FlatList
          data={lista.items}
          keyExtractor={(d) => claveItem(segmento, d)}
          contentContainerStyle={styles.contenido}
          renderItem={({ item: d }) => (
            <AprobacionItem
              tipo={segmento}
              item={d}
              nombreVendedor={nombreVendedor}
              enLinea={enLinea}
              aprobando={estaAprobando(segmento, d)}
              onPress={() => setDetalle({ tipo: segmento, item: d })}
              onAprobar={
                TIPOS[segmento].aprobable && TIPOS[segmento].enLista !== false ? () => aprobar(segmento, d) : undefined
              }
            />
          )}
          onEndReached={() => cargarMas(segmento)}
          onEndReachedThreshold={0.4}
          refreshControl={
            <RefreshControl refreshing={lista.refrescando} onRefresh={refrescar} colors={[colors.primary]} />
          }
          ListHeaderComponent={
            lista.error ? (
              <View style={styles.error}>
                <Text style={styles.errorTexto}>{lista.error}</Text>
              </View>
            ) : null
          }
          ListEmptyComponent={
            lista.cargando ? (
              <ActivityIndicator color={colors.primary} style={styles.cargando} />
            ) : lista.error ? null : (
              <View style={styles.vacio}>
                <Feather name="inbox" size={28} color={colors.textDisabled} />
                <Text style={styles.vacioTexto}>
                  {TIPOS[segmento].aprobable ? 'No hay documentos por aprobar.' : 'No hay cotizaciones.'}
                </Text>
              </View>
            )
          }
          ListFooterComponent={
            lista.cargandoMas ? <ActivityIndicator color={colors.primary} style={styles.mas} /> : null
          }
        />
      </View>

      {detalle ? (
        <AprobacionDetalleView
          tipo={detalle.tipo}
          item={detalle.item}
          nombreVendedor={nombreVendedor}
          onBack={cerrarDetalle}
          onAuthError={onAuthError}
          enLinea={enLinea}
          aprobando={estaAprobando(detalle.tipo, detalle.item)}
          onAprobar={() => aprobar(detalle.tipo, detalle.item)}
          onRechazar={TIPOS[detalle.tipo]?.rechazable ? () => rechazar(detalle.tipo, detalle.item) : undefined}
        />
      ) : null}

      <Toast mensaje={toast} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  oculto: { display: 'none' },
  cabecera: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm + 4,
    paddingBottom: spacing.sm,
    gap: spacing.sm,
  },
  segmentosMarco: { flexGrow: 0 },
  segmentos: {
    flexDirection: 'row',
    backgroundColor: colors.background,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    padding: 3,
    gap: 3,
  },
  segmentosFijos: { flexGrow: 1 },
  segmento: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.sm + 2,
    borderRadius: radius.sm + 2,
  },
  segmentoFijo: { flex: 1, paddingHorizontal: 4 },
  segmentoActivo: { backgroundColor: colors.primary },
  segmentoTexto: { flexShrink: 1, fontSize: 12, fontWeight: '700', color: colors.textMuted },
  segmentoTextoActivo: { color: colors.onPrimary },
  contador: {
    minWidth: 20,
    paddingHorizontal: 5,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    alignItems: 'center',
  },
  contadorActivo: { backgroundColor: 'rgba(255,255,255,0.25)' },
  contadorTexto: { fontSize: 11, fontWeight: '800', color: colors.text },
  contadorTextoActivo: { color: colors.onPrimary },
  sinRed: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  sinRedTexto: { fontSize: 12, fontWeight: '600', color: colors.error },
  contenido: { paddingHorizontal: spacing.md, paddingBottom: spacing.lg, gap: spacing.sm },
  cargando: { marginVertical: spacing.xl },
  mas: { marginVertical: spacing.md },
  vacio: { alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.xl },
  vacioTexto: { fontSize: 13, color: colors.textMuted },
  error: { backgroundColor: colors.errorSoft, borderRadius: radius.sm, padding: spacing.sm + 2 },
  errorTexto: { fontSize: 13, color: colors.error },
  pressed: { opacity: 0.75 },
});
