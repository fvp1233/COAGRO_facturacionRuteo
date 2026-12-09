import { colors } from '../../theme';
import { SEMAFOROS, fechaDe } from './formato';

// Días de RUTA_CLIENTE: 1 (lunes) a 7 (domingo). El servidor también los manda (result.dias); estos
// son el respaldo y los nombres cortos.
export const DIAS = { 1: 'Lunes', 2: 'Martes', 3: 'Miércoles', 4: 'Jueves', 5: 'Viernes', 6: 'Sábado', 7: 'Domingo' };
export const DIAS_CORTOS = { 1: 'Lun', 2: 'Mar', 3: 'Mié', 4: 'Jue', 5: 'Vie', 6: 'Sáb', 7: 'Dom' };
export const LISTA_DIAS = [1, 2, 3, 4, 5, 6, 7];
export const nombreDia = (d) => DIAS[Number(d)] ?? String(d ?? '');

export const SEMANAS = [1, 2, 3, 4];

// "Todas las semanas" o "Semanas 1 y 3".
export function textoSemanas(semanas) {
  if (!Array.isArray(semanas) || !semanas.length) return 'Todas las semanas';
  const l = [...semanas].sort();
  if (l.length === 1) return `Semana ${l[0]}`;
  return `Semanas ${l.slice(0, -1).join(', ')} y ${l[l.length - 1]}`;
}

// "Reasignada a HH12 del 08/12/2026 al 15/12/2026".
export const textoReasignacion = (r) =>
  `Reasignada a ${r.HANDHELD_DESTINO} del ${fechaDe(r.FECHA_DESDE)} al ${fechaDe(r.FECHA_HASTA)}`;

// Estados de una reasignación (los calcula el servidor).
export const ESTADOS_REASIGNACION = {
  VIGENTE: { label: 'Vigente', color: SEMAFOROS.AL_DIA.color, fondo: '#E6F4E9' },
  PROGRAMADA: { label: 'Programada', color: '#1E6FD9', fondo: '#E7F0FC' },
  TERMINADA: { label: 'Terminada', color: colors.textMuted, fondo: colors.surface },
  ANULADA: { label: 'Anulada', color: SEMAFOROS.SIN_SINCRONIZAR.color, fondo: '#FDECEC' },
};

export const etiquetaRutaPlan = (r) => (r.DESCRIPCION ? `${r.RUTA} · ${r.DESCRIPCION}` : String(r.RUTA));
