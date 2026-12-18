import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import ConnectionScreen from './src/screens/ConnectionScreen';
import LoginScreen from './src/screens/LoginScreen';
import HomeScreen from './src/screens/HomeScreen';
import ModulePlaceholderScreen from './src/screens/ModulePlaceholderScreen';
import ClientesScreen from './src/screens/clientes/ClientesScreen';
import DatosScreen from './src/screens/DatosScreen';
import ReportesScreen from './src/screens/ReportesScreen';
import ParametrosScreen from './src/screens/ParametrosScreen';
import CalendarioScreen from './src/screens/CalendarioScreen';
import MetasScreen from './src/screens/MetasScreen';
import SupervisorHomeScreen from './src/screens/SupervisorHomeScreen';
import { checkCredentials, configExists, deleteConfig, readConfig } from './src/services/localConfig';
import { clearToken } from './src/services/tokenStore';
import { setSession } from './src/services/session';
import { borrarSesionRecordada, guardarSesionRecordada, leerSesionRecordada } from './src/services/sesionRecordada';
import {
  cerrarSesion,
  MENSAJE_SIN_ACCESO,
  PANTALLA_RUTA,
  PANTALLA_SIN_ACCESO,
  PANTALLA_SUPERVISOR,
  pantallaInicial,
  prepararPantalla,
  sesionDeConfig,
} from './src/services/navegacion';
import { cargarNetInfo } from './src/services/modulosNativos';
import { databaseExists, resetDatabase } from './src/db/database';
import { subirColaComprobantes } from './src/services/comprobantes';
import { useRevisarActualizaciones } from './src/services/actualizaciones';
import { colors } from './src/theme';
import * as SplashScreen from 'expo-splash-screen';

// El splash nativo (logo de Coagro, ver app.json) se mantiene hasta decidir la primera pantalla;
// si no, se oculta en el primer frame (la pantalla 'loading') y el logo casi no se ve.
SplashScreen.preventAutoHideAsync().catch(() => {});

// Navegación temporal de prueba: se reemplazará por un navegador real (Expo Router).
//
// Flujo de arranque:
//   sin configuración ni base  -> 'connection' (primer uso) -> 'login' -> pantalla del rol
//   con configuración o base   -> 'login' -> pantalla del rol
//   con sesión guardada vigente ("Mantener sesión iniciada") -> pantalla del rol directo
// La pantalla del rol la decide services/navegacion.pantallaInicial: RUTA -> 'home' (flujo de
// siempre), Supervisor -> 'supervisorHome', otro rol -> se cierra la sesión y vuelve al login.
export default function App() {
  const [screen, setScreen] = useState('loading');
  const [activeModule, setActiveModule] = useState(null);
  // Mensaje que se muestra en el login (p. ej. usuario sin acceso).
  const [avisoLogin, setAvisoLogin] = useState('');
  // DEMO (temporal): el supervisor ve la app como vendedor ("Ver como vendedor") con la base local
  // del equipo. Envía y carga datos como RUTA si su tablet tiene handheld (lo valida el servidor); lo
  // enviado lleva el correlativo de esa handheld y se descarta en producción.
  const [demo, setDemo] = useState(false);

  // Actualizaciones (EAS Update): se descargan al abrir / volver a la app y se ofrece reiniciar.
  useRevisarActualizaciones();

  const irALogin = useCallback((aviso = '') => {
    setAvisoLogin(aviso);
    setDemo(false);
    setScreen('login');
  }, []);

  const salir = useCallback(async () => {
    await cerrarSesion();
    irALogin();
  }, [irALogin]);

  // El servidor rechazó el token y no se pudo renovar (401): se cierra la sesión y se avisa en el login.
  const sesionVencida = useCallback(
    async (mensaje) => {
      await cerrarSesion();
      irALogin(mensaje || 'Tu sesión en el servidor venció. Inicia sesión de nuevo.');
    },
    [irALogin]
  );

  // SOLO DESARROLLO (__DEV__): mantener presionado el logo ~1.5 s en Conexión o Login borra la
  // configuración (JSON), el token, la sesión recordada y la base SQLite, y vuelve a Conexión (primer
  // uso) para entrar con otro usuario. La firma del equipo NO se borra (sigue ligado a la handheld).
  // No existe en la versión final.
  const handleDevReset = useCallback(() => {
    Alert.alert(
      'Reiniciar datos locales',
      'Se borrarán la configuración, el token, la sesión guardada y la base local de este dispositivo. ' +
        'Lo que no se haya enviado se pierde. Solo para desarrollo.',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Borrar todo',
          style: 'destructive',
          onPress: async () => {
            await cerrarSesion();
            await resetDatabase();
            await clearToken();
            deleteConfig();
            setDemo(false);
            setAvisoLogin('');
            setScreen('connection');
          },
        },
      ]
    );
  }, []);
  const devReset = __DEV__ ? handleDevReset : undefined;

  // Lleva a la pantalla que corresponde (resultado de pantallaInicial).
  const irA = useCallback(
    async (destino) => {
      if (destino === PANTALLA_SIN_ACCESO) {
        await cerrarSesion();
        irALogin(MENSAJE_SIN_ACCESO);
        return;
      }
      setAvisoLogin('');
      setDemo(false);
      setScreen(destino);
    },
    [irALogin]
  );

  // DEMO: el supervisor entra a la vista de vendedor (abre la base local, como RUTA).
  const verComoVendedor = useCallback(async () => {
    try {
      await prepararPantalla(PANTALLA_RUTA);
      setDemo(true);
      setScreen(PANTALLA_RUTA);
    } catch (e) {
      Alert.alert('No se pudo abrir la vista de vendedor', e?.message || 'Error al abrir la base local.');
    }
  }, []);

  const salirDeDemo = useCallback(() => {
    setDemo(false);
    setScreen(PANTALLA_SUPERVISOR);
  }, []);
  const volverAlInicio = () => setScreen(PANTALLA_RUTA);

  // El servidor (GET /fr/mobile/sesion) respondió otro rol: ya quedó guardado; se vuelve a decidir.
  const alCambiarRol = useCallback(async () => {
    try {
      const destino = pantallaInicial(sesionDeConfig(await readConfig()));
      if (destino !== PANTALLA_SIN_ACCESO) await prepararPantalla(destino);
      await irA(destino);
    } catch {
      await salir();
    }
  }, [irA, salir]);

  useEffect(() => {
    let cancelado = false;
    (async () => {
      // Si ya hay JSON o base SQLite en el dispositivo, no es primer uso.
      const firstUse = !configExists() && !databaseExists();
      if (firstUse) {
        setScreen('connection');
        return;
      }
      const destino = await entrarConSesionRecordada();
      if (cancelado) return;
      if (destino) await irA(destino);
      else setScreen('login');
    })().catch(() => {
      if (!cancelado) setScreen('login');
    });
    return () => {
      cancelado = true;
    };
  }, [irA]);

  // Oculta el splash cuando ya se sabe a qué pantalla entrar.
  useEffect(() => {
    if (screen !== 'loading') SplashScreen.hideAsync().catch(() => {});
  }, [screen]);

  // Comprobantes de cobro en cola: se reintentan al volver la conexión (y al entrar con conexión),
  // solo con la sesión de ruta abierta (también en la demo del supervisor). Respeta la espera creciente; nunca lanza.
  const enRuta = screen === PANTALLA_RUTA || screen === 'module';
  useEffect(() => {
    if (!enRuta) return undefined;
    // El APK instalado puede no traer netinfo (se agregó después): sin él, la cola se sube igual con
    // Enviar / Cargar datos.
    const NetInfo = cargarNetInfo();
    if (!NetInfo) return undefined;
    let conectado = null;
    return NetInfo.addEventListener((estado) => {
      const ahora = Boolean(estado.isConnected) && estado.isInternetReachable !== false;
      if (ahora && conectado !== true) subirColaComprobantes().catch(() => {});
      conectado = ahora;
    });
  }, [enRuta]);

  const renderScreen = () => {
    switch (screen) {
      case 'loading':
        return (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primary }}>
            <ActivityIndicator color={colors.onPrimary} />
          </View>
        );
      case 'connection':
        return <ConnectionScreen onConnect={() => setScreen('login')} onDevReset={devReset} />;
      case 'login':
        return <LoginScreen key={avisoLogin} aviso={avisoLogin} onLogin={irA} onDevReset={devReset} />;
      case PANTALLA_SUPERVISOR:
        return (
          <SupervisorHomeScreen
            onLogout={salir}
            onSesionVencida={sesionVencida}
            onRolCambiado={alCambiarRol}
            onVerComoVendedor={verComoVendedor}
          />
        );
      case 'module':
        if (activeModule.id === 'clientes') {
          return <ClientesScreen onBack={volverAlInicio} />;
        }
        if (activeModule.id === 'reportes') {
          return <ReportesScreen onBack={volverAlInicio} />;
        }
        if (activeModule.id === 'parametros') {
          return <ParametrosScreen onBack={volverAlInicio} />;
        }
        if (activeModule.id === 'calendario') {
          return <CalendarioScreen onBack={volverAlInicio} />;
        }
        if (activeModule.id === 'presupuesto') {
          return <MetasScreen onBack={volverAlInicio} />;
        }
        if (activeModule.id === 'datos') {
          return <DatosScreen module={activeModule} onBack={volverAlInicio} onRolCambiado={alCambiarRol} />;
        }
        return <ModulePlaceholderScreen module={activeModule} onBack={volverAlInicio} />;
      default:
        return (
          <HomeScreen
            onOpenModule={(module) => {
              setActiveModule(module);
              setScreen('module');
            }}
            onLogout={salir}
            demo={demo}
            onSalirDemo={salirDeDemo}
          />
        );
    }
  };

  return <SafeAreaProvider>{renderScreen()}</SafeAreaProvider>;
}

// Sesión guardada con "Mantener sesión iniciada": se valida igual que el login (contra el JSON local,
// sin internet), se deja en memoria para renovar el token, se prepara la pantalla del rol (RUTA abre
// la base; el supervisor no) y se corre el vencimiento.
// Devuelve la pantalla de destino (pantallaInicial), o null si hay que pedir el login (no hay sesión,
// venció o la contraseña ya no coincide).
async function entrarConSesionRecordada() {
  const guardada = await leerSesionRecordada();
  if (!guardada) return null;
  const config = await checkCredentials(guardada.email, guardada.password);
  if (!config) {
    await borrarSesionRecordada();
    return null;
  }
  const destino = pantallaInicial(sesionDeConfig(config));
  if (destino === PANTALLA_SIN_ACCESO) return destino;
  setSession(guardada);
  await prepararPantalla(destino);
  await guardarSesionRecordada(guardada);
  return destino;
}
