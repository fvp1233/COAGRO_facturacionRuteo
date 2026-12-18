import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';

import Semaforo from './Semaforo';
import { fechaHoraDe, haceTiempo, textoVersionApp } from './formato';
import { colors, radius, spacing } from '../../theme';

// Tarjeta de una handheld (Supervisor > Dispositivos): código, descripción, semáforo, última
// sincronización, versión de la app (fecha de la OTA), usuario que sincronizó, rutas con su vendedor
// y el botón "Liberar handheld" (solo si está vinculada a un equipo).
// d: elemento de result.dispositivos. nombreVendedor(codigo): nombre del alcance o el código.
export default function DispositivoCard({ dispositivo: d, nombreVendedor, enLinea, liberando, onLiberar }) {
  const rutas = d.rutas ?? [];
  const version = textoVersionApp(d.VERSION_APP);
  const usuario = d.USUARIO_NOMBRES || d.USUARIO_EMAIL;

  return (
    <View style={[styles.tarjeta, d.ESTADO === 'I' && styles.tarjetaInactiva]}>
      <View style={styles.fila}>
        <View style={styles.icono}>
          <Feather name="tablet" size={16} color={colors.primary} />
        </View>
        <View style={styles.flex}>
          <Text style={styles.codigo} numberOfLines={1}>{d.HANDHELD}</Text>
          {d.DESCRIPCION ? <Text style={styles.descripcion} numberOfLines={2}>{d.DESCRIPCION}</Text> : null}
        </View>
        <Semaforo valor={d.SEMAFORO} conTexto />
      </View>

      <View style={styles.etiquetas}>
        {d.ACTUALIZADA === 'N' ? <Etiqueta texto="Desactualizada" color={colors.onPrimary} fondo="#D32F2F" /> : null}
        {d.ESTADO === 'I' ? <Etiqueta texto="Inactiva" color={colors.textMuted} fondo={colors.surface} /> : null}
        {d.VINCULADA === 'N' ? <Etiqueta texto="Libre" color={colors.success} fondo="#E3F2EC" /> : null}
      </View>

      <Dato icono="refresh-cw" etiqueta="Última sincronización" valor={haceTiempo(d.MINUTOS_DESDE_CONTACTO)} />
      {d.ULT_DESCARGA || d.ULT_ENVIO ? (
        <Text style={styles.secundario}>
          Descarga: {fechaHoraDe(d.ULT_DESCARGA) || '—'} · Envío: {fechaHoraDe(d.ULT_ENVIO) || '—'}
        </Text>
      ) : null}
      <Dato
        icono="smartphone"
        etiqueta="Versión"
        valor={version ? `${version}` : 'Sin datos'}
        detalle={d.VERSION_APP && version !== d.VERSION_APP ? d.VERSION_APP : ''}
      />
      <Dato icono="user" etiqueta="Último usuario" valor={usuario || '—'} detalle={d.USUARIO_NOMBRES ? d.USUARIO_EMAIL : ''} />

      {rutas.length ? (
        <View style={styles.rutas}>
          {rutas.map((r) => (
            <Text key={r.RUTA} style={styles.ruta} numberOfLines={1}>
              <Text style={styles.rutaCodigo}>{r.RUTA}</Text>
              {r.DESCRIPCION ? ` · ${r.DESCRIPCION}` : ''}
              {r.VENDEDOR ? ` — ${nombreVendedor(r.VENDEDOR)}` : ''}
            </Text>
          ))}
        </View>
      ) : (
        <Text style={styles.secundario}>Sin rutas asignadas.</Text>
      )}

      {d.VINCULADA === 'S' ? (
        <Pressable
          onPress={onLiberar}
          disabled={!enLinea || liberando}
          style={({ pressed }) => [styles.boton, !enLinea && styles.botonSinRed, pressed && styles.pressed]}
        >
          {liberando ? (
            <ActivityIndicator size="small" color={colors.primary} />
          ) : (
            <Feather name={enLinea ? 'unlock' : 'wifi-off'} size={16} color={enLinea ? colors.primary : colors.textMuted} />
          )}
          <Text style={[styles.botonTexto, !enLinea && styles.botonTextoSinRed]}>
            {enLinea ? 'Liberar handheld' : 'Requiere conexión'}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function Etiqueta({ texto, color, fondo }) {
  return (
    <View style={[styles.etiqueta, { backgroundColor: fondo }]}>
      <Text style={[styles.etiquetaTexto, { color }]}>{texto}</Text>
    </View>
  );
}

function Dato({ icono, etiqueta, valor, detalle }) {
  return (
    <View style={styles.dato}>
      <Feather name={icono} size={13} color={colors.textMuted} style={styles.datoIcono} />
      <View style={styles.flex}>
        <Text style={styles.datoTexto}>
          <Text style={styles.datoEtiqueta}>{etiqueta}: </Text>
          {valor}
        </Text>
        {detalle ? <Text style={styles.secundario}>{detalle}</Text> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  tarjeta: {
    backgroundColor: colors.background,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    padding: spacing.sm + 4,
    gap: 6,
  },
  tarjetaInactiva: { backgroundColor: '#FAFAFA' },
  flex: { flex: 1 },
  fila: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  icono: {
    width: 30,
    height: 30,
    borderRadius: radius.pill,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  codigo: { fontSize: 15, fontWeight: '800', color: colors.text },
  descripcion: { fontSize: 12, color: colors.textMuted },
  etiquetas: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  etiqueta: { borderRadius: radius.pill, paddingHorizontal: spacing.sm, paddingVertical: 2 },
  etiquetaTexto: { fontSize: 11, fontWeight: '800' },
  dato: { flexDirection: 'row', gap: 6 },
  datoIcono: { marginTop: 2 },
  datoTexto: { fontSize: 13, color: colors.text },
  datoEtiqueta: { color: colors.textMuted },
  secundario: { fontSize: 11, color: colors.textMuted },
  rutas: {
    gap: 2,
    paddingTop: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  ruta: { fontSize: 12, color: colors.text },
  rutaCodigo: { fontWeight: '700' },
  boton: {
    alignSelf: 'flex-end',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 36,
    marginTop: spacing.xs,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: colors.primary,
  },
  botonSinRed: { borderColor: colors.border, backgroundColor: colors.surface },
  botonTexto: { fontSize: 13, fontWeight: '700', color: colors.primary },
  botonTextoSinRed: { color: colors.textMuted },
  pressed: { opacity: 0.75 },
});
