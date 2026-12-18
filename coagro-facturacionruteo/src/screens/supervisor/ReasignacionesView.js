import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Feather } from '@expo/vector-icons';

import SelectField from '../../components/ui/SelectField';
import { CalendarioModal } from '../../components/supervisor/FechaSelector';
import { fechaDe, fechaHoraDe, hoyDispositivo, sumarDias } from '../../components/supervisor/formato';
import { ESTADOS_REASIGNACION, etiquetaRutaPlan } from '../../components/supervisor/planificacion';
import { isNetworkError } from '../../services/api';
import { anularReasignacion, crearReasignacion, getReasignaciones } from '../../services/supervisorPlanificacion';
import { colors, radius, spacing } from '../../theme';

const MAX_DIAS = 90;
const MAX_MOTIVO = 200;
const FILTROS = [
  { id: 'vigentes', label: 'Vigentes y programadas' },
  { id: 'todas', label: 'Todas' },
];

// Supervisor > Rutas > Reasignaciones (GET /fr/supervisor/reasignaciones): préstamos temporales de una
// ruta a otra handheld del equipo, con su ESTADO (VIGENTE, PROGRAMADA, TERMINADA o ANULADA). Nueva:
// ruta, handheld destino (de las del equipo, menos la de la ruta), desde / hasta (desde hoy, máx. 90
// días) y motivo (POST). Anular (PUT /:id/anular) las vigentes o programadas, con confirmación.
// Siempre en línea. Se monta la primera vez que se abre la sección.
// rutas: rutas de la planificación (de ahí salen las handhelds). hoy: fecha del servidor.
// habilitada: false si el servidor aún no tiene la tabla de reasignaciones.
export default function ReasignacionesView({ rutas, hoy, habilitada = true, onAuthError, onCambio }) {
  const [filtro, setFiltro] = useState('vigentes');
  const [estado, setEstado] = useState({ lista: [], cargando: true, refrescando: false, error: '' });
  const [nueva, setNueva] = useState(false);
  const [anulando, setAnulando] = useState(null);
  const consulta = useRef(0);

  // Vendedor de cada handheld (para mostrar nombres junto a los códigos).
  const vendedorDe = useMemo(() => {
    const m = new Map();
    for (const r of rutas) if (r.HANDHELD && !m.has(r.HANDHELD)) m.set(r.HANDHELD, r.NOMBRE_VENDEDOR || r.VENDEDOR || '');
    return m;
  }, [rutas]);

  const cargar = useCallback(
    async (refrescando = false) => {
      const id = ++consulta.current;
      setEstado((s) => ({ ...s, cargando: !refrescando, refrescando, error: '' }));
      try {
        const lista = await getReasignaciones({ estado: filtro });
        if (id !== consulta.current) return;
        setEstado({ lista, cargando: false, refrescando: false, error: '' });
      } catch (e) {
        if (id !== consulta.current || onAuthError(e)) return;
        setEstado((s) => ({
          ...s,
          cargando: false,
          refrescando: false,
          error: isNetworkError(e) ? 'Sin conexión: las reasignaciones se consultan en línea.' : e?.message || 'No se pudo consultar.',
        }));
      }
    },
    [filtro, onAuthError]
  );

  useEffect(() => {
    if (habilitada) cargar();
  }, [cargar, habilitada]);

  const anular = (x) => {
    Alert.alert(
      'Anular reasignación',
      `¿Anular la reasignación de la ruta ${x.RUTA} a ${x.HANDHELD_DESTINO} (del ${fechaDe(x.FECHA_DESDE)} al ${fechaDe(x.FECHA_HASTA)})?`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Anular',
          style: 'destructive',
          onPress: async () => {
            setAnulando(x.ID);
            try {
              await anularReasignacion(x.ID);
              onCambio?.();
              await cargar(true);
            } catch (e) {
              if (!onAuthError(e)) Alert.alert('No se anuló', e?.message || 'No se pudo anular la reasignación.');
            } finally {
              setAnulando(null);
            }
          },
        },
      ]
    );
  };

  if (!habilitada) {
    return (
      <View style={styles.centro}>
        <Feather name="repeat" size={30} color={colors.textMuted} />
        <Text style={styles.vacio}>Las reasignaciones aún no están habilitadas en el servidor.</Text>
      </View>
    );
  }

  const { lista, cargando, refrescando, error } = estado;

  return (
    <View style={styles.root}>
      <ScrollView
        contentContainerStyle={styles.contenido}
        refreshControl={<RefreshControl refreshing={refrescando} onRefresh={() => cargar(true)} colors={[colors.primary]} />}
      >
        <View style={styles.fila}>
          {FILTROS.map((f) => (
            <Pressable
              key={f.id}
              onPress={() => setFiltro(f.id)}
              style={({ pressed }) => [styles.chip, filtro === f.id && styles.chipActivo, pressed && styles.pressed]}
            >
              <Text style={[styles.chipTexto, filtro === f.id && styles.chipTextoActivo]}>{f.label}</Text>
            </Pressable>
          ))}
        </View>
        <Pressable
          onPress={() => setNueva(true)}
          disabled={!rutas.length}
          style={({ pressed }) => [styles.nueva, !rutas.length && styles.deshabilitado, pressed && styles.pressed]}
        >
          <Feather name="plus" size={18} color={colors.onPrimary} />
          <Text style={styles.nuevaTexto}>Nueva reasignación</Text>
        </Pressable>

        {error ? (
          <View style={styles.error}>
            <Text style={styles.errorTexto}>{error}</Text>
          </View>
        ) : null}

        {cargando ? (
          <ActivityIndicator color={colors.primary} style={styles.cargando} />
        ) : lista.length ? (
          lista.map((x) => (
            <TarjetaReasignacion
              key={x.ID}
              reasignacion={x}
              vendedorDe={vendedorDe}
              anulando={anulando === x.ID}
              onAnular={() => anular(x)}
            />
          ))
        ) : error ? null : (
          <Text style={styles.vacio}>
            {filtro === 'vigentes' ? 'No hay reasignaciones vigentes ni programadas.' : 'No hay reasignaciones.'}
          </Text>
        )}
      </ScrollView>

      <NuevaReasignacionModal
        visible={nueva}
        rutas={rutas}
        hoy={hoy || hoyDispositivo()}
        vendedorDe={vendedorDe}
        onAuthError={onAuthError}
        onClose={() => setNueva(false)}
        onCreada={(r) => {
          setNueva(false);
          onCambio?.();
          cargar(true);
          Alert.alert('Reasignación creada', r?.aviso || `La ruta ${r?.RUTA} quedó reasignada a ${r?.HANDHELD_DESTINO}.`);
        }}
      />
    </View>
  );
}

function TarjetaReasignacion({ reasignacion: x, vendedorDe, anulando, onAnular }) {
  const e = ESTADOS_REASIGNACION[x.ESTADO] ?? { label: x.ESTADO ?? '—', color: colors.textMuted, fondo: colors.surface };
  const anulable = x.ESTADO === 'VIGENTE' || x.ESTADO === 'PROGRAMADA';
  const origen = x.VENDEDOR_ORIGEN || vendedorDe.get(x.HANDHELD_ORIGEN);
  const destino = x.VENDEDOR_DESTINO || vendedorDe.get(x.HANDHELD_DESTINO);

  return (
    <View style={[styles.tarjeta, { borderLeftColor: e.color }]}>
      <View style={styles.filaTitulo}>
        <Text style={styles.ruta}>Ruta {x.RUTA}</Text>
        <View style={[styles.estado, { backgroundColor: e.fondo }]}>
          <Text style={[styles.estadoTexto, { color: e.color }]}>{e.label}</Text>
        </View>
      </View>
      <View style={styles.hh}>
        <Text style={styles.hhTexto} numberOfLines={1}>
          {x.HANDHELD_ORIGEN || '—'}
          {origen ? <Text style={styles.sub}> ({origen})</Text> : null}
        </Text>
        <Feather name="arrow-right" size={14} color={colors.textMuted} />
        <Text style={[styles.hhTexto, styles.flex]} numberOfLines={1}>
          {x.HANDHELD_DESTINO}
          {destino ? <Text style={styles.sub}> ({destino})</Text> : null}
        </Text>
      </View>
      <Text style={styles.fechas}>
        Del <Text style={styles.fuerte}>{fechaDe(x.FECHA_DESDE)}</Text> al <Text style={styles.fuerte}>{fechaDe(x.FECHA_HASTA)}</Text>
      </Text>
      {x.MOTIVO ? <Text style={styles.sub}>Motivo: {x.MOTIVO}</Text> : null}
      <Text style={styles.pie}>
        {x.USUARIO_CREA ? `Creada por ${x.USUARIO_CREA}` : 'Creada'}
        {x.FECHA_CREA ? ` el ${fechaHoraDe(x.FECHA_CREA)}` : ''}
        {x.ESTADO === 'ANULADA' && x.USUARIO_ANULA ? ` · anulada por ${x.USUARIO_ANULA}` : ''}
      </Text>
      {anulable ? (
        <Pressable
          onPress={onAnular}
          disabled={anulando}
          style={({ pressed }) => [styles.anular, pressed && styles.pressed]}
        >
          {anulando ? (
            <ActivityIndicator color={colors.error} size="small" />
          ) : (
            <>
              <Feather name="x-circle" size={15} color={colors.error} />
              <Text style={styles.anularTexto}>Anular</Text>
            </>
          )}
        </Pressable>
      ) : null}
    </View>
  );
}

function NuevaReasignacionModal({ visible, rutas, hoy, vendedorDe, onAuthError, onClose, onCreada }) {
  const [ruta, setRuta] = useState(null);
  const [handheld, setHandheld] = useState(null);
  const [desde, setDesde] = useState(hoy);
  const [hasta, setHasta] = useState(hoy);
  const [motivo, setMotivo] = useState('');
  const [eligiendo, setEligiendo] = useState(null); // 'desde' | 'hasta'
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!visible) return;
    setRuta(null);
    setHandheld(null);
    setDesde(hoy);
    setHasta(hoy);
    setMotivo('');
    setError('');
  }, [visible, hoy]);

  const rutaSel = rutas.find((r) => String(r.RUTA) === String(ruta));
  // Handhelds del equipo, menos la que ya tiene la ruta.
  const handhelds = useMemo(
    () => [...vendedorDe.keys()].filter((h) => !rutaSel || h !== rutaSel.HANDHELD).sort(),
    [vendedorDe, rutaSel]
  );
  const etiquetaHh = (h) => (vendedorDe.get(h) ? `${h} · ${vendedorDe.get(h)}` : h);
  const maxHasta = sumarDias(desde, MAX_DIAS - 1);

  const elegirFecha = (clave) => {
    const campo = eligiendo;
    setEligiendo(null);
    if (campo === 'desde') {
      setDesde(clave);
      if (hasta < clave || hasta > sumarDias(clave, MAX_DIAS - 1)) setHasta(clave);
    } else {
      setHasta(clave);
    }
  };

  const guardar = async () => {
    if (!ruta) return setError('Elige la ruta.');
    if (!handheld) return setError('Elige la handheld destino.');
    if (hasta < desde) return setError('La fecha final no puede ser menor que la inicial.');
    setGuardando(true);
    setError('');
    try {
      const r = await crearReasignacion({
        ruta,
        handheldDestino: handheld,
        fechaDesde: desde,
        fechaHasta: hasta,
        motivo: motivo.trim() || undefined,
      });
      onCreada(r);
    } catch (e) {
      if (onAuthError(e)) return;
      setError(e?.message || 'No se pudo crear la reasignación.');
    } finally {
      setGuardando(false);
    }
    return undefined;
  };

  const cerrar = () => {
    if (!guardando) onClose();
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={cerrar}>
      <Pressable style={styles.fondo} onPress={cerrar}>
        <Pressable style={styles.caja} onPress={() => {}}>
          <ScrollView contentContainerStyle={styles.modalContenido} keyboardShouldPersistTaps="handled">
            <Text style={styles.modalTitulo}>Nueva reasignación</Text>
            <Text style={styles.sub}>
              La handheld destino trabaja la ruta en esas fechas (clientes, pedidos y consecutivos de la ruta);
              la handheld original no la pierde.
            </Text>
            <SelectField
              label="Ruta"
              value={rutaSel ? etiquetaRutaPlan(rutaSel) : 'Elegir ruta'}
              options={rutas.map(etiquetaRutaPlan)}
              onChange={(op) => {
                const r = rutas.find((x) => etiquetaRutaPlan(x) === op);
                setRuta(r?.RUTA ?? null);
                if (r && handheld === r.HANDHELD) setHandheld(null);
              }}
            />
            {rutaSel ? (
              <Text style={styles.sub}>
                Hoy es de {rutaSel.HANDHELD || '—'}
                {rutaSel.NOMBRE_VENDEDOR ? ` (${rutaSel.NOMBRE_VENDEDOR})` : ''}
              </Text>
            ) : null}
            <SelectField
              label="Handheld destino"
              value={handheld ? etiquetaHh(handheld) : 'Elegir handheld'}
              options={handhelds.map(etiquetaHh)}
              onChange={(op) => setHandheld(handhelds.find((h) => etiquetaHh(h) === op) ?? null)}
            />
            <View style={styles.fechasFila}>
              <CampoFecha etiqueta="Desde" valor={desde} onPress={() => setEligiendo('desde')} />
              <CampoFecha etiqueta="Hasta" valor={hasta} onPress={() => setEligiendo('hasta')} />
            </View>
            <Text style={styles.sub}>Máximo {MAX_DIAS} días.</Text>
            <Text style={styles.label}>Motivo (opcional)</Text>
            <TextInput
              value={motivo}
              onChangeText={setMotivo}
              maxLength={MAX_MOTIVO}
              placeholder="Vacaciones, incapacidad…"
              placeholderTextColor={colors.textDisabled}
              multiline
              style={styles.input}
            />
            {error ? <Text style={styles.errorModal}>{error}</Text> : null}
            <View style={styles.botones}>
              <Pressable onPress={cerrar} disabled={guardando} style={({ pressed }) => [styles.boton, pressed && styles.pressed]}>
                <Text style={styles.botonTexto}>Cancelar</Text>
              </Pressable>
              <Pressable
                onPress={guardar}
                disabled={guardando}
                style={({ pressed }) => [styles.boton, styles.botonPrimario, pressed && styles.pressed]}
              >
                {guardando ? (
                  <ActivityIndicator color={colors.onPrimary} />
                ) : (
                  <Text style={[styles.botonTexto, styles.botonTextoPrimario]}>Reasignar</Text>
                )}
              </Pressable>
            </View>
          </ScrollView>
        </Pressable>
      </Pressable>
      <CalendarioModal
        visible={Boolean(eligiendo)}
        value={(eligiendo === 'hasta' ? hasta : desde) || hoy}
        min={eligiendo === 'hasta' ? desde : hoy}
        max={eligiendo === 'hasta' ? maxHasta : undefined}
        onClose={() => setEligiendo(null)}
        onSelect={elegirFecha}
      />
    </Modal>
  );
}

function CampoFecha({ etiqueta, valor, onPress }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.fecha, pressed && styles.pressed]}>
      <Feather name="calendar" size={15} color={colors.primary} />
      <View>
        <Text style={styles.fechaEtiqueta}>{etiqueta}</Text>
        <Text style={styles.fechaValor}>{fechaDe(valor) || 'Elegir'}</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  centro: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.sm, padding: spacing.lg },
  contenido: { padding: spacing.md, gap: spacing.sm + 2 },
  fila: { flexDirection: 'row', gap: spacing.xs },
  chip: {
    paddingHorizontal: spacing.sm + 4,
    paddingVertical: 6,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
  },
  chipActivo: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipTexto: { fontSize: 13, fontWeight: '700', color: colors.textMuted },
  chipTextoActivo: { color: colors.onPrimary },
  nueva: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: colors.primary,
    borderRadius: radius.sm + 2,
    paddingVertical: spacing.sm + 2,
  },
  nuevaTexto: { fontSize: 14, fontWeight: '700', color: colors.onPrimary },
  deshabilitado: { opacity: 0.4 },
  tarjeta: {
    backgroundColor: colors.background,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    borderLeftWidth: 4,
    padding: spacing.sm + 4,
    gap: 4,
  },
  filaTitulo: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  ruta: { fontSize: 15, fontWeight: '800', color: colors.text },
  estado: { borderRadius: radius.pill, paddingHorizontal: spacing.sm, paddingVertical: 2 },
  estadoTexto: { fontSize: 11, fontWeight: '800' },
  hh: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  hhTexto: { fontSize: 14, fontWeight: '700', color: colors.text, flexShrink: 1 },
  sub: { fontSize: 12, fontWeight: '400', color: colors.textMuted },
  fechas: { fontSize: 13, color: colors.textMuted },
  fuerte: { fontWeight: '800', color: colors.text },
  pie: { fontSize: 11, color: colors.textDisabled },
  anular: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-end',
    gap: 4,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 6,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.error,
    minWidth: 90,
    justifyContent: 'center',
  },
  anularTexto: { fontSize: 13, fontWeight: '700', color: colors.error },
  cargando: { marginVertical: spacing.xl },
  vacio: { fontSize: 13, color: colors.textMuted, textAlign: 'center', paddingVertical: spacing.lg },
  error: { backgroundColor: colors.errorSoft, borderRadius: radius.sm, padding: spacing.sm + 2 },
  errorTexto: { fontSize: 13, color: colors.error },
  fondo: { flex: 1, backgroundColor: 'rgba(15, 23, 42, 0.45)', justifyContent: 'center', padding: spacing.lg },
  caja: { backgroundColor: colors.background, borderRadius: radius.md, maxHeight: '90%' },
  modalContenido: { padding: spacing.md, gap: spacing.sm },
  modalTitulo: { fontSize: 16, fontWeight: '800', color: colors.text },
  label: { fontSize: 12, fontWeight: '700', color: colors.textMuted, marginTop: spacing.xs },
  fechasFila: { flexDirection: 'row', gap: spacing.sm },
  fecha: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderRadius: radius.sm + 2,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: spacing.sm,
  },
  fechaEtiqueta: { fontSize: 11, color: colors.textMuted },
  fechaValor: { fontSize: 14, fontWeight: '700', color: colors.text },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: spacing.sm,
    fontSize: 14,
    color: colors.text,
    minHeight: 60,
    textAlignVertical: 'top',
  },
  errorModal: { fontSize: 13, color: colors.error },
  botones: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm },
  boton: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 44,
    borderRadius: radius.sm + 2,
    borderWidth: 1,
    borderColor: colors.border,
  },
  botonPrimario: { backgroundColor: colors.primary, borderColor: colors.primary },
  botonTexto: { fontSize: 14, fontWeight: '700', color: colors.text },
  botonTextoPrimario: { color: colors.onPrimary },
  pressed: { opacity: 0.75 },
});
