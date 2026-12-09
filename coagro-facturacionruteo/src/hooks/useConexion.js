import { useEffect, useState } from 'react';

import { cargarNetInfo } from '../services/modulosNativos';

// true mientras el equipo tiene conexión a internet (NetInfo). Si el APK no trae NetInfo, siempre
// true: la pantalla se entera de la falta de red cuando una consulta falla (ApiError 'RED').
export default function useConexion() {
  const [conectado, setConectado] = useState(true);

  useEffect(() => {
    const NetInfo = cargarNetInfo();
    if (!NetInfo) return undefined;
    return NetInfo.addEventListener((estado) => {
      setConectado(Boolean(estado.isConnected) && estado.isInternetReachable !== false);
    });
  }, []);

  return conectado;
}
