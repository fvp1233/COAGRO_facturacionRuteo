import { colors } from '../../theme';

// Formatos del tablero del supervisor. Las fechas y horas del servidor llegan como TEXTO en su hora
// local ('YYYY-MM-DD HH:MM:SS'): se recortan tal cual, nunca se pasan por new Date(texto) (le aplicaría
// el desfase de zona horaria).

export const SEMAFOROS = {
  AL_DIA: { color: '#2E9E44', label: 'Al día' },
  ATRASADA: { color: colors.highlight, label: 'Atrasada' },
  SIN_SINCRONIZAR: { color: '#D32F2F', label: 'Sin sincronizar' },
};

export const AVISO_TIEMPO_REAL = 'Datos a la última sincronización de cada handheld, no en tiempo real';

const pad = (n) => String(n).padStart(2, '0');

// 'HH:MM' de un texto con hora ('2026-12-08 15:30:12' o '15:30:12'); '' si no tiene.
export const horaDe = (v) => /(?:^|[ T])(\d{2}:\d{2})/.exec(String(v ?? ''))?.[1] ?? '';

// '08/12/2026 15:30' de 'YYYY-MM-DD HH:MM[:SS]'; si no tiene ese formato, el texto tal cual.
export const fechaHoraDe = (v) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}:\d{2}))?/.exec(String(v ?? ''));
  if (!m) return v ? String(v) : '';
  return `${m[3]}/${m[2]}/${m[1]}${m[4] ? ` ${m[4]}` : ''}`;
};

// "hace 5 min", "hace 2 h 10 min", "hace 3 d"; "Nunca" si no hay dato.
export function haceTiempo(minutos) {
  if (minutos == null || Number.isNaN(Number(minutos))) return 'Nunca';
  const min = Math.max(0, Math.floor(Number(minutos)));
  if (min < 1) return 'hace menos de 1 min';
  if (min < 60) return `hace ${min} min`;
  if (min < 1440) {
    const resto = min % 60;
    return `hace ${Math.floor(min / 60)} h${resto ? ` ${resto} min` : ''}`;
  }
  return `hace ${Math.floor(min / 1440)} d`;
}

// Código de versión que manda la app (Copyright.codigoVersion) en texto legible:
// "1.0.0+20261205.1830" -> "05/12/2026 18:30 UTC"; "1.0.0+dev" -> "desarrollo"; null -> ''.
// Cualquier otro formato se muestra tal cual.
export function textoVersionApp(v) {
  if (!v) return '';
  const texto = String(v).trim();
  const m = /\+(\d{4})(\d{2})(\d{2})\.(\d{2})(\d{2})$/.exec(texto);
  if (m) return `${m[3]}/${m[2]}/${m[1]} ${m[4]}:${m[5]} UTC`;
  if (/\+dev$/i.test(texto)) return 'desarrollo';
  return texto;
}

// Porcentaje que ya viene calculado del servidor (1 decimal): 23.4 -> "23.4 %"; null -> "—".
export const textoPct = (n) =>
  n == null || Number.isNaN(Number(n))
    ? '—'
    : `${Number(n).toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} %`;

// Color de un valor de un vendedor frente al promedio del equipo (participación en la venta): verde si
// está igual o arriba, naranja si está hasta 20 % por debajo del promedio, rojo si está más abajo. Sin
// dato: gris.
export function colorVsPromedio(valor, promedio) {
  if (valor == null || promedio == null) return colors.textDisabled;
  if (Number(valor) >= Number(promedio)) return SEMAFOROS.AL_DIA.color;
  if (Number(valor) >= Number(promedio) * 0.8) return colors.warning;
  return SEMAFOROS.SIN_SINCRONIZAR.color;
}

// '05/12' de 'YYYY-MM-DD...' (sin pasar por new Date()).
export const diaMes = (v) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v ?? ''));
  return m ? `${m[3]}/${m[2]}` : String(v ?? '');
};

// Si los días del vendedor en el equipo (dias: [{ desde, hasta }]) no cubren todo el periodo, el texto
// "Parcial: del 05/12 al 20/12" (recortado al periodo); si lo cubren (o no hay dato), ''.
export function textoParcial(dias, desde, hasta) {
  if (!Array.isArray(dias) || !dias.length || !desde || !hasta) return '';
  const d10 = (v) => (v ? String(v).slice(0, 10) : null);
  const ini = d10(desde);
  const fin = d10(hasta);
  const cubre = dias.some((d) => (!d10(d.desde) || d10(d.desde) <= ini) && (!d10(d.hasta) || d10(d.hasta) >= fin));
  if (cubre) return '';
  const tramos = dias.map((d) => {
    const a = !d10(d.desde) || d10(d.desde) < ini ? ini : d10(d.desde);
    const b = !d10(d.hasta) || d10(d.hasta) > fin ? fin : d10(d.hasta);
    return `del ${diaMes(a)} al ${diaMes(b)}`;
  });
  return `Parcial: ${tramos.join(', ')}`;
}

// 'DD/MM/YYYY' de 'YYYY-MM-DD...' (sin new Date()).
export const fechaDe = (v) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v ?? ''));
  return m ? `${m[3]}/${m[2]}/${m[1]}` : v ? String(v) : '';
};

// Estado de una visita en el mapa (lo calcula el servidor con umbralMetros).
export const ESTADOS_VISITA = {
  OK: { color: SEMAFOROS.AL_DIA.color, label: 'En ubicación' },
  FUERA_UBICACION: { color: colors.warning, label: 'Fuera de ubicación' },
  CLIENTE_SIN_UBICACION: { color: '#1E6FD9', label: 'Cliente sin ubicación' },
  SIN_GPS: { color: colors.textDisabled, label: 'Sin GPS' },
};
export const COLOR_PENDIENTE = '#8A8484';

// "350 m" o, desde 1000 m, "1.4 km".
export function textoDistancia(metros) {
  if (metros == null || Number.isNaN(Number(metros))) return '';
  const m = Number(metros);
  return m >= 1000 ? `${(m / 1000).toLocaleString('en-US', { maximumFractionDigits: 1 })} km` : `${Math.round(m)} m`;
}

// Coordenadas válidas ({ latitude, longitude }) o null (0,0 = sin ubicación).
export function coordenada(lat, lng) {
  const latitude = Number(lat);
  const longitude = Number(lng);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || (latitude === 0 && longitude === 0)) return null;
  return { latitude, longitude };
}

// Enlace que abre el punto en Google Maps (app o navegador).
export const urlGoogleMaps = ({ latitude, longitude }) =>
  `https://www.google.com/maps/search/?api=1&query=${latitude},${longitude}`;

// % de avance de visitas: programados visitados / programados.
export const porcentajeAvance = (c) =>
  c?.programados ? Math.round(((c.visitadosProgramados ?? 0) * 100) / c.programados) : 0;

// Fechas del selector como 'YYYY-MM-DD' (claves de texto, comparables con < y >). Se arman con
// new Date(año, mes, día), que es hora local: no hay desfase.
export const claveFecha = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const hoyDispositivo = () => claveFecha(new Date());

const partes = (clave) => clave.split('-').map(Number);

export function sumarDias(clave, dias) {
  const [a, m, d] = partes(clave);
  return claveFecha(new Date(a, m - 1, d + dias));
}

// "lun, 8 dic 2026".
export function textoFecha(clave) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clave ?? '')) return clave ?? '';
  const [a, m, d] = partes(clave);
  return new Date(a, m - 1, d).toLocaleDateString('es', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

// Estado de una meta (lo calcula el servidor con el cumplimiento proyectado).
export const ESTADOS_META = {
  VERDE: { color: SEMAFOROS.AL_DIA.color, fondo: '#E6F4E9', label: 'En camino' },
  NARANJA: { color: colors.warning, fondo: '#FEF1E0', label: 'En riesgo' },
  ROJO: { color: SEMAFOROS.SIN_SINCRONIZAR.color, fondo: '#FDECEC', label: 'No alcanza' },
};
export const colorEstadoMeta = (estado) => ESTADOS_META[estado]?.color ?? colors.textDisabled;
// Lo que falta para la meta (100 %) desde un cumplimiento en %; null sin dato.
export const faltaParaMeta = (cumplimiento) =>
  cumplimiento == null || Number.isNaN(Number(cumplimiento)) ? null : Math.max(0, Math.round((100 - Number(cumplimiento)) * 10) / 10);

export const MESES = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
];
// "Diciembre 2026" de { anio, mes } (mes 1-12).
export const textoMes = ({ anio, mes } = {}) => (anio && mes ? `${MESES[mes - 1] ?? mes} ${anio}` : '');
// { anio, mes } del mes actual del equipo.
export function mesActual() {
  const d = new Date();
  return { anio: d.getFullYear(), mes: d.getMonth() + 1 };
}
