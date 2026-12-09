import { useEffect, useMemo, useRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { COLOR_PENDIENTE, coordenada, ESTADOS_VISITA } from './formato';
import { cargarMapas } from '../../services/modulosNativos';
import { colors, radius } from '../../theme';

// react-native-maps solo si el APK lo trae y tiene API key (services/modulosNativos); si no, null y la
// pantalla muestra solo las listas.
const Mapas = cargarMapas();
export const MAPA_DISPONIBLE = Boolean(Mapas);

const PADDING = { top: 50, right: 40, bottom: 50, left: 40 };

// Mapa de un vendedor en el día: recorrido punteado (visitas con GPS en su orden), marcadores numerados
// por estado (verde OK, naranja fuera de ubicación, azul cliente sin ubicación), en las fuera de
// ubicación un punto gris en la ubicación guardada del cliente con una línea fina hasta la visita, y
// los pendientes en gris con su ORDEN. Las visitas SIN_GPS no se dibujan. Se encuadra para que se vean
// todas. Al tocar un marcador llama onSelect({ tipo: 'visita' | 'pendiente', item }).
// enfocar: { latitude, longitude } para centrar (al elegir un caso en la lista).
export default function MapaVisitas({ visitas = [], pendientes = [], seleccion, onSelect, enfocar }) {
  const mapa = useRef(null);

  const puntos = useMemo(() => {
    const conGps = visitas
      .map((v) => ({ v, c: coordenada(v.LATITUD, v.LONGITUD) }))
      .filter((x) => x.c && x.v.estado !== 'SIN_GPS')
      .sort((a, b) => (a.v.orden ?? 0) - (b.v.orden ?? 0));
    const pend = pendientes.map((p) => ({ p, c: coordenada(p.LATITUD, p.LONGITUD) })).filter((x) => x.c);
    const clientesFuera = conGps
      .filter((x) => x.v.estado === 'FUERA_UBICACION')
      .map((x) => ({ ...x, cli: coordenada(x.v.cliente?.LATITUD, x.v.cliente?.LONGITUD) }))
      .filter((x) => x.cli);
    return { conGps, pend, clientesFuera };
  }, [visitas, pendientes]);

  const todas = useMemo(
    () => [...puntos.conGps.map((x) => x.c), ...puntos.pend.map((x) => x.c), ...puntos.clientesFuera.map((x) => x.cli)],
    [puntos]
  );

  const encuadrar = () => {
    if (!mapa.current || !todas.length) return;
    if (todas.length === 1) {
      mapa.current.animateToRegion({ ...todas[0], latitudeDelta: 0.01, longitudeDelta: 0.01 }, 300);
    } else {
      mapa.current.fitToCoordinates(todas, { edgePadding: PADDING, animated: true });
    }
  };

  // Datos nuevos (otro vendedor, otra fecha): se vuelve a encuadrar.
  useEffect(() => {
    encuadrar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [todas]);

  useEffect(() => {
    if (enfocar && mapa.current) {
      mapa.current.animateToRegion({ ...enfocar, latitudeDelta: 0.006, longitudeDelta: 0.006 }, 300);
    }
  }, [enfocar]);

  if (!Mapas) return null;
  const { default: MapView, Marker, Polyline } = Mapas;
  const esSel = (tipo, item) => seleccion?.tipo === tipo && seleccion.item === item;

  return (
    <MapView ref={mapa} style={StyleSheet.absoluteFill} onMapReady={encuadrar} toolbarEnabled={false}>
      {puntos.conGps.length > 1 ? (
        <Polyline
          coordinates={puntos.conGps.map((x) => x.c)}
          strokeColor={colors.primaryDark}
          strokeWidth={3}
          lineDashPattern={[10, 8]}
        />
      ) : null}

      {puntos.clientesFuera.map((x) => (
        <Polyline
          key={`linea|${x.v.orden}`}
          coordinates={[x.cli, x.c]}
          strokeColor={COLOR_PENDIENTE}
          strokeWidth={1}
        />
      ))}
      {puntos.clientesFuera.map((x) => (
        <Marker
          key={`cli|${x.v.orden}`}
          coordinate={x.cli}
          anchor={{ x: 0.5, y: 0.5 }}
          onPress={() => onSelect({ tipo: 'visita', item: x.v })}
        >
          <View style={styles.puntoCliente} />
        </Marker>
      ))}

      {puntos.pend.map((x) => (
        <Marker
          key={`pend|${x.p.RUTA}|${x.p.CLIENTE}`}
          coordinate={x.c}
          anchor={{ x: 0.5, y: 0.5 }}
          onPress={() => onSelect({ tipo: 'pendiente', item: x.p })}
        >
          <Numero texto={x.p.ORDEN} color={COLOR_PENDIENTE} activo={esSel('pendiente', x.p)} hueco />
        </Marker>
      ))}

      {puntos.conGps.map((x) => (
        <Marker
          key={`vis|${x.v.orden}`}
          coordinate={x.c}
          anchor={{ x: 0.5, y: 0.5 }}
          onPress={() => onSelect({ tipo: 'visita', item: x.v })}
        >
          <Numero
            texto={x.v.orden}
            color={(ESTADOS_VISITA[x.v.estado] ?? ESTADOS_VISITA.OK).color}
            activo={esSel('visita', x.v)}
          />
        </Marker>
      ))}
    </MapView>
  );
}

// Círculo con número. hueco: borde de color y fondo blanco (pendientes).
function Numero({ texto, color, activo, hueco = false }) {
  return (
    <View
      style={[
        styles.numero,
        hueco ? { backgroundColor: colors.background, borderColor: color } : { backgroundColor: color },
        activo && styles.numeroActivo,
      ]}
    >
      <Text style={[styles.numeroTexto, hueco && { color }]}>{texto ?? ''}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  numero: {
    minWidth: 26,
    height: 26,
    paddingHorizontal: 4,
    borderRadius: radius.pill,
    borderWidth: 2,
    borderColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  numeroActivo: { transform: [{ scale: 1.25 }], borderColor: colors.text },
  numeroTexto: { fontSize: 12, fontWeight: '800', color: colors.onPrimary },
  puntoCliente: {
    width: 12,
    height: 12,
    borderRadius: radius.pill,
    backgroundColor: COLOR_PENDIENTE,
    borderWidth: 2,
    borderColor: colors.background,
  },
});
