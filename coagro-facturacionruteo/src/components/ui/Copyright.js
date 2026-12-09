import { StyleSheet, Text, View } from 'react-native';
import * as Updates from 'expo-updates';

import appConfig from '../../../app.json';
import { colors, spacing } from '../../theme';

export const APP_VERSION = appConfig.expo.version;

// Fecha de la actualización (EAS Update) que está corriendo: cambia con cada `npm run publicar`.
// Si el equipo aún no descargó ninguna, es la fecha del APK instalado. null en desarrollo.
function fechaUpdate() {
  const d = Updates.createdAt;
  return d && !Number.isNaN(d.getTime()) ? d : null;
}

export function fechaActualizacion() {
  const d = fechaUpdate();
  return d ? d.toLocaleDateString('es', { dateStyle: 'medium' }) : null;
}

// Código que se manda al backend en el header X-App-Version (máx. 20 caracteres):
// "1.0.0+20261208.1530" (fecha UTC de la actualización) o "1.0.0+dev" sin fecha.
export function codigoVersion() {
  const d = fechaUpdate();
  if (!d) return `${APP_VERSION}+dev`;
  const p = (n) => String(n).padStart(2, '0');
  const fecha = `${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}`;
  const hora = `${p(d.getUTCHours())}${p(d.getUTCMinutes())}`;
  return `${APP_VERSION}+${fecha}.${hora}`.slice(0, 20);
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
