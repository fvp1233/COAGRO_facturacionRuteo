import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';

import SelectField from '../../components/ui/SelectField';
import Toast, { useToast } from '../../components/ui/Toast';
import AvisoTiempoReal from '../../components/supervisor/AvisoTiempoReal';
import DispositivoCard from '../../components/supervisor/DispositivoCard';
import { SEMAFOROS, textoVersionApp } from '../../components/supervisor/formato';
import useConexion from '../../hooks/useConexion';
import { isNetworkError } from '../../services/api';
import { getDispositivos, getDispositivosGuardados, liberarHandheld } from '../../services/supervisor';
import { colors, radius, spacing } from '../../theme';

const TODOS_VENDEDORES = 'Todos los vendedores';
const etiquetaVendedor = (v) => (v.NOMBRE ? `${v.NOMBRE} (${v.VENDEDOR})` : String(v.VENDEDOR));

const textoLiberar = (hh) =>
  `Se desvinculará el equipo de la handheld ${hh}. El vendedor tendrá que volver a iniciar sesión, y el próximo equipo que inicie sesión con esa handheld se quedará con ella. ¿Continuar?`;

// Supervisor > Dispositivos: handhelds del alcance (GET /fr/supervisor/dispositivos) con su semáforo
// de sincronización, versión de la app frente a la publicada y quién sincronizó; permite liberar una
// handheld (desvincular el equipo). Al abrir la pestaña (activa) y con pull-to-refresh se consulta;
// mientras tanto (o sin red) se muestra la última respuesta guardada. Liberar requiere conexión.
// resaltar: { handheld, n } (desde una alerta): quita el filtro de vendedor, marca esa handheld y
// desplaza la lista hasta ella; n cambia en cada pedido.
// filtrar: { vendedor, n } (HandheldsTableroView, desde la tarjeta Handhelds del tablero): pone ese filtro de vendedor (null =
// todos); n cambia en cada pedido.
export default function DispositivosView({ alcance, activa, onAuthError, resaltar, filtrar }) {
  const conectado = useConexion();
  const [toast, mostrarToast] = useToast();
  const [vendedor, setVendedor] = useState(null);
  const [estado, setEstado] = useState({ datos: null, sinConexion: false, cargando: false, refrescando: false, error: '' });
  const [liberando, setLiberando] = useState(null);
  const [sinRed, setSinRed] = useState(false);
  const consulta = useRef(0);
  const enLinea = conectado && !sinRed;
  const scroll = useRef(null);
  // Posición (y) de cada tarjeta dentro de la lista, para desplazar hasta la resaltada.
  const posiciones = useRef({});
  const [resaltada, setResaltada] = useState(null);
  const desplazado = useRef(null);

  useEffect(() => {
    if (!filtrar) return;
    setVendedor(filtrar.vendedor ?? null);
    setResaltada(null);
  }, [filtrar]);

  useEffect(() => {
    if (!resaltar?.handheld) return;
    setVendedor(null);
    setResaltada(String(resaltar.handheld));
    desplazado.current = null;
  }, [resaltar]);

  // Si la tarjeta ya estaba dibujada (su onLayout no vuelve a dispararse), se desplaza aquí.
  useEffect(() => {
    const y = resaltada ? posiciones.current[resaltada] : undefined;
    if (y == null || desplazado.current === resaltada) return;
    desplazado.current = resaltada;
    scroll.current?.scrollTo({ y: Math.max(0, y - spacing.md), animated: true });
  }, [resaltada, resaltar]);

  const vendedores = useMemo(() => {
    const vistos = new Set();
    return (alcance?.vendedores ?? []).filter((v) => !vistos.has(v.VENDEDOR) && vistos.add(v.VENDEDOR));
  }, [alcance]);
  const nombreVendedor = useCallback(
    (codigo) => vendedores.find((v) => String(v.VENDEDOR) === String(codigo))?.NOMBRE || String(codigo ?? ''),
    [vendedores]
  );

  // services/supervisor.consultar ya devuelve la copia guardada si no hay red (sinConexion).
  const cargar = useCallback(
    async (refrescando = false) => {
      const id = ++consulta.current;
      setEstado((s) => ({ ...s, cargando: !refrescando && !s.datos, refrescando, error: '' }));
      // Sin nada en pantalla: primero la última respuesta guardada (abre rápido), luego la del servidor.
      if (!refrescando) {
        const copia = await getDispositivosGuardados({ vendedor });
        if (id !== consulta.current) return;
        if (copia) setEstado((s) => (s.datos ? s : { ...s, datos: copia, cargando: false }));
      }
      try {
        const { result, sinConexion } = await getDispositivos({ vendedor });
        if (id !== consulta.current) return;
        setSinRed(sinConexion);
        setEstado({ datos: result, sinConexion, cargando: false, refrescando: false, error: '' });
      } catch (e) {
        if (id !== consulta.current || onAuthError(e)) return;
        if (isNetworkError(e)) setSinRed(true);
        setEstado((s) => ({
          ...s,
          cargando: false,
          refrescando: false,
          error: isNetworkError(e) ? 'Sin conexión y sin datos guardados.' : e?.message || 'No se pudo consultar los dispositivos.',
        }));
      }
    },
    [vendedor, onAuthError]
  );

  // Al abrir la pestaña y al cambiar el vendedor; el cambio de vendedor limpia lo anterior.
  const vendedorAnterior = useRef(vendedor);
  useEffect(() => {
    if (!activa) return;
    if (vendedorAnterior.current !== vendedor) {
      vendedorAnterior.current = vendedor;
      setEstado((s) => ({ ...s, datos: null }));
    }
    cargar();
  }, [activa, vendedor, cargar]);

  // Volvió la conexión después de un fallo de red: se refresca solo.
  useEffect(() => {
    if (activa && conectado && sinRed) cargar(true);
    // solo cuando cambia la conexión
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conectado]);

  const liberar = (d) => {
    if (!enLinea || liberando) return;
    Alert.alert('Liberar handheld', textoLiberar(d.HANDHELD), [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Liberar',
        style: 'destructive',
        onPress: async () => {
          setLiberando(d.HANDHELD);
          try {
            await liberarHandheld(d.HANDHELD);
            mostrarToast('Handheld liberada');
            await cargar(true);
          } catch (e) {
            if (onAuthError(e)) return;
            if (isNetworkError(e)) {
              setSinRed(true);
              Alert.alert('No se pudo liberar', 'Requiere conexión. Intenta de nuevo cuando tengas señal.');
            } else {
              Alert.alert('No se pudo liberar', e?.message || 'Intenta de nuevo.');
            }
          } finally {
            setLiberando(null);
          }
        },
      },
    ]);
  };

  const { datos, sinConexion, cargando, refrescando, error } = estado;
  const resumen = datos?.resumen ?? {};
  const dispositivos = datos?.dispositivos ?? [];
  const vendedorSel = vendedores.find((v) => String(v.VENDEDOR) === String(vendedor));

  return (
    <View style={styles.root}>
      <AvisoTiempoReal generado={datos?.generado} sinConexion={sinConexion} />
      <ScrollView
        ref={scroll}
        contentContainerStyle={styles.contenido}
        refreshControl={
          <RefreshControl refreshing={refrescando} onRefresh={() => cargar(true)} colors={[colors.primary]} />
        }
      >
        <SelectField
          label="Vendedor"
          value={vendedorSel ? etiquetaVendedor(vendedorSel) : TODOS_VENDEDORES}
          options={[TODOS_VENDEDORES, ...vendedores.map(etiquetaVendedor)]}
          onChange={(op) => setVendedor(vendedores.find((v) => etiquetaVendedor(v) === op)?.VENDEDOR ?? null)}
        />

        {datos ? (
          <View style={styles.resumen}>
            <View style={styles.version}>
              <Feather name="upload-cloud" size={16} color={colors.primary} />
              <View style={styles.flex}>
                <Text style={styles.versionTexto}>
                  {datos.versionPublicada
                    ? `Versión publicada: ${textoVersionApp(datos.versionPublicada)}`
                    : 'Sin datos de versión todavía'}
                </Text>
                {datos.versionPublicada && textoVersionApp(datos.versionPublicada) !== datos.versionPublicada ? (
                  <Text style={styles.versionCodigo}>{datos.versionPublicada}</Text>
                ) : null}
              </View>
            </View>
            <View style={styles.chips}>
              <Chip texto="Total" valor={resumen.total} />
              <Chip texto={SEMAFOROS.AL_DIA.label} valor={resumen.alDia} punto={SEMAFOROS.AL_DIA.color} />
              <Chip texto="Atrasadas" valor={resumen.atrasadas} punto={SEMAFOROS.ATRASADA.color} />
              <Chip texto={SEMAFOROS.SIN_SINCRONIZAR.label} valor={resumen.sinSincronizar} punto={SEMAFOROS.SIN_SINCRONIZAR.color} />
              <Chip texto="Actualizadas" valor={resumen.actualizadas} />
              <Chip texto="Desactualizadas" valor={resumen.desactualizadas} alerta={resumen.desactualizadas > 0} />
              <Chip texto="Sin versión" valor={resumen.sinVersion} />
            </View>
          </View>
        ) : null}

        {!enLinea ? (
          <View style={styles.sinRed}>
            <Feather name="wifi-off" size={14} color={colors.error} />
            <Text style={styles.sinRedTexto}>Sin conexión: no se puede liberar.</Text>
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
          dispositivos.length ? (
            dispositivos.map((d) => (
              <View
                key={d.HANDHELD}
                onLayout={(ev) => {
                  const y = ev.nativeEvent.layout.y;
                  posiciones.current[d.HANDHELD] = y;
                  // Una sola vez por pedido: después el usuario desplaza libremente.
                  if (String(d.HANDHELD) === resaltada && desplazado.current !== resaltada) {
                    desplazado.current = resaltada;
                    scroll.current?.scrollTo({ y: Math.max(0, y - spacing.md), animated: true });
                  }
                }}
                style={String(d.HANDHELD) === resaltada ? styles.resaltada : null}
              >
                <DispositivoCard
                  dispositivo={d}
                  nombreVendedor={nombreVendedor}
                  enLinea={enLinea}
                  liberando={liberando === d.HANDHELD}
                  onLiberar={() => liberar(d)}
                />
              </View>
            ))
          ) : (
            <Text style={styles.vacio}>No hay handhelds para mostrar.</Text>
          )
        ) : null}
      </ScrollView>
      <Toast mensaje={toast} />
    </View>
  );
}

function Chip({ texto, valor, punto, alerta = false }) {
  return (
    <View style={[styles.chip, alerta && styles.chipAlerta]}>
      {punto ? <View style={[styles.punto, { backgroundColor: punto }]} /> : null}
      <Text style={[styles.chipTexto, alerta && styles.chipTextoAlerta]}>
        {texto} <Text style={styles.chipValor}>{valor ?? 0}</Text>
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  contenido: { padding: spacing.md, gap: spacing.sm + 2 },
  resumen: {
    backgroundColor: colors.background,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    padding: spacing.sm + 4,
    gap: spacing.sm,
  },
  version: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  versionTexto: { fontSize: 14, fontWeight: '700', color: colors.text },
  versionCodigo: { fontSize: 11, color: colors.textMuted },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 4,
  },
  chipAlerta: { backgroundColor: colors.errorSoft, borderColor: colors.errorSoft },
  chipTexto: { fontSize: 12, color: colors.textMuted },
  chipTextoAlerta: { color: colors.error },
  chipValor: { fontWeight: '800', color: colors.text },
  punto: { width: 9, height: 9, borderRadius: radius.pill },
  sinRed: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  sinRedTexto: { fontSize: 12, fontWeight: '600', color: colors.error },
  cargando: { marginVertical: spacing.xl },
  resaltada: { borderRadius: radius.md + 3, borderWidth: 3, borderColor: colors.warning },
  vacio: { fontSize: 13, color: colors.textMuted, textAlign: 'center', paddingVertical: spacing.lg },
  error: { backgroundColor: colors.errorSoft, borderRadius: radius.sm, padding: spacing.sm + 2 },
  errorTexto: { fontSize: 13, color: colors.error },
});
