// Interruptores de funciones de la app (se cambian aquí y se publican con npm run publicar).

// Comprobantes (foto o PDF) de transferencias / depósitos de los cobros. APAGADO hasta instalar el APK
// nuevo en las tablets (trae la cámara y el selector de archivos; ver services/modulosNativos).
// Con false: no se muestra la sección del comprobante en el recibo ni su estado en la lista de
// recibos, y no se sube nada al servidor (la cola, si hubiera algo, queda guardada en el equipo).
// Para activarlo: true, y publicar.
export const COMPROBANTES_ACTIVOS = false;
