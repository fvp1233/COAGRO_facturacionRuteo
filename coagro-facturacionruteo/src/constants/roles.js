// Roles de usuario de la app móvil (usuario.rol de /fr/mobile/login y /fr/mobile/sesion).
// Se comparan sin distinguir mayúsculas/minúsculas y sin espacios alrededor.
export const ROL_RUTA = 'RUTA';
export const ROL_SUPERVISOR = 'Supervisor';

export const normalizarRol = (rol) => (typeof rol === 'string' ? rol.trim().toLowerCase() : '');

const esRol = (rol, esperado) => {
  const r = normalizarRol(rol);
  return r !== '' && r === normalizarRol(esperado);
};

export const esRolRuta = (rol) => esRol(rol, ROL_RUTA);
export const esRolSupervisor = (rol) => esRol(rol, ROL_SUPERVISOR);

// Rol de un usuario guardado o recibido. Si el objeto NO trae la propiedad `rol` (configuración creada
// antes de que existieran los roles, cuando el backend solo dejaba entrar a RUTA) se toma como RUTA,
// para que los equipos ya configurados sigan funcionando igual. Un rol presente pero vacío o null
// NO se corrige: se trata como "sin acceso".
export function rolDe(usuario) {
  if (usuario && Object.prototype.hasOwnProperty.call(usuario, 'rol')) return usuario.rol;
  return ROL_RUTA;
}
