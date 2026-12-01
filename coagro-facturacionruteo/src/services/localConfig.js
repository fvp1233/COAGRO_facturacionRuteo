import { File, Paths } from 'expo-file-system';

import { generateSalt, hashPassword, verifyPassword } from './security';
import { hostProtocol, normalizeEmail, normalizeHandheld, normalizeHost } from '../utils/validators';

// Archivo JSON con la configuración del primer uso (conexión + primer usuario).
// Vive en el directorio de documentos de la app (no lo borra el sistema).
const CONFIG_FILE = 'coagro-config.json';
const CONFIG_VERSION = 1;

function configFile() {
  return new File(Paths.document, CONFIG_FILE);
}

export function configExists() {
  try {
    return configFile().exists;
  } catch {
    return false;
  }
}

// Devuelve la configuración o null si no existe / está corrupta.
export async function readConfig() {
  try {
    const file = configFile();
    if (!file.exists) return null;
    const config = JSON.parse(await file.text());
    if (!config?.user?.email || !config?.user?.passwordHash) return null;
    return config;
  } catch {
    return null;
  }
}

// Crea el JSON con el primer usuario. La contraseña se guarda como sal + hash.
// Se llama solo después de un login en línea exitoso: el login offline queda limitado a
// usuarios que el servidor ya validó.
// `rol` y `nombres` vienen de usuario del login en línea; si el servidor no manda rol, no se guarda
// la propiedad (ver constants/roles.rolDe).
export async function createConfig({ host, handheld, email, password, rol, nombres }) {
  const salt = await generateSalt();
  const config = {
    version: CONFIG_VERSION,
    createdAt: new Date().toISOString(),
    connection: {
      host: normalizeHost(host),
      protocol: hostProtocol(host),
      handheld: normalizeHandheld(handheld),
    },
    user: {
      email: normalizeEmail(email),
      salt,
      passwordHash: await hashPassword(password, salt),
      ...(rol !== undefined ? { rol } : {}),
      ...(nombres ? { nombres } : {}),
    },
  };

  writeConfig(config);
  return config;
}

function writeConfig(config) {
  const file = configFile();
  if (!file.exists) file.create();
  file.write(JSON.stringify(config, null, 2));
}

// Actualiza rol y/o nombres del usuario guardado (p. ej. cuando /fr/mobile/sesion responde otro rol).
// Devuelve la configuración nueva, o null si no hay configuración.
export async function actualizarUsuarioConfig(cambios) {
  const config = await readConfig();
  if (!config) return null;
  const nueva = { ...config, user: { ...config.user, ...cambios } };
  writeConfig(nueva);
  return nueva;
}

// Valida credenciales contra el JSON. Devuelve la config si son correctas, o null.
export async function checkCredentials(email, password) {
  const config = await readConfig();
  if (!config) return null;
  if (normalizeEmail(email) !== config.user.email) return null;
  const ok = await verifyPassword(password, config.user.salt, config.user.passwordHash);
  return ok ? config : null;
}

// Útil durante desarrollo para volver al primer uso.
export function deleteConfig() {
  const file = configFile();
  if (file.exists) file.delete();
}
