import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';

import CenteredHeader from '../../components/ui/CenteredHeader';
import SelectField from '../../components/ui/SelectField';
import {
  actualizarClientePotencial,
  CAMPOS_POTENCIAL,
  crearClientePotencial,
  DIAS_SEMANA,
  getCatalogosPotencial,
  getValoresPotencial,
  validarPotencial,
} from '../../repositories/clientesPotenciales';
import { getRutaActiva } from '../../repositories/rutaActiva';
import { buscarUbicacion, textoPrecision } from '../../services/gps';
import { departamentosDe, distritosDe, municipiosDe, PAIS_DIVISION_DEFECTO } from '../../utils/divisiones';
import { colors, radius, spacing } from '../../theme';

const SIN_SELECCION = 'Seleccionar';
const NINGUNO = '(Ninguno)';

// Día de hoy como 1 = lunes … 7 = domingo.
const diaDeHoy = () => ((new Date().getDay() + 6) % 7) + 1;

const etiqueta = (o) =>
  o.descripcion && o.descripcion !== o.codigo ? `${o.codigo} - ${o.descripcion}` : String(o.codigo ?? '');

const VACIO = Object.fromEntries(Object.keys(CAMPOS_POTENCIAL).map((c) => [c, '']));

// Alta de un cliente potencial (funciona sin conexión): se guarda en el equipo, aparece de inmediato en la
// ruta y el día elegidos y se sube en el siguiente envío (clientesPotenciales). Al abrir se empieza a
// buscar la ubicación con el GPS: al guardar se usa la mejor lectura que haya (si hay).
// codigo: si viene, se corrige el alta SIN ENVIAR de ese cliente (la ruta no cambia).
// onGuardado({ codigo, nombre, ruta, dia }) al guardar.
export default function ClientePotencialView({ codigo = null, rutaInicial = null, onBack, onGuardado }) {
  const insets = useSafeAreaInsets();
  const edicion = Boolean(codigo);
  const [catalogos, setCatalogos] = useState(null);
  const [valores, setValores] = useState({ ...VACIO, RUTA: rutaInicial ?? '', DIA: diaDeHoy() });
  const [errores, setErrores] = useState({});
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);
  // GPS: { ubicacion (la mejor hasta ahora) | null, buscando, motivo }.
  const [gps, setGps] = useState({ ubicacion: null, buscando: !edicion, motivo: null });
  const detenerGps = useRef(null);

  useEffect(() => {
    let cancelado = false;
    (async () => {
      try {
        const cat = await getCatalogosPotencial();
        let inicial = null;
        if (edicion) inicial = await getValoresPotencial(codigo);
        else if (!rutaInicial) inicial = { RUTA: (await getRutaActiva())?.codigo ?? cat.rutas[0]?.codigo ?? '' };
        if (cancelado) return;
        setCatalogos(cat);
        if (inicial) setValores((v) => ({ ...v, ...inicial }));
      } catch (e) {
        if (!cancelado) setError(e?.message || 'No se pudo leer la base local.');
      }
    })();
    return () => {
      cancelado = true;
    };
  }, [codigo, edicion, rutaInicial]);

  // Ubicación al crear (solo en el alta nueva). Se detiene al salir de la pantalla.
  useEffect(() => {
    if (edicion) return undefined;
    detenerGps.current = buscarUbicacion({
      onAvance: (u) => setGps((g) => ({ ...g, ubicacion: u })),
      onFin: (u, motivo) => setGps({ ubicacion: u, buscando: false, motivo: u ? null : motivo }),
    });
    return () => detenerGps.current?.();
  }, [edicion]);

  const cambiar = (campo, valor) => {
    setValores((v) => {
      const nuevo = { ...v, [campo]: valor };
      // Divisiones encadenadas: al cambiar una se limpian las de abajo.
      if (campo === 'DIVISION_GEOGRAFICA1' && v[campo] !== valor) {
        nuevo.DIVISION_GEOGRAFICA2 = '';
        nuevo.DIVISION_GEOGRAFICA3 = '';
      }
      if (campo === 'DIVISION_GEOGRAFICA2' && v[campo] !== valor) nuevo.DIVISION_GEOGRAFICA3 = '';
      return nuevo;
    });
    setErrores((e) => (e[campo] ? { ...e, [campo]: undefined } : e));
  };

  const listas = useMemo(() => {
    if (!catalogos) return null;
    const pais = PAIS_DIVISION_DEFECTO;
    return {
      departamentos: departamentosDe(catalogos.departamentos, pais),
      municipios: municipiosDe(catalogos.municipios, pais, valores.DIVISION_GEOGRAFICA1),
      distritos: distritosDe(catalogos.distritos, pais, valores.DIVISION_GEOGRAFICA1, valores.DIVISION_GEOGRAFICA2),
    };
  }, [catalogos, valores.DIVISION_GEOGRAFICA1, valores.DIVISION_GEOGRAFICA2]);

  const guardar = async () => {
    if (guardando) return;
    const { errores: nuevos } = validarPotencial(valores);
    if (Object.keys(nuevos).length) {
      setErrores(nuevos);
      Alert.alert('Revisa los datos', Object.values(nuevos).join('\n'));
      return;
    }
    setGuardando(true);
    try {
      if (edicion) {
        await actualizarClientePotencial(codigo, valores);
        onGuardado?.({ codigo, nombre: valores.NOM_CLT.trim(), ruta: valores.RUTA, dia: Number(valores.DIA) });
      } else {
        detenerGps.current?.();
        const creado = await crearClientePotencial(valores, gps.ubicacion);
        onGuardado?.(creado);
      }
    } catch (e) {
      setGuardando(false);
      Alert.alert('No se guardó el cliente potencial', e?.message || 'No se pudo guardar en la base local.');
    }
  };

  // Campo de texto con su largo máximo.
  const texto = (campo) => {
    const def = CAMPOS_POTENCIAL[campo];
    const err = errores[campo];
    return (
      <View key={campo}>
        <Text style={styles.label}>
          {def.etiqueta}
          {def.requerido ? <Text style={styles.requerido}> *</Text> : null}
        </Text>
        <TextInput
          style={[styles.input, def.multilinea && styles.inputMulti, err && styles.inputError]}
          value={String(valores[campo] ?? '')}
          onChangeText={(t) => cambiar(campo, t)}
          maxLength={def.largo}
          multiline={Boolean(def.multilinea)}
          keyboardType={def.teclado ?? 'default'}
          autoCapitalize={def.correo ? 'none' : 'sentences'}
          autoCorrect={!def.correo}
          placeholder={def.etiqueta}
          placeholderTextColor={colors.textDisabled}
        />
        {err ? <Text style={styles.error}>{err}</Text> : null}
      </View>
    );
  };

  // Selector de catálogo. opcional: agrega "(Ninguno)" para dejarlo vacío.
  const selector = (label, valor, opciones, onCambio, { err, opcional = true, ayuda } = {}) => {
    const actual = opciones.find((o) => String(o.codigo) === String(valor ?? ''));
    const textos = [...(opcional ? [NINGUNO] : []), ...opciones.map(etiqueta)];
    return (
      <View>
        <SelectField
          label={label}
          value={actual ? etiqueta(actual) : valor ? String(valor) : SIN_SELECCION}
          options={textos}
          onChange={(t) => onCambio(t === NINGUNO ? null : opciones.find((o) => etiqueta(o) === t) ?? null)}
        />
        {!opciones.length && ayuda ? <Text style={styles.ayuda}>{ayuda}</Text> : null}
        {err ? <Text style={styles.error}>{err}</Text> : null}
      </View>
    );
  };

  const sinCatalogo = 'Sin opciones en el equipo. Descarga los catálogos en Datos > Cargar datos.';

  return (
    <View style={[styles.root, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
      <StatusBar style="dark" />
      <CenteredHeader
        title={edicion ? 'Corregir cliente potencial' : 'Nuevo cliente potencial'}
        info={
          'Registra un cliente provisional mientras facturación revisa su papeleo. Funciona sin conexión: queda en ' +
          'la ruta y el día elegidos y se envía con Datos > Enviar datos. Con un cliente potencial solo se hacen ' +
          'visitas y cotizaciones.'
        }
        onBack={onBack}
      />

      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {error ? <Text style={styles.warning}>{error}</Text> : null}
        {!catalogos && !error ? <ActivityIndicator color={colors.primary} style={styles.loading} /> : null}

        {catalogos ? (
          <>
            <View style={styles.card}>
              <Text style={styles.titulo}>Ruta y visita</Text>
              {edicion ? (
                <View>
                  <Text style={styles.label}>Ruta</Text>
                  <View style={styles.readonly}>
                    <Text style={styles.value}>{valores.RUTA}</Text>
                  </View>
                  <Text style={styles.ayuda}>La ruta no se cambia; el día sí.</Text>
                </View>
              ) : (
                selector('Ruta *', valores.RUTA, catalogos.rutas, (o) => cambiar('RUTA', o?.codigo ?? ''), {
                  err: errores.RUTA,
                  opcional: false,
                  ayuda: sinCatalogo,
                })
              )}
              {selector(
                'Día de visita *',
                valores.DIA,
                DIAS_SEMANA.map((d, i) => ({ codigo: i + 1, descripcion: d })),
                (o) => cambiar('DIA', o?.codigo ?? null),
                { err: errores.DIA, opcional: false }
              )}
            </View>

            <View style={styles.card}>
              <Text style={styles.titulo}>Datos del cliente</Text>
              {texto('NOM_CLT')}
              {texto('ALIAS')}
              {texto('DIR_CLT')}
              {texto('NOM_CTO')}
              {texto('NUM_TEL')}
              {texto('CORREO')}
            </View>

            <View style={styles.card}>
              <Text style={styles.titulo}>Datos fiscales</Text>
              {texto('CONTRIBUYENTE')}
              {texto('CODIGO')}
              {texto('RAZONSOCIAL')}
            </View>

            <View style={styles.card}>
              <Text style={styles.titulo}>Ubicación administrativa</Text>
              {selector(
                'Departamento',
                valores.DIVISION_GEOGRAFICA1,
                listas.departamentos,
                (o) => cambiar('DIVISION_GEOGRAFICA1', o?.codigo ?? ''),
                { err: errores.DIVISION_GEOGRAFICA1, ayuda: sinCatalogo }
              )}
              {selector(
                'Municipio',
                valores.DIVISION_GEOGRAFICA2,
                listas.municipios,
                (o) => cambiar('DIVISION_GEOGRAFICA2', o?.codigo ?? ''),
                {
                  err: errores.DIVISION_GEOGRAFICA2,
                  ayuda: valores.DIVISION_GEOGRAFICA1 ? sinCatalogo : 'Elige primero el departamento.',
                }
              )}
              {selector(
                'Distrito',
                valores.DIVISION_GEOGRAFICA3,
                listas.distritos,
                (o) => cambiar('DIVISION_GEOGRAFICA3', o?.codigo ?? ''),
                { ayuda: valores.DIVISION_GEOGRAFICA2 ? sinCatalogo : 'Elige primero el municipio.' }
              )}
            </View>

            <View style={styles.card}>
              <Text style={styles.titulo}>Encargados</Text>
              {texto('nomEncargadoCompras')}
              {texto('telEncargadoCompras')}
              {texto('nomEncargadoPagos')}
              {texto('telEncargadoPagos')}
            </View>

            {!edicion ? (
              <View style={styles.gps}>
                {gps.buscando ? <ActivityIndicator size="small" color={colors.primary} /> : (
                  <Feather name={gps.ubicacion ? 'map-pin' : 'alert-circle'} size={16} color={colors.textMuted} />
                )}
                <Text style={styles.gpsText}>
                  {gps.ubicacion
                    ? `Ubicación ${gps.buscando ? 'en curso' : 'lista'} (${textoPrecision(gps.ubicacion) || 'sin precisión'}): se guarda con el cliente.`
                    : gps.buscando
                      ? 'Buscando la ubicación con el GPS… Puedes guardar sin esperar.'
                      : `Sin ubicación: ${gps.motivo || 'no se obtuvo.'} Se puede asignar después en Ubicación.`}
                </Text>
              </View>
            ) : null}
          </>
        ) : null}
      </ScrollView>

      <View style={styles.bar}>
        <Pressable
          onPress={guardando ? undefined : onBack}
          style={({ pressed }) => [styles.btn, styles.btnSecundario, pressed && styles.pressed]}
        >
          <Text style={styles.btnSecundarioTexto}>Cancelar</Text>
        </Pressable>
        <Pressable
          onPress={catalogos ? guardar : undefined}
          style={({ pressed }) => [styles.btn, styles.btnPrimario, (pressed || guardando || !catalogos) && styles.pressed]}
        >
          {guardando ? (
            <ActivityIndicator color={colors.onPrimary} />
          ) : (
            <Text style={styles.btnPrimarioTexto}>{edicion ? 'Guardar corrección' : 'Guardar cliente'}</Text>
          )}
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
  content: { padding: spacing.md, gap: spacing.md },
  loading: { marginTop: spacing.lg },
  card: {
    backgroundColor: colors.background,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: spacing.sm + 4,
  },
  titulo: { fontSize: 14, fontWeight: '700', color: colors.text },
  label: { fontSize: 12, color: colors.textMuted, marginBottom: spacing.xs },
  requerido: { color: colors.primary, fontWeight: '700' },
  input: {
    minHeight: 42,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm + 2,
    backgroundColor: colors.background,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: spacing.sm,
    fontSize: 14,
    color: colors.text,
  },
  inputMulti: { minHeight: 72, textAlignVertical: 'top' },
  inputError: { borderColor: colors.error, backgroundColor: colors.errorSoft },
  readonly: {
    minHeight: 42,
    borderRadius: radius.sm + 2,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.sm + 2,
    justifyContent: 'center',
  },
  value: { fontSize: 14, color: colors.text },
  error: { fontSize: 12, color: colors.error, marginTop: spacing.xs },
  ayuda: { fontSize: 12, color: colors.textMuted, marginTop: spacing.xs },
  warning: {
    fontSize: 13,
    color: colors.error,
    backgroundColor: colors.errorSoft,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  gps: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.sm + 2,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
  },
  gpsText: { flex: 1, fontSize: 12, color: colors.textMuted },
  bar: {
    flexDirection: 'row',
    gap: spacing.sm,
    padding: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    backgroundColor: colors.background,
  },
  btn: {
    flex: 1,
    height: 46,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnSecundario: { backgroundColor: colors.surface },
  btnSecundarioTexto: { fontSize: 15, fontWeight: '600', color: colors.textMuted },
  btnPrimario: { backgroundColor: colors.primary },
  btnPrimarioTexto: { fontSize: 15, fontWeight: '700', color: colors.onPrimary },
  pressed: { opacity: 0.7 },
});
