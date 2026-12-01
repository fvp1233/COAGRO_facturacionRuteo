import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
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
import { checkCredentials, configExists, readConfig } from './src/services/localConfig';
import { setSession } from './src/services/session';
import { borrarSesionRecordada, guardarSesionRecordada, leerSesionRecordada } from './src/services/sesionRecordada';
import {
  cerrarSesion,
  MENSAJE_SIN_ACCESO,
  PANTALLA_SIN_ACCESO,
  PANTALLA_SUPERVISOR,
  pantallaInicial,
  prepararPantalla,
  sesionDeConfig,
} from './src/services/navegacion';
import { databaseExists } from './src/db/database';
import { colors } from './src/theme';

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

  const irALogin = useCallback((aviso = '') => {
    setAvisoLogin(aviso);
    setScreen('login');
  }, []);

  const salir = useCallback(async () => {
    await cerrarSesion();
    irALogin();
  }, [irALogin]);

  // Lleva a la pantalla que corresponde (resultado de pantallaInicial).
  const irA = useCallback(
    async (destino) => {
      if (destino === PANTALLA_SIN_ACCESO) {
        await cerrarSesion();
        irALogin(MENSAJE_SIN_ACCESO);
        return;
      }
      setAvisoLogin('');
      setScreen(destino);
    },
    [irALogin]
  );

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

  const renderScreen = () => {
    switch (screen) {
      case 'loading':
        return (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primary }}>
            <ActivityIndicator color={colors.onPrimary} />
          </View>
        );
      case 'connection':
        return <ConnectionScreen onConnect={() => setScreen('login')} />;
      case 'login':
        return <LoginScreen key={avisoLogin} aviso={avisoLogin} onLogin={irA} />;
      case PANTALLA_SUPERVISOR:
        return <SupervisorHomeScreen onLogout={salir} onRolCambiado={alCambiarRol} />;
      case 'module':
        if (activeModule.id === 'clientes') {
          return <ClientesScreen onBack={() => setScreen('home')} />;
        }
        if (activeModule.id === 'reportes') {
          return <ReportesScreen onBack={() => setScreen('home')} />;
        }
        if (activeModule.id === 'parametros') {
          return <ParametrosScreen onBack={() => setScreen('home')} />;
        }
        if (activeModule.id === 'calendario') {
          return <CalendarioScreen onBack={() => setScreen('home')} />;
        }
        if (activeModule.id === 'presupuesto') {
          return <MetasScreen onBack={() => setScreen('home')} />;
        }
        if (activeModule.id === 'datos') {
          return <DatosScreen module={activeModule} onBack={() => setScreen('home')} onRolCambiado={alCambiarRol} />;
        }
        return <ModulePlaceholderScreen module={activeModule} onBack={() => setScreen('home')} />;
      default:
        return (
          <HomeScreen
            onOpenModule={(module) => {
              setActiveModule(module);
              setScreen('module');
            }}
            onLogout={salir}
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
