import { NativeModules, Platform, TurboModuleRegistry } from 'react-native';
import { requireOptionalNativeModule } from 'expo';

import appConfig from '../../app.json';

// Módulos nativos que se agregaron DESPUÉS del APK que ya tienen instalado las tablets (1.0.0). Las
// actualizaciones por internet (npm run publicar) solo cambian el JavaScript: si el APK no trae el
// módulo nativo, importarlo de forma normal cierra la app al abrir. Aquí se cargan solo si el APK los
// tiene; si no, devuelven null y la función que los usa se desactiva con un aviso.
// Con un APK nuevo (compilado con estos módulos) todo funciona completo sin cambiar nada.

const hayModuloExpo = (nombre) => {
  try {
    return Boolean(requireOptionalNativeModule(nombre));
  } catch {
    return false;
  }
};

// require() dentro de una función: Metro lo carga solo cuando se llama (no al abrir la app).
const cargar = (fn) => {
  try {
    return fn();
  } catch {
    return null;
  }
};

// Cámara y galería (expo-image-picker) o null.
export const cargarImagePicker = () =>
  hayModuloExpo('ExponentImagePicker') ? cargar(() => require('expo-image-picker')) : null;

// Reducción de fotos (expo-image-manipulator) o null.
export const cargarImageManipulator = () =>
  hayModuloExpo('ExpoImageManipulator') ? cargar(() => require('expo-image-manipulator')) : null;

// Elegir archivos (expo-document-picker) o null.
export const cargarDocumentPicker = () =>
  hayModuloExpo('ExpoDocumentPicker') ? cargar(() => require('expo-document-picker')) : null;

// Estado de la conexión (@react-native-community/netinfo) o null.
export const cargarNetInfo = () => {
  const nativo = cargar(() => TurboModuleRegistry.get('RNCNetInfo')) ?? NativeModules.RNCNetInfo;
  return nativo ? cargar(() => require('@react-native-community/netinfo').default) : null;
};

// En Android el SDK de Google Maps cierra la app al dibujar un mapa si el APK se compiló sin API key.
// La key va en app.json: plugin ["react-native-maps", { "androidGoogleMapsApiKey": "..." }] (o
// expo.android.config.googleMaps.apiKey). Ojo: esto lee el app.json de ESTE JavaScript; el APK tiene que
// haberse compilado con esa misma key.
function hayApiKeyMapas() {
  if (Platform.OS !== 'android') return true;
  const expo = appConfig?.expo ?? {};
  if (expo.android?.config?.googleMaps?.apiKey) return true;
  return (expo.plugins ?? []).some(
    (p) => Array.isArray(p) && p[0] === 'react-native-maps' && Boolean(p[1]?.androidGoogleMapsApiKey)
  );
}

// Mapas (react-native-maps) o null si el APK no trae el módulo o no tiene API key de Google Maps.
export const cargarMapas = () => {
  const nativo = cargar(() => TurboModuleRegistry.get('RNMapsAirModule')) ?? NativeModules.RNMapsAirModule;
  if (!nativo || !hayApiKeyMapas()) return null;
  return cargar(() => require('react-native-maps'));
};

export const MENSAJE_ACTUALIZAR_APP =
  'Esta versión de la app no puede adjuntar comprobantes: hay que instalar la app actualizada. El cobro se guarda y se envía igual; el comprobante se puede agregar después.';
