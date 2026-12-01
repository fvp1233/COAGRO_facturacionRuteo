import * as Location from 'expo-location';

// Ubicación por GPS que funciona SIN internet.
//
// getCurrentPositionAsync espera poco: con internet el teléfono ubica rápido (redes Wi-Fi / celulares y
// GPS asistido), pero sin internet depende solo de los satélites, que tardan más en el primer fijo
// (de segundos hasta 1-2 minutos, mejor al aire libre), y la petición falla antes. Aquí se escucha el
// GPS de forma continua (watchPositionAsync) y se queda la lectura más precisa hasta llegar a la
// precisión buscada o al tiempo máximo.

// Precisión (metros) con la que se da por buena la ubicación y se deja de escuchar.
export const PRECISION_BUSCADA_M = 30;
// Tiempo máximo escuchando el GPS.
export const TIEMPO_MAX_GPS_MS = 120000;
// Una última posición conocida sirve de inicio si es reciente y razonable.
const MAX_EDAD_ULTIMA_MS = 2 * 60 * 1000;
const MAX_PRECISION_ULTIMA_M = 150;

const aUbicacion = (pos) => ({
  latitud: pos.coords.latitude,
  longitud: pos.coords.longitude,
  altitud: pos.coords.altitude ?? null,
  // Radio de error en metros (null si el equipo no lo da).
  precision: pos.coords.accuracy ?? null,
  tiempo: pos.timestamp,
});

const mejor = (a, b) => {
  if (!a) return b;
  if (!b) return a;
  return (b.precision ?? Infinity) <= (a.precision ?? Infinity) ? b : a;
};

// Empieza a buscar la ubicación. Devuelve detener() para cortar la búsqueda (p. ej. al salir de la
// pantalla). Callbacks:
//   onAvance(ubicacion): cada vez que hay una lectura igual o más precisa ({ latitud, longitud,
//     altitud, precision, tiempo }); la primera puede ser la última posición conocida.
//   onFin(ubicacion | null, motivo): terminó la búsqueda. ubicacion = la más precisa (null si no hubo
//     ninguna); motivo = texto del problema cuando no se obtuvo ninguna lectura.
export function buscarUbicacion({
  onAvance,
  onFin,
  precisionBuscada = PRECISION_BUSCADA_M,
  tiempoMax = TIEMPO_MAX_GPS_MS,
} = {}) {
  let terminado = false;
  let suscripcion = null;
  let timer = null;
  let actual = null;

  const terminar = (motivo = null) => {
    if (terminado) return;
    terminado = true;
    clearTimeout(timer);
    suscripcion?.remove();
    suscripcion = null;
    onFin?.(actual, actual ? null : motivo);
  };

  const recibir = (pos) => {
    if (terminado || !pos?.coords) return;
    const nueva = aUbicacion(pos);
    const elegida = mejor(actual, nueva);
    if (elegida !== actual) {
      actual = elegida;
      onAvance?.(actual);
    }
    if (actual.precision != null && actual.precision <= precisionBuscada) terminar();
  };

  (async () => {
    try {
      const permiso = await Location.requestForegroundPermissionsAsync();
      if (terminado) return;
      if (permiso.status !== 'granted') {
        terminar('Permiso de ubicación denegado. Actívalo en los ajustes de la app.');
        return;
      }
      if (!(await Location.hasServicesEnabledAsync())) {
        terminar('La ubicación del teléfono está apagada. Actívala (GPS) e intenta de nuevo.');
        return;
      }
      if (terminado) return;
      timer = setTimeout(
        () =>
          terminar(
            'No se encontró señal GPS. Sin internet el GPS puede tardar más: sal al aire libre, lejos de techos, e intenta de nuevo.'
          ),
        tiempoMax
      );
      // Arranque rápido con la última posición conocida, si es reciente (no necesita internet).
      try {
        const ultima = await Location.getLastKnownPositionAsync({
          maxAge: MAX_EDAD_ULTIMA_MS,
          requiredAccuracy: MAX_PRECISION_ULTIMA_M,
        });
        if (ultima) recibir(ultima);
      } catch {
        // sin última posición: se sigue con el GPS
      }
      if (terminado) return;
      // Alta precisión = usa el GPS (satélites); funciona sin datos móviles ni Wi-Fi.
      suscripcion = await Location.watchPositionAsync(
        { accuracy: Location.Accuracy.Highest, timeInterval: 1000, distanceInterval: 0 },
        recibir,
        // Error del GPS a mitad de la búsqueda: se termina con la mejor lectura que haya.
        () => terminar('No se pudo leer el GPS. Verifica que la ubicación del teléfono esté activada.')
      );
      if (terminado) {
        suscripcion.remove();
        suscripcion = null;
      }
    } catch {
      terminar('No se pudo leer el GPS. Verifica que la ubicación del teléfono esté activada.');
    }
  })();

  return () => terminar('Búsqueda cancelada.');
}

// Versión en promesa: resuelve con la ubicación más precisa obtenida o lanza un Error con el motivo.
export function obtenerUbicacion(opciones = {}) {
  return new Promise((resolve, reject) => {
    buscarUbicacion({
      ...opciones,
      onFin: (ubicacion, motivo) => (ubicacion ? resolve(ubicacion) : reject(new Error(motivo))),
    });
  });
}

// "±12 m" para mostrar la precisión.
export const textoPrecision = (u) => (u?.precision != null ? `±${Math.round(u.precision)} m` : '');
