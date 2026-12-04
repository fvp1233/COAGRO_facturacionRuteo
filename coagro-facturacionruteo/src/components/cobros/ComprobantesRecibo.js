import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Image, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';

import EstadoComprobante from './EstadoComprobante';
import { encolarComprobante, getPartesComprobante } from '../../repositories/comprobantes';
import {
  abrirComprobantePdf,
  prepararComprobante,
  subirColaComprobantes,
  verComprobante,
} from '../../services/comprobantes';
import { colors, radius, spacing } from '../../theme';

const ORIGENES = [
  { id: 'camara', titulo: 'Cámara', detalle: 'Tomar una foto del voucher', icono: 'camera' },
  { id: 'galeria', titulo: 'Galería', detalle: 'Elegir una foto o captura', icono: 'image' },
  { id: 'archivo', titulo: 'Archivo', detalle: 'Imagen o PDF del teléfono', icono: 'file' },
];

const tamanoTexto = (bytes) =>
  bytes == null ? '' : bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1048576).toFixed(1)} MB`;

function Boton({ icono, texto, onPress, disabled, principal }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.boton,
        principal && styles.botonPrincipal,
        disabled && styles.deshabilitado,
        pressed && styles.pressed,
      ]}
    >
      <Feather name={icono} size={15} color={principal ? colors.onPrimary : colors.primary} />
      <Text style={[styles.botonTexto, principal && styles.botonTextoPrincipal]}>{texto}</Text>
    </Pressable>
  );
}

// Comprobantes (foto o PDF) de las transferencias y depósitos del recibo: uno por cuenta de banco.
// Se adjuntan aquí y quedan en cola; se suben después de que el recibo se envía (Datos > Enviar /
// Cargar datos, o al volver la conexión). Es opcional: no bloquea el cobro.
// numDep: número del recibo. Si el recibo no tiene transferencia ni depósito no se dibuja nada.
export default function ComprobantesRecibo({ numDep }) {
  const [partes, setPartes] = useState([]);
  // Parte a la que se le está eligiendo comprobante ({ cuenta, ... }) y el archivo elegido.
  const [eligiendo, setEligiendo] = useState(null);
  const [elegido, setElegido] = useState(null);
  const [ocupado, setOcupado] = useState(false);
  const [visor, setVisor] = useState(null); // uri de la imagen que se ve en grande

  const leer = useCallback(
    () =>
      getPartesComprobante(numDep)
        .then(setPartes)
        .catch(() => setPartes([])),
    [numDep]
  );

  useEffect(() => {
    leer();
  }, [leer]);

  if (!partes.length) return null;

  const cerrar = () => {
    setEligiendo(null);
    setElegido(null);
  };

  const elegir = async (origen) => {
    setOcupado(true);
    try {
      const archivo = await prepararComprobante(origen);
      if (archivo) setElegido(archivo);
    } catch (e) {
      Alert.alert('No se pudo usar el archivo', e?.message || 'Intenta de nuevo.');
    } finally {
      setOcupado(false);
    }
  };

  const confirmar = async () => {
    if (!eligiendo || !elegido) return;
    setOcupado(true);
    try {
      await encolarComprobante({ numDep, ctaBco: eligiendo.cuenta, archivo: elegido });
      const enviado = eligiendo.enviado;
      cerrar();
      await leer();
      if (enviado) {
        // El recibo ya está en el servidor: se intenta subir de una vez (sin red queda en cola).
        await subirColaComprobantes();
        await leer();
      } else {
        Alert.alert(
          'Comprobante guardado',
          'Se subirá al servidor cuando envíes el recibo (Datos > Enviar Datos o Cargar datos).'
        );
      }
    } catch (e) {
      Alert.alert('No se guardó el comprobante', e?.message || 'Intenta de nuevo.');
    } finally {
      setOcupado(false);
    }
  };

  const abrir = async (archivo) => {
    if (archivo.tipo === 'pdf') await abrirComprobantePdf(archivo.uri, `Comprobante ${numDep}`);
    else setVisor(archivo.uri);
  };

  const ver = async (parte) => {
    setOcupado(true);
    try {
      const archivo = parte.archivo ?? (await verComprobante({ numDep, ctaBco: parte.cuenta }));
      await abrir(archivo);
      if (!parte.archivo) await leer();
    } catch (e) {
      Alert.alert('No se pudo abrir el comprobante', e?.message || 'Intenta de nuevo.');
    } finally {
      setOcupado(false);
    }
  };

  const varias = partes.length > 1;

  return (
    <View style={styles.caja}>
      <Text style={styles.titulo}>COMPROBANTE DE TRANSFERENCIA / DEPÓSITO</Text>
      {partes.map((p) => {
        const tiene = p.estado !== 'sin' || Boolean(p.archivo);
        const puedeVer = p.estado === 'subido' || Boolean(p.archivo);
        return (
          <View key={p.cuenta} style={styles.parte}>
            {varias ? (
              <Text style={styles.cuenta} numberOfLines={1}>
                Cuenta {p.nombreCuenta ? `${p.nombreCuenta} · ` : ''}{p.cuenta}
              </Text>
            ) : null}
            <EstadoComprobante estado={p.estado} motivo={p.motivo} conMotivo />
            {p.estado === 'cola' && !p.enviado ? (
              <Text style={styles.nota}>Se subirá después de enviar el recibo.</Text>
            ) : null}
            <View style={styles.botones}>
              {puedeVer ? <Boton icono="eye" texto="Ver comprobante" onPress={() => ver(p)} disabled={ocupado} /> : null}
              {/* Procesado en el ERP: el servidor ya no acepta cambiarlo. */}
              {!p.procesado ? (
                <Boton
                  icono="paperclip"
                  texto={tiene ? 'Cambiar comprobante' : 'Adjuntar comprobante'}
                  onPress={() => setEligiendo(p)}
                  disabled={ocupado}
                  principal={!tiene}
                />
              ) : null}
            </View>
          </View>
        );
      })}

      {/* Elegir origen y vista previa antes de confirmar. */}
      <Modal visible={Boolean(eligiendo)} transparent animationType="slide" onRequestClose={cerrar}>
        <Pressable style={styles.fondo} onPress={ocupado ? undefined : cerrar}>
          <Pressable style={styles.hoja} onPress={() => {}}>
            <Text style={styles.hojaTitulo}>
              {elegido ? 'Revisa el comprobante' : 'Adjuntar comprobante'}
            </Text>
            {varias && eligiendo ? <Text style={styles.nota}>Cuenta {eligiendo.cuenta}</Text> : null}

            {!elegido ? (
              ORIGENES.map((o) => (
                <Pressable
                  key={o.id}
                  onPress={() => elegir(o.id)}
                  disabled={ocupado}
                  style={({ pressed }) => [styles.origen, pressed && styles.pressed]}
                >
                  <Feather name={o.icono} size={20} color={colors.primary} />
                  <View style={styles.flex}>
                    <Text style={styles.origenTitulo}>{o.titulo}</Text>
                    <Text style={styles.nota}>{o.detalle}</Text>
                  </View>
                </Pressable>
              ))
            ) : (
              <View style={styles.previa}>
                {elegido.tipo === 'pdf' ? (
                  <Pressable
                    onPress={() => abrirComprobantePdf(elegido.uri, 'Comprobante').catch(() => {})}
                    style={({ pressed }) => [styles.pdf, pressed && styles.pressed]}
                  >
                    <Feather name="file-text" size={36} color={colors.primary} />
                    <Text style={styles.origenTitulo} numberOfLines={2}>{elegido.nombre}</Text>
                    <Text style={styles.nota}>{tamanoTexto(elegido.tamano)} · Toca para verlo</Text>
                  </Pressable>
                ) : (
                  <Pressable onPress={() => setVisor(elegido.uri)}>
                    <Image source={{ uri: elegido.uri }} style={styles.imagenPrevia} resizeMode="contain" />
                    <Text style={[styles.nota, styles.centro]}>{tamanoTexto(elegido.tamano)} · Toca para ampliar</Text>
                  </Pressable>
                )}
              </View>
            )}

            {ocupado ? <ActivityIndicator color={colors.primary} style={styles.cargando} /> : null}

            <View style={styles.botones}>
              {elegido ? (
                <>
                  <Boton icono="refresh-cw" texto="Cambiar" onPress={() => setElegido(null)} disabled={ocupado} />
                  <Boton icono="check" texto="Confirmar" onPress={confirmar} disabled={ocupado} principal />
                </>
              ) : null}
              <Boton icono="x" texto="Cancelar" onPress={cerrar} disabled={ocupado} />
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Visor de imagen. */}
      <Modal visible={Boolean(visor)} transparent animationType="fade" onRequestClose={() => setVisor(null)}>
        <View style={styles.visor}>
          {visor ? <Image source={{ uri: visor }} style={styles.visorImagen} resizeMode="contain" /> : null}
          <Pressable onPress={() => setVisor(null)} style={({ pressed }) => [styles.visorCerrar, pressed && styles.pressed]}>
            <Feather name="x" size={22} color="#FFFFFF" />
          </Pressable>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  caja: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.sm,
    gap: spacing.sm,
  },
  titulo: { fontSize: 11, fontWeight: '800', color: colors.success },
  parte: { backgroundColor: colors.surface, borderRadius: radius.sm + 2, padding: spacing.sm + 2, gap: spacing.xs },
  cuenta: { fontSize: 12, fontWeight: '700', color: colors.text },
  nota: { fontSize: 11, color: colors.textMuted },
  botones: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.xs },
  boton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: spacing.sm + 2,
    height: 36,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: colors.primary,
  },
  botonPrincipal: { backgroundColor: colors.primary },
  botonTexto: { fontSize: 13, fontWeight: '700', color: colors.primary },
  botonTextoPrincipal: { color: colors.onPrimary },
  deshabilitado: { opacity: 0.5 },
  pressed: { opacity: 0.7 },
  flex: { flex: 1 },
  centro: { textAlign: 'center', marginTop: spacing.xs },
  fondo: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
  hoja: {
    backgroundColor: colors.background,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    padding: spacing.md,
    gap: spacing.sm,
  },
  hojaTitulo: { fontSize: 16, fontWeight: '800', color: colors.text },
  origen: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.sm + 2,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  origenTitulo: { fontSize: 14, fontWeight: '700', color: colors.text },
  previa: { alignItems: 'stretch' },
  imagenPrevia: { width: '100%', height: 280, backgroundColor: colors.surface, borderRadius: radius.md },
  pdf: {
    alignItems: 'center',
    gap: spacing.xs,
    padding: spacing.lg,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  cargando: { marginVertical: spacing.xs },
  visor: { flex: 1, backgroundColor: '#000000', justifyContent: 'center' },
  visorImagen: { width: '100%', height: '100%' },
  visorCerrar: {
    position: 'absolute',
    top: 40,
    right: 20,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
