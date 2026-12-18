import { ApiError, buildBaseUrl, getJson, postJson } from './api';
import { getDeviceFirma } from './deviceFirma';
import { saveToken } from './tokenStore';
import { getDatabase } from '../db/database';
import { registrarRutasReasignadas } from '../repositories/rutaActiva';
import { PATHS } from '../config/api';
import { esRolRuta, normalizarRol, rolDe } from '../constants/roles';
import { actualizarUsuarioConfig, readConfig } from './localConfig';
import { normalizeEmail, normalizeHandheld } from '../utils/validators';

// Registro, login en línea y sesión contra /fr/mobile/*. El token y su renovación automática
// viven en api.js (toda petición en línea va autenticada). El login offline (contra el JSON
// local) sigue en localConfig.checkCredentials.

// Crea el usuario en el servidor; queda pendiente hasta que un Admin lo apruebe en la web.
// `connection`: { host, protocol } (aún no existe la configuración local).
export async function registrarUsuario(connection, { email, nombres, password, handheld }) {
  const json = await postJson(
    PATHS.registro,
    {
      email: normalizeEmail(email),
      nombres: nombres.trim(),
      password,
      handheld: normalizeHandheld(handheld),
      firma: await getDeviceFirma(),
    },
    { base: buildBaseUrl(connection), auth: false }
  );
  return json.result;
}

// Login en línea: guarda el token (SecureStore) y usuario/handheld/rutas (SQLite, para trabajar
// offline). `connection` solo se pasa en el primer uso; si no, sale de la configuración guardada.
export async function loginEnLinea({ email, password, handheld }, connection) {
  const json = await postJson(
    PATHS.login,
    { email: normalizeEmail(email), password, handheld: normalizeHandheld(handheld), firma: await getDeviceFirma() },
    { base: connection ? buildBaseUrl(connection) : undefined, auth: false }
  );
  const result = json?.result;
  if (!result?.token) {
    throw new ApiError('El servidor no devolvió un token de sesión.');
  }
  await saveToken(result.token);
  // Solo RUTA usa la base local (handheld/rutas). El supervisor puede traer handheld null y rutas [].
  // DEMO (temporal): el supervisor cuya tablet tiene handheld la recibe (con sus rutas) para "Ver como
  // vendedor" y sincronizar; se guarda igual que RUTA.
  if (esRolRuta(rolDe(result.usuario)) || result.handheld) await guardarDatosSesion(result);
  return result;
}

// Confirma que el token sigue válido y actualiza usuario/handheld/rutas (pueden cambiar en la web).
// También actualiza el rol guardado en el JSON local; `rolCambiado` = true si el rol es otro y hay que
// volver a decidir la pantalla (services/navegacion.pantallaInicial).
export async function refrescarSesion() {
  const json = await getJson(PATHS.sesion);
  const result = json?.result ?? null;
  if (!result) return null;
  const { rol, rolCambiado } = await actualizarRolGuardado(result.usuario);
  if (esRolRuta(rol) || result.handheld) await guardarDatosSesion(result);
  return { ...result, rolCambiado };
}

// Guarda en el JSON local el rol (y nombres) que respondió el servidor. Si la respuesta no trae la
// propiedad `rol`, no se toca lo guardado. Si falla al guardar, se sigue con el rol que ya estaba,
// como si el servidor no hubiera mandado rol: "Cargar datos" de RUTA nunca se detiene por esto.
async function actualizarRolGuardado(usuario) {
  const config = await readConfig();
  const guardado = rolDe(config?.user);
  if (!config || !usuario || !Object.prototype.hasOwnProperty.call(usuario, 'rol')) {
    return { rol: guardado, rolCambiado: false };
  }
  const rolCambiado = normalizarRol(usuario.rol) !== normalizarRol(guardado);
  const faltaRol = !Object.prototype.hasOwnProperty.call(config.user, 'rol');
  const cambios = {};
  if (rolCambiado || faltaRol || usuario.rol !== config.user.rol) cambios.rol = usuario.rol;
  if (usuario.nombres && usuario.nombres !== config.user.nombres) cambios.nombres = usuario.nombres;
  if (Object.keys(cambios).length) {
    try {
      if (!(await actualizarUsuarioConfig(cambios))) return { rol: guardado, rolCambiado: false };
    } catch {
      return { rol: guardado, rolCambiado: false };
    }
  }
  return { rol: usuario.rol, rolCambiado };
}

// usuario, handheld y rutas del último login/sesión, en app_meta (JSON). rutas[] puede traer rutas
// reasignadas por un supervisor (REASIGNADA 'S', HANDHELD_ORIGEN, REASIGNADA_HASTA): se anotan en el
// historial de reasignaciones (rutaActiva.registrarRutasReasignadas).
async function guardarDatosSesion({ usuario, handheld, rutas }) {
  const db = await getDatabase();
  await db.runAsync("INSERT OR REPLACE INTO app_meta (key, value) VALUES ('mobile_sesion', ?)", [
    JSON.stringify({ usuario, handheld, rutas, actualizado: new Date().toISOString() }),
  ]);
  await registrarRutasReasignadas(rutas);
}
