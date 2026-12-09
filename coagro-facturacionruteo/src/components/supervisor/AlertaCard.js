import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Feather, MaterialCommunityIcons } from '@expo/vector-icons';

import { fechaHoraDe, horaDe } from './formato';
import { TIPOS_ALERTA } from '../../services/supervisorAlertas';
import { colors, radius, spacing } from '../../theme';

// Color de cada prioridad: ALTA rojo, MEDIA naranja, BAJA gris.
export const COLOR_PRIORIDAD = { ALTA: '#D32F2F', MEDIA: colors.warning, BAJA: colors.textDisabled };
export const FONDO_PRIORIDAD = { ALTA: '#FDECEC', MEDIA: '#FEF1E0', BAJA: colors.surface };

// Módulos a los que lleva accion.modulo (SupervisorHomeScreen.navegarAlerta).
export const MODULOS_ALERTA = ['dispositivos', 'ventas', 'mapa', 'clientesDesatendidos', 'aprobaciones', 'metas'];
export const alertaNavegable = (a) => MODULOS_ALERTA.includes(a?.accion?.modulo);

// Hora de la alerta como texto (sin new Date): 'HH:mm' si es del mismo día en que se calcularon
// (generado); si no, 'DD/MM/YYYY HH:mm' (o solo la fecha).
export function horaAlerta(fecha, generado) {
  if (!fecha) return '';
  const dia = /^(\d{4}-\d{2}-\d{2})/.exec(String(fecha))?.[1];
  const diaGenerado = /^(\d{4}-\d{2}-\d{2})/.exec(String(generado ?? ''))?.[1];
  if (dia && dia === diaGenerado && horaDe(fecha)) return horaDe(fecha);
  return fechaHoraDe(fecha);
}

// Hora laboral: 7 -> '07:00'; '07:00:00' -> '07:00'; otro texto, tal cual.
function textoHora(v) {
  if (v == null || v === '') return '';
  if (typeof v === 'number' || /^\d{1,2}$/.test(String(v))) return `${String(v).padStart(2, '0')}:00`;
  return horaDe(v) || String(v);
}

// "Sin sincronizar > 4 h (de 07:00 a 18:00) · Margen < 15 % · Fuera de ubicación > 300 m · Desatendido > 30 días"
export function textoUmbrales(p = {}) {
  const partes = [];
  if (p.HORAS_SIN_SINCRONIZAR != null) {
    const ini = textoHora(p.HORA_INICIO_LABORAL);
    const fin = textoHora(p.HORA_FIN_LABORAL);
    partes.push(`Sin sincronizar > ${p.HORAS_SIN_SINCRONIZAR} h${ini && fin ? ` (de ${ini} a ${fin})` : ''}`);
  }
  if (p.MARGEN_MINIMO != null) partes.push(`Margen < ${p.MARGEN_MINIMO} %`);
  if (p.METROS_FUERA_UBICACION != null) partes.push(`Fuera de ubicación > ${p.METROS_FUERA_UBICACION} m`);
  if (p.DIAS_CLIENTE_DESATENDIDO != null) partes.push(`Desatendido > ${p.DIAS_CLIENTE_DESATENDIDO} días`);
  return partes.join(' · ');
}

export function IconoAlerta({ tipo, color, size = 18 }) {
  return <MaterialCommunityIcons name={TIPOS_ALERTA[tipo]?.icono ?? 'alert-outline'} size={size} color={color} />;
}

// Tarjeta de una alerta (Supervisor > Alertas): ícono del tipo en el color de la prioridad, título en
// negrita, detalle y hora. Si su accion lleva a un módulo conocido, se puede tocar.
export default function AlertaCard({ alerta: a, generado, onPress }) {
  const color = COLOR_PRIORIDAD[a.prioridad] ?? colors.textDisabled;
  const hora = horaAlerta(a.fecha, generado);
  const navegable = alertaNavegable(a);
  return (
    <Pressable
      onPress={navegable ? onPress : undefined}
      disabled={!navegable}
      style={({ pressed }) => [styles.tarjeta, { borderLeftColor: color }, pressed && styles.pressed]}
    >
      <View style={[styles.icono, { backgroundColor: FONDO_PRIORIDAD[a.prioridad] ?? colors.surface }]}>
        <IconoAlerta tipo={a.tipo} color={color} />
      </View>
      <View style={styles.cuerpo}>
        <View style={styles.fila}>
          <Text style={styles.titulo}>{a.titulo}</Text>
          {hora ? <Text style={styles.hora}>{hora}</Text> : null}
        </View>
        {a.detalle ? <Text style={styles.detalle}>{a.detalle}</Text> : null}
      </View>
      {navegable ? <Feather name="chevron-right" size={18} color={colors.textDisabled} /> : null}
    </Pressable>
  );
}

// Franja del tablero con la primera alerta ALTA; al tocarla navega con su accion.
export function FranjaAlerta({ alerta: a, onPress }) {
  const navegable = alertaNavegable(a);
  return (
    <Pressable
      onPress={navegable ? onPress : undefined}
      disabled={!navegable}
      style={({ pressed }) => [styles.franja, pressed && styles.pressed]}
    >
      <IconoAlerta tipo={a.tipo} color={COLOR_PRIORIDAD.ALTA} />
      <Text style={styles.franjaTexto} numberOfLines={2}>{a.titulo}</Text>
      {navegable ? <Feather name="chevron-right" size={18} color={COLOR_PRIORIDAD.ALTA} /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  tarjeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm + 2,
    backgroundColor: colors.background,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    borderLeftWidth: 4,
    padding: spacing.sm + 4,
  },
  icono: {
    width: 34,
    height: 34,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cuerpo: { flex: 1, gap: 2 },
  fila: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  titulo: { flex: 1, fontSize: 14, fontWeight: '800', color: colors.text },
  hora: { fontSize: 12, fontWeight: '600', color: colors.textMuted },
  detalle: { fontSize: 13, color: colors.textMuted },
  franja: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: FONDO_PRIORIDAD.ALTA,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: COLOR_PRIORIDAD.ALTA,
    paddingHorizontal: spacing.sm + 4,
    paddingVertical: spacing.sm + 2,
  },
  franjaTexto: { flex: 1, fontSize: 14, fontWeight: '700', color: COLOR_PRIORIDAD.ALTA },
  pressed: { opacity: 0.75 },
});
