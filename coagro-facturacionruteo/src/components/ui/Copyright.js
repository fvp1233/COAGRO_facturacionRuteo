import { StyleSheet, Text, View } from 'react-native';
import * as Updates from 'expo-updates';

import appConfig from '../../../app.json';
import { colors, spacing } from '../../theme';

export const APP_VERSION = appConfig.expo.version;

// Fecha de la actualización (EAS Update) que está corriendo: cambia con cada `npm run publicar`.
// Si el equipo aún no descargó ninguna, es la fecha del APK instalado. null en desarrollo.
export function fechaActualizacion() {
  const d = Updates.createdAt;
  if (!d || Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString('es', { dateStyle: 'medium' });
}

// "1.0.0 · Actualización 28 nov 2026" (o solo la versión si no hay fecha).
export function textoVersion() {
  const fecha = fechaActualizacion();
  return fecha ? `${APP_VERSION} · Actualización ${fecha}` : APP_VERSION;
}

// Leyenda de derechos reservados. Con `version` muestra además la versión de la app (app.json).
export default function Copyright({ version = false, style }) {
  const anio = new Date().getFullYear();
  return (
    <View style={[styles.root, style]}>
      {version ? <Text style={styles.version}>Versión {textoVersion()}</Text> : null}
      <Text style={styles.text}>© {anio} H2C S.A. de C.V. Todos los derechos reservados.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    alignItems: 'center',
    paddingVertical: spacing.sm,
    gap: 2,
  },
  version: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textMuted,
  },
  text: {
    fontSize: 11,
    color: colors.textDisabled,
    textAlign: 'center',
  },
});
