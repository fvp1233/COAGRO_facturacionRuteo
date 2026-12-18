import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';

import SelectField from '../../components/ui/SelectField';
import Copyright from '../../components/ui/Copyright';
import AvisoTiempoReal from '../../components/supervisor/AvisoTiempoReal';
import { FranjaAlerta } from '../../components/supervisor/AlertaCard';
import FechaSelector from '../../components/supervisor/FechaSelector';
import TotalesTablero from '../../components/supervisor/TotalesTablero';
import VendedorTablero from '../../components/supervisor/VendedorTablero';
import { hoyDispositivo } from '../../components/supervisor/formato';
import { getTablero } from '../../services/supervisor';
import { colors, radius, spacing } from '../../theme';

const TODOS_EQUIPOS = 'Todos los equipos';
const TODOS_VENDEDORES = 'Todos los vendedores';

const etiquetaEquipo = (e) => e.NOMBRE || `Equipo ${e.ID}`;
const etiquetaVendedor = (v) => (v.NOMBRE ? `${v.NOMBRE} (${v.VENDEDOR})` : String(v.VENDEDOR));

// Supervisor > Tablero: avance del día de los vendedores de sus equipos (GET /fr/supervisor/tablero).
// Arriba la fecha (hoy por defecto) y los filtros de equipo y vendedor (salen del alcance); luego las
// tarjetas de totales y la lista de vendedores, que se expanden con sus rutas. El aviso de "no es
// tiempo real" queda fijo arriba. Pull-to-refresh vuelve a consultar; sin red se muestra la última
// respuesta guardada de la misma fecha + filtros (services/supervisor).
// alcance: result de /fr/supervisor/alcance. onAbrirRuta(ruta, { fecha, esHoy, aviso }).
// onVerFuera({ fecha, esHoy, aviso, equipoId, vendedor }): abre las visitas fuera de programación con los
// mismos filtros del tablero. onVerPedidos({ ...mismos datos, tipo: 'F' | 'C' }): abre los pedidos o las
// cotizaciones del día. onVerHandhelds({ vendedor }): abre las handhelds encima del tablero con ese vendedor.
// onAuthError(e): true si fue un 401 y ya se cerró la sesión.
// alertaAlta: primera alerta ALTA (SupervisorHomeScreen); viendo hoy se muestra en una franja debajo del
// resumen del día y al tocarla se llama onAbrirAlerta(alerta).
// semanaDelMes (1..4): las rutas que no tocan esa semana salen en gris en cada vendedor (VendedorTablero).
export default function TableroView({
  alcance,
  onAbrirRuta,
  onVerFuera,
  onVerPedidos,
  onVerHandhelds,
  onAuthError,
  alertaAlta,
  onAbrirAlerta,
}) {
  // null = hoy según el servidor (no se manda ?fecha=).
  const [fecha, setFecha] = useState(null);
  const [equipoId, setEquipoId] = useState(null);
  const [vendedor, setVendedor] = useState(null);
  const [hoyServidor, setHoyServidor] = useState(null);
  const [estado, setEstado] = useState({ datos: null, sinConexion: false, cargando: true, refrescando: false, error: '' });
  const consulta = useRef(0);

  const equipos = useMemo(() => alcance?.equipos ?? [], [alcance]);
  // Vendedores del equipo elegido, sin repetir (un vendedor puede venir con varios periodos).
  const vendedores = useMemo(() => {
    const vistos = new Set();
    return (alcance?.vendedores ?? []).filter((v) => {
      if (equipoId != null && String(v.EQUIPO_ID) !== String(equipoId)) return false;
      if (vistos.has(v.VENDEDOR)) return false;
      vistos.add(v.VENDEDOR);
      return true;
    });
  }, [alcance, equipoId]);

  const cargar = useCallback(
    async (refrescando = false) => {
      const id = ++consulta.current;
      // Al cambiar fecha o filtros se limpia lo anterior (era de otra consulta); al refrescar se deja.
      setEstado((s) => ({ ...s, datos: refrescando ? s.datos : null, cargando: !refrescando, refrescando, error: '' }));
      try {
        const { result, sinConexion } = await getTablero({ fecha, equipoId, vendedor });
        if (id !== consulta.current) return;
        if (result?.esHoy && result.fecha) setHoyServidor(result.fecha);
        setEstado({ datos: result, sinConexion, cargando: false, refrescando: false, error: '' });
      } catch (e) {
        if (id !== consulta.current || onAuthError(e)) return;
        setEstado((s) => ({
          ...s,
          cargando: false,
          refrescando: false,
          error: e?.message || 'No se pudo consultar el tablero.',
        }));
      }
    },
    [fecha, equipoId, vendedor, onAuthError]
  );

  useEffect(() => {
    cargar();
  }, [cargar]);

  const { datos, sinConexion, cargando, refrescando, error } = estado;
  const maxFecha = hoyServidor ?? hoyDispositivo();
  const fechaMostrada = fecha ?? datos?.fecha ?? maxFecha;
  // Elegir el día de hoy equivale a "Hoy" (sin ?fecha=), así comparte la misma copia guardada.
  const elegirFecha = (clave) => setFecha(clave === hoyServidor ? null : clave);

  const equipoSel = equipos.find((e) => String(e.ID) === String(equipoId));
  const vendedorSel = vendedores.find((v) => String(v.VENDEDOR) === String(vendedor));
  const listaVendedores = datos?.vendedores ?? [];
  // Filtros con que se abren las listas del día (pedidos, cotizaciones).
  const filtrosDia = { fecha: datos?.fecha, esHoy: datos?.esHoy, aviso: datos?.aviso, equipoId, vendedor };

  return (
    <View style={styles.root}>
      <AvisoTiempoReal aviso={datos?.aviso} generado={datos?.generado} sinConexion={sinConexion} />
      <ScrollView
        contentContainerStyle={styles.contenido}
        refreshControl={
          <RefreshControl refreshing={refrescando} onRefresh={() => cargar(true)} colors={[colors.primary]} />
        }
      >
        <FechaSelector
          value={fechaMostrada}
          max={maxFecha}
          esHoy={fecha == null}
          onChange={elegirFecha}
          onHoy={() => setFecha(null)}
        />
        <View style={styles.filtros}>
          <SelectField
            label="Equipo"
            style={styles.filtro}
            value={equipoSel ? etiquetaEquipo(equipoSel) : TODOS_EQUIPOS}
            options={[TODOS_EQUIPOS, ...equipos.map(etiquetaEquipo)]}
            onChange={(op) => {
              setEquipoId(equipos.find((e) => etiquetaEquipo(e) === op)?.ID ?? null);
              setVendedor(null);
            }}
          />
          <SelectField
            label="Vendedor"
            style={styles.filtro}
            value={vendedorSel ? etiquetaVendedor(vendedorSel) : TODOS_VENDEDORES}
            options={[TODOS_VENDEDORES, ...vendedores.map(etiquetaVendedor)]}
            onChange={(op) => setVendedor(vendedores.find((v) => etiquetaVendedor(v) === op)?.VENDEDOR ?? null)}
          />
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
            <TotalesTablero
              totales={datos.totales}
              esHoy={datos.esHoy}
              onVerFuera={
                onVerFuera
                  ? () => onVerFuera({ fecha: datos.fecha, esHoy: datos.esHoy, aviso: datos.aviso, equipoId, vendedor })
                  : undefined
              }
              onVerPedidos={onVerPedidos ? () => onVerPedidos({ ...filtrosDia, tipo: 'F' }) : undefined}
              onVerCotizaciones={onVerPedidos ? () => onVerPedidos({ ...filtrosDia, tipo: 'C' }) : undefined}
              onVerHandhelds={onVerHandhelds ? () => onVerHandhelds({ vendedor }) : undefined}
            />
            {alertaAlta && fecha == null ? (
              <FranjaAlerta alerta={alertaAlta} onPress={() => onAbrirAlerta?.(alertaAlta)} />
            ) : null}
            <Text style={styles.seccion}>
              Vendedores ({listaVendedores.length})
              {datos.semanaDelMes ? <Text style={styles.semana}>  ·  Semana {datos.semanaDelMes} del mes</Text> : null}
            </Text>
            {listaVendedores.length ? (
              listaVendedores.map((v) => (
                <VendedorTablero
                  key={`${v.EQUIPO_ID}|${v.VENDEDOR}`}
                  vendedor={v}
                  esHoy={datos.esHoy !== false}
                  onAbrirRuta={(r) =>
                    onAbrirRuta(r, { fecha: datos.fecha, esHoy: datos.esHoy, aviso: datos.aviso })
                  }
                />
              ))
            ) : (
              <Text style={styles.vacio}>No hay vendedores para estos filtros.</Text>
            )}
          </>
        ) : null}
        <Copyright />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  contenido: { padding: spacing.md, gap: spacing.sm + 4 },
  filtros: { flexDirection: 'row', gap: spacing.sm },
  filtro: { flex: 1 },
  cargando: { marginVertical: spacing.xl },
  seccion: { fontSize: 14, fontWeight: '700', color: colors.text, marginTop: spacing.sm },
  semana: { fontSize: 12, fontWeight: '600', color: colors.textMuted },
  vacio: { fontSize: 13, color: colors.textMuted, textAlign: 'center', paddingVertical: spacing.lg },
  error: { backgroundColor: colors.errorSoft, borderRadius: radius.sm, padding: spacing.sm + 2 },
  errorTexto: { fontSize: 13, color: colors.error },
});
