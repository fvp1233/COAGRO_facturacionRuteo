import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';

import ConteosRuta from './ConteosRuta';
import Semaforo from './Semaforo';
import { haceTiempo } from './formato';
import { textoSemanas } from './planificacion';
import { colors, radius, spacing } from '../../theme';

// Un vendedor del tablero: semáforo, nombre, equipo y sus contadores. Al tocarlo se expande con sus
// rutas (mismos contadores, la handheld y hace cuánto sincronizó); al tocar una ruta se abre su detalle.
// Sin esHoy el semáforo viene en null y no se dibuja.
// Las rutas cuyos programados no cuentan en el visitados / programados del vendedor ni del equipo van
// al final, en gris: las que no tocan esta semana (programadaEnSemana false, rutas por semana SEM1..SEM4)
// y, si el servidor aún no tiene semanas por ruta, las que no tuvieron actividad en el día
// (cuentaProgramados lo decide el servidor; sin ese dato, conActividad).
const sinActividad = (r) => r.conActividad === false;
const fueraDeSemana = (r) => r.programadaEnSemana === false;
const enGris = (r) => (r.cuentaProgramados != null ? r.cuentaProgramados === false : sinActividad(r));

export default function VendedorTablero({ vendedor: v, esHoy = true, onAbrirRuta }) {
  const [abierto, setAbierto] = useState(false);
  const rutas = [...(v.rutas ?? [])].sort((a, b) => Number(enGris(a)) - Number(enGris(b)));

  return (
    <View style={styles.tarjeta}>
      <Pressable
        onPress={() => setAbierto((a) => !a)}
        style={({ pressed }) => [styles.cabecera, pressed && styles.pressed]}
      >
        <View style={styles.semaforo}>
          <Semaforo valor={v.semaforo} size={14} />
        </View>
        <View style={styles.cuerpo}>
          <Text style={styles.nombre} numberOfLines={1}>
            {v.NOMBRE || `Vendedor ${v.VENDEDOR}`}
          </Text>
          <Text style={styles.sub} numberOfLines={1}>
            {v.VENDEDOR}{v.EQUIPO ? ` · ${v.EQUIPO}` : ''} · {rutas.length} {rutas.length === 1 ? 'ruta' : 'rutas'}
          </Text>
          <ConteosRuta c={v.totales} />
        </View>
        <Feather name={abierto ? 'chevron-up' : 'chevron-down'} size={20} color={colors.textMuted} />
      </Pressable>

      {abierto ? (
        <View style={styles.rutas}>
          {rutas.length ? (
            rutas.map((r) => {
              const inactiva = enGris(r);
              const fuera = fueraDeSemana(r);
              return (
              <Pressable
                key={r.RUTA}
                onPress={() => onAbrirRuta(r)}
                style={({ pressed }) => [styles.ruta, inactiva && styles.rutaInactiva, pressed && styles.pressed]}
              >
                <View style={styles.semaforo}>
                  <Semaforo valor={r.sync?.SEMAFORO} />
                </View>
                <View style={styles.cuerpo}>
                  <Text style={[styles.rutaNombre, inactiva && styles.gris]} numberOfLines={1}>
                    {r.RUTA}{r.DESCRIPCION ? ` · ${r.DESCRIPCION}` : ''}
                  </Text>
                  {fuera ? (
                    <View style={styles.filaInactiva}>
                      <View style={styles.etiqueta}>
                        <Text style={styles.etiquetaTexto}>{esHoy ? 'No toca esta semana' : 'No tocaba esa semana'}</Text>
                      </View>
                      <Text style={styles.gris}>{textoSemanas(r.semanas)}</Text>
                    </View>
                  ) : null}
                  {inactiva && !(fuera && !sinActividad(r)) ? (
                    <View style={styles.filaInactiva}>
                      {sinActividad(r) && !fuera ? (
                        <View style={styles.etiqueta}>
                          <Text style={styles.etiquetaTexto}>{esHoy ? 'Sin actividad hoy' : 'Sin actividad ese día'}</Text>
                        </View>
                      ) : null}
                      <Text style={styles.gris}>({r.programados ?? 0} programados)</Text>
                    </View>
                  ) : (
                    <ConteosRuta c={r} />
                  )}
                  <Text style={[styles.sync, inactiva && styles.gris]} numberOfLines={1}>
                    HH {r.HANDHELD || '—'} · Última sincronización: {haceTiempo(r.sync?.MINUTOS_DESDE_CONTACTO)}
                  </Text>
                </View>
                <Feather name="chevron-right" size={18} color={colors.textMuted} />
              </Pressable>
              );
            })
          ) : (
            <Text style={styles.vacio}>Sin rutas asignadas.</Text>
          )}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  tarjeta: {
    backgroundColor: colors.background,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  cabecera: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.sm + 4 },
  semaforo: { width: 14, alignItems: 'center' },
  cuerpo: { flex: 1, gap: 2 },
  nombre: { fontSize: 15, fontWeight: '700', color: colors.text },
  sub: { fontSize: 12, color: colors.textMuted },
  rutas: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border, backgroundColor: colors.surface },
  ruta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.sm + 2,
    paddingHorizontal: spacing.sm + 4,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  rutaNombre: { fontSize: 14, fontWeight: '700', color: colors.text },
  rutaInactiva: { backgroundColor: '#EFEEEE' },
  gris: { fontSize: 12, color: colors.textDisabled },
  filaInactiva: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  etiqueta: {
    backgroundColor: colors.border,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.sm,
    paddingVertical: 1,
  },
  etiquetaTexto: { fontSize: 11, fontWeight: '700', color: colors.textMuted },
  sync: { fontSize: 12, color: colors.text },
  vacio: { padding: spacing.md, fontSize: 13, color: colors.textMuted },
  pressed: { opacity: 0.7 },
});
