import { StyleSheet, Text, View } from 'react-native';

import appConfig from '../../../app.json';
import { colors, spacing } from '../../theme';

export const APP_VERSION = appConfig.expo.version;

// Leyenda de derechos reservados. Con `version` muestra además la versión de la app (app.json).
export default function Copyright({ version = false, style }) {
  const anio = new Date().getFullYear();
  return (
    <View style={[styles.root, style]}>
      {version ? <Text style={styles.version}>Versión {APP_VERSION}</Text> : null}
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
