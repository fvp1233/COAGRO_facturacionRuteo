import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Feather } from '@expo/vector-icons';

import PrimaryButton from '../components/ui/PrimaryButton';
import Copyright from '../components/ui/Copyright';
import { readConfig } from '../services/localConfig';
import { refrescarSesion } from '../services/mobileAuth';
import { colors, radius, spacing } from '../theme';

// Inicio del supervisor (placeholder). El supervisor no tiene handheld ni rutas: esta pantalla NO
// abre la base local ni llama a /fr/sync/*. Solo valida la sesión con GET /fr/mobile/sesion (sin
// mostrar errores: sin red se sigue con lo guardado) y avisa si el rol cambió.
// onVerComoVendedor: DEMO (temporal) para enseñar a los vendedores: abre la vista de vendedor con la
// base local del equipo (App.js).
export default function SupervisorHomeScreen({ onLogout, onRolCambiado, onVerComoVendedor }) {
  const insets = useSafeAreaInsets();
  const [nombre, setNombre] = useState('');

  useEffect(() => {
    let cancelado = false;
    readConfig().then((config) => {
      if (!cancelado) setNombre(config?.user?.nombres || config?.user?.email || '');
    });
    refrescarSesion()
      .then((sesion) => {
        if (cancelado || !sesion) return;
        if (sesion.usuario?.nombres) setNombre(sesion.usuario.nombres);
        if (sesion.rolCambiado) onRolCambiado?.();
      })
      .catch(() => {
        // sin red o sesión del servidor vencida: se sigue con lo guardado en el equipo
      });
    return () => {
      cancelado = true;
    };
  }, [onRolCambiado]);

  return (
    <View style={[styles.root, { paddingTop: insets.top + spacing.lg, paddingBottom: insets.bottom + spacing.md }]}>
      <StatusBar style="dark" />
      <View style={styles.content}>
        <View style={styles.icon}>
          <Feather name="user-check" size={32} color={colors.primary} />
        </View>
        <Text style={styles.nombre}>{nombre}</Text>
        <Text style={styles.texto}>Vista de supervisor en construcción</Text>
      </View>
      {onVerComoVendedor ? (
        <PrimaryButton
          title="Ver como vendedor"
          icon="eye-outline"
          onPress={onVerComoVendedor}
          style={styles.boton}
        />
      ) : null}
      <PrimaryButton title="Cerrar sesión" icon="log-out-outline" onPress={onLogout} />
      <Copyright />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.md,
  },
  content: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  icon: {
    width: 72,
    height: 72,
    borderRadius: radius.pill,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.sm,
  },
  nombre: {
    fontSize: 20,
    fontWeight: '700',
    color: colors.text,
    textAlign: 'center',
  },
  texto: {
    fontSize: 15,
    color: colors.textMuted,
    textAlign: 'center',
  },
  boton: { marginBottom: spacing.sm },
});
