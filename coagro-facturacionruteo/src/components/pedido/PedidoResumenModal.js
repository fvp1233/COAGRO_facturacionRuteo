import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import CenteredHeader from '../ui/CenteredHeader';
import SelectField from '../ui/SelectField';
import { TIPOS_PEDIDO } from '../../repositories/pedidos';
import { formatPorcentaje } from '../../utils/formato';
import { colors, radius, spacing } from '../../theme';

const ACCENT = colors.primary;

// Días que se ofrecen para la entrega, desde hoy.
const DIAS_ENTREGA = 30;
// Largo máximo de las notas: OBS_PED en el servidor (se recorta igual al enviar).
const MAX_NOTAS = 60;

const fecha = (d) => d.toLocaleDateString('es', { day: '2-digit', month: '2-digit', year: 'numeric' });
const hora = (d) => d.toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' });

// Opciones de entrega: "Hoy - 22/10/2026", "Mañana - 23/10/2026", "vie 24/10/2026"...
// También las usa la aprobación de cotizaciones (AprobarCotizacionModal).
export function opcionesEntrega(desde) {
  return Array.from({ length: DIAS_ENTREGA }, (_, i) => {
    const d = new Date(desde.getFullYear(), desde.getMonth(), desde.getDate() + i);
    const dia = i === 0 ? 'Hoy' : i === 1 ? 'Mañana' : d.toLocaleDateString('es', { weekday: 'short' });
    return { fecha: d, texto: `${dia} - ${fecha(d)}` };
  });
}

// Línea en la vista previa: artículo, cantidad × precio, descuento y total. Las compradas se tocan para
// corregirlas (onEditar); la regalada y el flete salen solos de las compradas y no se tocan.
function LineaPrevia({ linea: l, m, onEditar }) {
  const editable = !l.bonificado && !l.esFlete && onEditar;
  return (
    <Pressable
      disabled={!editable}
      onPress={() => onEditar(l.codigo)}
      style={({ pressed }) => [styles.linea, pressed && styles.pressed]}
    >
      <View style={styles.lineaBody}>
        <Text style={styles.lineaNombre} numberOfLines={2}>
          {l.descripcion} <Text style={styles.lineaCodigo}>({l.codigo})</Text>
        </Text>
        <Text style={styles.lineaMeta}>
          {l.cantidadTexto} × {m(l.precio)}
          {l.porcDescuento ? ` · Desc. ${formatPorcentaje(l.porcDescuento)} (-${m(l.descuento)})` : ''}
        </Text>
        {l.bonificado ? (
          <Text style={styles.lineaRegalo}>
            Regalo{l.promociones?.length ? `: ${l.promociones.map((t) => `«${t}»`).join(', ')}` : ''}
          </Text>
        ) : null}
        {l.esFlete ? <Text style={styles.lineaFlete}>Flete: no llega al mínimo de compra</Text> : null}
        {l.sinPromocion ? <Text style={styles.lineaFlete}>Sin promoción (no se aplicó)</Text> : null}
        {l.sobreTope ? (
          <Text style={styles.sobreTope}>
            Requiere aprobación del supervisor (tope {formatPorcentaje(Math.round((l.tope ?? 0) * 100) / 100)})
          </Text>
        ) : null}
      </View>
      <View style={styles.lineaDerecha}>
        <Text style={styles.lineaTotal}>{m(l.total)}</Text>
        {editable ? (
          <Feather name="edit-2" size={14} color={ACCENT} />
        ) : (
          <Feather name={l.bonificado ? 'gift' : 'truck'} size={14} color={l.bonificado ? colors.success : colors.textMuted} />
        )}
      </View>
    </Pressable>
  );
}

function Dato({ label, value, destacado = false }) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <Text style={[styles.readOnly, destacado && styles.destacado]} numberOfLines={1}>{value}</Text>
    </View>
  );
}

// Resumen del pedido antes de guardarlo (solo lectura). Suma las líneas agregadas:
// total bruto = Σ subtotal; descuento = Σ descuento de línea; IVA = Σ IMPUESTO1; OI (otros
// impuestos) = Σ IMPUESTO2. Total neto = bruto − descuentos + IVA + OI.
// La fecha de entrega la elige el vendedor (desde hoy); por defecto es hoy.
// lineas: [{ subtotal, descuento, iva, oi, moneda }]. formatMonto(n, moneda) da el texto del monto.
// onGuardar(entrega: Date, notas: string) -> Promise: guarda el pedido (notas = observaciones, OBS_PED);
// mientras tanto el botón queda deshabilitado.
// tipo: TIPOS_PEDIDO.pedido o .cotizacion (textos).
export default function PedidoResumenModal({
  visible,
  cliente,
  encabezado,
  tipo = TIPOS_PEDIDO.pedido,
  lineas,
  formatMonto,
  // Al editar un documento: su fecha de entrega (Date; si ya pasó, se ofrece hoy) y sus observaciones.
  entregaInicial = null,
  notasIniciales = '',
  // onEditarLinea(codigo): cierra la vista previa y abre ese artículo en la captura para corregirlo.
  onEditarLinea,
  onGuardar,
  onClose,
}) {
  const insets = useSafeAreaInsets();
  const [guardando, setGuardando] = useState(false);
  // Fecha y hora en que se abre el resumen.
  const [ahora, setAhora] = useState(() => new Date());
  const [entrega, setEntrega] = useState(() =>
    entregaInicial ? new Date(entregaInicial.getFullYear(), entregaInicial.getMonth(), entregaInicial.getDate()) : null
  );
  const [notas, setNotas] = useState(() => String(notasIniciales ?? '').slice(0, MAX_NOTAS));
  useEffect(() => {
    if (visible) setAhora(new Date());
  }, [visible]);

  const opciones = useMemo(() => opcionesEntrega(ahora), [ahora]);
  const entregaActual = opciones.find((o) => entrega && o.fecha.getTime() === entrega.getTime()) ?? opciones[0];

  const moneda = lineas[0]?.moneda;
  const suma = (campo) => lineas.reduce((s, l) => s + l[campo], 0);
  const bruto = suma('subtotal');
  const descuento = suma('descuento');
  const iva = suma('iva');
  const oi = suma('oi');
  const neto = bruto - descuento + iva + oi;
  const m = (n) => formatMonto(n, moneda);

  const confirmarGuardar = () => {
    if (guardando) return;
    Alert.alert(`Guardar ${tipo.nombre}`, `¿Guardar ${tipo.el} por ${m(neto)}?`, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Guardar',
        onPress: async () => {
          setGuardando(true);
          try {
            await onGuardar?.(entregaActual.fecha, notas);
          } finally {
            setGuardando(false);
          }
        },
      },
    ]);
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={[styles.root, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
        <CenteredHeader
          info={`Vista previa ${tipo.del} antes de guardarlo: revisa cada artículo, la cantidad, el descuento y los totales. Si algo está mal, toca el artículo para corregirlo o usa Editar. Al guardar queda en el equipo y se envía con Datos > Enviar datos.`}
          title={`Vista previa ${tipo.del}`}
          onBack={onClose}
        />

        <ScrollView contentContainerStyle={styles.content}>
          <Text style={styles.info} numberOfLines={1}>
            {cliente.codigo} · {cliente.nombre}
            {encabezado?.nivelPrecio ? ` · ${encabezado.nivelPrecio}` : ''} · {lineas.length}{' '}
            {lineas.length === 1 ? 'artículo' : 'artículos'}
          </Text>

          <View style={styles.card}>
            <View style={styles.grid}>
              <Dato label="Fecha" value={fecha(ahora)} />
              <Dato label="Hora" value={hora(ahora)} />
            </View>
            <SelectField
              label="Entrega"
              value={entregaActual.texto}
              options={opciones.map((o) => o.texto)}
              onChange={(texto) => setEntrega(opciones.find((o) => o.texto === texto)?.fecha ?? null)}
            />
            <View style={styles.notas}>
              <View style={styles.notasHeader}>
                <Text style={styles.label}>Notas</Text>
                <Text style={styles.label}>{notas.length}/{MAX_NOTAS}</Text>
              </View>
              <TextInput
                style={styles.notasInput}
                value={notas}
                onChangeText={setNotas}
                placeholder="Observaciones (opcional)"
                placeholderTextColor={colors.textDisabled}
                maxLength={MAX_NOTAS}
                multiline
                textAlignVertical="top"
              />
            </View>
          </View>

          {lineas.some((l) => l.sobreTope) ? (
            <View style={styles.avisoSobreTope}>
              <Feather name="alert-triangle" size={16} color="#B85F00" />
              <Text style={styles.avisoSobreTopeTexto}>
                {lineas.filter((l) => l.sobreTope).length === 1
                  ? 'Una línea pasa del tope de descuento'
                  : `${lineas.filter((l) => l.sobreTope).length} líneas pasan del tope de descuento`}
                : requiere aprobación del supervisor. Puedes guardar y enviar igual.
              </Text>
            </View>
          ) : null}

          <View style={styles.card}>
            <View style={styles.notasHeader}>
              <Text style={styles.seccion}>Artículos ({lineas.length})</Text>
              {onEditarLinea ? <Text style={styles.label}>Toca uno para corregirlo</Text> : null}
            </View>
            {lineas.map((l, i) => (
              <LineaPrevia
                key={`${l.codigo}|${l.bonificado ? 'B' : l.esFlete ? 'F' : ''}|${i}`}
                linea={l}
                m={(n) => formatMonto(n, l.moneda ?? moneda)}
                onEditar={onEditarLinea}
              />
            ))}
          </View>

          <View style={styles.card}>
            <View style={styles.grid}>
              <Dato label="Total bruto" value={m(bruto)} />
              <Dato label="Descuento" value={m(descuento)} />
              <Dato label="IVA" value={m(iva)} />
              <Dato label="OI" value={m(oi)} />
              <Dato label="Total neto" value={m(neto)} destacado />
            </View>
          </View>
        </ScrollView>

        <View style={styles.bar}>
          <Pressable
            onPress={onClose}
            disabled={guardando}
            style={({ pressed }) => [styles.action, styles.secundaria, (pressed || guardando) && styles.pressed]}
          >
            <Feather name="edit-2" size={20} color={ACCENT} />
            <Text style={[styles.actionText, styles.secundariaText]}>Editar</Text>
          </Pressable>
          <Pressable
            onPress={confirmarGuardar}
            disabled={guardando}
            style={({ pressed }) => [styles.action, styles.principal, (pressed || guardando) && styles.pressed]}
          >
            {guardando ? (
              <ActivityIndicator color={colors.onPrimary} />
            ) : (
              <Feather name="save" size={20} color={colors.onPrimary} />
            )}
            <Text style={styles.actionText}>{guardando ? 'Guardando...' : `Guardar ${tipo.nombre}`}</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
  content: { padding: spacing.md, gap: spacing.md },
  info: { fontSize: 12, color: colors.textMuted },
  card: {
    backgroundColor: colors.background,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: spacing.sm + 4,
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: spacing.sm + 4 },
  field: { width: '48%', gap: 4 },
  label: { fontSize: 12, color: colors.textMuted },
  readOnly: {
    height: 42,
    lineHeight: 42,
    paddingHorizontal: spacing.sm + 4,
    borderRadius: radius.sm + 2,
    backgroundColor: colors.surface,
    fontSize: 15,
    fontWeight: '700',
    color: colors.text,
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
  },
  destacado: { backgroundColor: colors.primarySoft, color: ACCENT },
  notas: { gap: 4 },
  notasHeader: { flexDirection: 'row', justifyContent: 'space-between' },
  notasInput: {
    minHeight: 64,
    paddingHorizontal: spacing.sm + 4,
    paddingVertical: spacing.sm,
    borderRadius: radius.sm + 2,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
    fontSize: 15,
    color: colors.text,
  },
  seccion: { fontSize: 14, fontWeight: '700', color: colors.text },
  linea: {
    flexDirection: 'row',
    gap: spacing.sm,
    paddingVertical: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  lineaBody: { flex: 1, gap: 2 },
  lineaNombre: { fontSize: 14, fontWeight: '600', color: colors.text },
  lineaCodigo: { fontSize: 12, fontWeight: '400', color: colors.textMuted },
  lineaMeta: { fontSize: 12, color: colors.textMuted },
  lineaRegalo: { fontSize: 12, color: colors.success },
  lineaFlete: { fontSize: 12, color: colors.textMuted },
  sobreTope: { fontSize: 12, fontWeight: '700', color: '#B85F00' },
  avisoSobreTope: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: '#FEEBD3',
    borderRadius: radius.md,
    padding: spacing.sm + 4,
  },
  avisoSobreTopeTexto: { flex: 1, fontSize: 13, fontWeight: '600', color: '#B85F00' },
  lineaDerecha: { alignItems: 'flex-end', justifyContent: 'space-between', gap: 4 },
  lineaTotal: { fontSize: 14, fontWeight: '700', color: colors.text, fontVariant: ['tabular-nums'] },
  bar: {
    flexDirection: 'row',
    gap: spacing.sm,
    padding: spacing.md,
    backgroundColor: colors.background,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  secundaria: { flex: 1, backgroundColor: colors.background, borderWidth: 1, borderColor: ACCENT },
  secundariaText: { color: ACCENT },
  principal: { flex: 2 },
  action: {
    height: 48,
    borderRadius: radius.md,
    backgroundColor: ACCENT,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  actionText: { fontSize: 15, fontWeight: '700', color: colors.onPrimary },
  pressed: { opacity: 0.8 },
});
