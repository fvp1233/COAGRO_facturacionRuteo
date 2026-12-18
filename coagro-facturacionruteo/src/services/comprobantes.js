import { File } from 'expo-file-system';

import { getArchivo, isAuthError, isNetworkError, postForm } from './api';
import { abrirPdf } from './fichaArticulo';
import {
  cargarDocumentPicker,
  cargarImageManipulator,
  cargarImagePicker,
  MENSAJE_ACTUALIZAR_APP,
} from './modulosNativos';
import { PATHS, TIMEOUT_ENVIO_MS } from '../config/api';
import { COMPROBANTES_ACTIVOS } from '../config/funciones';
import { getDatabase } from '../db/database';
import {
  existeArchivo,
  getFilaComprobante,
  guardarCopiaServidor,
  leerColaParaSubir,
  marcarComprobanteRechazado,
  marcarComprobanteReintento,
  marcarComprobanteSubido,
  MAX_BYTES_COMPROBANTE,
} from '../repositories/comprobantes';

// Comprobantes de transferencia / depósito de los recibos (ver repositories/comprobantes).
// - prepararComprobante: toma la foto o elige la imagen / PDF; las imágenes se reducen aquí (lado
//   mayor 1600 px, JPEG 80 %) y el PDF se valida (< 10 MB) antes de encolar.
// - subirColaComprobantes: sube la cola uno por uno, solo los recibos que el servidor ya aceptó.
//   Nunca lanza: no debe bloquear la sincronización.
// - verComprobante: copia local o, si no hay, la baja del servidor.

const LADO_MAX = 1600;
const CALIDAD_JPEG = 0.8;
const MB = (bytes) => (bytes / (1024 * 1024)).toFixed(1);

const tamanoDe = (uri) => {
  try {
    return new File(uri).size ?? null;
  } catch {
    return null;
  }
};

// Reduce la imagen (respeta la orientación de la cámara: se decodifica ya rotada) y la guarda en JPEG.
async function reducirImagen(uri) {
  const manipulador = cargarImageManipulator();
  if (!manipulador) throw new Error(MENSAJE_ACTUALIZAR_APP);
  const { ImageManipulator, SaveFormat } = manipulador;
  const ctx = ImageManipulator.manipulate(uri, { maxWidth: LADO_MAX, maxHeight: LADO_MAX });
  let img = null;
  try {
    img = await ctx.renderAsync();
    const res = await img.saveAsync({ compress: CALIDAD_JPEG, format: SaveFormat.JPEG });
    const tamano = tamanoDe(res.uri);
    if (tamano != null && tamano > MAX_BYTES_COMPROBANTE) {
      throw new Error(`La imagen pesa ${MB(tamano)} MB aun reducida; el máximo es 10 MB.`);
    }
    return { uri: res.uri, tipo: 'jpg', nombre: 'Foto', tamano, ancho: res.width, alto: res.height };
  } finally {
    try {
      img?.release?.();
      ctx.release?.();
    } catch {
      // nada que liberar
    }
  }
}

const esPdf = (asset) =>
  String(asset?.mimeType ?? '').toLowerCase() === 'application/pdf' || /\.pdf$/i.test(asset?.name ?? '');
const esImagen = (asset) =>
  String(asset?.mimeType ?? '').toLowerCase().startsWith('image/') || /\.(jpe?g|png|webp|heic|heif)$/i.test(asset?.name ?? '');

// origen: 'camara' | 'galeria' | 'archivo'. Devuelve { uri, tipo: 'jpg' | 'pdf', nombre, tamano } o null
// si el usuario canceló. Lanza Error con un mensaje para el usuario (sin permiso, PDF muy grande...).
export async function prepararComprobante(origen) {
  if (!COMPROBANTES_ACTIVOS) throw new Error('Adjuntar comprobantes no está disponible por ahora.');
  // Los módulos nativos se cargan aquí (no al abrir la app): el APK instalado puede no tenerlos.
  const ImagePicker = origen === 'archivo' ? null : cargarImagePicker();
  const DocumentPicker = origen === 'archivo' ? cargarDocumentPicker() : null;
  if (origen === 'archivo' ? !DocumentPicker : !ImagePicker) throw new Error(MENSAJE_ACTUALIZAR_APP);
  if (origen === 'camara') {
    const permiso = await ImagePicker.requestCameraPermissionsAsync();
    if (!permiso.granted) {
      throw new Error('La app no tiene permiso para usar la cámara. Actívalo en los ajustes del teléfono.');
    }
    const r = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 1, exif: false });
    if (r.canceled || !r.assets?.[0]) return null;
    return reducirImagen(r.assets[0].uri);
  }
  if (origen === 'galeria') {
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1, exif: false });
    if (r.canceled || !r.assets?.[0]) return null;
    return reducirImagen(r.assets[0].uri);
  }
  const r = await DocumentPicker.getDocumentAsync({
    type: ['image/*', 'application/pdf'],
    copyToCacheDirectory: true,
    multiple: false,
  });
  if (r.canceled || !r.assets?.[0]) return null;
  const asset = r.assets[0];
  if (esPdf(asset)) {
    const tamano = asset.size ?? tamanoDe(asset.uri);
    if (tamano != null && tamano > MAX_BYTES_COMPROBANTE) {
      throw new Error(`El PDF pesa ${MB(tamano)} MB; el máximo es 10 MB. Elige uno más liviano.`);
    }
    return { uri: asset.uri, tipo: 'pdf', nombre: asset.name ?? 'Comprobante.pdf', tamano };
  }
  if (esImagen(asset)) return reducirImagen(asset.uri);
  throw new Error('El comprobante debe ser una imagen (JPEG, PNG o WebP) o un PDF.');
}

// --- Subida de la cola -----------------------------------------------------------------------------

const sinAcentos = (s) =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();

// Errores del servidor que no se arreglan reintentando: se marca RECHAZADO.
const PERMANENTES = [
  'ya fue procesado',
  'no tiene transferencia ni deposito',
  'debe ser una imagen',
  'supera el maximo',
];

// 'permanente' | 'sinRecibo' (el recibo aún no llega al servidor) | 'temporal'.
export function clasificarErrorComprobante(error) {
  if (isNetworkError(error) || isAuthError(error)) return 'temporal';
  const m = sinAcentos(error?.message);
  if (PERMANENTES.some((p) => m.includes(p))) return 'permanente';
  if (m.includes('no existe el recibo')) return 'sinRecibo';
  // 'indique ctaBco' (siempre se manda: si llega es un bug, queda registrado), 5xx, timeout y otros.
  return 'temporal';
}

// Espera creciente: 1, 2, 4, 8... minutos, hasta 6 horas.
const esperaMinutos = (intentos) => Math.min(2 ** Math.max(0, intentos), 360);
const enMinutos = (min) => new Date(Date.now() + min * 60000).toISOString();

const textoError = (e) => String(e?.message || 'Error al subir el comprobante.').split('\n')[0];

async function subirUno(db, c) {
  if (!existeArchivo(c.RUTA_ARCHIVO)) {
    await marcarComprobanteRechazado(
      db,
      c.NUM_DEP,
      c.CTA_BCO,
      'La copia del comprobante ya no está en el equipo. Vuelve a adjuntarlo.'
    );
    return 'rechazado';
  }
  // El fetch de Expo (expo/fetch) no acepta la parte "estilo React Native" { uri, name, type }
  // ("Unsupported FormDataPart implementation"): se adjunta el File de expo-file-system, que es un
  // Blob (su tipo sale de la extensión de la copia: .jpg / .pdf).
  const form = new FormData();
  form.append('archivo', new File(c.RUTA_ARCHIVO), `comprobante_${c.NUM_DEP}.${c.TIPO}`);
  try {
    // success: true (también duplicado: true, el mismo archivo ya estaba) -> subido.
    await postForm(PATHS.reciboComprobante(c.NUM_DEP, c.CTA_BCO), form, { timeout: TIMEOUT_ENVIO_MS });
    await marcarComprobanteSubido(db, c.NUM_DEP, c.CTA_BCO);
    return 'subido';
  } catch (e) {
    const clase = clasificarErrorComprobante(e);
    if (clase === 'permanente') {
      await marcarComprobanteRechazado(db, c.NUM_DEP, c.CTA_BCO, textoError(e));
      return 'rechazado';
    }
    // Recibo que aún no llega: se reintenta con el próximo envío (la sincronización fuerza el intento).
    const minutos = clase === 'sinRecibo' ? 12 * 60 : esperaMinutos(c.INTENTOS ?? 0);
    if (/ctabco/i.test(e?.message ?? '')) console.warn('[comprobantes] El servidor pidió ctaBco:', c.NUM_DEP, c.CTA_BCO);
    await marcarComprobanteReintento(db, c.NUM_DEP, c.CTA_BCO, textoError(e), enMinutos(minutos));
    // Sin red o sin sesión los demás fallarían igual: se corta aquí.
    return isNetworkError(e) || isAuthError(e) ? 'cortar' : 'pendiente';
  }
}

async function procesar(forzar) {
  const resumen = { subidos: 0, rechazados: [], pendientes: 0, ultimoError: null };
  const db = await getDatabase();
  const cola = await leerColaParaSubir(db);
  const ahora = new Date().toISOString();
  for (const [i, c] of cola.entries()) {
    if (!forzar && c.PROXIMO_INTENTO && c.PROXIMO_INTENTO > ahora) {
      resumen.pendientes += 1;
      continue;
    }
    const r = await subirUno(db, c);
    if (r === 'subido') resumen.subidos += 1;
    else if (r === 'rechazado') {
      const fila = await getFilaComprobante(c.NUM_DEP, c.CTA_BCO);
      resumen.rechazados.push({ recibo: c.NUM_DEP, cuenta: c.CTA_BCO, error: fila?.ULTIMO_ERROR ?? '' });
    } else {
      resumen.pendientes += 1;
      const fila = await getFilaComprobante(c.NUM_DEP, c.CTA_BCO);
      resumen.ultimoError = fila?.ULTIMO_ERROR ?? null;
      if (r === 'cortar') {
        resumen.pendientes += cola.length - i - 1;
        break;
      }
    }
  }
  return resumen;
}

// Una sola subida a la vez. forzar: ignora la espera creciente (Enviar / Cargar datos). Si llega un
// pedido forzado mientras corre uno automático, se vuelve a correr al terminar.
let enCurso = null;
export async function subirColaComprobantes({ forzar = false } = {}) {
  const sinNada = (e) => ({ subidos: 0, rechazados: [], pendientes: 0, ultimoError: e ? textoError(e) : null });
  // Comprobantes apagados (config/funciones): no se sube nada.
  if (!COMPROBANTES_ACTIVOS) return sinNada();
  while (enCurso) {
    const previo = await enCurso.catch(sinNada);
    if (!forzar) return previo;
  }
  const propio = procesar(forzar);
  enCurso = propio;
  try {
    return await propio;
  } catch (e) {
    return sinNada(e);
  } finally {
    if (enCurso === propio) enCurso = null;
  }
}

// --- Ver ------------------------------------------------------------------------------------------

const EXT_POR_TIPO = { 'application/pdf': 'pdf', 'image/png': 'png', 'image/webp': 'webp' };

// Devuelve { uri, tipo: 'jpg' | 'png' | 'webp' | 'pdf' } del comprobante de la parte: la copia local
// si existe; si no, lo baja del servidor (y guarda la copia). Lanza Error con mensaje para el usuario.
export async function verComprobante({ numDep, ctaBco }) {
  const fila = await getFilaComprobante(numDep, ctaBco);
  if (fila && existeArchivo(fila.RUTA_ARCHIVO)) return { uri: fila.RUTA_ARCHIVO, tipo: fila.TIPO };
  let respuesta;
  try {
    respuesta = await getArchivo(PATHS.reciboComprobante(numDep, ctaBco), { conTipo: true, timeout: TIMEOUT_ENVIO_MS });
  } catch (e) {
    if (isNetworkError(e)) throw new Error('Necesitas conexión para ver este comprobante.');
    throw e;
  }
  const tipo = EXT_POR_TIPO[respuesta.tipo] ?? 'jpg';
  const archivo = await guardarCopiaServidor({ numDep, ctaBco, bytes: respuesta.bytes, tipo });
  return { uri: archivo.uri, tipo };
}

// Abre un PDF local con el visor del sistema.
export function abrirComprobantePdf(uri, titulo = 'Comprobante') {
  return abrirPdf(new File(uri), titulo);
}
