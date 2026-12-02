import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';

import Checkbox from '../ui/Checkbox';
import ValorOculto from '../ui/ValorOculto';
import { Dato, DetalleSheet, Etiqueta, historialStyles } from '../historial/HistorialComun';
import { VIGENCIA } from '../../repositories/descuentos';
import {
  ALCANCE,
  DESTINO,
  descuentoBonificacion,
  esPromoDescuento,
  getPromocionesCliente,
  TIPO_BONIFICACION,
} from '../../repositories/promociones';
import { formatCantidad, formatFechaDoc, formatMonto, formatPorcentaje } from '../../utils/formato';
import { colors, radius, spacing } from '../../theme';

// A quién va dirigida la promoción (FR_PROMOCION.DESTINO).
const textoDestino = (destino) =>
  ({
    [DESTINO.todos]: 'todos los clientes',
    [DESTINO.tipoCliente]: 'el tipo de cliente',
    [DESTINO.ruta]: 'la ruta',
  })[destino] ?? 'el cliente';
const iconoDestino = (destino) =>
  ({ [DESTINO.todos]: 'users', [DESTINO.tipoCliente]: 'tag', [DESTINO.ruta]: 'map' })[destino] ?? 'user';
const mayuscula = (t) => t.charAt(0).toUpperCase() + t.slice(1);

const h = historialStyles;

const VIGENCIAS = {
  [VIGENCIA.vigente]: { texto: 'Vigente', tono: 'verde', color: colors.success },
  [VIGENCIA.proximo]: { texto: 'Próxima', tono: 'ambar', color: colors.warning },
  [VIGENCIA.vencido]: { texto: 'Vencida', tono: 'rojo', color: colors.textDisabled },
};

const tituloPromo = (p) => p.titulo || `Promoción ${p.id}`;

// A qué artículos aplica un producto de la promoción, según ALCANCE.
function textoAlcance(p) {
  if (p.alcance === ALCANCE.articulo) return p.descripcion ? `${p.descripcion} (${p.valor})` : `Artículo ${p.valor}`;
  if (p.alcance === ALCANCE.linea) return `Línea ${p.valor}`;
  if (p.alcance === ALCANCE.texto) return `Artículos que contienen "${p.valor}"`;
  return p.valor;
}

// "1 de Y y 2 de Z": regalos de la promoción por cada cantidad mínima.
const textoRegalosPromo = (bonificados) => {
  const t = bonificados.map(
    (r) => `${formatCantidad(r.cantidad)} de ${r.descripcion ? `${r.descripcion} (${r.articulo})` : r.articulo}`
  );
  return t.length > 1 ? `${t.slice(0, -1).join(', ')} y ${t[t.length - 1]}` : t[0] ?? '';
};

// Beneficio del producto: descuento (%) y/o precio especial. En una bonificación (TIPO 'B') con
// DESCUENTO: las dos cosas, "5% de descuento + regalo: 1 de Y y 2 de Z por cada 10".
function textoBeneficio(p, promo) {
  const esB = String(promo?.tipo ?? '').trim().toUpperCase() === TIPO_BONIFICACION;
  if (esB) {
    const d = descuentoBonificacion(p);
    if (!d) return 'Sin descuento';
    const regalos = promo.bonificados?.length ? ` + regalo: ${textoRegalosPromo(promo.bonificados)}` : '';
    return `${formatPorcentaje(d)} de descuento${regalos} por cada ${formatCantidad(p.cantidadMin)}`;
  }
  const partes = [];
  if (Number(p.descuento) > 0) partes.push(formatPorcentaje(p.descuento));
  if (p.precioEspecial != null) partes.push(`precio especial ${formatMonto(p.precioEspecial)}`);
  return partes.join(' o ') || 'Sin descuento';
}

const textoCantidad = (p) =>
  Number(p.cantidadMin) > 0 ? `Desde ${formatCantidad(p.cantidadMin)} unid.` : 'Cualquier cantidad';

// Fila de un producto de la promoción. seleccionable: radio para elegirlo en el popup.
function ProductoFila({ producto: p, promo, atenuada, seleccionable = false, seleccionado = false, onPress }) {
  return (
    <Pressable
      disabled={!seleccionable}
      onPress={onPress}
      style={({ pressed }) => [
        styles.producto,
        seleccionado && styles.productoSeleccionado,
        pressed && h.pressed,
      ]}
    >
      {seleccionable ? (
        <Feather
          name={seleccionado ? 'check-circle' : 'circle'}
          size={18}
          color={seleccionado ? colors.primary : colors.textDisabled}
        />
      ) : null}
      <View style={styles.flex}>
        <Text style={styles.productoNombre} numberOfLines={2}>{textoAlcance(p)}</Text>
        <Text style={styles.productoMeta}>{textoCantidad(p)}</Text>
      </View>
      {/* El tope no va en primer plano: se consulta tocando "Ver descuento". */}
      <ValorOculto valor={textoBeneficio(p, promo)} style={[styles.beneficio, atenuada && styles.atenuada]} />
    </Pressable>
  );
}

// Artículos que regala la promoción (FR_PROMOCION_BONIFICADO) por cada vez que se cumple la cantidad
// mínima de un producto (proporcional: el doble de la mínima regala el doble).
function Bonificacion({ promo }) {
  if (!promo.bonificados?.length) return null;
  const regalos = promo.bonificados
    .map((r) => `${formatCantidad(r.cantidad)} de ${r.descripcion ? `${r.descripcion} (${r.articulo})` : r.articulo}`)
    .join(', ');
  return (
    <View style={styles.bonificacion}>
      <Feather name="gift" size={14} color={colors.success} />
      <Text style={styles.bonificacionText}>
        Bonificación por cada cantidad mínima: {regalos}
      </Text>
    </View>
  );
}

// Card de una promoción: título, descripción, vigencia, destino, productos y bonificación. Al
// tocarla se abre el popup para hacer un pedido o una cotización (igual que en Descuentos).
function PromocionCard({ promo, onPress }) {
  const v = VIGENCIAS[promo.vigencia];
  const vencida = promo.vigencia === VIGENCIA.vencido;
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.card, { borderLeftColor: v.color }, pressed && h.pressed]}
    >
      <View style={styles.cardTop}>
        <Text style={[h.cardNumero, styles.flex, vencida && styles.atenuada]} numberOfLines={3}>
          {tituloPromo(promo)}
        </Text>
        <Etiqueta texto={v.texto} tono={v.tono} />
        <Feather name="chevron-right" size={18} color={colors.textDisabled} />
      </View>
      {promo.descripcion ? <Text style={styles.descripcion}>{promo.descripcion}</Text> : null}
      <View style={h.cardMeta}>
        <Feather name="calendar" size={12} color={colors.textMuted} />
        <Text style={h.cardMetaText}>
          {formatFechaDoc(promo.fechaInicio) || '—'} al {formatFechaDoc(promo.fechaFin) || '—'}
        </Text>
        <Feather name={iconoDestino(promo.destino)} size={12} color={colors.textMuted} />
        <Text style={h.cardMetaText}>Para {textoDestino(promo.destino)}</Text>
      </View>
      {promo.productos.map((p) => (
        <ProductoFila key={p.id} producto={p} promo={promo} atenuada={vencida} />
      ))}
      <Bonificacion promo={promo} />
    </Pressable>
  );
}

// Pestaña Promociones de Validar > Descuentos y promociones: promociones activas cuyo destino es el
// cliente o su ruta (guardadas en el equipo con Datos > Cargar datos), en cards.
// Al tocar una se abre un popup con Hacer pedido / Hacer cotización:
//   onHacerDocumento('pedido' | 'cotizacion', { articulo, cantMin }) abre la captura con el artículo
//   elegido ya seleccionado y la cantidad mínima de la promoción (articulo null = por línea o texto:
//   se abre la lista sin selección y el vendedor busca el artículo).
export default function PromocionesLista({ cliente, ruta, onHacerDocumento }) {
  const [promociones, setPromociones] = useState([]);
  const [descargado, setDescargado] = useState(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');
  const [ocultarVencidas, setOcultarVencidas] = useState(true);
  // Promoción tocada (abre el popup) y producto elegido dentro de ella.
  const [elegida, setElegida] = useState(null);
  const [productoId, setProductoId] = useState(null);

  useEffect(() => {
    let cancelado = false;
    getPromocionesCliente(cliente.codigo, ruta)
      .then((r) => {
        if (cancelado) return;
        // Las de descuento ('D' / 'P', también las de tipo de cliente) van en la pestaña Descuentos.
        setPromociones(r.promociones.filter((p) => !esPromoDescuento(p)));
        setDescargado(r.descargado);
      })
      .catch((e) => {
        if (!cancelado) setError(e?.message || 'No se pudieron leer las promociones.');
      })
      .finally(() => {
        if (!cancelado) setCargando(false);
      });
    return () => {
      cancelado = true;
    };
  }, [cliente.codigo, ruta]);

  const vencidas = promociones.filter((p) => p.vigencia === VIGENCIA.vencido).length;
  const visibles = useMemo(
    () => promociones.filter((p) => !ocultarVencidas || p.vigencia !== VIGENCIA.vencido),
    [promociones, ocultarVencidas]
  );

  // Cuántas veces se lleva la promoción: la captura abre con CANTIDAD_MIN × veces (los regalos son
  // proporcionales a la cantidad).
  const [veces, setVeces] = useState(1);

  const abrir = (promo) => {
    // Por defecto, el primer producto de un artículo puntual (o el primero que haya).
    const inicial = promo.productos.find((p) => p.alcance === ALCANCE.articulo) ?? promo.productos[0];
    setProductoId(inicial?.id ?? null);
    setVeces(1);
    setElegida(promo);
  };

  const producto = elegida?.productos.find((p) => p.id === productoId) ?? null;
  const porArticulo = producto?.alcance === ALCANCE.articulo;
  const minimo = Number(producto?.cantidadMin) || 0;

  const hacer = (tipo) => {
    const p = producto;
    setElegida(null);
    onHacerDocumento?.(tipo, {
      articulo: p && p.alcance === ALCANCE.articulo ? p.valor : null,
      cantMin: p ? (minimo > 0 ? minimo * veces : p.cantidadMin) : 1,
      // La captura aplica solo esta promoción a la línea (aunque el artículo tenga otros beneficios).
      beneficio: elegida ? `promo:${elegida.id}` : null,
    });
  };

  const vacio = cargando
    ? 'Cargando las promociones...'
    : !descargado
      ? 'No hay promociones descargadas. Ve a Datos > Cargar datos.'
      : promociones.length
        ? 'No hay promociones vigentes ni próximas'
        : 'Este cliente no tiene promociones con regalo. Los descuentos (también los de su tipo de cliente) están en la pestaña Descuentos.';

  return (
    <>
      {error ? <Text style={h.error}>{error}</Text> : null}
      {vencidas ? (
        <Checkbox label={`Ocultar vencidas (${vencidas})`} checked={ocultarVencidas} onChange={setOcultarVencidas} />
      ) : null}

      {visibles.length ? (
        <View style={h.lista}>
          <Text style={h.contador}>
            {visibles.length} {visibles.length === 1 ? 'promoción' : 'promociones'}
          </Text>
          {visibles.map((p) => (
            <PromocionCard key={p.id} promo={p} onPress={() => abrir(p)} />
          ))}
        </View>
      ) : (
        <View style={h.empty}>
          {cargando ? (
            <ActivityIndicator color={colors.primary} />
          ) : (
            <Feather name="gift" size={28} color={colors.textDisabled} />
          )}
          <Text style={h.emptyText}>{vacio}</Text>
        </View>
      )}

      {/* Popup de la promoción: elegir el artículo (si hay varios) y hacer pedido o cotización. */}
      <DetalleSheet
        visible={Boolean(elegida)}
        tipo="PROMOCIÓN"
        numero={elegida ? tituloPromo(elegida) : ''}
        etiquetas={
          elegida ? <Etiqueta texto={VIGENCIAS[elegida.vigencia].texto} tono={VIGENCIAS[elegida.vigencia].tono} /> : null
        }
        onClose={() => setElegida(null)}
      >
        {elegida ? (
          <>
            {elegida.descripcion ? <Text style={styles.descripcion}>{elegida.descripcion}</Text> : null}
            <View style={h.datos}>
              <Dato
                label="Vigencia"
                value={`${formatFechaDoc(elegida.fechaInicio) || '—'} al ${formatFechaDoc(elegida.fechaFin) || '—'}`}
              />
              <Dato label="Para" value={mayuscula(textoDestino(elegida.destino))} />
            </View>

            <Text style={h.seccionLabel}>
              {elegida.productos.length > 1 ? 'ELIGE EL ARTÍCULO' : 'ARTÍCULO'}
            </Text>
            {elegida.productos.map((p) => (
              <ProductoFila
                key={p.id}
                producto={p}
                promo={elegida}
                seleccionable={elegida.productos.length > 1}
                seleccionado={elegida.productos.length > 1 && p.id === productoId}
                onPress={() => setProductoId(p.id)}
              />
            ))}
            <Bonificacion promo={elegida} />

            {producto && minimo > 0 && porArticulo ? (
              <View style={styles.veces}>
                <View style={styles.flex}>
                  <Text style={styles.vecesTitulo}>
                    Llevar la promoción {veces} {veces === 1 ? 'vez' : 'veces'}
                  </Text>
                  <Text style={styles.vecesMeta}>
                    {formatCantidad(minimo * veces)} unid.
                    {elegida.bonificados?.length
                      ? ` · regalo: ${textoRegalosPromo(elegida.bonificados.map((r) => ({ ...r, cantidad: r.cantidad * veces })))}`
                      : ''}
                  </Text>
                </View>
                <Pressable
                  onPress={() => setVeces((v) => Math.max(1, v - 1))}
                  disabled={veces <= 1}
                  hitSlop={6}
                  style={({ pressed }) => [styles.vecesBoton, (pressed || veces <= 1) && h.pressed]}
                >
                  <Feather name="minus" size={16} color={colors.primary} />
                </Pressable>
                <Pressable
                  onPress={() => setVeces((v) => v + 1)}
                  hitSlop={6}
                  style={({ pressed }) => [styles.vecesBoton, pressed && h.pressed]}
                >
                  <Feather name="plus" size={16} color={colors.primary} />
                </Pressable>
              </View>
            ) : null}

            {elegida.vigencia !== VIGENCIA.vigente ? (
              <Text style={h.aviso}>Esta promoción no está vigente hoy: el artículo se agregará sin ella.</Text>
            ) : null}
            {producto && !porArticulo ? (
              <Text style={h.aviso}>
                Esta promoción aplica a varios artículos: se abrirá la lista para que busques el artículo y la
                promoción se aplicará al agregarlo.
              </Text>
            ) : null}
            {!elegida.productos.length ? (
              <Text style={h.aviso}>Esta promoción no tiene artículos configurados.</Text>
            ) : null}

            {[
              { key: 'pedido', label: 'Hacer pedido', icon: 'shopping-cart' },
              { key: 'cotizacion', label: 'Hacer cotización', icon: 'file-text' },
            ].map((b) => (
              <Pressable
                key={b.key}
                onPress={() => hacer(b.key)}
                style={({ pressed }) => [h.printButton, pressed && h.pressed]}
              >
                <Feather name={b.icon} size={18} color={colors.onPrimary} />
                <Text style={h.printText}>{b.label}</Text>
              </Pressable>
            ))}
          </>
        ) : null}
      </DetalleSheet>
    </>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: spacing.sm,
    backgroundColor: colors.background,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderLeftWidth: 4,
    padding: spacing.sm + 4,
  },
  cardTop: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  veces: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.sm + 2,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  vecesTitulo: { fontSize: 14, fontWeight: '700', color: colors.text },
  vecesMeta: { fontSize: 12, color: colors.textMuted, marginTop: 2 },
  vecesBoton: {
    width: 34,
    height: 34,
    borderRadius: radius.sm + 2,
    borderWidth: 1,
    borderColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  flex: { flex: 1 },
  descripcion: { fontSize: 13, color: colors.text },
  producto: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: 'transparent',
    padding: spacing.sm + 2,
  },
  productoSeleccionado: { borderColor: colors.primary },
  productoNombre: { fontSize: 13, fontWeight: '600', color: colors.text },
  productoMeta: { fontSize: 12, color: colors.textMuted, marginTop: 2 },
  beneficio: { maxWidth: '45%' },
  bonificacion: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  bonificacionText: { flex: 1, fontSize: 12, color: colors.text },
  atenuada: { opacity: 0.55 },
});
