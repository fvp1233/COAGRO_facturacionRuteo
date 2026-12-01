import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';

import { buscarUbicacion, textoPrecision } from '../../services/gps';

import CenteredHeader from '../../components/ui/CenteredHeader';
import SelectField from '../../components/ui/SelectField';
import { getEfectividades } from '../../repositories/visitas';
import { colors, radius, spacing } from '../../theme';

const ACCENT = colors.primary;
const TIPOS_VISITA = ['Real', 'Telefónica'];

const pad = (n) => String(n).padStart(2, '0');

// DD/MM/YY
export function formatFecha(d) {
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${pad(d.getFullYear() % 100)}`;
}

// 9:45 PM
export function formatHora(d) {
  const h = d.getHours();
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${pad(d.getMinutes())} ${h < 12 ? 'AM' : 'PM'}`;
}

// Registro de visita del cliente. inicio = hora en que se abrió Validar; fin = hora en que se cerró.
// onGuardar(visita) recibe todos los datos para insertarlos (la inserción se conecta en el contenedor).
export default function VisitaRegistroView({ cliente, ruta, inicio, fin, onBack, onGuardar }) {
  const insets = useSafeAreaInsets();
  const [tipo, setTipo] = useState(TIPOS_VISITA[0]);
  // Estados de visita descargados del sistema en línea (EFECT_VISITA_RT): [{ codigo, descripcion }].
  const [estados, setEstados] = useState([]);
  const [estado, setEstado] = useState('');
  const [notas, setNotas] = useState('');
  const [editandoNotas, setEditandoNotas] = useState(false);
  // Ubicación más precisa hasta ahora ({ latitud, longitud, altitud, precision, tiempo }); se va
  // afinando mientras se busca. Funciona sin internet (services/gps).
  const [coords, setCoords] = useState(null);
  const [cargandoGps, setCargandoGps] = useState(false);
  const [errorGps, setErrorGps] = useState('');
  const detenerGps = useRef(null);

  const obtenerUbicacion = useCallback(() => {
    detenerGps.current?.();
    setCargandoGps(true);
    setErrorGps('');
    detenerGps.current = buscarUbicacion({
      onAvance: setCoords,
      onFin: (ubicacion, motivo) => {
        setCargandoGps(false);
        // Si ya había una lectura de antes (reintento), se conserva.
        if (!ubicacion && motivo) setErrorGps(motivo);
      },
    });
  }, []);

  useEffect(() => {
    obtenerUbicacion();
    return () => detenerGps.current?.();
  }, [obtenerUbicacion]);

  useEffect(() => {
    let cancelado = false;
    getEfectividades()
      .then((lista) => {
        if (cancelado) return;
        setEstados(lista);
        setEstado((actual) => actual || lista[0]?.descripcion || '');
      })
      .catch(() => {});
    return () => {
      cancelado = true;
    };
  }, []);

  const guardar = (sinUbicacion = false) => {
    const razon = estados.find((e) => e.descripcion === estado)?.codigo;
    if (!razon) {
      Alert.alert('Estado requerido', 'No hay estados de visita. Ve a Datos > Cargar datos para descargarlos.');
      return;
    }
    // Sin ubicación no se guarda en silencio: se puede esperar al GPS o guardar así a propósito.
    if (!coords && !sinUbicacion) {
      Alert.alert(
        'Sin ubicación',
        cargandoGps
          ? 'El GPS aún está buscando señal (sin internet puede tardar 1-2 minutos, mejor al aire libre). ¿Esperar o guardar la visita sin coordenadas?'
          : `${errorGps || 'No se obtuvo la ubicación.'}\n\n¿Intentar de nuevo o guardar la visita sin coordenadas?`,
        [
          cargandoGps
            ? { text: 'Esperar', style: 'cancel' }
            : { text: 'Reintentar', style: 'cancel', onPress: obtenerUbicacion },
          { text: 'Guardar sin ubicación', style: 'destructive', onPress: () => guardar(true) },
        ]
      );
      return;
    }
    detenerGps.current?.();
    onGuardar?.({
      cliente: cliente.codigo,
      ruta,
      fecha: fin,
      inicio,
      fin,
      tipo: tipo === 'Telefónica' ? 'T' : 'R',
      razon,
      estado,
      notas,
      ubicacion: coords,
    });
  };

  if (editandoNotas) {
    return (
      <View style={[styles.root, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
        <StatusBar style="dark" />
        <CenteredHeader info={'Escribe un comentario sobre la visita y toca Listo para volver.'} title="Notas de la visita" onBack={() => setEditandoNotas(false)} />
        <View style={styles.notesBody}>
          <TextInput
            style={styles.notesInput}
            multiline
            textAlignVertical="top"
            placeholder="Escribe una descripción o nota de la visita..."
            placeholderTextColor={colors.textDisabled}
            value={notas}
            onChangeText={setNotas}
            autoFocus
          />
        </View>
        <View style={styles.bar}>
          <ActionButton icon="check" label="Listo" onPress={() => setEditandoNotas(false)} primary />
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.root, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
      <StatusBar style="dark" />
      <CenteredHeader info={'Registra la visita al cliente: elige el tipo (real o telefónica) y el estado, y agrega notas si quieres. La ubicación se toma del GPS.'} title="Registro de visita" onBack={onBack} />

      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.card}>
          <Field label="Cliente" value={cliente.nombre} />
          <View style={styles.row}>
            <Field label="Fecha" value={formatFecha(fin)} style={styles.half} />
          </View>
          <View style={styles.row}>
            <Field label="Hora inicio" value={formatHora(inicio)} style={styles.half} />
            <Field label="Hora fin" value={formatHora(fin)} style={styles.half} />
          </View>
        </View>

        <View style={styles.card}>
          <SelectField label="Tipo de visita" value={tipo} options={TIPOS_VISITA} onChange={setTipo} />
          <SelectField
            label="Estado"
            value={estado || 'Sin estados (cargar datos)'}
            options={estados.map((e) => e.descripcion)}
            onChange={setEstado}
          />
        </View>

        <View style={styles.card}>
          <View style={styles.locHeader}>
            <Text style={styles.sectionTitle}>Ubicación actual</Text>
            <Pressable onPress={obtenerUbicacion} hitSlop={8} disabled={cargandoGps}>
              {cargandoGps ? (
                <ActivityIndicator size="small" color={ACCENT} />
              ) : (
                <Feather name="refresh-cw" size={16} color={ACCENT} />
              )}
            </Pressable>
          </View>
          {errorGps ? <Text style={styles.error}>{errorGps}</Text> : null}
          {cargandoGps ? (
            <Text style={styles.gpsInfo}>
              {coords
                ? `Afinando la ubicación (${textoPrecision(coords)})…`
                : 'Buscando señal GPS… Sin internet puede tardar 1-2 minutos; mejor al aire libre.'}
            </Text>
          ) : coords?.precision != null ? (
            <Text style={styles.gpsInfo}>Precisión {textoPrecision(coords)}</Text>
          ) : null}
          <View style={styles.row}>
            <Field label="Latitud" value={coords ? coords.latitud.toFixed(6) : '—'} style={styles.half} />
            <Field label="Longitud" value={coords ? coords.longitud.toFixed(6) : '—'} style={styles.half} />
          </View>
        </View>

        {notas ? (
          <View style={styles.card}>
            <Text style={styles.label}>Notas</Text>
            <Text style={styles.value}>{notas}</Text>
          </View>
        ) : null}
      </ScrollView>

      <View style={styles.bar}>
        <ActionButton icon="edit-3" label="Notas" onPress={() => setEditandoNotas(true)} />
        <ActionButton icon="check" label="Guardar" onPress={() => guardar()} primary />
      </View>
    </View>
  );
}

function Field({ label, value, style }) {
  return (
    <View style={style}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.readonly}>
        <Text style={styles.value} numberOfLines={2}>{value}</Text>
      </View>
    </View>
  );
}

function ActionButton({ icon, label, onPress, primary }) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.action, primary && styles.actionPrimary, pressed && styles.pressed]}
    >
      <Feather name={icon} size={22} color={primary ? colors.onPrimary : ACCENT} />
      <Text style={[styles.actionText, primary && styles.actionTextPrimary]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
  content: { padding: spacing.md, gap: spacing.md },
  card: {
    backgroundColor: colors.background,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: spacing.sm + 4,
  },
  row: { flexDirection: 'row', gap: spacing.sm },
  half: { flex: 1 },
  label: { fontSize: 12, color: colors.textMuted, marginBottom: spacing.xs },
  readonly: {
    minHeight: 42,
    borderRadius: radius.sm + 2,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.sm + 2,
    justifyContent: 'center',
    paddingVertical: spacing.sm,
  },
  value: { fontSize: 14, color: colors.text },
  locHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  sectionTitle: { fontSize: 14, fontWeight: '700', color: colors.text },
  error: { fontSize: 12, color: colors.error },
  gpsInfo: { fontSize: 12, color: colors.textMuted },
  bar: {
    flexDirection: 'row',
    gap: spacing.md,
    padding: spacing.md,
    backgroundColor: colors.background,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  action: {
    flex: 1,
    height: 48,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: ACCENT,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  actionPrimary: { backgroundColor: ACCENT },
  actionText: { fontSize: 15, fontWeight: '700', color: ACCENT },
  actionTextPrimary: { color: colors.onPrimary },
  pressed: { opacity: 0.8 },
  notesBody: { flex: 1, padding: spacing.md },
  notesInput: {
    flex: 1,
    backgroundColor: colors.background,
    borderRadius: radius.md,
    padding: spacing.md,
    fontSize: 15,
    color: colors.text,
  },
});
