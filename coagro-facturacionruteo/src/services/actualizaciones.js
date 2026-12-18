import { useEffect } from 'react';
import { Alert, AppState } from 'react-native';
import * as Updates from 'expo-updates';

// Revisión de actualizaciones (EAS Update, `npm run publicar`).
//
// Por defecto expo-updates solo descarga la versión nueva al abrir la app en frío y la aplica en la
// SIGUIENTE apertura en frío: como en Android casi nunca se cierra la app del todo, a los vendedores
// les tardaba días en llegar. Aquí se revisa al abrir la app y cada vez que vuelve al primer plano;
// si hay una versión nueva se descarga y se ofrece reiniciar. Con "Más tarde" se aplica sola en la
// próxima apertura en frío, y se vuelve a ofrecer al regresar a la app.

// Espera mínima entre revisiones al volver al primer plano (no consultar a cada cambio de app).
const ESPERA_ENTRE_REVISIONES_MS = 15 * 60 * 1000;

let ultimaRevision = 0;
let revisando = false;
let descargada = false;
let avisoAbierto = false;

function ofrecerReinicio() {
  if (avisoAbierto) return;
  avisoAbierto = true;
  Alert.alert(
    'Actualización disponible',
    'Se descargó una nueva versión de la app. Reinicia para usarla.\n\n' +
      'Si estás a mitad de un pedido o cobro, termínalo y elige "Más tarde".',
    [
      { text: 'Más tarde', style: 'cancel', onPress: () => { avisoAbierto = false; } },
      {
        text: 'Reiniciar',
        onPress: () => {
          avisoAbierto = false;
          Updates.reloadAsync().catch(() => {});
        },
      },
    ],
    { cancelable: false }
  );
}

async function revisar({ forzar = false } = {}) {
  if (__DEV__ || !Updates.isEnabled) return;
  if (descargada) {
    ofrecerReinicio();
    return;
  }
  const ahora = Date.now();
  if (revisando || (!forzar && ahora - ultimaRevision < ESPERA_ENTRE_REVISIONES_MS)) return;
  revisando = true;
  ultimaRevision = ahora;
  try {
    const { isAvailable } = await Updates.checkForUpdateAsync();
    if (!isAvailable) return;
    const { isNew } = await Updates.fetchUpdateAsync();
    if (!isNew) return;
    descargada = true;
    ofrecerReinicio();
  } catch {
    // Sin internet o servidor de Expo caído: se reintenta en la próxima revisión.
  } finally {
    revisando = false;
  }
}

// Hook para App.js: revisa al montar y al volver al primer plano.
export function useRevisarActualizaciones() {
  useEffect(() => {
    revisar({ forzar: true });
    const sub = AppState.addEventListener('change', (estado) => {
      if (estado === 'active') revisar();
    });
    return () => sub.remove();
  }, []);
}
