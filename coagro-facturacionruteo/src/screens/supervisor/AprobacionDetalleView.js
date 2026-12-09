import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  BackHandler,
  Image,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Feather } from '@expo/vector-icons';

import CenteredHeader from '../../components/ui/CenteredHeader';
import {
  BotonAprobar,
  BotonRechazar,
  resumenDocumento,
  vendedoresRecibo,
} from '../../components/supervisor/AprobacionItem';
import CotizacionLineasTable from '../../components/supervisor/CotizacionLineasTable';
import DescuentoLineasTable, { lineaSobreTope } from '../../components/supervisor/DescuentoLineasTable';
import NotaCreditoLineasTable from '../../components/supervisor/NotaCreditoLineasTable';
import ReciboLineasTable from '../../components/supervisor/ReciboLineasTable';
import { fechaHoraDe, horaDe, textoPct } from '../../components/supervisor/formato';
import { isNetworkError } from '../../services/api';
import {
  abrirCotizacionPdf,
  abrirReciboComprobante,
  abrirReciboPdf,
  getDetalleAprobacion,
  TIPOS,
} from '../../services/supervisorAprobaciones';
import { formatMonto } from '../../utils/formato';
import { colors, radius, spacing } from '../../theme';

const TITULOS = {
  recibo: 'Recibo',
  notaCredito: 'Nota de crédito',
  cotizacion: 'Cotización',
  descuento: 'Descuento',
};

// 'DD/MM/YYYY' de los primeros 10 caracteres ('YYYY-MM-DD...' o ISO con "Z" que en realidad es hora
// local): no se convierte con new Date().
const fechaDe = (v) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v ?? ''));
  return m ? `${m[3]}/${m[2]}/${m[1]}` : v ? String(v) : '';
};

// Detalle de un documento de la bandeja (GET .../aprobaciones/<tipo>/...): encabezado y líneas, con
// los botones de PDF / comprobante y, en recibos y notas de crédito, Aprobar.
// item: el documento de la lista. onAprobar(): pide confirmación y aprueba (AprobacionesView).
// onRechazar(): igual, para rechazar (solo descuentos sobre el tope).
export default function AprobacionDetalleView({
  tipo,
  item,
  nombreVendedor,
  onBack,
  onAuthError,
  onAprobar,
  onRechazar,
  enLinea,
  aprobando,
}) {
  const [estado, setEstado] = useState({ datos: null, cargando: true, refrescando: false, error: '' });
  const [abriendo, setAbriendo] = useState(null);
  const [imagen, setImagen] = useState(null);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (imagen) setImagen(null);
      else onBack();
      return true;
    });
    return () => sub.remove();
  }, [onBack, imagen]);

  const cargar = useCallback(
    async (refrescando = false) => {
      setEstado((s) => ({ ...s, cargando: !refrescando, refrescando, error: '' }));
      try {
        const datos = await getDetalleAprobacion(tipo, item);
        setEstado({ datos, cargando: false, refrescando: false, error: '' });
      } catch (e) {
        if (onAuthError(e)) return;
        setEstado((s) => ({
          ...s,
          cargando: false,
          refrescando: false,
          error: isNetworkError(e) ? 'Requiere conexión para ver el detalle.' : e?.message || 'No se pudo consultar el detalle.',
        }));
      }
    },
    [tipo, item, onAuthError]
  );

  useEffect(() => {
    cargar();
  }, [cargar]);

  // Abre un PDF (visor del sistema) o una imagen (en esta pantalla).
  const abrir = async (clave, fn) => {
    setAbriendo(clave);
    try {
      const r = await fn({ ...item, ...(estado.datos?.encabezado ?? {}) });
      if (r.tipo === 'imagen') setImagen(r.uri);
    } catch (e) {
      if (onAuthError(e)) return;
      Alert.alert('No se pudo abrir el archivo', e?.message || 'Intenta de nuevo.');
    } finally {
      setAbriendo(null);
    }
  };

  const { datos, cargando, refrescando, error } = estado;
  // Lo de la lista primero y encima el encabezado del detalle (más completo).
  const e = { ...item, ...(datos?.encabezado ?? {}) };
  const lineas = datos?.lineas ?? [];
  const r = resumenDocumento(tipo, e);

  return (
    <View style={styles.root}>
      <CenteredHeader title={`${TITULOS[tipo]} ${r.numero ?? ''}`} subtitle="APROBACIONES" onBack={onBack} />
      <ScrollView
        contentContainerStyle={styles.contenido}
        refreshControl={
          <RefreshControl refreshing={refrescando} onRefresh={() => cargar(true)} colors={[colors.primary]} />
        }
      >
        <View style={styles.tarjeta}>
          <View style={styles.filaMonto}>
            <Text style={styles.montoEtiqueta}>Monto</Text>
            <Text style={styles.monto}>{formatMonto(r.monto ?? 0)}</Text>
          </View>
          {tipo === 'descuento' ? (
            <EncabezadoDescuento e={e} lineas={lineas} nombreVendedor={nombreVendedor} />
          ) : null}
          {tipo === 'recibo' ? <EncabezadoRecibo e={e} nombreVendedor={nombreVendedor} /> : null}
          {tipo === 'notaCredito' ? <EncabezadoNotaCredito e={e} nombreVendedor={nombreVendedor} /> : null}
          {tipo === 'cotizacion' ? <EncabezadoCotizacion e={e} item={item} nombreVendedor={nombreVendedor} /> : null}
        </View>

        {tipo === 'descuento' && datos ? <ResumenDescuento r={datos.resumen ?? {}} /> : null}

        <View style={styles.botones}>
          {tipo === 'recibo' ? (
            <>
              <Boton icono="file" texto="Ver recibo" cargando={abriendo === 'pdf'} onPress={() => abrir('pdf', abrirReciboPdf)} />
              {e.COMPROBANTE === 'S' ? (
                <Boton
                  icono="paperclip"
                  texto="Ver comprobante"
                  cargando={abriendo === 'comprobante'}
                  onPress={() => abrir('comprobante', abrirReciboComprobante)}
                />
              ) : null}
            </>
          ) : null}
          {tipo === 'cotizacion' ? (
            <Boton icono="file" texto="Ver PDF" cargando={abriendo === 'pdf'} onPress={() => abrir('pdf', abrirCotizacionPdf)} />
          ) : null}
        </View>

        {error ? (
          <View style={styles.error}>
            <Text style={styles.errorTexto}>{error}</Text>
          </View>
        ) : null}

        {cargando ? (
          <ActivityIndicator color={colors.primary} style={styles.cargando} />
        ) : datos ? (
          <>
            <Text style={styles.seccion}>Líneas ({lineas.length})</Text>
            {tipo === 'recibo' ? <ReciboLineasTable lineas={lineas} /> : null}
            {tipo === 'notaCredito' ? <NotaCreditoLineasTable lineas={lineas} /> : null}
            {tipo === 'cotizacion' ? <CotizacionLineasTable lineas={lineas} /> : null}
            {tipo === 'descuento' ? <DescuentoLineasTable lineas={lineas} /> : null}
          </>
        ) : null}
      </ScrollView>

      {TIPOS[tipo].aprobable && e.APROBADO !== 'S' && pendiente(tipo, e) ? (
        <View style={[styles.pie, onRechazar && styles.pieDoble]}>
          {onRechazar ? (
            <BotonRechazar onPress={onRechazar} enLinea={enLinea} aprobando={aprobando} style={styles.flex} />
          ) : null}
          <BotonAprobar onPress={onAprobar} enLinea={enLinea} aprobando={aprobando} style={onRechazar ? styles.flex : null} />
        </View>
      ) : null}

      <Modal visible={Boolean(imagen)} transparent animationType="fade" onRequestClose={() => setImagen(null)}>
        <View style={styles.visor}>
          {imagen ? <Image source={{ uri: imagen }} style={styles.visorImagen} resizeMode="contain" /> : null}
          <Pressable onPress={() => setImagen(null)} style={({ pressed }) => [styles.visorCerrar, pressed && styles.pressed]}>
            <Feather name="x" size={22} color="#FFFFFF" />
          </Pressable>
        </View>
      </Modal>
    </View>
  );
}

function EncabezadoRecibo({ e, nombreVendedor }) {
  return (
    <>
      <Dato etiqueta="Fecha" valor={fechaHoraDe(e.FEC_DEP)} />
      <Dato etiqueta="Cuenta" valor={[e.NOM_CTA, e.CTA_BCO].filter(Boolean).join(' · ')} />
      <Dato etiqueta="Vendedor" valor={vendedoresRecibo(e, nombreVendedor)} />
      <Dato etiqueta="Handheld" valor={e.HANDHELD} />
      <Dato etiqueta="Documentos" valor={e.LINEAS != null ? String(e.LINEAS) : ''} />
      <Dato etiqueta="Efectivo" valor={montoOpcional(e.TOTAL_EFE)} />
      <Dato etiqueta="Cheque" valor={montoOpcional(e.TOTAL_CHE)} />
      <Dato etiqueta="Depósito" valor={montoOpcional(e.TOTAL_DEP)} />
      <Dato etiqueta="Transferencia" valor={montoOpcional(e.TOTAL_TRA)} />
      <Dato etiqueta="Aprobado" valor={e.APROBADO === 'S' ? 'Sí' : e.APROBADO ? 'No' : ''} />
      <Notas texto={e.NOTAS} />
    </>
  );
}

function EncabezadoNotaCredito({ e, nombreVendedor }) {
  return (
    <>
      <Dato etiqueta="Fecha" valor={fechaHoraDe(e.FEC_DEV)} />
      <Dato etiqueta="Cliente" valor={[e.COD_CLT, e.NOM_CLT].filter(Boolean).join(' · ')} />
      <Dato etiqueta="Ruta" valor={e.COD_ZON} />
      <Dato etiqueta="CCF de referencia" valor={e.NUM_REF} />
      <Dato etiqueta="Motivo" valor={[e.COD_MODIFICACION, e.MOTIVO].filter(Boolean).join(' · ')} />
      <Dato etiqueta="Vendedor" valor={e.VENDEDOR ? nombreVendedor(e.VENDEDOR) : ''} />
      <Notas texto={e.OBS_DEV} />
    </>
  );
}

function EncabezadoCotizacion({ e, item, nombreVendedor }) {
  // FEC_PED / HOR_INI / HOR_FIN pueden venir como ISO con "Z" pero son hora local: se recortan.
  const inicio = horaDe(e.HOR_INI);
  const fin = horaDe(e.HOR_FIN);
  return (
    <>
      <Dato etiqueta="Fecha" valor={fechaDe(item.FEC_PED ?? e.FEC_PED)} />
      {inicio || fin ? <Dato etiqueta="Hora" valor={[inicio, fin].filter(Boolean).join(' – ')} /> : null}
      <Dato etiqueta="Cliente" valor={[e.COD_CLT, e.NOM_CLT].filter(Boolean).join(' · ')} />
      <Dato etiqueta="Ruta" valor={e.COD_ZON} />
      <Dato etiqueta="Vendedor" valor={e.VENDEDOR ? nombreVendedor(e.VENDEDOR) : ''} />
      <Notas texto={e.OBS_PED} />
    </>
  );
}

// Un descuento ya resuelto (ESTADO 'S' / 'N') no lleva botones; sin ESTADO se considera pendiente.
const pendiente = (tipo, e) => tipo !== 'descuento' || !e.ESTADO || e.ESTADO === 'P';
const ESTADOS_DESCUENTO = { P: 'Pendiente', S: 'Aprobado', N: 'Rechazado' };

function EncabezadoDescuento({ e, lineas, nombreVendedor }) {
  const sobreTope = e.LINEAS_SOBRE_TOPE ?? (lineas.length ? lineas.filter(lineaSobreTope).length : null);
  return (
    <>
      <Dato etiqueta="Documento" valor={e.TIP_DOC === 'C' ? 'Cotización' : e.TIP_DOC ? 'Pedido' : ''} />
      <Dato etiqueta="Cliente" valor={[e.COD_CLT, e.NOM_CLT].filter(Boolean).join(' · ')} />
      <Dato etiqueta="Ruta" valor={[e.COD_ZON, e.RUTA_DESCRIPCION].filter(Boolean).join(' · ')} />
      <Dato etiqueta="Vendedor" valor={e.NOMBRE_AGENTE || (e.VENDEDOR ? nombreVendedor(e.VENDEDOR) : '')} />
      <Dato etiqueta="Recibido" valor={fechaHoraDe(e.FECHA_RECIBIDO ?? e.FEC_PED)} />
      <Dato etiqueta="Líneas sobre el tope" valor={sobreTope != null ? String(sobreTope) : ''} />
      <Dato etiqueta="Estado" valor={ESTADOS_DESCUENTO[e.ESTADO] ?? ''} />
      {e.FECHA_RESUELTO ? <Dato etiqueta="Resuelto" valor={fechaHoraDe(e.FECHA_RESUELTO)} /> : null}
      <Notas texto={e.OBS_PED} />
    </>
  );
}

// Resumen del descuento: cuánto pasa del tope y el margen con el descuento pedido frente al del tope.
function ResumenDescuento({ r }) {
  const exceso = r.excesoMonto ?? r.EXCESO_MONTO;
  return (
    <View style={styles.resumen}>
      <Text style={styles.resumenTitulo}>Descuento sobre el tope</Text>
      <View style={styles.resumenFila}>
        <ValorResumen etiqueta="Exceso" valor={exceso != null ? formatMonto(exceso) : '—'} resaltar />
        <ValorResumen etiqueta="Margen estimado" valor={textoPct(r.margenEstimado)} />
        <ValorResumen etiqueta="Margen al tope" valor={textoPct(r.margenAlTope)} />
      </View>
    </View>
  );
}

function ValorResumen({ etiqueta, valor, resaltar }) {
  return (
    <View style={styles.resumenValor}>
      <Text style={styles.resumenEtiqueta}>{etiqueta}</Text>
      <Text style={[styles.resumenNumero, resaltar && styles.resumenResaltado]}>{valor}</Text>
    </View>
  );
}

const montoOpcional = (n) => (Number(n) ? formatMonto(n) : '');

function Dato({ etiqueta, valor, resaltar }) {
  if (valor == null || valor === '') return null;
  return (
    <View style={styles.dato}>
      <Text style={styles.datoEtiqueta}>{etiqueta}</Text>
      <Text style={[styles.datoValor, resaltar && styles.datoResaltado]}>{valor}</Text>
    </View>
  );
}

function Notas({ texto }) {
  if (!texto || !String(texto).trim()) return null;
  return <Text style={styles.notas}>{String(texto).trim()}</Text>;
}

function Boton({ icono, texto, onPress, cargando }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={cargando}
      style={({ pressed }) => [styles.boton, pressed && styles.pressed]}
    >
      {cargando ? (
        <ActivityIndicator size="small" color={colors.primary} />
      ) : (
        <Feather name={icono} size={16} color={colors.primary} />
      )}
      <Text style={styles.botonTexto}>{texto}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
  contenido: { padding: spacing.md, gap: spacing.sm + 2 },
  tarjeta: {
    backgroundColor: colors.background,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    padding: spacing.sm + 4,
    gap: 4,
  },
  filaMonto: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    paddingBottom: spacing.xs,
    marginBottom: spacing.xs,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  montoEtiqueta: { fontSize: 13, color: colors.textMuted },
  monto: { fontSize: 22, fontWeight: '800', color: colors.text },
  dato: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.md },
  datoEtiqueta: { fontSize: 13, color: colors.textMuted },
  datoValor: { flexShrink: 1, fontSize: 13, fontWeight: '600', color: colors.text, textAlign: 'right' },
  datoResaltado: { color: colors.warning, fontWeight: '800' },
  notas: { fontSize: 13, color: colors.textMuted, fontStyle: 'italic', marginTop: spacing.xs },
  botones: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  boton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 38,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: colors.primary,
    backgroundColor: colors.background,
  },
  botonTexto: { fontSize: 14, fontWeight: '700', color: colors.primary },
  seccion: { fontSize: 14, fontWeight: '700', color: colors.text, marginTop: spacing.sm },
  cargando: { marginVertical: spacing.xl },
  error: { backgroundColor: colors.errorSoft, borderRadius: radius.sm, padding: spacing.sm + 2 },
  errorTexto: { fontSize: 13, color: colors.error },
  flex: { flex: 1 },
  pieDoble: { flexDirection: 'row', gap: spacing.sm },
  resumen: {
    backgroundColor: '#FEEBD3',
    borderRadius: radius.md,
    padding: spacing.sm + 4,
    gap: spacing.xs,
  },
  resumenTitulo: { fontSize: 13, fontWeight: '700', color: '#B85F00' },
  resumenFila: { flexDirection: 'row', gap: spacing.sm },
  resumenValor: { flex: 1, gap: 2 },
  resumenEtiqueta: { fontSize: 11, color: colors.textMuted },
  resumenNumero: { fontSize: 15, fontWeight: '800', color: colors.text },
  resumenResaltado: { color: '#B85F00' },
  pie: {
    padding: spacing.md,
    backgroundColor: colors.background,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  visor: { flex: 1, backgroundColor: 'rgba(0,0,0,0.92)', justifyContent: 'center' },
  visorImagen: { width: '100%', height: '85%' },
  visorCerrar: {
    position: 'absolute',
    top: spacing.xl,
    right: spacing.md,
    width: 40,
    height: 40,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(255,255,255,0.15)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { opacity: 0.75 },
});
