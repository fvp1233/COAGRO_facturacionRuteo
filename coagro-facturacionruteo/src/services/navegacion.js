import { esRolRuta, esRolSupervisor, rolDe } from '../constants/roles';
import { initDatabase } from '../db/database';
import { clearSession } from './session';
import { borrarSesionRecordada } from './sesionRecordada';

// Único lugar donde se decide a qué pantalla entra cada usuario según su rol. Lo usan el login,
// la sesión recordada al abrir la app y el cambio de rol detectado con GET /fr/mobile/sesion.
export const PANTALLA_RUTA = 'home';
export const PANTALLA_SUPERVISOR = 'supervisorHome';
export const PANTALLA_SIN_ACCESO = 'sinAcceso';

export const MENSAJE_SIN_ACCESO = 'Este usuario no tiene acceso a la app';

// sesion: { rol, ... }. Devuelve la pantalla inicial.
export function pantallaInicial(sesion) {
  if (esRolRuta(sesion?.rol)) return PANTALLA_RUTA;
  if (esRolSupervisor(sesion?.rol)) return PANTALLA_SUPERVISOR;
  return PANTALLA_SIN_ACCESO;
}

// Sesión a partir del JSON local (coagro-config.json).
export function sesionDeConfig(config) {
  const user = config?.user ?? {};
  return { email: user.email ?? null, nombres: user.nombres ?? null, rol: rolDe(user) };
}

// Prepara lo que necesita la pantalla antes de mostrarla. Solo RUTA trabaja con la base local
// (handheld, rutas, sincronización); el supervisor no crea ni abre la base.
export async function prepararPantalla(pantalla) {
  if (pantalla === PANTALLA_RUTA) await initDatabase();
}

// Cierra la sesión del equipo (igual que "Cerrar sesión" del inicio).
export async function cerrarSesion() {
  clearSession();
  await borrarSesionRecordada();
}
