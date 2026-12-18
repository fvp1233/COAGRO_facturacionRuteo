import { useEffect, useMemo } from 'react';
import { BackHandler, StyleSheet, View } from 'react-native';

import CenteredHeader from '../../components/ui/CenteredHeader';
import DispositivosView from './DispositivosView';
import { colors } from '../../theme';

// Supervisor > Tablero > Handhelds: la misma lista de Dispositivos (semáforo, versión, quién sincronizó,
// liberar), abierta encima del tablero con su botón atrás. Arranca con el vendedor filtrado en el tablero.
// filtros: { vendedor } (del tablero; null = todos).
export default function HandheldsTableroView({ alcance, filtros, onBack, onAuthError }) {
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onBack();
      return true;
    });
    return () => sub.remove();
  }, [onBack]);

  // Se calcula una vez: el filtro de la lista lo puede cambiar el supervisor desde aquí.
  const filtrar = useMemo(() => ({ vendedor: filtros?.vendedor ?? null, n: Date.now() }), [filtros]);

  return (
    <View style={styles.root}>
      <CenteredHeader title="Handhelds" subtitle="ESTADO ACTUAL" onBack={onBack} />
      <DispositivosView alcance={alcance} activa onAuthError={onAuthError} filtrar={filtrar} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
});
