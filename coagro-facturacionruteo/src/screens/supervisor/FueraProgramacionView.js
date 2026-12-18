import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';

import CenteredHeader from '../../components/ui/CenteredHeader';
import AvisoTiempoReal from '../../components/supervisor/AvisoTiempoReal';
import FueraProgramacionCard from '../../components/supervisor/FueraProgramacionCard';
import { DIAS } from '../../components/supervisor/planificacion';
import { textoFecha } from '../../components/supervisor/formato';
import { getFueraProgramacion } from '../../services/supervisor';
import { colors, radius, spacing } from '../../theme';

// Supervisor > Tablero > "+N fuera de programación": clientes que los vendedores visitaron ese día pero
// que en su ruta están programados OTRO día de la semana (o que no están en la ruta), con el día que les
// tocaba. Mismos filtros que el tablero. Tocar una fila abre el detalle de esa ruta (onAbrirRuta).
// filtros: { fecha, esHoy, aviso, equipoId, vendedor } (del tablero).
export default function FueraProgramacionView({ filtros, onBack, onAbrirRuta, onAuthError, activa = true }) {
  const [estado, setEstado] = useState({ datos: null, sinConexion: false, cargando: true, refrescando: false, error: '' });
  const consulta = useRef(0);

  // Con una ruta abierta encima, el atrás lo maneja esa pantalla.
  useEffect(() => {
    if (!activa) return undefined;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onBack();
      return true;
    });
    return () => sub.remove();
  }, [activa, onBack]);

  const { fecha, equipoId, vendedor } = filtros;
  const cargar = useCallback(
    async (refrescando = false) => {
      const id = ++consulta.current;
      setEstado((s) => ({ ...s, cargando: !refrescando, refrescando, error: '' }));
      try {
        const { result, sinConexion } = await getFueraProgramacion({ fecha, equipoId, vendedor });
        if (id !== consulta.current) return;
        setEstado({ datos: result, sinConexion, cargando: false, refrescando: false, error: '' });
      } catch (e) {
        if (id !== consulta.current || onAuthError(e)) return;
        setEstado((s) => ({
          ...s,
          cargando: false,
          refrescando: false,
          error: e?.message || 'No se pudieron consultar las visitas fuera de programación.',
        }));
      }
    },
    [fecha, equipoId, vendedor, onAuthError]
  );

  useEffect(() => {
    cargar();
  }, [cargar]);

  const { datos, sinConexion, cargando, refrescando, error } = estado;
  const clientes = useMemo(() => datos?.clientes ?? [], [datos]);
  const fechaVista = datos?.fecha ?? fecha;
  const diaVisto = DIAS[datos?.diaSemana];
  const sinRuta = clientes.filter((c) => !c.DIAS?.length).length;

  return (
    <View style={styles.root}>
      <CenteredHeader
        title="Fuera de programación"
        subtitle={fechaVista ? textoFecha(fechaVista).toUpperCase() : undefined}
        onBack={onBack}
      />
      <AvisoTiempoReal aviso={datos?.aviso ?? filtros.aviso} generado={datos?.generado} sinConexion={sinConexion} />
      <ScrollView
        contentContainerStyle={styles.contenido}
        refreshControl={
          <RefreshControl refreshing={refrescando} onRefresh={() => cargar(true)} colors={[colors.primary]} />
        }
      >
        <View style={styles.tarjeta}>
          <Text style={styles.valor}>{datos?.total ?? clientes.length}</Text>
          <Text style={styles.explicacion}>
            Clientes visitados {diaVisto ? `el ${diaVisto.toLowerCase()}` : 'ese día'} que en su ruta están
            programados otro día, o cuya ruta no toca esta semana. "Le tocaba" es el día (o días) en que sí
            están programados.
            {sinRuta ? ` ${sinRuta} no ${sinRuta === 1 ? 'está' : 'están'} en la ruta.` : ''}
          </Text>
          <Text style={styles.nota}>Toca un cliente para ver el detalle de su ruta.</Text>
        </View>

        {error ? (
          <View style={styles.error}>
            <Text style={styles.errorTexto}>{error}</Text>
          </View>
        ) : null}

        {cargando ? (
          <ActivityIndicator color={colors.primary} style={styles.cargando} />
        ) : datos ? (
          clientes.length ? (
            clientes.map((c) => (
              <FueraProgramacionCard
                key={`${c.RUTA}|${c.CLIENTE}`}
                cliente={c}
                onPress={() =>
                  onAbrirRuta(
                    { RUTA: c.RUTA, DESCRIPCION: c.DESCRIPCION_RUTA },
                    { fecha: datos.fecha, esHoy: datos.esHoy, aviso: datos.aviso }
                  )
                }
              />
            ))
          ) : (
            <Text style={styles.vacio}>No hay visitas fuera de programación.</Text>
          )
        ) : null}
      </ScrollView>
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
  valor: { fontSize: 24, fontWeight: '800', color: colors.text },
  explicacion: { fontSize: 13, color: colors.textMuted },
  nota: { fontSize: 11, color: colors.textDisabled, fontStyle: 'italic' },
  cargando: { marginVertical: spacing.xl },
  vacio: { fontSize: 13, color: colors.textMuted, textAlign: 'center', paddingVertical: spacing.lg },
  error: { backgroundColor: colors.errorSoft, borderRadius: radius.sm, padding: spacing.sm + 2 },
  errorTexto: { fontSize: 13, color: colors.error },
});
