import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';

import { fechaHoraDe } from './formato';
import { formatMonto } from '../../utils/formato';
import { colors, radius, spacing } from '../../theme';

// Número, monto y nombre de un documento de la bandeja (para la lista, el detalle y la confirmación).
export function resumenDocumento(tipo, d) {
  if (tipo === 'recibo') return { numero: d.NUM_DEP ?? d.CONSEC_DEP, monto: d.MON_DEP, nombre: 'el recibo' };
  if (tipo === 'notaCredito') return { numero: d.NUM_DEV, monto: d.MONTO, nombre: 'la nota de crédito' };
  if (tipo === 'descuento') {
    return {
      numero: d.NUM_PED ?? d.ID,
      monto: d.MONTO ?? d.MON_CIV ?? d.MON_PED ?? null,
      nombre: d.TIP_DOC === 'C' ? 'el descuento de la cotización' : 'el descuento del pedido',
    };
  }
  return { numero: d.NUM_PED, monto: d.MONTO, nombre: 'la cotización' };
}

// "¿Aprobar el recibo RBM2-REC03 por $154.60?"
export function textoConfirmacion(tipo, d) {
  const r = resumenDocumento(tipo, d);
  if (tipo === 'descuento') {
    const exceso = d.EXCESO_MONTO != null ? ` (exceso sobre el tope ${formatMonto(d.EXCESO_MONTO)})` : '';
    return `¿Aprobar ${r.nombre} ${r.numero}${exceso}? El documento entrará con el descuento pedido.`;
  }
  return `¿Aprobar ${r.nombre} ${r.numero} por ${formatMonto(r.monto ?? 0)}?`;
}

// Confirmación de Rechazar (solo descuentos): el vendedor tendrá que hacer un pedido nuevo.
export function textoRechazo(tipo, d) {
  const r = resumenDocumento(tipo, d);
  return `¿Rechazar ${r.nombre} ${r.numero}? El documento no entrará y el vendedor tendrá que hacer uno nuevo.`;
}

// Vendedores de un recibo (VENDEDORES: códigos u objetos { VENDEDOR, NOMBRE }).
export function vendedoresRecibo(d, nombreVendedor) {
  return (d.VENDEDORES ?? [])
    .map((v) => (v && typeof v === 'object' ? v.NOMBRE || nombreVendedor(v.VENDEDOR) : nombreVendedor(v)))
    .filter(Boolean)
    .join(', ');
}

const ICONOS = {
  recibo: 'dollar-sign',
  notaCredito: 'corner-up-left',
  cotizacion: 'file-text',
  descuento: 'percent',
};

// Un documento de la bandeja de aprobaciones. Recibos y notas de crédito llevan el botón Aprobar.
export default function AprobacionItem({ tipo, item: d, nombreVendedor, onPress, onAprobar, enLinea, aprobando }) {
  const r = resumenDocumento(tipo, d);
  const lineas = [];
  if (tipo === 'recibo') {
    lineas.push(fechaHoraDe(d.FEC_DEP));
    lineas.push(`Cuenta: ${d.NOM_CTA || d.CTA_BCO || '—'}`);
    const vendedores = vendedoresRecibo(d, nombreVendedor);
    if (vendedores) lineas.push(`Vendedor: ${vendedores}`);
  } else if (tipo === 'notaCredito') {
    lineas.push(`${fechaHoraDe(d.FEC_DEV)}${d.NUM_REF ? ` · CCF ${d.NUM_REF}` : ''}`);
    lineas.push(d.NOM_CLT || d.COD_CLT || '');
    if (d.MOTIVO) lineas.push(`Motivo: ${d.MOTIVO}`);
    if (d.VENDEDOR) lineas.push(`Vendedor: ${nombreVendedor(d.VENDEDOR)}`);
  } else if (tipo === 'descuento') {
    lineas.push(`${d.TIP_DOC === 'C' ? 'Cotización' : 'Pedido'} · ${fechaHoraDe(d.FECHA_RECIBIDO ?? d.FEC_PED)}`);
    lineas.push(d.NOM_CLT || d.COD_CLT || '');
    if (d.VENDEDOR) lineas.push(`Vendedor: ${nombreVendedor(d.VENDEDOR)}`);
  } else {
    lineas.push(fechaHoraDe(d.FEC_PED));
    lineas.push(d.NOM_CLT || d.COD_CLT || '');
    if (d.VENDEDOR) lineas.push(`Vendedor: ${nombreVendedor(d.VENDEDOR)}`);
  }

  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.tarjeta, pressed && styles.pressed]}>
      <View style={styles.fila}>
        <View style={styles.icono}>
          <Feather name={ICONOS[tipo]} size={16} color={colors.primary} />
        </View>
        <Text style={styles.numero} numberOfLines={1}>{r.numero}</Text>
        {tipo === 'recibo' && d.COMPROBANTE === 'S' ? (
          <Feather name="paperclip" size={15} color={colors.success} />
        ) : null}
        <Text style={styles.monto}>{formatMonto(r.monto ?? 0)}</Text>
      </View>
      {lineas.filter(Boolean).map((t, i) => (
        <Text key={i} style={i === 0 ? styles.fecha : styles.detalle} numberOfLines={1}>{t}</Text>
      ))}
      {tipo === 'descuento' ? (
        <Text style={styles.exceso} numberOfLines={1}>
          Exceso {formatMonto(d.EXCESO_MONTO ?? 0)}
          {d.LINEAS_SOBRE_TOPE != null
            ? ` · ${d.LINEAS_SOBRE_TOPE} ${Number(d.LINEAS_SOBRE_TOPE) === 1 ? 'línea' : 'líneas'} sobre el tope`
            : ''}
        </Text>
      ) : null}
      {onAprobar ? (
        <BotonAprobar onPress={onAprobar} enLinea={enLinea} aprobando={aprobando} style={styles.aprobar} />
      ) : null}
    </Pressable>
  );
}

// Botón Rechazar (descuentos): mismo comportamiento sin conexión que Aprobar.
export function BotonRechazar({ onPress, enLinea, aprobando, style }) {
  const deshabilitado = !enLinea || aprobando;
  return (
    <Pressable
      onPress={onPress}
      disabled={deshabilitado}
      style={({ pressed }) => [styles.boton, styles.botonRechazar, !enLinea && styles.botonSinRed, pressed && styles.pressed, style]}
    >
      <Feather name={enLinea ? 'x' : 'wifi-off'} size={16} color={enLinea ? colors.error : colors.textMuted} />
      <Text style={[styles.botonTexto, styles.botonTextoRechazar, !enLinea && styles.botonTextoSinRed]}>
        {enLinea ? 'Rechazar' : 'Requiere conexión'}
      </Text>
    </Pressable>
  );
}

// Botón Aprobar: sin conexión queda deshabilitado ("Requiere conexión"); las aprobaciones no se encolan.
export function BotonAprobar({ onPress, enLinea, aprobando, style }) {
  const deshabilitado = !enLinea || aprobando;
  return (
    <Pressable
      onPress={onPress}
      disabled={deshabilitado}
      style={({ pressed }) => [
        styles.boton,
        !enLinea && styles.botonSinRed,
        pressed && styles.pressed,
        style,
      ]}
    >
      {aprobando ? (
        <ActivityIndicator size="small" color={colors.onPrimary} />
      ) : (
        <Feather name={enLinea ? 'check' : 'wifi-off'} size={16} color={enLinea ? colors.onPrimary : colors.textMuted} />
      )}
      <Text style={[styles.botonTexto, !enLinea && styles.botonTextoSinRed]}>
        {enLinea ? 'Aprobar' : 'Requiere conexión'}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  tarjeta: {
    backgroundColor: colors.background,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    padding: spacing.sm + 4,
    gap: 2,
  },
  fila: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: 2 },
  icono: {
    width: 28,
    height: 28,
    borderRadius: radius.pill,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  numero: { flex: 1, fontSize: 15, fontWeight: '700', color: colors.text },
  monto: { fontSize: 15, fontWeight: '800', color: colors.text },
  fecha: { fontSize: 12, fontWeight: '600', color: colors.textMuted },
  detalle: { fontSize: 13, color: colors.text },
  aprobar: { alignSelf: 'flex-end', marginTop: spacing.sm },
  boton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 38,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.success,
  },
  botonSinRed: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  botonTexto: { fontSize: 14, fontWeight: '700', color: colors.onPrimary },
  botonTextoSinRed: { color: colors.textMuted },
  botonRechazar: { backgroundColor: colors.background, borderWidth: 1.5, borderColor: colors.error },
  botonTextoRechazar: { color: colors.error },
  exceso: { fontSize: 13, fontWeight: '700', color: '#B85F00' },
  pressed: { opacity: 0.75 },
});
