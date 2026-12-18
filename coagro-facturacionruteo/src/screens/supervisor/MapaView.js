import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Feather } from '@expo/vector-icons';

import SelectField from '../../components/ui/SelectField';
import AvisoTiempoReal from '../../components/supervisor/AvisoTiempoReal';
import FechaSelector from '../../components/supervisor/FechaSelector';
import MapaVisitas, { MAPA_DISPONIBLE } from '../../components/supervisor/MapaVisitas';
import {
  COLOR_PENDIENTE,
  coordenada,
  ESTADOS_VISITA,
  horaDe,
  hoyDispositivo,
  textoDistancia,
  urlGoogleMaps,
} from '../../components/supervisor/formato';
import { DIAS } from '../../components/supervisor/planificacion';
import { getMapa } from '../../services/supervisor';
import { colors, radius, spacing } from '../../theme';

const TODO_EQUIPO = 'Todo el equipo (solo resumen)';
const TODAS_RUTAS = 'Todas las rutas';
const AVISO_MAPA = 'Un punto por visita (GPS al iniciarla), no rastreo continuo';
const etiquetaVendedor = (v) => (v.NOMBRE ? `${v.NOMBRE} (${v.VENDEDOR})` : String(v.VENDEDOR));
const etiquetaRuta = (r) => (r.DESCRIPCION ? `${r.RUTA} · ${r.DESCRIPCION}` : String(r.RUTA));
const listaTexto = (l) => (l.length > 1 ? `${l.slice(0, -1).join(', ')} y ${l[l.length - 1]}` : l[0] ?? '');

// Con qué ruta se cuentan los programados (criterioProgramados del servidor), para que se entienda un 0.
// dv: datos del vendedor elegido (rutasProgramadas, visitas); ruta: la elegida en el filtro.
function textoCriterio(datos, dv, ruta) {
  const dia = DIAS[datos?.diaSemana]?.toLowerCase() ?? 'ese día';
  const semana = datos?.semanaDelMes;
  switch (datos?.criterioProgramados) {
    case 'ruta':
      return `Programados: clientes de la ruta ${ruta} para el ${dia}.`;
    case 'semana': {
      if (!dv) return `Programados: clientes del ${dia} de la ruta que le toca a cada vendedor esta semana (semana ${semana}).`;
      const propias = dv.rutasProgramadas ?? [];
      const otras = [...new Set((dv.visitas ?? []).map((v) => v.RUTA))].filter((r) => !propias.includes(r));
      const base = propias.length
        ? `Programados: clientes del ${dia} de ${propias.length > 1 ? 'las rutas' : 'la ruta'} ${listaTexto(propias)}, que le toca esta semana (semana ${semana}).`
        : `Ninguna de sus rutas toca esta semana (semana ${semana}): no tiene clientes programados.`;
      return otras.length
        ? `${base} Hoy visitó en ${listaTexto(otras)}, que no toca esta semana: esas visitas cuentan como fuera de programación.`
        : base;
    }
    case 'actividad':
      return `Programados: clientes del ${dia} de las rutas con visitas ese día.`;
    default:
      return '';
  }
}

// Supervisor > Mapa: dónde se registró cada visita de un vendedor en el día
// (GET /fr/supervisor/mapa). Sin vendedor solo se muestra el resumen del equipo. Abajo el resumen, los
// casos a revisar (fuera de ubicación y sin GPS) y los pendientes; al tocar uno se marca y se centra
// en el mapa. Si el APK no trae mapas (o no tiene API key), se ven solo las listas, con "Abrir en
// Google Maps". Al abrir la pestaña (activa) y con pull-to-refresh se vuelve a consultar; sin red se
// muestra la última respuesta guardada de la misma fecha + filtros.
// onAbrirDesatendidos({ vendedor, ruta }): abre Clientes sin visita.
// inicial: { vendedor, fecha, n } (desde una alerta): pone esos filtros; n cambia en cada pedido.
export default function MapaView({ alcance, activa, onAuthError, onAbrirDesatendidos, inicial }) {
  const [fecha, setFecha] = useState(null); // null = hoy del servidor
  const [hoyServidor, setHoyServidor] = useState(null);
  const [vendedor, setVendedor] = useState(null);
  const [ruta, setRuta] = useState(null);
  const [estado, setEstado] = useState({ datos: null, sinConexion: false, cargando: false, refrescando: false, error: '' });
  const [seleccion, setSeleccion] = useState(null);
  const [enfocar, setEnfocar] = useState(null);
  const consulta = useRef(0);

  useEffect(() => {
    if (!inicial) return;
    setVendedor(inicial.vendedor ?? null);
    setRuta(null);
    // La fecha de hoy equivale a "Hoy" (sin ?fecha=).
    const f = /^\d{4}-\d{2}-\d{2}/.exec(String(inicial.fecha ?? ''))?.[0] ?? null;
    setFecha(f && f !== (hoyServidor ?? hoyDispositivo()) ? f : null);
    // solo cuando llega un pedido nuevo
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inicial]);

  const vendedores = useMemo(() => {
    const vistos = new Set();
    return (alcance?.vendedores ?? []).filter((v) => !vistos.has(v.VENDEDOR) && vistos.add(v.VENDEDOR));
  }, [alcance]);
  const rutas = useMemo(
    () => (alcance?.rutas ?? []).filter((r) => vendedor == null || String(r.VENDEDOR) === String(vendedor)),
    [alcance, vendedor]
  );

  const cargar = useCallback(
    async (refrescando = false) => {
      const id = ++consulta.current;
      setEstado((s) => ({ ...s, cargando: !refrescando, refrescando, error: '' }));
      try {
        const { result, sinConexion } = await getMapa({ fecha, vendedor, ruta });
        if (id !== consulta.current) return;
        if (result?.esHoy && result.fecha) setHoyServidor(result.fecha);
        setEstado({ datos: result, sinConexion, cargando: false, refrescando: false, error: '' });
      } catch (e) {
        if (id !== consulta.current || onAuthError(e)) return;
        setEstado((s) => ({ ...s, cargando: false, refrescando: false, error: e?.message || 'No se pudo consultar el mapa.' }));
      }
    },
    [fecha, vendedor, ruta, onAuthError]
  );

  useEffect(() => {
    if (activa) cargar();
  }, [activa, cargar]);

  // Otra fecha o filtro: se quita lo marcado.
  useEffect(() => {
    setSeleccion(null);
    setEnfocar(null);
  }, [fecha, vendedor, ruta]);

  const { datos, sinConexion, cargando, refrescando, error } = estado;
  const datosVendedor = vendedor
    ? (datos?.vendedores ?? []).find((v) => String(v.VENDEDOR) === String(vendedor)) ??
      (datos?.vendedores?.length === 1 ? datos.vendedores[0] : null)
    : null;
  const resumen = (vendedor ? datosVendedor?.resumen : datos?.resumen) ?? datos?.resumen ?? {};
  const visitas = datosVendedor?.visitas ?? [];
  const pendientes = datosVendedor?.pendientes ?? [];
  // Programados que sí visitó (versiones viejas del servidor: programados - pendientes).
  const visitadosProgramados =
    resumen.visitadosProgramados ?? Math.max(0, (resumen.programados ?? 0) - (resumen.pendientes ?? 0));
  const porOrden = (a, b) => (a.orden ?? 0) - (b.orden ?? 0);
  const fuera = visitas.filter((v) => v.estado === 'FUERA_UBICACION').sort(porOrden);
  const sinGps = visitas.filter((v) => v.estado === 'SIN_GPS').sort(porOrden);
  const pendientesOrden = [...pendientes].sort((a, b) => (a.ORDEN ?? 0) - (b.ORDEN ?? 0));

  const maxFecha = hoyServidor ?? hoyDispositivo();
  const vendedorSel = vendedores.find((v) => String(v.VENDEDOR) === String(vendedor));
  const rutaSel = rutas.find((r) => String(r.RUTA) === String(ruta));

  const elegir = (tipo, item) => {
    setSeleccion({ tipo, item });
    const c = coordenada(item.LATITUD, item.LONGITUD);
    if (c) setEnfocar({ ...c });
  };

  const tarjeta = seleccion ? (
    <TarjetaSeleccion seleccion={seleccion} onCerrar={() => setSeleccion(null)} />
  ) : null;

  return (
    <View style={styles.root}>
      <AvisoTiempoReal aviso={datos?.aviso || AVISO_MAPA} generado={datos?.generado} sinConexion={sinConexion} />
      <View style={styles.filtros}>
        <FechaSelector
          value={fecha ?? datos?.fecha ?? maxFecha}
          max={maxFecha}
          esHoy={fecha == null}
          onChange={(clave) => setFecha(clave === hoyServidor ? null : clave)}
          onHoy={() => setFecha(null)}
        />
        <View style={styles.fila}>
          <SelectField
            label="Vendedor"
            style={styles.flex}
            value={vendedorSel ? etiquetaVendedor(vendedorSel) : TODO_EQUIPO}
            options={[TODO_EQUIPO, ...vendedores.map(etiquetaVendedor)]}
            onChange={(op) => {
              setVendedor(vendedores.find((v) => etiquetaVendedor(v) === op)?.VENDEDOR ?? null);
              setRuta(null);
            }}
          />
          <SelectField
            label="Ruta"
            style={styles.flex}
            value={rutaSel ? etiquetaRuta(rutaSel) : TODAS_RUTAS}
            options={[TODAS_RUTAS, ...rutas.map(etiquetaRuta)]}
            onChange={(op) => setRuta(rutas.find((r) => etiquetaRuta(r) === op)?.RUTA ?? null)}
          />
        </View>
      </View>

      {vendedor && MAPA_DISPONIBLE ? (
        <View style={styles.mapa}>
          <MapaVisitas
            visitas={visitas}
            pendientes={pendientes}
            seleccion={seleccion}
            onSelect={(s) => setSeleccion(s)}
            enfocar={enfocar}
          />
          {cargando ? (
            <View style={styles.mapaCargando}>
              <ActivityIndicator color={colors.primary} />
            </View>
          ) : null}
          {tarjeta ? <View style={styles.tarjetaMapa}>{tarjeta}</View> : null}
        </View>
      ) : null}

      <ScrollView
        style={styles.panel}
        contentContainerStyle={styles.panelContenido}
        refreshControl={
          <RefreshControl refreshing={refrescando} onRefresh={() => cargar(true)} colors={[colors.primary]} />
        }
      >
        {!MAPA_DISPONIBLE && tarjeta ? tarjeta : null}

        {error ? (
          <View style={styles.error}>
            <Text style={styles.errorTexto}>{error}</Text>
          </View>
        ) : null}

        {cargando && !datos ? <ActivityIndicator color={colors.primary} style={styles.cargando} /> : null}

        {datos ? (
          <>
            <View style={styles.tarjeta}>
              <Text style={styles.seccion}>
                {vendedor ? `Resumen de ${vendedorSel?.NOMBRE || datosVendedor?.NOMBRE || vendedor}` : 'Resumen del equipo'}
              </Text>
              <View style={styles.datos}>
                {/* programados = programados visitados + pendientes; los visitados fuera de esa lista van aparte. */}
                <Dato etiqueta="Programados visitados" valor={`${visitadosProgramados} / ${resumen.programados ?? 0}`} />
                <Dato etiqueta="Pendientes" valor={String(resumen.pendientes ?? 0)} />
                <Dato
                  etiqueta="Fuera de programación"
                  valor={String(resumen.fueraProgramacion ?? Math.max(0, (resumen.clientesVisitados ?? 0) - visitadosProgramados))}
                />
                <Dato etiqueta="Con GPS" valor={`${resumen.conGps ?? 0} de ${resumen.visitas ?? 0}`} />
                <Dato etiqueta="Fuera de ubicación" valor={String(resumen.fueraUbicacion ?? 0)} color={colors.warning} />
                <Dato etiqueta="Sin GPS" valor={String(resumen.sinGps ?? 0)} />
                <Dato
                  etiqueta="Primera / última visita"
                  valor={`${horaDe(resumen.primeraVisita) || '--:--'} / ${horaDe(resumen.ultimaVisita) || '--:--'}`}
                />
              </View>
              {textoCriterio(datos, datosVendedor, ruta) ? (
                <View style={styles.criterio}>
                  <Feather name="info" size={13} color={colors.textMuted} />
                  <Text style={styles.criterioTexto}>{textoCriterio(datos, datosVendedor, ruta)}</Text>
                </View>
              ) : null}
              {!vendedor ? (
                <Text style={styles.nota}>Elige un vendedor para ver su recorrido en el mapa.</Text>
              ) : !MAPA_DISPONIBLE ? (
                <Text style={styles.nota}>
                  El mapa no está disponible en esta versión de la app: hay que instalar la app actualizada. Toca un
                  caso para abrirlo en Google Maps.
                </Text>
              ) : null}
              <Pressable
                onPress={() => onAbrirDesatendidos?.({ vendedor, ruta })}
                style={({ pressed }) => [styles.boton, pressed && styles.pressed]}
              >
                <Feather name="user-x" size={16} color={colors.primary} />
                <Text style={styles.botonTexto}>Clientes sin visita</Text>
              </Pressable>
            </View>

            {vendedor ? (
              <>
                <Text style={styles.titulo}>Casos a revisar ({fuera.length + sinGps.length})</Text>
                {fuera.length + sinGps.length ? (
                  [...fuera, ...sinGps].map((v) => (
                    <FilaVisita key={`caso|${v.orden}`} visita={v} onPress={() => elegir('visita', v)} />
                  ))
                ) : (
                  <Text style={styles.vacio}>Sin casos a revisar.</Text>
                )}

                <Text style={styles.titulo}>Pendientes ({pendientesOrden.length})</Text>
                {pendientesOrden.length ? (
                  pendientesOrden.map((p) => (
                    <FilaPendiente key={`pend|${p.RUTA}|${p.CLIENTE}`} pendiente={p} onPress={() => elegir('pendiente', p)} />
                  ))
                ) : (
                  <Text style={styles.vacio}>No quedan clientes programados por visitar.</Text>
                )}
              </>
            ) : null}
          </>
        ) : null}
      </ScrollView>
    </View>
  );
}

function Dato({ etiqueta, valor, color }) {
  return (
    <View style={styles.dato}>
      <Text style={styles.datoEtiqueta}>{etiqueta}</Text>
      <Text style={[styles.datoValor, color && { color }]}>{valor}</Text>
    </View>
  );
}

function FilaVisita({ visita: v, onPress }) {
  const e = ESTADOS_VISITA[v.estado] ?? ESTADOS_VISITA.OK;
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.filaLista, pressed && styles.pressed]}>
      <View style={[styles.circulo, { backgroundColor: e.color }]}>
        <Text style={styles.circuloTexto}>{v.orden}</Text>
      </View>
      <View style={styles.flex}>
        <Text style={styles.nombre} numberOfLines={1}>{v.NOMBRE || v.CLIENTE}</Text>
        <Text style={styles.sub} numberOfLines={1}>
          {horaDe(v.INICIO) || '--:--'} · {v.RUTA}
          {v.estado === 'FUERA_UBICACION' && v.distanciaMetros != null
            ? ` · a ${textoDistancia(v.distanciaMetros)} del cliente`
            : ''}
        </Text>
      </View>
      <View style={[styles.etiqueta, { backgroundColor: `${e.color}22` }]}>
        <Text style={[styles.etiquetaTexto, { color: v.estado === 'SIN_GPS' ? colors.textMuted : e.color }]}>{e.label}</Text>
      </View>
    </Pressable>
  );
}

function FilaPendiente({ pendiente: p, onPress }) {
  const tieneUbicacion = Boolean(coordenada(p.LATITUD, p.LONGITUD));
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.filaLista, pressed && styles.pressed]}>
      <View style={[styles.circulo, styles.circuloHueco]}>
        <Text style={[styles.circuloTexto, { color: COLOR_PENDIENTE }]}>{p.ORDEN ?? ''}</Text>
      </View>
      <View style={styles.flex}>
        <Text style={styles.nombre} numberOfLines={1}>{p.NOMBRE || p.CLIENTE}</Text>
        <Text style={styles.sub} numberOfLines={1}>{p.CLIENTE} · {p.RUTA}</Text>
      </View>
      {!tieneUbicacion ? <Text style={styles.sub}>Sin ubicación</Text> : null}
    </Pressable>
  );
}

// Detalle de lo tocado (marcador o fila): cliente, hora, duración, razón, notas y distancia al cliente.
function TarjetaSeleccion({ seleccion, onCerrar }) {
  const { tipo, item: d } = seleccion;
  const punto = coordenada(d.LATITUD, d.LONGITUD);
  const abrir = () =>
    Linking.openURL(urlGoogleMaps(punto)).catch(() => Alert.alert('No se pudo abrir el mapa', 'No hay una app de mapas disponible.'));
  const e = tipo === 'visita' ? ESTADOS_VISITA[d.estado] ?? ESTADOS_VISITA.OK : null;

  return (
    <View style={styles.seleccion}>
      <View style={styles.seleccionFila}>
        <Text style={styles.seleccionTitulo} numberOfLines={2}>
          {tipo === 'visita' ? `${d.orden}. ` : d.ORDEN != null ? `${d.ORDEN}. ` : ''}
          {d.NOMBRE || d.CLIENTE}
        </Text>
        <Pressable onPress={onCerrar} hitSlop={10}>
          <Feather name="x" size={20} color={colors.textMuted} />
        </Pressable>
      </View>
      <Text style={styles.sub}>
        {d.CLIENTE} · Ruta {d.RUTA}
        {tipo === 'visita' ? (d.programado ? ` · Programado #${d.ORDEN_PROGRAMADO ?? ''}` : ' · Fuera de programación') : ''}
      </Text>
      {tipo === 'visita' ? (
        <>
          <Text style={[styles.seleccionEstado, { color: e.color === colors.textDisabled ? colors.textMuted : e.color }]}>
            {e.label}
          </Text>
          <Text style={styles.seleccionTexto}>
            {horaDe(d.INICIO) || '--:--'}
            {horaDe(d.FIN) ? ` – ${horaDe(d.FIN)}` : ''}
            {d.DURACION_MIN != null ? ` · ${d.DURACION_MIN} min` : ''}
          </Text>
          {d.RAZON_DESCRIPCION || d.RAZON ? (
            <Text style={styles.seleccionTexto}>Razón: {d.RAZON_DESCRIPCION || d.RAZON}</Text>
          ) : null}
          {d.distanciaMetros != null && d.estado !== 'OK' && d.estado !== 'SIN_GPS' ? (
            <Text style={[styles.seleccionTexto, { color: colors.warning }]}>
              A {textoDistancia(d.distanciaMetros)} de la ubicación del cliente
            </Text>
          ) : null}
          {d.NOTAS ? <Text style={styles.notas}>{d.NOTAS}</Text> : null}
        </>
      ) : (
        <Text style={styles.seleccionTexto}>Pendiente de visitar</Text>
      )}
      {punto ? (
        <Pressable onPress={abrir} style={({ pressed }) => [styles.enlace, pressed && styles.pressed]}>
          <Feather name="external-link" size={14} color={colors.primary} />
          <Text style={styles.enlaceTexto}>Abrir en Google Maps</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  filtros: { paddingHorizontal: spacing.md, paddingTop: spacing.sm, gap: spacing.sm },
  fila: { flexDirection: 'row', gap: spacing.sm },
  mapa: {
    flex: 1.1,
    minHeight: 220,
    marginTop: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    backgroundColor: '#E8E6E3',
  },
  mapaCargando: { position: 'absolute', top: spacing.sm, right: spacing.sm },
  tarjetaMapa: { position: 'absolute', left: spacing.sm, right: spacing.sm, bottom: spacing.sm },
  panel: { flex: 1 },
  panelContenido: { padding: spacing.md, gap: spacing.sm },
  tarjeta: {
    backgroundColor: colors.background,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    padding: spacing.sm + 4,
    gap: spacing.sm,
  },
  seccion: { fontSize: 14, fontWeight: '800', color: colors.text },
  datos: { flexDirection: 'row', flexWrap: 'wrap', rowGap: spacing.sm },
  dato: { width: '50%', paddingRight: spacing.sm },
  datoEtiqueta: { fontSize: 11, color: colors.textMuted },
  datoValor: { fontSize: 15, fontWeight: '800', color: colors.text },
  nota: { fontSize: 12, color: colors.textMuted, fontStyle: 'italic' },
  criterio: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
    backgroundColor: colors.surface,
    borderRadius: radius.sm,
    padding: spacing.sm,
  },
  criterioTexto: { flex: 1, fontSize: 12, color: colors.textMuted },
  boton: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 36,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: colors.primary,
  },
  botonTexto: { fontSize: 13, fontWeight: '700', color: colors.primary },
  titulo: { fontSize: 14, fontWeight: '700', color: colors.text, marginTop: spacing.sm },
  vacio: { fontSize: 13, color: colors.textMuted, paddingVertical: spacing.sm },
  filaLista: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.background,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    padding: spacing.sm + 2,
  },
  circulo: {
    minWidth: 26,
    height: 26,
    paddingHorizontal: 4,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  circuloHueco: { borderWidth: 2, borderColor: COLOR_PENDIENTE, backgroundColor: colors.background },
  circuloTexto: { fontSize: 12, fontWeight: '800', color: colors.onPrimary },
  nombre: { fontSize: 14, fontWeight: '700', color: colors.text },
  sub: { fontSize: 12, color: colors.textMuted },
  etiqueta: { borderRadius: radius.pill, paddingHorizontal: spacing.sm, paddingVertical: 2 },
  etiquetaTexto: { fontSize: 10, fontWeight: '800' },
  seleccion: {
    backgroundColor: colors.background,
    borderRadius: radius.md,
    padding: spacing.sm + 4,
    gap: 3,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
  },
  seleccionFila: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  seleccionTitulo: { flex: 1, fontSize: 15, fontWeight: '800', color: colors.text },
  seleccionEstado: { fontSize: 12, fontWeight: '800' },
  seleccionTexto: { fontSize: 13, color: colors.text },
  notas: { fontSize: 12, color: colors.textMuted, fontStyle: 'italic' },
  enlace: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 },
  enlaceTexto: { fontSize: 13, fontWeight: '700', color: colors.primary },
  cargando: { marginVertical: spacing.xl },
  error: { backgroundColor: colors.errorSoft, borderRadius: radius.sm, padding: spacing.sm + 2 },
  errorTexto: { fontSize: 13, color: colors.error },
  pressed: { opacity: 0.75 },
});
