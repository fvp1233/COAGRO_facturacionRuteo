import { memo, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';

import ArticulosAgregadosModal from '../../components/pedido/ArticulosAgregadosModal';
import PedidoResumenModal from '../../components/pedido/PedidoResumenModal';
import DescuentosView from './DescuentosView';
import CenteredHeader from '../../components/ui/CenteredHeader';
import Checkbox from '../../components/ui/Checkbox';
import Pagination from '../../components/ui/Pagination';
import SearchBar from '../../components/ui/SearchBar';
import { getArticulosPedido } from '../../repositories/articulos';
import {
  claveArticulo,
  descuentoAplicable,
  getReglasDescuentoCliente,
  hoyISO,
  reglasVigentes,
} from '../../repositories/descuentos';
import {
  condicionesDeArticulo,
  condicionesDelCliente,
  cumpleCantidad,
  ganadorDescuento,
  mejorCondicion,
  precioEspecialCliente,
  textoCondicion,
} from '../../repositories/condicionesCliente';
import { aplicarFlete, evaluarFlete, getFleteRuta } from '../../repositories/flete';
import {
  descuentoBonificacion,
  esPromoFamilia,
  familiasDocumento,
  beneficioDePromos,
  getPromocionesCliente,
  limitesDePromos,
  mejorPromocion,
  partirBonificaciones,
  porCadaBonificacion,
  promocionesDeArticulo,
  promosDeBeneficio,
  regalosDocumento,
  repartoBonificaciones,
} from '../../repositories/promociones';
import { guardarPedido, TIPOS_PEDIDO } from '../../repositories/pedidos';
import { getRutaActiva } from '../../repositories/rutaActiva';
import { imprimirPedido } from '../../services/pedidoPdf';
import { formatCantidad, formatFechaDoc, formatMontoMoneda as monto, formatPorcentaje } from '../../utils/formato';
import { normalizar } from '../../utils/text';
import { colors, radius, spacing } from '../../theme';

const ACCENT = colors.primary;

// Artículos por página (el usuario puede elegir otro tamaño en la barra de paginación).
const PAGE_SIZE = 10;

const SEARCH_MODES = [
  { key: 'descripcion', label: 'Descripción', icon: 'file-text' },
  { key: 'familia', label: 'Familia', icon: 'layers' },
  { key: 'codigo', label: 'Código', icon: 'hash' },
];

// Texto de un campo numérico -> número (acepta coma decimal); vacío o inválido = 0.
const valor = (texto) => {
  const n = Number(String(texto ?? '').replace(',', '.'));
  return Number.isFinite(n) ? n : 0;
};

// Precio con que se MUESTRA la línea regalada (ART_BON 'B'): en la app vale 0 y no suma a los totales.
// Al guardar se inserta con su precio de lista real (precioLista; ver guardarPedido), que se necesita
// internamente. La línea comprada conserva su precio y su descuento.
const PRECIO_REGALO = 0;

// Cantidad en unidades de almacén (ej. 1.5 barriles) -> "1 BARRIL + 100 LT" (detalle = fracción × factor).
// Si el factor es 1 el artículo no se fracciona y solo se muestra el almacén.
function unidades(cantidad, articulo) {
  const factor = articulo.factorVenta;
  const signo = cantidad < 0 ? '-' : '';
  const abs = Math.abs(cantidad);
  const alm = `${formatCantidad(Math.floor(abs))} ${articulo.empAlm}`.trim();
  if (factor <= 1) return `${signo}${formatCantidad(abs)} ${articulo.empAlm}`.trim();
  const det = Math.round((abs - Math.floor(abs)) * factor * 100) / 100;
  return `${signo}${alm} + ${formatCantidad(det)} ${articulo.empDet}`.trim();
}

// Lleva el detalle que pasa del factor al almacén: 0 barriles + 201 litros -> 1 + 1 (factor 200).
function normalizarDetalle(linea, factor) {
  const almacen = valor(linea.almacen);
  const detalle = valor(linea.detalle);
  if (factor <= 1 || detalle < factor) return linea;
  const extra = Math.floor(detalle / factor);
  const resto = Math.round((detalle - extra * factor) * 100) / 100;
  return { ...linea, almacen: String(almacen + extra), detalle: resto ? String(resto) : '' };
}

// Totales de una línea. El vendedor escribe almacén (enteros) y detalle (fracción del almacén,
// solo si FACTOR_VENTA > 1). Cantidad = almacén + detalle / FACTOR_VENTA, en unidades de almacén.
// PRECIO es por unidad de almacén. Existencia también viene en unidades de almacén (1.5 = 1 barril y medio).
// Descuento = % de línea (PEDIDO_LINEA.PORC_DESCUENTO). Estrategia de venta: el vendedor lo negocia
// con el contador (de 1 en 1, empieza en 0). Puede pasar del TOPE (que no se muestra de entrada): la
// línea queda en ámbar, "Requiere aprobación del supervisor", y el documento se guarda y envía igual;
// el servidor decide con el mismo cálculo del tope si queda pendiente de aprobación (sobreTope).
// Tope = el beneficio que deja el PRECIO MÁS BAJO (no se suman), entre:
//   - el descuento del cliente por artículo (DESCUENTO_CLIART, TIPO 'P', vigente hoy y la cantidad
//     entre CANT_MIN y CANT_MAX), y
//   - las promociones vigentes del artículo (FR_PROMOCION_PRODUCTO con cantidad >= CANTIDAD_MIN):
//     DESCUENTO (%) o PRECIO_ESPECIAL convertido a % sobre el precio de lista, y
//   - las condiciones del cliente (FR_CONDICION_CLIENTE vigentes, con cantidad >= CANTIDAD_MIN):
//     DESCUENTO_MAX (%) o PRECIO_ESPECIAL convertido a % sobre el precio de lista.
// Precio especial del cliente por artículo (condición ALCANCE 'A' con PRECIO_ESPECIAL): NO se convierte
// a %. Si su precio mínimo (especial con el mayor DESCUENTO_MAX de las condiciones del cliente encima)
// es <= al mínimo de lo anterior, la línea va AL PRECIO ESPECIAL (precio = MON_PRC_MX) y el tope es ese
// DESCUENTO_MAX (0 si no hay): ganador.fuente = 'especial'. Si no, la línea va al precio de lista.
// Si ninguno aplica, el % general del cliente. Si la cantidad cambia y el tope baja, el % elegido se
// conserva (y la línea pasa a sobre el tope). regla = DESCUENTO_CLIART que cumple; promo = mejor promoción que cumple;
// condicion = mejor condición del cliente que cumple; ganador = el que define el tope.
// Adicional = impuestos del artículo sobre el subtotal con descuento: IMPUESTO1 menos la exención de
// ventas del cliente e IMPUESTO2 menos la de consumo. Inventario = existencia − lo pedido.
// regalado: unidades de este mismo artículo que el documento regala (bonificaciones), también salen
// del inventario.
// familias: familiasDocumento del documento CON esta línea. En las promociones 'D' y 'B' la cantidad
// que se compara con CANTIDAD_MIN es la de la familia (todos los artículos de la promoción), no la de
// la línea; sin familias se usa la de la línea.
const cantidadDe = (articulo, linea) =>
  valor(linea.almacen) + (articulo.factorVenta > 1 ? valor(linea.detalle) / articulo.factorVenta : 0);

function calcular(articulo, linea, cliente, reglas, hoy, promos, condiciones, regalado = 0, familias = null) {
  const cantidad = cantidadDe(articulo, linea);
  const lista = articulo.precio;
  const regla = descuentoAplicable(reglas, cantidad, hoy);
  const promo = mejorPromocion(promos ?? [], cantidad, lista, familias);
  const condicion = mejorCondicion(condiciones, cantidad, lista);
  const normal = ganadorDescuento(regla, promo, condicion);
  // Gana el precio mínimo más bajo; en empate, el precio especial (es lo pactado con el cliente).
  const especial = precioEspecialCliente(condiciones, cantidad, lista);
  const minimoNormal = normal ? lista * (1 - normal.porc / 100) : lista;
  const usaEspecial = Boolean(especial) && especial.minimo <= minimoNormal + 0.005;
  const precio = usaEspecial ? especial.precio : lista;
  const ganador = usaEspecial ? { fuente: 'especial', porc: especial.descuentoMax } : normal;
  const subtotal = cantidad * precio;
  // 4 decimales: un precio especial convertido a % puede dar decimales largos.
  const tope = Math.min(100, Math.max(0, ganador ? Math.round(ganador.porc * 10000) / 10000 : Number(cliente.descuento) || 0));
  const porcDescuento = Math.min(100, Math.max(0, valor(linea.descuento)));
  // Pasa del tope: requiere aprobación del supervisor (no bloquea guardar ni enviar).
  const sobreTope = porcDescuento > tope + 1e-9;
  const descuento = (subtotal * porcDescuento) / 100;
  const base = subtotal - descuento;
  const iva = (base * articulo.impuesto1 * (100 - cliente.exentoVentas)) / 10000;
  const oi = (base * articulo.impuesto2 * (100 - cliente.exentoConsumo)) / 10000;
  // Impuesto que no se cobra por la exención del cliente (MONTO_EXONERACION).
  const exoneracion = (base * (articulo.impuesto1 * cliente.exentoVentas + articulo.impuesto2 * cliente.exentoConsumo)) / 10000;
  const adicional = iva + oi;
  const total = base + adicional;
  const inventario = articulo.existencia - cantidad - regalado;
  return { cantidad, precio, especial: usaEspecial ? especial : null, subtotal, regla, promo, condicion, ganador, tope, porcDescuento, sobreTope, descuento, iva, oi, exoneracion, adicional, total, inventario };
}

// Cantidad con que se evalúa la promoción c ({ promo, producto }) para una línea: la de su familia si
// es 'D' / 'B' (familiasDocumento), si no la de la línea.
const cantidadEnPromo = (c, cantidad, familias) =>
  esPromoFamilia(c.promo) ? familias?.get(c.promo.id)?.cantidad ?? cantidad : cantidad;

// Línea regalada del documento (ART_BON 'B') con la misma forma que las del vendedor (la guarda
// guardarPedido). regalo: uno de regalosDocumento o de partirBonificaciones (artículo regalado +
// cantidad en unidades de almacén). La cantidad se parte en almacén (entero) + detalle (fracción ×
// factor). No se edita ni se borra a mano: sale sola de las líneas compradas.
// enLista: el artículo regalado en la lista de precios del cliente (getArticulosPedido) o undefined.
// Los montos visibles van en 0; precioLista lleva el precio real que se guarda (conPrecio = false si
// el artículo no tiene precio en la lista: no se deja guardar).
function lineaRegalo(regalo, moneda, enLista) {
  const factor = regalo.factorVenta > 0 ? regalo.factorVenta : 1;
  const almacen = factor > 1 ? Math.floor(regalo.cantidad + 1e-9) : regalo.cantidad;
  const detalle = factor > 1 ? Math.round((regalo.cantidad - almacen) * factor * 1e6) / 1e6 : 0;
  return {
    codigo: regalo.articulo,
    descripcion: regalo.descripcion || regalo.articulo,
    moneda,
    precio: PRECIO_REGALO,
    almacen,
    detalle,
    cantidad: regalo.cantidad,
    cantidadTexto: unidades(regalo.cantidad, { factorVenta: factor, empAlm: regalo.empAlm, empDet: regalo.empDet }),
    porcDescuento: 0,
    canastaBasica: regalo.canastaBasica,
    subtotal: 0,
    descuento: 0,
    iva: 0,
    oi: 0,
    exoneracion: 0,
    adicional: 0,
    factorVenta: factor,
    impuesto1: regalo.impuesto1,
    impuesto2: regalo.impuesto2,
    esOtroCargo: regalo.esOtroCargo,
    total: 0,
    bonificado: true,
    precioLista: enLista?.precio ?? null,
    conPrecio: enLista != null && enLista.precio != null,
    encontrado: regalo.encontrado,
    promociones: regalo.promociones,
  };
}

// Línea agregada al documento a partir del artículo, lo capturado (almacen, detalle, descuento,
// canastaBasica) y su cálculo (calcular). El % se guarda tal cual (puede pasar del tope: sobreTope;
// al volver a abrir la línea se carga ese valor).
function armarLinea(articulo, linea, calculo) {
  const final = { ...normalizarDetalle(linea, articulo.factorVenta), descuento: calculo.porcDescuento };
  return {
    codigo: articulo.codigo,
    descripcion: articulo.descripcion,
    moneda: articulo.moneda,
    // Precio de lista, o el precio especial del cliente si ganó (calcular).
    precio: calculo.precio,
    almacen: valor(final.almacen),
    detalle: articulo.factorVenta > 1 ? valor(final.detalle) : 0,
    cantidad: calculo.cantidad,
    cantidadTexto: unidades(calculo.cantidad, articulo),
    porcDescuento: calculo.porcDescuento,
    // Para marcar la línea en ámbar (requiere aprobación del supervisor).
    tope: calculo.tope,
    sobreTope: calculo.sobreTope,
    canastaBasica: linea.canastaBasica,
    subtotal: calculo.subtotal,
    descuento: calculo.descuento,
    iva: calculo.iva,
    oi: calculo.oi,
    exoneracion: calculo.exoneracion,
    adicional: calculo.adicional,
    factorVenta: articulo.factorVenta,
    impuesto1: articulo.impuesto1,
    impuesto2: articulo.impuesto2,
    esOtroCargo: articulo.esOtroCargo,
    total: calculo.total,
    // true = el vendedor no quiso la promoción: sin su descuento ni sus regalos.
    sinPromocion: Boolean(linea.sinPromocion),
    // Beneficio elegido (fuentesLinea); null = automático.
    beneficio: linea.beneficio ?? null,
    borrador: final,
  };
}

// Artículos bonificados cuya existencia en la bodega no alcanza para lo que se regala más lo que se
// compra de ese mismo artículo. Solo avisa (no bloquea). Devuelve [texto].
function faltaExistencia(lineas, articuloPorClave) {
  const pedido = new Map();
  for (const l of lineas) {
    const k = claveArticulo(l.codigo);
    pedido.set(k, (pedido.get(k) ?? 0) + (Number(l.cantidad) || 0));
  }
  const revisados = new Set();
  const avisos = [];
  for (const l of lineas) {
    const k = claveArticulo(l.codigo);
    if (!l.bonificado || revisados.has(k)) continue;
    revisados.add(k);
    const existencia = Number(articuloPorClave.get(k)?.existencia) || 0;
    if (pedido.get(k) > existencia + 1e-9) {
      avisos.push(
        `${l.descripcion} (${l.codigo}): se necesitan ${formatCantidad(pedido.get(k))} y hay ${formatCantidad(existencia)} en existencia.`
      );
    }
  }
  return avisos;
}

// Pregunta si se guarda aunque haya problemas con los bonificados. No bloquea: se revisa en facturación.
//   faltantes: líneas sin unidades para un bonificado por línea (partirBonificaciones).
//   sinExistencia: bonificados cuya existencia no alcanza (faltaExistencia). Resuelve true = guardar.
const confirmarAvisos = (faltantes, sinExistencia) =>
  new Promise((resolve) =>
    Alert.alert(
      'Revisa los bonificados',
      [
        faltantes.length
          ? `${faltantes.join('\n\n')}\n\nEsa línea quedará con más de un bonificado y deberá revisarse en facturación.`
          : '',
        sinExistencia.length
          ? `${sinExistencia.join('\n\n')}\n\nRevisen las existencias: es probable que en bodega falte cargar el inventario nuevo.`
          : '',
      ]
        .filter(Boolean)
        .join('\n\n'),
      [
        { text: 'Cancelar', style: 'cancel', onPress: () => resolve(false) },
        { text: 'Guardar de todos modos', onPress: () => resolve(true) },
      ],
      { cancelable: false }
    )
  );

// Texto de los regalos de una bonificación: "2 de ABONO X (101), 4 de 16072".
const textoRegalos = (regalos) =>
  regalos.map((r) => `${formatCantidad(r.cantidad)} de ${r.descripcion ? `${r.descripcion} (${r.articulo})` : r.articulo}`).join(', ');

// BENEFICIO ELEGIDO POR LÍNEA. Si un artículo tiene 2 o más beneficios posibles (promociones, descuento
// del cliente, condición del cliente), NO compiten entre sí: el vendedor elige UNO (lo que pide el
// cliente) y la línea solo toma ese. linea.beneficio:
//   'promo:<ID>'  solo esa promoción (su descuento y/o sus regalos),
//   'promo:<ID>*<N>,<ID>*<N>'  varias promociones juntas en el mismo artículo (elegidas en Descuentos y
//                 promociones), cada una con su tope de veces (limitesDePromos / repartoBonificaciones),
//   'cliente'     solo DESCUENTO_CLIART,
//   'condicion'   solo las condiciones del cliente (incluido precio especial + %),
//   'ninguno'     nada (precio de lista; queda el descuento general del cliente, como siempre),
//   sin valor     automático, como antes (todas compiten y gana el precio más bajo). Es lo que pasa con
//                 un solo beneficio posible y con documentos guardados antes de este cambio.
// sinPromocion (documentos viejos): sin promociones, pero el resto compite.
// Devuelve { reglas, promos, condiciones } que se le pasan a calcular / bonificaciones.
function fuentesLinea(beneficio, sinPromocion, reglas, promos, condiciones) {
  const todas = { reglas: reglas ?? null, promos: promos ?? [], condiciones: condiciones ?? [] };
  if (!beneficio) return sinPromocion ? { ...todas, promos: [] } : todas;
  if (beneficio === 'cliente') return { reglas: todas.reglas, promos: [], condiciones: [] };
  if (beneficio === 'condicion') return { reglas: null, promos: [], condiciones: todas.condiciones };
  if (beneficio.startsWith('promo:')) {
    const ids = new Set(promosDeBeneficio(beneficio).map((x) => x.id));
    return { reglas: null, promos: todas.promos.filter((c) => ids.has(String(c.promo.id))), condiciones: [] };
  }
  return { reglas: null, promos: [], condiciones: [] }; // 'ninguno'
}

const cantidadInicial = (min) => Math.max(1, Math.ceil(Number(min) || 0));

// Opción del beneficio `clave` entre las del artículo (opcionesBeneficio). Varias promociones juntas
// ('promo:A*1,B*1') no están en la lista: se arma una con los títulos de las promociones (null si alguna
// ya no aplica al artículo).
function opcionDeBeneficio(opciones, clave) {
  if (!clave) return null;
  if (clave === 'ninguno') return BENEFICIO_NINGUNO;
  const directa = opciones.find((o) => o.clave === clave);
  if (directa) return directa;
  const promos = promosDeBeneficio(clave);
  if (promos.length < 2) {
    return promos.length === 1 ? opciones.find((o) => o.clave === `promo:${promos[0].id}`) ?? null : null;
  }
  const suyas = promos.map((x) => opciones.find((o) => o.clave === `promo:${x.id}`));
  if (suyas.some((o) => !o)) return null;
  return {
    clave,
    titulo: `${suyas.length} promociones: ${suyas.map((o, i) => `${o.titulo.replace(/^Promoción /, '')} ×${promos[i].veces ?? 1}`).join(' + ')}`,
    tipoTexto: 'Varias promociones juntas',
    cantMin: 0,
  };
}
const BENEFICIO_NINGUNO = { clave: 'ninguno', titulo: 'Sin descuento ni promoción', tipoTexto: 'Precio de lista', cantMin: 0 };
const PARA_PROMO = { T: 'Para todos los clientes', K: 'Para su tipo de cliente', R: 'Para su ruta', C: 'Solo para este cliente' };

// Elegir el beneficio de la línea (2 o más posibles). opciones: opcionesBeneficio; actual: el elegido.
// No muestra los % (el tope se descubre con el contador); sí qué es, para quién y desde qué cantidad.
function BeneficioModal({ articulo, opciones, actual, empAlm, onElegir, onCancelar }) {
  const todas = [...opciones, BENEFICIO_NINGUNO];
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onCancelar}>
      <View style={styles.benefFondo}>
        <View style={styles.benefHoja}>
          <Text style={styles.benefTitulo}>¿Qué beneficio aplicar?</Text>
          <Text style={styles.benefSub}>
            {articulo.descripcion} ({articulo.codigo}) tiene {opciones.length} beneficios posibles. No se suman: elige el
            que quiere el cliente.
          </Text>
          <ScrollView style={styles.benefLista} contentContainerStyle={{ gap: spacing.sm }}>
            {todas.map((o) => {
              const activo = o.clave === actual;
              return (
                <Pressable
                  key={o.clave}
                  onPress={() => onElegir(o)}
                  style={({ pressed }) => [styles.benefOpcion, activo && styles.benefOpcionActiva, pressed && styles.pressed]}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={styles.benefOpcionTitulo}>{o.titulo}</Text>
                    <Text style={styles.benefOpcionTipo}>{o.tipoTexto}</Text>
                    {o.para ? <Text style={styles.benefOpcionMeta}>{o.para}</Text> : null}
                    {o.detalle ? <Text style={styles.benefOpcionMeta}>{o.detalle}</Text> : null}
                    {o.cantMin > 0 ? (
                      <Text style={styles.benefOpcionMeta}>
                        Desde {formatCantidad(o.cantMin)} {empAlm || 'unid.'}
                      </Text>
                    ) : null}
                  </View>
                  {activo ? <Feather name="check" size={18} color={ACCENT} /> : null}
                </Pressable>
              );
            })}
          </ScrollView>
          <Pressable onPress={onCancelar} style={({ pressed }) => [styles.benefCancelar, pressed && styles.pressed]}>
            <Text style={styles.benefCancelarText}>Cancelar</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

// Combinar artículos de una promoción que suma por familia ('B' / 'D'): el vendedor elige OTROS
// artículos de la promoción (p. ej. 1 de 100 ml y 1 de 250 ml) y se abren uno tras otro en la captura,
// cada uno en 1 y con esta promoción. opciones: [{ articulo, enPedido (línea agregada o null) }]; los
// que ya están en el documento no se eligen aquí (se corrigen tocándolos en la lista).
function CombinarModal({ promo, porCada, opciones, empAlm, onConfirmar, onCancelar }) {
  const [elegidos, setElegidos] = useState(() => new Set());
  const libres = opciones.filter((o) => !o.enPedido);
  const alternar = (codigo, v) => {
    const n = new Set(elegidos);
    if (v) n.add(codigo);
    else n.delete(codigo);
    setElegidos(n);
  };
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onCancelar}>
      <View style={styles.benefFondo}>
        <View style={styles.benefHoja}>
          <Text style={styles.benefTitulo}>Combinar artículos</Text>
          <Text style={styles.benefSub}>
            «{promo.titulo || `Promoción ${promo.id}`}» suma las unidades de todos sus artículos
            {porCada > 0 ? ` (regalo por cada ${formatCantidad(porCada)} ${empAlm || 'unid.'})` : ''}. Elige con cuáles
            combinar este: se abren uno tras otro, cada uno en 1.
          </Text>
          <ScrollView style={styles.benefLista} contentContainerStyle={{ gap: spacing.xs }}>
            {libres.length > 1 ? (
              <Checkbox
                label={`Todos (${libres.length})`}
                checked={elegidos.size === libres.length}
                onChange={(v) => setElegidos(new Set(v ? libres.map((o) => o.articulo.codigo) : []))}
              />
            ) : null}
            {opciones.map(({ articulo: a, enPedido }) =>
              enPedido ? (
                <Text key={a.codigo} style={styles.combinarEnPedido}>
                  {a.descripcion} ({a.codigo}) · ya en el pedido: {enPedido.cantidadTexto}
                </Text>
              ) : (
                <Checkbox
                  key={a.codigo}
                  label={`${a.descripcion} (${a.codigo})${a.existencia > 0 ? '' : ' · sin existencia'}`}
                  checked={elegidos.has(a.codigo)}
                  onChange={(v) => alternar(a.codigo, v)}
                />
              )
            )}
          </ScrollView>
          <Pressable
            onPress={() => onConfirmar([...elegidos])}
            disabled={!elegidos.size}
            style={({ pressed }) => [styles.combinarBoton, (pressed || !elegidos.size) && styles.pressed]}
          >
            <Feather name="plus" size={16} color={colors.onPrimary} />
            <Text style={styles.combinarBotonText}>
              {elegidos.size ? `Agregar este y ${elegidos.size} más` : 'Elige al menos un artículo'}
            </Text>
          </Pressable>
          <Pressable onPress={onCancelar} style={({ pressed }) => [styles.benefCancelar, pressed && styles.pressed]}>
            <Text style={styles.benefCancelarText}>Cancelar</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

// Card de un artículo: código, descripción, precio por unidad de almacén y existencia. Si ya está en
// el pedido se marca con su cantidad (al tocarla se carga lo capturado para corregirlo).
// descuento: mayor % vigente hoy del cliente para el artículo (DESCUENTO_CLIART), o true si solo tiene
// condiciones del cliente (FR_CONDICION_CLIENTE); null si no tiene.
// La card solo marca "Desc." (sin el %: el tope no se muestra de entrada).
// promo: true si el artículo está en alguna promoción vigente del cliente.
const ArticuloCard = memo(function ArticuloCard({ articulo, agregado, descuento, promo, onPress }) {
  const sinExistencia = articulo.existencia <= 0;
  return (
    <Pressable
      onPress={() => onPress(articulo)}
      style={({ pressed }) => [styles.artCard, agregado && styles.artCardAgregado, pressed && styles.pressed]}
    >
      <View style={styles.artBody}>
        <View style={styles.artTop}>
          <View style={styles.codeChip}>
            <Text style={styles.codeText}>{articulo.codigo}</Text>
          </View>
          {agregado ? (
            <View style={styles.enPedido}>
              <Feather name="shopping-cart" size={11} color={colors.success} />
              <Text style={styles.enPedidoText} numberOfLines={1}>{agregado.cantidadTexto}</Text>
            </View>
          ) : null}
          {descuento ? (
            <View style={styles.descChip}>
              <Feather name="tag" size={11} color={colors.onPrimary} />
              <Text style={styles.descChipText}>Desc.</Text>
            </View>
          ) : null}
          {promo ? (
            <View style={[styles.descChip, styles.promoChip]}>
              <Feather name="gift" size={11} color={colors.onPrimary} />
              <Text style={styles.descChipText}>Promo</Text>
            </View>
          ) : null}
        </View>
        <Text style={styles.artNombre} numberOfLines={2}>{articulo.descripcion}</Text>
        <View style={styles.artMeta}>
          <Feather name="package" size={12} color={sinExistencia ? colors.error : colors.textMuted} />
          <Text style={[styles.artMetaText, sinExistencia && styles.alerta]} numberOfLines={1}>
            {unidades(articulo.existencia, articulo)}
          </Text>
        </View>
      </View>
      <View style={styles.artPrecioBox}>
        <Text style={styles.artPrecio}>{monto(articulo.precio, articulo.moneda)}</Text>
        {articulo.empAlm ? <Text style={styles.artUnidad}>por {articulo.empAlm}</Text> : null}
      </View>
    </Pressable>
  );
});

// entero: solo dígitos (teclado numérico sin punto). disabled: se muestra pero no se puede escribir.
function Campo({ label, value, onChange, onBlur, entero = false, disabled = false }) {
  return (
    <View style={styles.field}>
      <Text style={styles.label} numberOfLines={1}>{label}</Text>
      <TextInput
        style={[styles.input, disabled && styles.inputDisabled]}
        value={value}
        onChangeText={(t) => onChange(entero ? t.replace(/\D/g, '') : t)}
        onBlur={onBlur}
        editable={!disabled}
        keyboardType={entero ? 'number-pad' : 'decimal-pad'}
        placeholder="0"
        placeholderTextColor={colors.textDisabled}
      />
    </View>
  );
}

// Pasos del contador de descuento: de 1 en 1; al subir se para justo en el tope aunque tenga decimales
// (12.35% -> ... 11, 12, 12.35) y desde ahí sigue de 1 en 1 (13, 14…, máx. 100). Al bajar desde un
// decimal se vuelve al entero anterior (12.35 -> 12).
const subirDescuento = (actual, tope) =>
  actual < tope - 1e-9
    ? Math.min(tope, Math.floor(actual + 1e-9) + 1)
    : Math.min(100, Math.floor(actual + 1e-9) + 1);
const bajarDescuento = (actual) => Math.max(0, Math.ceil(actual - 1e-9) - 1);

// Descuento % con contador [ − ] 5% [ + ]: empieza en 0; el tope no se muestra hasta alcanzarlo
// (estrategia de venta: negociar desde abajo, no dar siempre el máximo). Se puede pasar del tope: el valor
// queda en ámbar con "Requiere aprobación del supervisor (tope X%)".
// valor: % elegido. montoTexto: el descuento en dinero.
function ContadorDescuento({ valor: actual, tope, montoTexto, onChange }) {
  const sinDescuento = tope <= 0;
  const sobreTope = actual > tope + 1e-9;
  const enTope = !sinDescuento && !sobreTope && actual >= tope - 1e-9;
  const Boton = ({ icono, disabled, onPress }) => (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      hitSlop={6}
      style={({ pressed }) => [styles.contadorBoton, disabled && styles.contadorBotonOff, pressed && styles.pressed]}
    >
      <Feather name={icono} size={18} color={disabled ? colors.textDisabled : colors.onPrimary} />
    </Pressable>
  );
  return (
    <View style={styles.field}>
      <Text style={styles.label} numberOfLines={1}>{`Descuento % (${montoTexto})`}</Text>
      <View style={styles.contador}>
        <Boton icono="minus" disabled={actual <= 0} onPress={() => onChange(bajarDescuento(actual))} />
        <Text
          style={[styles.contadorValor, sinDescuento && !sobreTope && styles.contadorValorOff, sobreTope && styles.contadorValorSobreTope]}
        >
          {formatPorcentaje(Math.round(actual * 100) / 100)}
        </Text>
        <Boton icono="plus" disabled={actual >= 100 - 1e-9} onPress={() => onChange(subirDescuento(actual, tope))} />
      </View>
      {sobreTope ? (
        <Text style={styles.contadorSobreTope}>
          Requiere aprobación del supervisor (tope {formatPorcentaje(Math.round(tope * 100) / 100)})
        </Text>
      ) : sinDescuento ? (
        <Text style={styles.contadorNota}>Sin descuento: cualquier % requiere aprobación</Text>
      ) : enTope ? (
        <Text style={styles.contadorNota}>Máximo sin aprobación</Text>
      ) : null}
    </View>
  );
}

function Dato({ label, value, alerta = false }) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <Text style={[styles.readOnly, alerta && styles.alerta]} numberOfLines={1}>{value}</Text>
    </View>
  );
}

// Aviso de descuentos y promociones del artículo en la captura. NO muestra porcentajes ni precios
// especiales (el tope se descubre solo con el contador):
// - verde: hay descuento disponible para la cantidad (el que deja el precio más bajo; no se suman).
// - ámbar: lo que aún no aplica por la cantidad (desde qué cantidad hay descuento o promoción).
// - bonificaciones (promociones tipo 'B') que gana la cantidad: van como líneas regaladas aparte y no
//   cambian el precio de esta línea.
// familias: las del documento con la línea capturada (las 'D' / 'B' cuentan todos sus artículos).
// detalleRegalos: textos del reparto de las bonificaciones ("Lleva 3 CREDELIO: 1 DRONTAL + 1 ASUNTOL.
// Agregue 1 más para otro DRONTAL."); las 'B' sin regalo aún se explican ahí, no en pendientes.
function AvisoDescuento({ calculo, vigentes, promos, condiciones, bonificaciones, detalleRegalos = [], familias, empAlm, moneda }) {
  const und = empAlm || 'unid.';
  const { regla, promo, condicion, ganador, cantidad, especial } = calculo;
  const nombrePromo = ({ promo: p }) => `«${p.titulo || `Promoción ${p.id}`}»`;

  const aplicado = !ganador
    ? null
    : ganador.fuente === 'especial'
      ? `Precio especial del cliente para esta cantidad: la línea va a ${monto(especial.precio, moneda)}.${
          especial.descuentoMax > 0
            ? ' Encima puedes aplicar el descuento de su condición con el contador.'
            : ' Sin descuento adicional.'
        }`
    : ganador.fuente === 'promocion'
      ? `Promoción ${nombrePromo(promo)} disponible para esta cantidad: ajusta el descuento con el contador.`
      : ganador.fuente === 'condicion'
        ? `Condición del cliente disponible para esta cantidad, ${textoCondicion(condicion, false)}: ajusta el descuento con el contador.`
        : `Hay descuento del cliente para esta cantidad (vigente hasta ${formatFechaDoc(regla.fechaFin)}): ajusta el descuento con el contador.`;

  const pendientes = [];
  if (!regla && vigentes.length) {
    const desde = Math.min(...vigentes.map((r) => Number(r.cantMin) || 0));
    pendientes.push(`Descuento del cliente desde ${formatCantidad(desde)} ${und}.`);
  }
  for (const c of promos) {
    // Las bonificaciones con regalos van en detalleRegalos (reparto).
    if (String(c.promo.tipo ?? '').trim().toUpperCase() === 'B' && c.promo.bonificados?.length) continue;
    const cant = cantidadEnPromo(c, cantidad, familias);
    if (cant + 1e-9 < (Number(c.producto.cantidadMin) || 0)) {
      pendientes.push(
        esPromoFamilia(c.promo)
          ? `${nombrePromo(c)} desde ${formatCantidad(c.producto.cantidadMin)} ${und} sumando sus artículos (lleva ${formatCantidad(cant)}).`
          : `${nombrePromo(c)} desde ${formatCantidad(c.producto.cantidadMin)} ${und}.`
      );
    }
  }
  for (const c of condiciones) {
    if (!cumpleCantidad(c, cantidad) && c.cantidadMin != null) {
      const tipo = c.descuentoMax != null ? 'descuento' : 'especial';
      pendientes.push(`Condición del cliente, ${textoCondicion({ condicion: c, tipo }, false)}, desde ${formatCantidad(c.cantidadMin)} ${und}.`);
    }
  }
  const noSuman =
    ganador?.fuente === 'especial'
      ? regla || promo
        ? 'El precio especial del cliente deja la línea más barata que el descuento del cliente o la promoción: se aplica el precio especial (no se suman).'
        : null
      : [regla, promo, condicion].filter(Boolean).length > 1
        ? 'Hay varios descuentos (cliente, promoción o condición): no se suman, se aplica el de menor precio.'
        : null;
  const ok = ganador || bonificaciones.length > 0;

  return (
    <View style={[styles.descAviso, ok ? styles.descAvisoOk : styles.descAvisoPend]}>
      <Feather
        name={promo || bonificaciones.length ? 'gift' : 'tag'}
        size={16}
        color={ok ? colors.success : colors.warning}
      />
      <View style={styles.descAvisoTexts}>
        {aplicado ? <Text style={styles.descAvisoText}>{aplicado}</Text> : null}
        {noSuman ? <Text style={styles.descAvisoText}>{noSuman}</Text> : null}
        {pendientes.length ? (
          <Text style={styles.descAvisoText}>
            {ok ? 'Con más cantidad: ' : 'La cantidad aún no aplica: '}
            {pendientes.join(' ')}
          </Text>
        ) : null}
        {detalleRegalos.map((t, i) => (
          <Text key={`regalos-${i}`} style={styles.descAvisoText}>
            {t}
          </Text>
        ))}
        {bonificaciones.map((b) =>
          // B con descuento: da las dos cosas. El % es un tope (como el de las demás promociones): no se
          // muestra, se ajusta con el contador y compite con los otros descuentos (no se suman).
          descuentoBonificacion(b.producto) > 0 ? (
            <Text key={b.promo.id} style={styles.descAvisoText}>
              Promoción {nombrePromo(b)}: además del regalo da descuento (ajústalo con el contador; no se suma con otros).
            </Text>
          ) : null
        )}
      </View>
    </View>
  );
}

// Cantidad en unidades de almacén -> lo que se escribe en los campos { almacen, detalle }.
function cantidadABorrador(cantidad, articulo) {
  const factor = articulo.factorVenta > 1 ? articulo.factorVenta : 1;
  if (factor <= 1) return { almacen: String(Math.round(cantidad * 100) / 100), detalle: '' };
  const almacen = Math.floor(cantidad + 1e-9);
  const detalle = Math.round((cantidad - almacen) * factor * 100) / 100;
  return { almacen: String(almacen), detalle: detalle ? String(detalle) : '' };
}

// La promoción es opcional: el vendedor puede no aplicarla a la línea (sin su descuento ni sus
// regalos). Si la aplica, cada promoción de bonificación en la que entra el artículo muestra cuántas
// veces se gana con el REPARTO del documento (repartoBonificaciones) y los botones mueven la cantidad de
// ESTA línea a la más cercana que da una vez más / una menos.
//   promos: promociones vigentes del artículo. aplicar: !sinPromocion.
//   reparto: repartoBonificaciones del documento con la línea capturada, solo las promociones en las
//   que entra el artículo. cantidadPara(promoId, +1 | -1): cantidad de la línea para una vez más / menos
//   (null si no hay). onVeces(cantidad): fija la cantidad de la línea.
// sinCasilla: el artículo tiene varios beneficios y ya se eligió cuál (BeneficioModal): solo quedan
// los controles de "veces" de la promoción elegida.
// topes: Map String(promoId) -> veces elegidas cuando la línea junta varias promociones; esas usan
// onTope(promoId, +1 | -1) en lugar de mover solo la cantidad.
function OpcionesPromocion({ promos, aplicar, onAplicar, reparto, cantidadPara, topes, onTope, onVeces, empAlm, sinCasilla = false }) {
  const ids = new Set(promos.map((c) => c.promo.id));
  const porVeces = aplicar ? (reparto ?? []).filter((b) => ids.has(b.promo.id)) : [];
  const nombre = (p) => `«${p.titulo || `Promoción ${p.id}`}»`;
  if (sinCasilla && !porVeces.length) return null;
  return (
    <View style={styles.promoOpciones}>
      {sinCasilla ? null : <Checkbox label="Aplicar promoción" checked={aplicar} onChange={onAplicar} />}
      {!aplicar && !sinCasilla ? (
        <Text style={styles.promoNota}>
          Sin promoción: esta línea no lleva el descuento de la promoción ni sus regalos.
        </Text>
      ) : null}
      {porVeces.map((b) => {
        const { promo, veces, porCada } = b;
        const tope = topes?.get(String(promo.id));
        const conTope = tope != null;
        const conMenos = conTope ? (tope > 1 ? -1 : null) : veces >= 1 ? cantidadPara(promo.id, -1) : null;
        const conMas = conTope ? 1 : cantidadPara(promo.id, 1);
        const mover = (q, dir) => (conTope ? onTope(promo.id, dir) : onVeces(q));
        return (
          <View key={promo.id} style={styles.vecesFila}>
            <Text style={styles.vecesTexto} numberOfLines={3}>
              {nombre(promo)}: {veces} {veces === 1 ? 'vez' : 'veces'}
              {conTope && veces < tope ? ` de ${tope} (falta cantidad)` : ''} (por cada {formatCantidad(porCada)}{' '}
              {empAlm || 'unid.'})
            </Text>
            <Pressable
              onPress={() => mover(conMenos, -1)}
              disabled={conMenos == null}
              hitSlop={6}
              style={({ pressed }) => [styles.vecesBoton, (pressed || conMenos == null) && styles.pressed]}
            >
              <Feather name="minus" size={16} color={ACCENT} />
            </Pressable>
            <Pressable
              onPress={() => mover(conMas, 1)}
              disabled={conMas == null}
              hitSlop={6}
              style={({ pressed }) => [styles.vecesBoton, (pressed || conMas == null) && styles.pressed]}
            >
              <Feather name="plus" size={16} color={ACCENT} />
            </Pressable>
          </View>
        );
      })}
    </View>
  );
}

// Detalle del pedido: artículos de la ruta activa (su grupo y su bodega del ERP) con precio vigente
// en la lista elegida en el encabezado, en cards. Al tocar un artículo se abre un popup con sus
// datos; el usuario escribe la cantidad y, si aplica, el % de descuento, y lo agrega al pedido con
// el botón Agregar (como un carrito: una línea por artículo; volver a agregarlo la reemplaza). La lupa abre la lista
// de agregados, donde se pueden eliminar. Total = suma de todas las líneas agregadas.
// encabezado: lo elegido en PedidoView (país, condición de pago, nivel de precio, moneda, subtipo...).
// onGuardado(numero): se llama después de guardar el pedido (el contenedor registra la visita y
// vuelve al menú del cliente). tipo: TIPOS_PEDIDO.pedido o .cotizacion (cambia textos y TIP_DOC).
// edicion: documento SIN ENVIAR que se edita (getPedidoParaEditar): { numero, lineas, entrega, notas }.
// Se cargan sus artículos con su cantidad y su %; al guardar se reemplaza con el MISMO número.
export default function PedidoArticulosView({
  cliente,
  ruta,
  encabezado,
  tipo = TIPOS_PEDIDO.pedido,
  articuloInicial = null,
  edicion = null,
  onBack,
  onGuardado,
}) {
  const insets = useSafeAreaInsets();
  const [articulos, setArticulos] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  // Filtro inicial: por descripción.
  const [searchMode, setSearchMode] = useState('descripcion');
  const [texto, setTexto] = useState('');
  // Búsqueda aplicada: solo cambia con Enter o con el botón de buscar.
  // Al abrir se muestran todos los artículos (paginados); buscar sin texto vuelve a mostrar todos.
  const [busqueda, setBusqueda] = useState({ mode: 'descripcion', q: '' });
  // false = solo artículos con existencia > 0 (lo normal al vender).
  const [sinExistencia, setSinExistencia] = useState(false);
  const [seleccion, setSeleccion] = useState(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(PAGE_SIZE);
  const listaRef = useRef(null);
  // Lo que se está capturando del artículo seleccionado: { almacen, detalle (textos), descuento
  // (% elegido con el contador; ausente = 0), canastaBasica }.
  const [borrador, setBorrador] = useState({});
  // Líneas agregadas al pedido, en orden: { codigo, descripcion, moneda, precio, almacen, detalle,
  // cantidad (en unidades de almacén), cantidadTexto, porcDescuento, canastaBasica, subtotal,
  // descuento, iva, oi, exoneracion, adicional (iva + oi), total, factorVenta, impuesto1, impuesto2,
  // esOtroCargo, borrador }.
  const [agregados, setAgregados] = useState([]);
  // Las líneas al día para lo que se abre con setTimeout (la cola desde Descuentos y promociones).
  const agregadosRef = useRef(agregados);
  agregadosRef.current = agregados;
  const [verAgregados, setVerAgregados] = useState(false);
  const [verResumen, setVerResumen] = useState(false);
  // Descuentos del cliente por artículo (DESCUENTO_CLIART): Map ARTICULO -> [regla]. La vigencia y
  // la cantidad se validan aquí, en la app, contra la fecha de hoy (fija mientras se captura).
  const [reglasDescuento, setReglasDescuento] = useState(() => new Map());
  const hoy = useMemo(() => hoyISO(), []);
  // Mayor % vigente hoy por artículo, para marcar las cards.
  const descuentoCard = useMemo(() => {
    const m = new Map();
    for (const [codigo, reglas] of reglasDescuento) {
      const vigentes = reglasVigentes(reglas, hoy);
      if (vigentes.length) m.set(codigo, Math.max(...vigentes.map((r) => r.monto)));
    }
    return m;
  }, [reglasDescuento, hoy]);
  // Promociones activas del cliente o de su ruta (FR_PROMOCION...). Solo cuentan las vigentes hoy.
  const [promociones, setPromociones] = useState([]);
  // Artículo -> [{ promo, producto }] de promociones vigentes que lo incluyen (según ALCANCE).
  const promosPorArticulo = useMemo(() => {
    const m = new Map();
    if (!promociones.length) return m;
    for (const a of articulos) {
      const lista = promocionesDeArticulo(promociones, a);
      if (lista.length) m.set(a.codigo, lista);
    }
    return m;
  }, [articulos, promociones]);
  // Promoción -> artículos de la lista de precios que entran en ella (para combinarlos).
  const articulosPorPromo = useMemo(() => {
    const m = new Map();
    const porCodigo = new Map(articulos.map((a) => [a.codigo, a]));
    for (const [codigo, lista] of promosPorArticulo) {
      for (const id of new Set(lista.map((c) => c.promo.id))) {
        if (!m.has(id)) m.set(id, []);
        m.get(id).push(porCodigo.get(codigo));
      }
    }
    return m;
  }, [articulos, promosPorArticulo]);
  // Condiciones del cliente (FR_CONDICION_CLIENTE) activas y vigentes hoy; artículo -> las que lo
  // incluyen según ALCANCE (la cantidad mínima se valida al capturar).
  const [condiciones, setCondiciones] = useState([]);
  const condicionesPorArticulo = useMemo(() => {
    const m = new Map();
    if (!condiciones.length) return m;
    for (const a of articulos) {
      const lista = condicionesDeArticulo(condiciones, a);
      if (lista.length) m.set(a.codigo, lista);
    }
    return m;
  }, [articulos, condiciones]);
  const datosCliente = {
    descuento: encabezado?.descuento ?? 0,
    exentoVentas: encabezado?.exentoVentas ?? 0,
    exentoConsumo: encabezado?.exentoConsumo ?? 0,
  };
  // Flete de la ruta del documento (RUTA_CONSECUT_RT). null mientras carga = sin flete.
  const [flete, setFlete] = useState(null);

  useEffect(() => {
    let cancelado = false;
    (async () => {
      const activa = await getRutaActiva();
      return getArticulosPedido(activa, encabezado?.nivelPrecio, encabezado?.moneda);
    })()
      .then(({ articulos: lista, aviso: mensaje }) => {
        if (cancelado) return;
        setArticulos(lista);
        setAviso(mensaje ?? '');
      })
      .catch(() => {
        if (!cancelado) setError('No se pudieron leer los artículos de la base local.');
      })
      .finally(() => {
        if (!cancelado) setCargando(false);
      });
    return () => {
      cancelado = true;
    };
  }, [encabezado?.nivelPrecio, encabezado?.moneda]);

  // Atajo desde Descuentos y promociones. articuloInicial: un artículo ({ codigo, cantMin }) o una COLA
  // ([{ codigo, cantMin, descripcion }]) de varios descuentos marcados. Apenas cargan los artículos se
  // abre el primero en el popup de captura con la cantidad mínima de su descuento y el % en 0: el
  // vendedor pone el % negociado y, al Agregar, se abre solo el siguiente, hasta terminar la cola.
  // Un artículo sin código (descuento por línea/texto desde el popup) abre la lista sin selección.
  const inicialAplicado = useRef(false);
  // Cola en curso: los que faltan después del abierto, cuántos son en total y en cuál va (1..total;
  // 0 = no hay cola).
  const [cola, setCola] = useState([]);
  const [colaTotal, setColaTotal] = useState(0);
  const [colaPos, setColaPos] = useState(0);

  // Deja abierto un artículo de la cola: la lista filtrada en él (aunque no tenga existencia) y la
  // cantidad en la mínima del descuento.
  // beneficio: el elegido en Descuentos y promociones (si no viene o no aplica y hay varios, se pregunta;
  // si el vendedor cancela la pregunta, ese artículo se salta y sigue la cola).
  const abrirDeCola = ({ articulo: a, cantMin, beneficio }) => {
    setSearchMode('codigo');
    setTexto(a.codigo);
    setBusqueda({ mode: 'codigo', q: a.codigo });
    if (a.existencia <= 0) setSinExistencia(true);
    pedirBeneficio(
      a,
      beneficio,
      (op) => {
        setSeleccion(a.codigo);
        const inicial = cantidadInicial(Math.max(Number(cantMin) || 0, op?.cantMin || 0));
        // Ya está en el documento: se abre con lo que tenía (la cantidad sube a la pedida si es menor).
        const previa = agregadosRef.current.find((l) => l.codigo === a.codigo);
        if (previa) {
          setBorrador({
            ...previa.borrador,
            ...(op ? { beneficio: op.clave, sinPromocion: false } : {}),
            ...(inicial > previa.cantidad + 1e-9 ? cantidadABorrador(inicial, a) : {}),
          });
          return;
        }
        setBorrador({ almacen: String(inicial), ...(op ? { beneficio: op.clave } : {}) });
      },
      () => siguienteRef.current?.()
    );
  };

  // Termina la cola (con varios, la lista vuelve a mostrar todos los artículos).
  const terminarCola = () => {
    if (colaTotal > 1) {
      setSearchMode('descripcion');
      setTexto('');
      setBusqueda({ mode: 'descripcion', q: '' });
    }
    setCola([]);
    setColaTotal(0);
    setColaPos(0);
  };

  // Abre el siguiente de la cola; si ya no hay, la termina.
  const siguienteDeCola = () => {
    if (!cola.length) {
      terminarCola();
      return;
    }
    const [sig, ...resto] = cola;
    setCola(resto);
    setColaPos((n) => n + 1);
    abrirDeCola(sig);
  };
  // Para el "Cancelar" del selector de beneficio (se crea antes, con la cola de ese momento).
  const siguienteRef = useRef(null);
  siguienteRef.current = siguienteDeCola;

  // Abre en cola los artículos pedidos ([{ codigo, cantMin, descripcion, beneficio }]): los del atajo de
  // Descuentos y promociones al empezar, o los elegidos con el botón "Descuentos y promociones" dentro
  // del documento (que pueden ser varias promociones juntas en el mismo artículo).
  const iniciarCola = (lista) => {
    const pedidos = (Array.isArray(lista) ? lista : [lista]).filter((p) => p?.codigo);
    if (!pedidos.length) return;
    const porClave = new Map(articulos.map((a) => [claveArticulo(a.codigo), a]));
    const encontrados = [];
    const faltan = [];
    for (const p of pedidos) {
      const a = porClave.get(claveArticulo(p.codigo));
      if (a) encontrados.push({ articulo: a, cantMin: p.cantMin, beneficio: p.beneficio ?? null });
      else faltan.push(p.descripcion ? `${p.descripcion} (${p.codigo})` : p.codigo);
    }
    if (faltan.length) {
      const uno = faltan.length === 1;
      Alert.alert(
        uno ? 'Artículo no disponible' : 'Artículos no disponibles',
        `${faltan.join(', ')} no ${uno ? 'está' : 'están'} en el inventario de la ruta activa o no ${uno ? 'tiene' : 'tienen'} ` +
          `precio en la lista ${encabezado?.nivelPrecio ?? 'del cliente'}.` +
          (encontrados.length ? ` Se siguen los demás (${encontrados.length}).` : '')
      );
    }
    if (!encontrados.length) return;
    const [primero, ...resto] = encontrados;
    setCola(resto);
    setColaTotal(encontrados.length);
    setColaPos(1);
    abrirDeCola(primero);
  };

  useEffect(() => {
    if (!articuloInicial || inicialAplicado.current || cargando) return;
    inicialAplicado.current = true;
    iniciarCola(articuloInicial);
  }, [articuloInicial, articulos, cargando]);

  // "Descuentos y promociones" dentro del documento: abre la misma vista (en modo selección) sin salir
  // de lo capturado; lo que se elige allá vuelve aquí en cola.
  const [verBeneficios, setVerBeneficios] = useState(false);
  const agregarDesdeBeneficios = (lista) => {
    setVerBeneficios(false);
    setSeleccion(null);
    setBorrador({});
    // Un modal a la vez: la cola se abre cuando ya se cerró la vista.
    setTimeout(() => iniciarCola(lista), 350);
  };

  // Configuración del flete de la ruta del documento. Si no se puede leer, no se cobra flete.
  useEffect(() => {
    let cancelado = false;
    getFleteRuta(ruta)
      .then((f) => {
        if (!cancelado) setFlete(f);
      })
      .catch(() => {});
    return () => {
      cancelado = true;
    };
  }, [ruta]);

  // Ya se intentó leer promociones y descuentos (con o sin éxito): al editar, las líneas del documento
  // se cargan después, para calcular su tope de descuento con las reglas reales.
  const [promosListas, setPromosListas] = useState(false);
  const [reglasListas, setReglasListas] = useState(false);
  const [condicionesListas, setCondicionesListas] = useState(false);

  // Si no se pueden leer las promociones, el pedido sigue sin ellas.
  useEffect(() => {
    let cancelado = false;
    getPromocionesCliente(cliente.codigo, ruta)
      .then((r) => {
        if (!cancelado) setPromociones(r.promociones);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelado) setPromosListas(true);
      });
    return () => {
      cancelado = true;
    };
  }, [cliente.codigo, ruta]);

  // Si no se pueden leer los descuentos, el pedido sigue con el % general del cliente.
  useEffect(() => {
    let cancelado = false;
    getReglasDescuentoCliente(cliente.codigo)
      .then((m) => {
        if (!cancelado) setReglasDescuento(m);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelado) setReglasListas(true);
      });
    return () => {
      cancelado = true;
    };
  }, [cliente.codigo]);

  // Si no se pueden leer las condiciones del cliente, el pedido sigue sin ellas.
  useEffect(() => {
    let cancelado = false;
    condicionesDelCliente(cliente.codigo, hoy)
      .then((lista) => {
        if (!cancelado) setCondiciones(lista);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelado) setCondicionesListas(true);
      });
    return () => {
      cancelado = true;
    };
  }, [cliente.codigo, hoy]);

  // Coincidencia parcial (como LIKE '%texto%'), sin distinguir mayúsculas ni acentos.
  const filtrados = useMemo(() => {
    if (!busqueda) return [];
    const q = normalizar(busqueda.q);
    // Por defecto solo los artículos con existencia; con la casilla marcada, todos. El artículo de
    // flete nunca se ofrece: lo agrega o quita la app según el mínimo.
    const codigoFlete = flete?.articulo ?? null;
    return articulos.filter(
      (a) =>
        a.codigo !== codigoFlete &&
        (sinExistencia || a.existencia > 0) &&
        (!q || normalizar(a[busqueda.mode]).includes(q))
    );
  }, [articulos, busqueda, sinExistencia, flete]);

  // Solo se renderiza la página actual para no saturar el teléfono con miles de cards.
  const pagina = useMemo(
    () => filtrados.slice((page - 1) * pageSize, page * pageSize),
    [filtrados, page, pageSize]
  );

  const irAPagina = (n) => {
    setPage(n);
    listaRef.current?.scrollToOffset({ offset: 0, animated: false });
  };

  // Promociones vigentes de un artículo ([{ promo, producto }]).
  const candidatasDe = (codigo) => promosPorArticulo.get(codigo) ?? [];
  // Las promociones que aplican a una línea de `lista`, según el beneficio elegido (fuentesLinea):
  // solo la elegida, ninguna si eligió otra cosa o la marcó "sin promoción". Una línea por artículo.
  const promosEnLista = (lista) => (codigo) => {
    const l = lista.find((x) => x.codigo === codigo);
    return fuentesLinea(l?.beneficio, l?.sinPromocion, null, candidatasDe(codigo), []).promos;
  };
  // Las de una línea YA agregada.
  const candidatasLinea = promosEnLista(agregados);

  // Recalcula todas las líneas compradas con las familias de las promociones 'D' / 'B' de `lista`:
  // agregar, cambiar o quitar una línea puede hacer que la familia llegue (o deje de llegar) a
  // CANTIDAD_MIN y eso cambia el tope de descuento de las DEMÁS líneas de la familia. El % que eligió
  // el vendedor se conserva en el borrador: se recorta al tope nuevo y vuelve si la familia se recupera.
  const recalcular = (lista) => {
    const familias = familiasDocumento(lista, promosEnLista(lista));
    return lista.map((l) => {
      const a = articulos.find((x) => x.codigo === l.codigo);
      if (!a || !l.borrador) return l;
      const f = fuentesLinea(
        l.borrador.beneficio,
        l.borrador.sinPromocion,
        reglasDescuento.get(claveArticulo(a.codigo)),
        candidatasDe(a.codigo),
        condicionesPorArticulo.get(a.codigo) ?? []
      );
      const calc = calcular(a, l.borrador, datosCliente, f.reglas, hoy, f.promos, f.condiciones, 0, familias);
      const nueva = armarLinea(a, l.borrador, calc);
      return { ...nueva, borrador: { ...nueva.borrador, descuento: l.borrador.descuento } };
    });
  };

  // Cantidad que ya ponen en la familia de la promoción los OTROS artículos del documento.
  const otrosEnFamilia = (promoId, codigo) => {
    const f = familiasDocumento(agregados, candidatasLinea).get(promoId);
    if (!f) return 0;
    return f.lineas.reduce((s, i) => s + (agregados[i].codigo === codigo ? 0 : Number(agregados[i].cantidad) || 0), 0);
  };

  // Beneficios posibles de un artículo para este cliente (sin mirar la cantidad): cada promoción
  // vigente que lo incluye, el descuento del cliente (DESCUENTO_CLIART vigente) y sus condiciones.
  // [{ clave, titulo, tipoTexto, para, detalle, cantMin }]. Con 2 o más se pide elegir uno.
  const opcionesBeneficio = (a) => {
    const ops = [];
    const porPromo = new Map();
    for (const c of candidatasDe(a.codigo)) {
      const previa = porPromo.get(c.promo.id);
      if (!previa || (Number(c.producto.cantidadMin) || 0) < (Number(previa.producto.cantidadMin) || 0)) {
        porPromo.set(c.promo.id, c);
      }
    }
    for (const { promo, producto } of porPromo.values()) {
      const esB = String(promo.tipo ?? '').trim().toUpperCase() === 'B';
      const conDescuento = esB ? descuentoBonificacion(producto) > 0 : true;
      // 'B': por cada = el mayor CANTIDAD_MIN de sus productos (reparto).
      const min = esB ? porCadaBonificacion(promo) : Number(producto.cantidadMin) || 0;
      // 'D' / 'B': el mínimo es de la familia; lo que ya llevan los otros artículos de la promoción
      // en el documento se descuenta de lo que tiene que poner este.
      const familia = esPromoFamilia(promo);
      const otros = familia ? otrosEnFamilia(promo.id, a.codigo) : 0;
      // Con varios artículos en la promoción se pueden combinar: este arranca en 1 (no en el mínimo,
      // que llenaría la promoción con un solo artículo) y la captura dice cuánto falta.
      const combinable = familia && (articulosPorPromo.get(promo.id)?.length ?? 0) > 1;
      ops.push({
        clave: `promo:${promo.id}`,
        titulo: `Promoción «${promo.titulo || `Promoción ${promo.id}`}»`,
        tipoTexto: esB
          ? conDescuento
            ? 'Descuento + regalo'
            : 'Regalo'
          : producto.precioEspecial != null && !(Number(producto.descuento) > 0)
            ? 'Precio especial'
            : 'Descuento',
        para: PARA_PROMO[String(promo.destino ?? '').trim().toUpperCase()] ?? null,
        detalle:
          [
            esB && promo.bonificados?.length
              ? `Regala ${textoRegalos(promo.bonificados)} por cada ${formatCantidad(min)}`
              : null,
            familia
              ? combinable
                ? `Puedes combinar sus ${articulosPorPromo.get(promo.id).length} artículos: todos suman para el mínimo${
                    otros > 0 ? ` (ya lleva ${formatCantidad(otros)})` : ''
                  }`
                : `El mínimo suma todos los artículos de la promoción${otros > 0 ? ` (ya lleva ${formatCantidad(otros)})` : ''}`
              : null,
          ]
            .filter(Boolean)
            .join('. ') || null,
        cantMin: combinable ? 0 : familia ? Math.max(0, Math.round((min - otros) * 1e6) / 1e6) : min,
      });
    }
    const vigentes = reglasVigentes(reglasDescuento.get(claveArticulo(a.codigo)), hoy);
    if (vigentes.length) {
      ops.push({
        clave: 'cliente',
        titulo: 'Descuento del cliente',
        tipoTexto: 'Descuento',
        para: 'Solo para este cliente',
        detalle: null,
        cantMin: Math.min(...vigentes.map((r) => Number(r.cantMin) || 0)),
      });
    }
    const conds = condicionesPorArticulo.get(a.codigo) ?? [];
    if (conds.length) {
      ops.push({
        clave: 'condicion',
        titulo: 'Condición del cliente',
        tipoTexto: conds.some((c) => c.precioEspecial != null) ? 'Precio especial' : 'Descuento',
        para: 'Solo para este cliente',
        detalle: null,
        cantMin: Math.min(...conds.map((c) => Number(c.cantidadMin) || 0)),
      });
    }
    return ops;
  };

  // Selector de beneficio abierto: { articulo, opciones, actual, onElegir(opcion), onCancelar } o null.
  const [pideBeneficio, setPideBeneficio] = useState(null);

  // Antes de abrir un artículo: con 2 o más beneficios posibles se pide elegir uno (salvo que ya venga
  // elegido y sea válido, p. ej. desde Descuentos y promociones). abrir(opcion | null).
  const pedirBeneficio = (a, dado, abrir, alCancelar) => {
    const opciones = opcionesBeneficio(a);
    const yaElegido = opcionDeBeneficio(opciones, dado);
    if (yaElegido && opciones.length >= 2) {
      abrir(yaElegido);
      return;
    }
    if (opciones.length < 2) {
      abrir(null);
      return;
    }
    setPideBeneficio({ articulo: a, opciones, actual: null, onElegir: abrir, onCancelar: alCancelar });
  };

  const articulo = articulos.find((a) => a.codigo === seleccion) ?? null;
  const linea = articulo
    ? { almacen: '', detalle: '', canastaBasica: articulo.canastaBasica, sinPromocion: false, ...borrador }
    : null;
  // Promociones vigentes del artículo (para ofrecerlas) y lo que se aplica a lo que se captura según el
  // beneficio elegido (fuentesLinea). opcionesArticulo: con 2 o más, se elige uno.
  const promosDisponibles = articulo ? candidatasDe(articulo.codigo) : [];
  const opcionesArticulo = articulo ? opcionesBeneficio(articulo) : [];
  const fuentes = fuentesLinea(
    linea?.beneficio,
    linea?.sinPromocion,
    articulo ? reglasDescuento.get(claveArticulo(articulo.codigo)) : null,
    promosDisponibles,
    articulo ? condicionesPorArticulo.get(articulo.codigo) ?? [] : []
  );
  const reglasArticulo = fuentes.reglas;
  const condicionesArticulo = fuentes.condiciones;
  const promosArticulo = fuentes.promos;
  // Texto del beneficio elegido para la captura.
  const beneficioElegido = opcionDeBeneficio(opcionesArticulo, linea?.beneficio);
  // El documento como quedaría con la cantidad capturada (en lugar de la línea actual del artículo).
  const lineasCaptura = articulo
    ? [
        ...agregados.filter((l) => l.codigo !== articulo.codigo),
        { codigo: articulo.codigo, cantidad: cantidadDe(articulo, linea), beneficio: linea?.beneficio },
      ]
    : [];
  const promosCaptura = (codigo) => (codigo === articulo?.codigo ? promosArticulo : candidatasLinea(codigo));
  // Familias de las promociones 'D' / 'B' con la línea capturada.
  const familiasCaptura = articulo ? familiasDocumento(lineasCaptura, promosCaptura) : null;
  // Lo que este mismo artículo saldría regalado con la cantidad capturada.
  const regaladoArticulo = articulo
    ? regalosDocumento(lineasCaptura, promosCaptura, limitesDePromos(lineasCaptura)).find(
        (r) => claveArticulo(r.articulo) === claveArticulo(articulo.codigo)
      )?.cantidad ?? 0
    : 0;
  const calculo = articulo
    ? calcular(articulo, linea, datosCliente, reglasArticulo, hoy, promosArticulo, condicionesArticulo, regaladoArticulo, familiasCaptura)
    : null;
  // REPARTO de las bonificaciones (promociones 'B') del documento con la línea capturada en `cant`.
  const repartoCon = (cant) => {
    const lista = [
      ...agregados.filter((l) => l.codigo !== articulo.codigo),
      { codigo: articulo.codigo, cantidad: cant, beneficio: linea?.beneficio },
    ];
    return repartoBonificaciones(lista, promosCaptura, limitesDePromos(lista));
  };
  // Promociones 'B' en las que entra el artículo, con sus veces según el reparto (también las de 0 veces).
  const repartoArticulo = articulo
    ? repartoCon(calculo.cantidad).filter((b) => b.codigos.includes(articulo.codigo))
    : [];
  // Las que regalan algo con la cantidad capturada.
  const bonificacionesArticulo = repartoArticulo.filter((b) => b.veces >= 1);
  // Cantidad de la línea, en pasos de 1 unidad de almacén desde la actual, con la que la promoción da
  // una vez más (dir 1) o una menos (dir -1). El reparto pasa sobrantes entre promociones, así que se
  // prueba en vez de calcularlo. null si no hay.
  const cantidadPara = (promoId, dir) => {
    const b = repartoArticulo.find((x) => x.promo.id === promoId);
    if (!b) return null;
    const tope = Math.min(1000, Math.ceil(b.porCada) * 2 + 1);
    for (let k = 1; k <= tope; k++) {
      const q = Math.round((calculo.cantidad + dir * k) * 1e6) / 1e6;
      if (!(q > 0)) return null;
      const v = repartoCon(q).find((x) => x.promo.id === promoId)?.veces ?? 0;
      if (dir > 0 ? v > b.veces : v < b.veces) return q;
    }
    return null;
  };
  // Varias promociones juntas en la línea ('promo:A*1,B*1'): topes de veces de cada una. Los botones
  // +/− de "veces" mueven el tope de esa promoción y la cantidad en su "por cada".
  const topesLinea = new Map(
    promosDeBeneficio(linea?.beneficio)
      .filter((x) => x.veces != null)
      .map((x) => [x.id, x.veces])
  );
  const cambiarTope = (promoId, dir) => {
    const lista = promosDeBeneficio(linea?.beneficio);
    const x = lista.find((p) => p.id === String(promoId));
    if (!x || x.veces == null) return;
    const nuevo = Math.max(1, x.veces + dir);
    if (nuevo === x.veces) return;
    const paso = repartoArticulo.find((b) => String(b.promo.id) === String(promoId))?.porCada ?? 0;
    const cant = Math.round((calculo.cantidad + dir * paso) * 1e6) / 1e6;
    setBorrador((prev) => ({
      ...prev,
      beneficio: beneficioDePromos(lista.map((p) => (p.id === x.id ? { ...p, veces: nuevo } : p))),
      ...(cant > 0 ? cantidadABorrador(cant, articulo) : {}),
    }));
  };
  // Detalle para el vendedor: "Lleva 3 CREDELIO: 1 DRONTAL + 1 ASUNTOL. Agregue 1 más para otro DRONTAL."
  const textoCorto = (regalos) =>
    regalos.map((r) => `${formatCantidad(r.cantidad)} ${r.descripcion || r.articulo}`).join(' + ');
  const detalleRegalos =
    articulo && repartoArticulo.length && calculo.cantidad > 0
      ? (() => {
          const ganados = bonificacionesArticulo.flatMap((b) => b.regalos);
          const conOtros = repartoArticulo.some((b) => b.codigos.length > 1);
          const lineas = [
            `Lleva ${formatCantidad(calculo.cantidad)} ${articulo.descripcion}${
              conOtros ? ' (se suma con los otros artículos de la promoción)' : ''
            }: ${ganados.length ? textoCorto(ganados) : 'aún sin regalo'}.`,
          ];
          for (const b of repartoArticulo) {
            const q = cantidadPara(b.promo.id, 1);
            if (q == null) continue;
            const r = b.promo.bonificados;
            const para =
              r.length === 1 && Number(r[0].cantidad) === 1
                ? `otro ${r[0].descripcion || r[0].articulo}`
                : `${textoCorto(r)} más`;
            lineas.push(`Agregue ${formatCantidad(Math.round((q - calculo.cantidad) * 1e6) / 1e6)} más para ${para}.`);
          }
          return lineas;
        })()
      : [];
  const unidadesRegalo = bonificacionesArticulo.reduce(
    (s, b) => s + b.regalos.reduce((t, r) => t + r.cantidad, 0),
    0
  );
  // Descuentos vigentes hoy del artículo (aunque la cantidad aún no aplique), para el aviso.
  const vigentesArticulo = articulo ? reglasVigentes(reglasArticulo, hoy) : [];

  const monedaPedido = agregados[0]?.moneda ?? articulo?.moneda;
  // Artículos de la lista de precios del cliente por código (precio y existencia de los regalados).
  const articuloPorClave = useMemo(() => new Map(articulos.map((a) => [claveArticulo(a.codigo), a])), [articulos]);
  // Líneas regaladas (ART_BON 'B') que ganan las líneas compradas, una por artículo regalado (sumado en
  // todo el documento). Es solo lo que se muestra: al guardar se parten por línea (partirBonificaciones).
  const lineasRegalo = useMemo(
    () =>
      regalosDocumento(agregados, candidatasLinea, limitesDePromos(agregados)).map((r) =>
        lineaRegalo(r, agregados[0]?.moneda ?? encabezado?.moneda ?? null, articuloPorClave.get(claveArticulo(r.articulo)))
      ),
    [agregados, promosPorArticulo, encabezado?.moneda, articuloPorClave]
  );
  // Líneas del documento: las del vendedor + las regaladas + la del flete (al final) si no llega al
  // mínimo (las regaladas valen 0: no cuentan para el mínimo). Se recalcula con cada cambio de
  // líneas; guardar lo vuelve a calcular con la configuración leída de nuevo.
  const lineas = useMemo(
    () =>
      aplicarFlete(
        flete,
        [...agregados, ...lineasRegalo],
        { exentoVentas: encabezado?.exentoVentas ?? 0, exentoConsumo: encabezado?.exentoConsumo ?? 0 },
        agregados[0]?.moneda ?? encabezado?.moneda ?? null
      ),
    [flete, agregados, lineasRegalo, encabezado?.exentoVentas, encabezado?.exentoConsumo, encabezado?.moneda]
  );
  const estadoFlete = useMemo(() => evaluarFlete(flete, agregados), [flete, agregados]);
  const totalPedido = lineas.reduce((suma, l) => suma + l.total, 0);

  const cambiar = (campo) => (v) => setBorrador((prev) => ({ ...prev, [campo]: v }));

  // Si el artículo ya está agregado, se carga lo que tenía para poder corregirlo; si es nuevo, la
  // cantidad en almacén arranca en 1.
  // Uno nuevo con 2 o más beneficios posibles: primero se elige cuál aplicar (y la cantidad arranca en
  // su mínima).
  const seleccionar = (a) => {
    const previa = agregados.find((l) => l.codigo === a.codigo);
    if (previa) {
      setSeleccion(a.codigo);
      setBorrador(previa.borrador);
      return;
    }
    pedirBeneficio(a, null, (op) => {
      setSeleccion(a.codigo);
      setBorrador({ almacen: String(cantidadInicial(op?.cantMin)), ...(op ? { beneficio: op.clave } : {}) });
    });
  };

  // "Cambiar" en la captura: elegir otro beneficio para la línea abierta. Si su cantidad mínima es mayor
  // que lo capturado, la cantidad sube a esa mínima.
  const cambiarBeneficio = () => {
    if (!articulo) return;
    setPideBeneficio({
      articulo,
      opciones: opcionesArticulo,
      actual: linea?.beneficio ?? null,
      onElegir: (op) =>
        setBorrador((prev) => {
          const actual = cantidadDe(articulo, { almacen: '', detalle: '', ...prev });
          return {
            ...prev,
            beneficio: op.clave,
            ...(op.cantMin > actual ? cantidadABorrador(op.cantMin, articulo) : {}),
          };
        }),
    });
  };

  const agregar = () => {
    if (!articulo) {
      Alert.alert('Agregar artículo', 'Selecciona un artículo primero.');
      return;
    }
    if (calculo.cantidad <= 0) {
      Alert.alert('Agregar artículo', 'Escribe la cantidad en almacén o en detalle.');
      return;
    }
    const nueva = armarLinea(articulo, linea, calculo);
    setAgregados((prev) =>
      recalcular(
        prev.some((l) => l.codigo === nueva.codigo)
          ? prev.map((l) => (l.codigo === nueva.codigo ? nueva : l))
          : [...prev, nueva]
      )
    );
    setSeleccion(null);
    setBorrador({});
    if (colaPos) siguienteDeCola();
  };

  // Promociones de la línea capturada que suman por familia y tienen OTROS artículos para combinar:
  // [{ promo, porCada, opciones: [{ articulo, enPedido }] }].
  const combinables = articulo
    ? [...new Map(promosArticulo.map((c) => [c.promo.id, c.promo])).values()]
        .filter((p) => esPromoFamilia(p))
        .map((p) => ({
          promo: p,
          porCada:
            String(p.tipo ?? '').trim().toUpperCase() === 'B'
              ? porCadaBonificacion(p)
              : Math.max(0, ...p.productos.map((x) => Number(x.cantidadMin) || 0)),
          opciones: (articulosPorPromo.get(p.id) ?? [])
            .filter((a) => a && a.codigo !== articulo.codigo)
            .map((a) => ({ articulo: a, enPedido: agregados.find((l) => l.codigo === a.codigo) ?? null })),
        }))
        .filter((x) => x.opciones.length)
    : [];
  // Combinar abierto: uno de combinables, o null.
  const [combinando, setCombinando] = useState(null);

  // Combinar: agrega la línea capturada (si tiene cantidad) y abre los artículos elegidos uno tras otro
  // (cada uno en 1 y con la promoción), antes de lo que quedara en la cola.
  const combinar = (promo, codigos) => {
    setCombinando(null);
    const nuevos = codigos
      .map((c) => articulos.find((a) => a.codigo === c))
      .filter(Boolean)
      .map((a) => ({ articulo: a, cantMin: 1, beneficio: `promo:${promo.id}` }));
    if (!nuevos.length) return;
    if (calculo.cantidad > 0) {
      const nueva = armarLinea(articulo, linea, calculo);
      setAgregados((prev) =>
        recalcular(
          prev.some((l) => l.codigo === nueva.codigo)
            ? prev.map((l) => (l.codigo === nueva.codigo ? nueva : l))
            : [...prev, nueva]
        )
      );
    }
    const [primero, ...resto] = nuevos;
    setCola([...resto, ...cola]);
    setColaTotal(colaPos ? colaTotal + nuevos.length : 1 + nuevos.length);
    setColaPos(colaPos ? colaPos + 1 : 2);
    abrirDeCola(primero);
  };

  // Editar: cuando ya están los artículos, los descuentos y las promociones, se cargan las líneas del
  // documento como si se hubieran agregado a mano (mismo cálculo y mismo tope de descuento). Una sola vez.
  const edicionAplicada = useRef(false);
  useEffect(() => {
    if (!edicion || edicionAplicada.current || cargando || !promosListas || !reglasListas || !condicionesListas) return;
    edicionAplicada.current = true;
    const porClave = new Map(articulos.map((a) => [claveArticulo(a.codigo), a]));
    // Familias de las promociones 'D' / 'B' con todas las líneas del documento (para no recortar el %
    // guardado de una línea que solo llega al mínimo sumando las demás).
    const previas = edicion.lineas
      .map((l) => {
        const a = porClave.get(claveArticulo(l.codigo));
        return a
          ? {
              codigo: a.codigo,
              beneficio: l.beneficio ?? null,
              conRegalo: Boolean(l.conRegalo),
              cantidad: cantidadDe(a, { almacen: l.almacen, detalle: a.factorVenta > 1 ? l.detalle : 0 }),
            }
          : null;
      })
      .filter(Boolean);
    const familiasIniciales = familiasDocumento(previas, promosEnLista(previas));
    // Reparto de las bonificaciones con las líneas guardadas. Una promoción se guardó con su regalo si
    // alguna línea de su familia lleva bonificado (el regalo cuelga de UNA línea, cualquiera).
    const repartoInicial = repartoBonificaciones(previas, promosEnLista(previas), limitesDePromos(previas)).filter(
      (b) => b.veces >= 1
    );
    const promosConRegalo = new Set(
      repartoInicial.filter((b) => b.lineas.some((i) => previas[i].conRegalo)).map((b) => b.promo.id)
    );
    const cargadas = [];
    const faltan = [];
    for (const l of edicion.lineas) {
      const a = porClave.get(claveArticulo(l.codigo));
      if (!a) {
        faltan.push(l.codigo);
        continue;
      }
      const base = {
        almacen: String(l.almacen || ''),
        detalle: a.factorVenta > 1 && l.detalle ? String(l.detalle) : '',
        descuento: l.porcDescuento,
        canastaBasica: l.canastaBasica,
        ...(l.beneficio ? { beneficio: l.beneficio } : {}),
      };
      // Si la promoción le daría regalo con esta cantidad y se guardó sin regalo (en ninguna línea de su
      // familia), el vendedor no la aplicó: se vuelve a abrir "sin promoción".
      // (Solo documentos sin beneficio guardado, de antes de este cambio.)
      const sinPromocion =
        !l.beneficio &&
        repartoInicial.some((b) => b.codigos.includes(a.codigo) && !promosConRegalo.has(b.promo.id));
      const borradorLinea = normalizarDetalle({ ...base, sinPromocion }, a.factorVenta);
      const f = fuentesLinea(
        borradorLinea.beneficio,
        sinPromocion,
        reglasDescuento.get(claveArticulo(a.codigo)),
        candidatasDe(a.codigo),
        condicionesPorArticulo.get(a.codigo) ?? []
      );
      const calc = calcular(a, borradorLinea, datosCliente, f.reglas, hoy, f.promos, f.condiciones, 0, familiasIniciales);
      if (calc.cantidad > 0) cargadas.push(armarLinea(a, borradorLinea, calc));
    }
    // Con las líneas ya cargadas ("sin promoción" incluidas) se recalculan las familias definitivas.
    setAgregados(recalcular(cargadas));
    if (faltan.length) {
      Alert.alert(
        'Artículos no disponibles',
        `${faltan.join(', ')} no ${faltan.length === 1 ? 'está' : 'están'} en la lista de precios de la ruta activa y no se ` +
          `${faltan.length === 1 ? 'cargó' : 'cargaron'}. Si guardas, ${tipo.el} quedará sin ${faltan.length === 1 ? 'ese artículo' : 'esos artículos'}.`
      );
    }
  }, [edicion, cargando, promosListas, reglasListas, condicionesListas, articulos]);

  const cerrarCaptura = () => {
    // En una cola de varios artículos (descuentos o promoción) no se cierra en silencio: así no se olvida ninguno.
    if (colaPos && colaTotal > 1) {
      const faltan = colaTotal - colaPos + 1;
      Alert.alert(
        'Artículos pendientes',
        `Faltan ${faltan} de los ${colaTotal} artículos que seleccionaste (incluido este). Si lo saltas, este ` +
          'artículo no se agrega.',
        [
          { text: 'Seguir con este', style: 'cancel' },
          {
            text: cola.length ? 'Saltar este' : 'Saltar y terminar',
            onPress: () => {
              setSeleccion(null);
              setBorrador({});
              siguienteDeCola();
            },
          },
          ...(cola.length
            ? [
                {
                  text: 'Terminar',
                  style: 'destructive',
                  onPress: () => {
                    setSeleccion(null);
                    setBorrador({});
                    terminarCola();
                  },
                },
              ]
            : []),
        ]
      );
      return;
    }
    setSeleccion(null);
    setBorrador({});
    if (colaPos) siguienteDeCola();
  };

  // Línea ya agregada por código (para marcar las cards que están en el pedido).
  const enPedido = useMemo(() => new Map(agregados.map((l) => [l.codigo, l])), [agregados]);

  const eliminar = (codigo) => {
    // La línea del flete no se borra a mano: se quita sola al llegar al mínimo. Las regaladas no
    // llegan aquí (no tienen botón): salen solas de las compradas.
    if (codigo === flete?.articulo) return;
    const l = agregados.find((x) => x.codigo === codigo);
    if (!l) return;
    Alert.alert('Eliminar artículo', `¿Quitar ${l?.descripcion ?? codigo} ${tipo.del}?`, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Eliminar',
        style: 'destructive',
        // Sin esa línea la familia de sus promociones 'D' / 'B' puede quedar bajo el mínimo: se
        // recalculan las demás.
        onPress: () => setAgregados((prev) => recalcular(prev.filter((x) => x.codigo !== codigo))),
      },
    ]);
  };

  // Vista previa > tocar un artículo: se cierra la vista previa y se abre ese artículo en la captura
  // con lo que tenía (cantidad y descuento) para corregirlo. Después se vuelve con la flecha.
  const corregirDesdeVistaPrevia = (codigo) => {
    const a = articulos.find((x) => x.codigo === codigo);
    setVerResumen(false);
    if (!a) return;
    // Un modal a la vez: la captura se abre cuando ya se cerró la vista previa.
    setTimeout(() => seleccionar(a), 350);
  };

  const siguiente = () => {
    if (!agregados.length) {
      Alert.alert(`Vista previa ${tipo.del}`, 'Agrega al menos un artículo con el botón +.');
      return;
    }
    setVerResumen(true);
  };

  // Inserta el pedido en la base local (alFAC_ENC_PED + alFAC_DET_PED) con la bodega del ERP de la
  // ruta activa. Si se guarda, avisa con el número y vuelve al menú del cliente.
  const guardar = async (entrega, notas) => {
    try {
      const activa = await getRutaActiva();
      // El flete se vuelve a calcular justo antes de guardar, con la configuración leída de nuevo.
      const config = await getFleteRuta(ruta);
      const moneda = agregados[0]?.moneda ?? encabezado?.moneda ?? null;
      // Regla de Softland: un bonificado por línea comprada. Las líneas que ganan varios artículos
      // regalados se parten y cada bonificado va después de su línea (COD_ART_RFR = su NUM_LN).
      // Las líneas marcadas "sin promoción" no se parten ni llevan regalo.
      const { partes, faltantes } = partirBonificaciones(agregados, candidatasLinea, limitesDePromos(agregados));
      const conRegalos = partes.map(
        (p) =>
          p.linea ?? {
            ...lineaRegalo(p.regalo, moneda, articuloPorClave.get(claveArticulo(p.regalo.articulo))),
            lineaRef: p.ref,
          }
      );
      const regalos = conRegalos.filter((l) => l.bonificado);
      const sinArticulo = [...new Set(regalos.filter((l) => !l.encontrado).map((l) => l.codigo))];
      if (sinArticulo.length) {
        throw new Error(
          `El artículo regalado ${sinArticulo.join(', ')} no está en el equipo. Descarga los datos en Datos > Cargar datos.`
        );
      }
      // El bonificado se guarda con su precio de lista: sin precio no se puede guardar.
      const sinPrecio = [...new Set(regalos.filter((l) => !l.conPrecio).map((l) => `${l.descripcion} (${l.codigo})`))];
      if (sinPrecio.length) {
        throw new Error(
          `El artículo bonificado ${sinPrecio.join(', ')} no tiene precio en la lista ${encabezado?.nivelPrecio ?? 'del cliente'}. ` +
            'Deben agregárselo a la lista de precios para poder guardar.'
        );
      }
      // Avisos que no bloquean (se resuelven en facturación): líneas sin unidades para un bonificado
      // por línea y existencia de los bonificados en la bodega. Siempre se avisan antes de guardar.
      const sinExistencia = faltaExistencia(conRegalos, articuloPorClave);
      if ((faltantes.length || sinExistencia.length) && !(await confirmarAvisos(faltantes, sinExistencia))) return;
      const finales = aplicarFlete(config, conRegalos, datosCliente, moneda);
      if (finales.some((l) => l.esFlete) && !config.articuloEnEquipo) {
        throw new Error(
          `El artículo de flete ${config.articulo} no está en el equipo. Descarga los datos en Datos > Cargar datos.`
        );
      }
      const numero = await guardarPedido({
        ruta,
        cliente: cliente.codigo,
        bodega: activa?.bodegaErp ?? null,
        encabezado,
        lineas: finales,
        entrega,
        notas,
        fin: new Date(),
        tipoDoc: tipo.tipoDoc,
        corrige: edicion ? { numero: edicion.numero } : null,
      });
      setVerResumen(false);
      // Recién guardado no está en el servidor: el PDF se arma en el equipo (sirve sin conexión).
      Alert.alert(tipo.guardado, edicion ? `Se actualizó ${tipo.el} ${numero}.` : `Se guardó ${tipo.el} ${numero}.`, [
        { text: 'Aceptar', style: 'cancel' },
        {
          text: 'Imprimir',
          onPress: () =>
            imprimirPedido({ ruta, numero }).catch((e) =>
              Alert.alert('No se pudo generar el PDF', e?.message || 'Intenta de nuevo.')
            ),
        },
      ]);
      await onGuardado?.(numero);
    } catch (e) {
      Alert.alert(`No se pudo guardar ${tipo.el}`, e?.message || 'Error al insertar en la base local.');
    }
  };

  const salir = () => {
    if (!agregados.length) {
      onBack?.();
      return;
    }
    const aviso = edicion
      ? `No se guardarán los cambios: ${tipo.el} ${edicion.numero} queda como estaba. ¿Deseas salir?`
      : 'Se perderán los artículos capturados. ¿Deseas salir?';
    Alert.alert(`Salir ${tipo.del}`, aviso, [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Salir', style: 'destructive', onPress: onBack },
    ]);
  };

  return (
    <View style={[styles.root, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
      {combinando ? (
        <CombinarModal
          promo={combinando.promo}
          porCada={combinando.porCada}
          opciones={combinando.opciones}
          empAlm={articulo?.empAlm}
          onConfirmar={(codigos) => combinar(combinando.promo, codigos)}
          onCancelar={() => setCombinando(null)}
        />
      ) : null}
      {pideBeneficio ? (
        <BeneficioModal
          articulo={pideBeneficio.articulo}
          opciones={pideBeneficio.opciones}
          actual={pideBeneficio.actual}
          empAlm={pideBeneficio.articulo.empAlm}
          onElegir={(op) => {
            const p = pideBeneficio;
            setPideBeneficio(null);
            p.onElegir(op);
          }}
          onCancelar={() => {
            const p = pideBeneficio;
            setPideBeneficio(null);
            p.onCancelar?.();
          }}
        />
      ) : null}
      <StatusBar style="dark" />
      <CenteredHeader
        info={
          edicion
            ? `Editando ${tipo.el} ${edicion.numero}. Toca un artículo para cambiar su cantidad o descuento, agrega otros o quítalos desde la lupa. Al guardar se reemplaza con el mismo número.`
            : `Busca y agrega los artículos ${tipo.del} con su cantidad y descuento. La lupa muestra lo agregado; la flecha abre la vista previa, donde revisas todo antes de guardar.`
        }
        title={edicion ? `Editar ${tipo.nombre} ${edicion.numero}` : `Artículos ${tipo.del}`}
        onBack={salir}
      />

      <FlatList
        ref={listaRef}
        data={cargando ? [] : pagina}
        keyExtractor={(a) => a.codigo}
        renderItem={({ item }) => (
          <ArticuloCard
            articulo={item}
            agregado={enPedido.get(item.codigo)}
            descuento={descuentoCard.get(claveArticulo(item.codigo)) ?? (condicionesPorArticulo.has(item.codigo) || null)}
            promo={promosPorArticulo.has(item.codigo)}
            onPress={seleccionar}
          />
        )}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        initialNumToRender={12}
        windowSize={7}
        ListHeaderComponent={
          <View style={styles.header}>
            <View style={styles.infoRow}>
              <Text style={styles.info} numberOfLines={1}>
                {cliente.codigo} · {cliente.nombre}
                {encabezado?.nivelPrecio ? ` · ${encabezado.nivelPrecio}` : ''}
              </Text>
            </View>

            {error ? <Text style={styles.warning}>{error}</Text> : null}
            {!error && aviso ? <Text style={styles.warning}>{aviso}</Text> : null}

            <SearchBar
              modes={SEARCH_MODES}
              mode={searchMode}
              onModeChange={setSearchMode}
              query={texto}
              onQueryChange={setTexto}
              onSubmit={(q) => {
                setBusqueda({ mode: searchMode, q });
                setPage(1);
              }}
            />

            <View style={styles.filtroRow}>
              <View style={styles.conteoBox}>
                <Text style={styles.conteoTexto}>
                  {cargando ? '' : `${filtrados.length} ${filtrados.length === 1 ? 'artículo' : 'artículos'}`}
                </Text>
              </View>
              <Checkbox
                label="Incluir artículos sin existencia"
                singleLine
                checked={sinExistencia}
                onChange={(v) => {
                  setSinExistencia(v);
                  irAPagina(1);
                }}
              />
            </View>
          </View>
        }
        ListFooterComponent={
          !cargando && filtrados.length > 0 ? (
            <View style={styles.paginacion}>
              <Pagination
                page={page}
                pageSize={pageSize}
                total={filtrados.length}
                onPageChange={irAPagina}
                onPageSizeChange={(n) => {
                  setPageSize(n);
                  irAPagina(1);
                }}
              />
            </View>
          ) : null
        }
        ListEmptyComponent={
          cargando ? (
            <ActivityIndicator color={ACCENT} style={styles.loading} />
          ) : (
            <View style={styles.emptyBox}>
              <Feather name="search" size={28} color={colors.textDisabled} />
              <Text style={styles.empty}>
                {busqueda
                  ? 'No hay artículos para mostrar'
                  : 'Escribe en la búsqueda y presiona buscar para ver los artículos'}
              </Text>
            </View>
          )
        }
      />

      {/* Popup de captura del artículo seleccionado. */}
      <Modal visible={Boolean(articulo)} transparent animationType="slide" onRequestClose={cerrarCaptura}>
        <KeyboardAvoidingView
          style={styles.backdrop}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <Pressable style={StyleSheet.absoluteFill} onPress={cerrarCaptura} />
          <View style={[styles.sheet, { paddingBottom: insets.bottom + spacing.md }]}>
            {articulo ? (
              <>
                <View style={styles.sheetHeader}>
                  <View style={styles.sheetTitulo}>
                    <View style={styles.codeChip}>
                      <Text style={styles.codeText}>{articulo.codigo}</Text>
                    </View>
                    <Text style={styles.sheetNombre} numberOfLines={3}>{articulo.descripcion}</Text>
                  </View>
                  <Pressable onPress={cerrarCaptura} hitSlop={10}>
                    <Feather name="x" size={22} color={colors.textMuted} />
                  </Pressable>
                </View>

                <ScrollView contentContainerStyle={styles.sheetContent} keyboardShouldPersistTaps="handled">
                  {colaPos && colaTotal > 1 ? (
                    <View style={styles.colaAviso}>
                      <Feather name="list" size={14} color={colors.primary} />
                      <Text style={styles.colaAvisoText}>
                        Artículo {colaPos} de {colaTotal} seleccionados: revisa la cantidad y el % y agrégalo; después se
                        abre el siguiente.
                      </Text>
                    </View>
                  ) : null}
                  {/* Existencia e inventario (lo que queda después de este pedido). */}
                  <View style={styles.stockRow}>
                    <View style={styles.stockItem}>
                      <Text style={styles.stockLabel}>EXISTENCIA</Text>
                      <Text style={styles.stockValor}>{unidades(articulo.existencia, articulo)}</Text>
                    </View>
                    <View style={styles.stockItem}>
                      <Text style={styles.stockLabel}>INVENTARIO</Text>
                      <Text style={[styles.stockValor, calculo.inventario < 0 && styles.alerta]}>
                        {unidades(calculo.inventario, articulo)}
                      </Text>
                    </View>
                  </View>

                  <Text style={styles.seccion}>CANTIDAD</Text>
                  <View style={styles.grid}>
                    <Campo
                      label={`Almacén${articulo.empAlm ? ` (${articulo.empAlm})` : ''}`}
                      value={linea.almacen}
                      onChange={cambiar('almacen')}
                      entero
                    />
                    <Campo
                      label={
                        articulo.factorVenta > 1
                          ? `Detalle (${articulo.empDet || 'unid.'} · ${formatCantidad(articulo.factorVenta)} x ${articulo.empAlm || 'alm.'})`
                          : 'Detalle (no se fracciona)'
                      }
                      value={articulo.factorVenta > 1 ? linea.detalle : ''}
                      onChange={cambiar('detalle')}
                      onBlur={() => setBorrador((prev) => normalizarDetalle({ ...linea, ...prev }, articulo.factorVenta))}
                      disabled={articulo.factorVenta <= 1}
                    />
                  </View>

                  <Text style={styles.seccion}>PRECIO Y DESCUENTO</Text>
                  <View style={styles.grid}>
                    {/* Precio por unidad de almacén: el de lista, o el especial del cliente si ganó. */}
                    <Dato
                      label={`${calculo.especial ? 'Precio especial' : 'Precio'}${articulo.empAlm ? ` (${articulo.empAlm})` : ''}`}
                      value={monto(calculo.precio, articulo.moneda)}
                    />
                    <ContadorDescuento
                      valor={calculo.porcDescuento}
                      tope={calculo.tope}
                      montoTexto={monto(calculo.descuento, articulo.moneda)}
                      onChange={cambiar('descuento')}
                    />
                    <Dato label="Bonificación" value={formatCantidad(unidadesRegalo)} />
                    <Dato
                      label={`Adicional (${formatPorcentaje(articulo.impuesto1 + articulo.impuesto2)})`}
                      value={monto(calculo.adicional, articulo.moneda)}
                    />
                  </View>

                  {opcionesArticulo.length >= 2 ? (
                    // Varios beneficios posibles: se aplica solo el elegido; "Cambiar" para otro.
                    <View style={styles.benefElegido}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.benefElegidoLabel}>BENEFICIO QUE SE APLICA</Text>
                        <Text style={styles.benefElegidoTexto}>
                          {beneficioElegido
                            ? `${beneficioElegido.titulo} · ${beneficioElegido.tipoTexto}`
                            : 'Automático (el de menor precio)'}
                        </Text>
                      </View>
                      <Pressable
                        onPress={cambiarBeneficio}
                        hitSlop={6}
                        style={({ pressed }) => [styles.benefCambiar, pressed && styles.pressed]}
                      >
                        <Text style={styles.benefCambiarText}>Cambiar</Text>
                      </Pressable>
                    </View>
                  ) : null}

                  {opcionesArticulo.length >= 2 ? (
                    promosArticulo.length ? (
                      <OpcionesPromocion
                        sinCasilla
                        promos={promosArticulo}
                        aplicar
                        reparto={repartoArticulo}
                        cantidadPara={cantidadPara}
                        topes={topesLinea}
                        onTope={cambiarTope}
                        onVeces={(cantidad) => setBorrador((prev) => ({ ...prev, ...cantidadABorrador(cantidad, articulo) }))}
                        empAlm={articulo.empAlm}
                      />
                    ) : null
                  ) : promosDisponibles.length ? (
                    <OpcionesPromocion
                      promos={promosDisponibles}
                      aplicar={!linea.sinPromocion}
                      onAplicar={(v) => cambiar('sinPromocion')(!v)}
                      reparto={repartoArticulo}
                      cantidadPara={cantidadPara}
                      topes={topesLinea}
                      onTope={cambiarTope}
                      onVeces={(cantidad) => setBorrador((prev) => ({ ...prev, ...cantidadABorrador(cantidad, articulo) }))}
                      empAlm={articulo.empAlm}
                    />
                  ) : null}

                  {/* Mezclar presentaciones: elegir otros artículos de la promoción para completarla. */}
                  {combinables.map((x) => (
                    <Pressable
                      key={x.promo.id}
                      onPress={() => setCombinando(x)}
                      style={({ pressed }) => [styles.combinarAbrir, pressed && styles.pressed]}
                    >
                      <Feather name="layers" size={16} color={ACCENT} />
                      <Text style={styles.combinarAbrirText} numberOfLines={2}>
                        Combinar con otros artículos de «{x.promo.titulo || `Promoción ${x.promo.id}`}» ({x.opciones.length})
                      </Text>
                      <Feather name="chevron-right" size={16} color={ACCENT} />
                    </Pressable>
                  ))}

                  {vigentesArticulo.length || promosArticulo.length || condicionesArticulo.length ? (
                    <AvisoDescuento
                      calculo={calculo}
                      vigentes={vigentesArticulo}
                      promos={promosArticulo}
                      condiciones={condicionesArticulo}
                      bonificaciones={bonificacionesArticulo}
                      detalleRegalos={detalleRegalos}
                      familias={familiasCaptura}
                      empAlm={articulo.empAlm}
                      moneda={articulo.moneda}
                    />
                  ) : null}

                  <Checkbox label="Es canasta básica" checked={linea.canastaBasica} onChange={cambiar('canastaBasica')} />

                  <View style={styles.totales}>
                    <View style={styles.totalFila}>
                      <Text style={styles.totalLabel}>Subtotal</Text>
                      <Text style={styles.totalValor}>{monto(calculo.subtotal, articulo.moneda)}</Text>
                    </View>
                    <View style={styles.totalFila}>
                      <Text style={styles.totalLabelFuerte}>Total de línea</Text>
                      <Text style={styles.totalValorFuerte}>{monto(calculo.total, articulo.moneda)}</Text>
                    </View>
                  </View>
                </ScrollView>

                <Pressable onPress={agregar} style={({ pressed }) => [styles.agregarButton, pressed && styles.pressed]}>
                  <Feather name={enPedido.has(articulo.codigo) ? 'check' : 'plus'} size={20} color={colors.onPrimary} />
                  <Text style={styles.agregarText}>
                    {enPedido.has(articulo.codigo) ? 'Actualizar artículo' : 'Agregar artículo'}
                  </Text>
                </Pressable>
              </>
            ) : null}
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {flete?.usaFlete && estadoFlete.faltante > 0 ? (
        <View style={styles.fleteAviso}>
          <Feather name="truck" size={16} color={colors.warning} />
          <Text style={styles.fleteAvisoText}>
            Faltan {monto(estadoFlete.faltante, monedaPedido ?? encabezado?.moneda ?? 'D')} para evitar el flete de{' '}
            {monto(flete.monto, monedaPedido ?? encabezado?.moneda ?? 'D')} + IVA
          </Text>
        </View>
      ) : null}

      {/* Descuentos y promociones del cliente sin salir del documento: se eligen allá (varias
          promociones juntas incluidas) y vuelven aquí en cola. */}
      <Pressable
        onPress={() => setVerBeneficios(true)}
        disabled={cargando}
        style={({ pressed }) => [styles.beneficiosBoton, (pressed || cargando) && styles.pressed]}
      >
        <Feather name="gift" size={18} color={ACCENT} />
        <Text style={styles.beneficiosBotonText}>Descuentos y promociones</Text>
        <Feather name="chevron-right" size={18} color={ACCENT} />
      </Pressable>
      <Modal visible={verBeneficios} animationType="slide" onRequestClose={() => setVerBeneficios(false)}>
        <DescuentosView
          cliente={cliente}
          ruta={ruta}
          modoPedido
          tipoDocumento={tipo}
          tab="promociones"
          onBack={() => setVerBeneficios(false)}
          onAgregarAlPedido={agregarDesdeBeneficios}
        />
      </Modal>

      <View style={styles.bar}>
        <Pressable
          onPress={() => setVerAgregados(true)}
          style={({ pressed }) => [styles.barButton, styles.barSecondary, pressed && styles.pressed]}
        >
          <Feather name="search" size={20} color={ACCENT} />
          {lineas.length ? (
            <View style={styles.badge}>
              <Text style={styles.badgeText}>{lineas.length}</Text>
            </View>
          ) : null}
        </Pressable>
        <View style={styles.barTotal}>
          <Text style={styles.barTotalLabel}>Total {tipo.del}</Text>
          <Text style={styles.barTotalValue}>{monto(totalPedido, monedaPedido)}</Text>
        </View>
        <Pressable
          onPress={siguiente}
          style={({ pressed }) => [styles.barButton, styles.barPrimary, (pressed || !agregados.length) && styles.pressed]}
        >
          <Feather name="arrow-right" size={22} color={colors.onPrimary} />
        </Pressable>
      </View>

      <ArticulosAgregadosModal
        visible={verAgregados}
        lineas={lineas}
        total={totalPedido}
        tipo={tipo}
        formatMonto={monto}
        onEliminar={eliminar}
        onClose={() => setVerAgregados(false)}
      />
      <PedidoResumenModal
        visible={verResumen}
        cliente={cliente}
        encabezado={encabezado}
        tipo={tipo}
        lineas={lineas}
        formatMonto={monto}
        entregaInicial={edicion?.entrega ?? null}
        notasIniciales={edicion?.notas ?? ''}
        onEditarLinea={corregirDesdeVistaPrevia}
        onGuardar={guardar}
        onClose={() => setVerResumen(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  benefFondo: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', padding: spacing.lg },
  benefHoja: { backgroundColor: colors.background, borderRadius: radius.md, padding: spacing.md, maxHeight: '85%', gap: spacing.sm },
  benefTitulo: { fontSize: 16, fontWeight: '700', color: colors.text },
  benefSub: { fontSize: 13, color: colors.textMuted },
  benefLista: { flexGrow: 0 },
  benefOpcion: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    padding: spacing.sm,
  },
  benefOpcionActiva: { borderColor: ACCENT, backgroundColor: colors.primarySoft },
  benefOpcionTitulo: { fontSize: 14, fontWeight: '700', color: colors.text },
  benefOpcionTipo: { fontSize: 13, fontWeight: '600', color: ACCENT },
  benefOpcionMeta: { fontSize: 12, color: colors.textMuted },
  combinarAbrir: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.sm + 2,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: ACCENT,
    backgroundColor: colors.primarySoft,
  },
  combinarAbrirText: { flex: 1, fontSize: 13, fontWeight: '600', color: ACCENT },
  combinarEnPedido: { fontSize: 13, color: colors.textMuted, paddingVertical: spacing.xs },
  combinarBoton: {
    height: 44,
    borderRadius: radius.md,
    backgroundColor: ACCENT,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
  },
  combinarBotonText: { fontSize: 14, fontWeight: '700', color: colors.onPrimary },
  benefCancelar: { alignSelf: 'center', paddingVertical: spacing.sm, paddingHorizontal: spacing.lg },
  benefCancelarText: { fontSize: 14, fontWeight: '600', color: colors.textMuted },
  benefElegido: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.primarySoft,
    borderRadius: radius.sm,
    padding: spacing.sm,
  },
  benefElegidoLabel: { fontSize: 10, fontWeight: '700', letterSpacing: 0.4, color: colors.textMuted },
  benefElegidoTexto: { fontSize: 13, fontWeight: '600', color: colors.text },
  benefCambiar: { paddingVertical: 6, paddingHorizontal: spacing.sm, borderRadius: radius.sm, backgroundColor: ACCENT },
  benefCambiarText: { fontSize: 13, fontWeight: '700', color: colors.onPrimary },
  colaAviso: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.primarySoft,
    borderRadius: radius.sm,
    padding: spacing.sm,
  },
  colaAvisoText: { flex: 1, fontSize: 12, fontWeight: '600', color: colors.text },
  root: { flex: 1, backgroundColor: colors.surface },
  content: { padding: spacing.md, gap: spacing.md },
  infoRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  info: { flex: 1, fontSize: 12, color: colors.textMuted },
  warning: {
    fontSize: 13,
    color: colors.error,
    backgroundColor: colors.errorSoft,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  loading: { marginTop: spacing.lg },
  header: { gap: spacing.md },
  filtroRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  paginacion: { marginTop: spacing.md },
  // Conteo de artículos bajo el filtro: texto centrado dentro del recuadro.
  conteoBox: {
    height: 42,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: radius.sm + 2,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.sm,
    flexShrink: 0,
  },
  conteoTexto: { fontSize: 12, fontWeight: '600', color: colors.textMuted, textAlign: 'center' },
  emptyBox: { alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.xl },
  // Descuento del cliente (DESCUENTO_CLIART): chip en la card y aviso en la captura.
  descChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: colors.success,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
  },
  descChipText: { fontSize: 11, fontWeight: '800', color: colors.onPrimary },
  promoChip: { backgroundColor: colors.primary },
  promoOpciones: {
    gap: spacing.sm,
    padding: spacing.sm + 2,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
  },
  promoNota: { fontSize: 12, color: colors.textMuted },
  vecesFila: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  vecesTexto: { flex: 1, fontSize: 13, color: colors.text },
  vecesBoton: {
    width: 34,
    height: 34,
    borderRadius: radius.sm + 2,
    borderWidth: 1,
    borderColor: ACCENT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  descAviso: {
    flexDirection: 'row',
    gap: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    padding: spacing.sm + 2,
  },
  descAvisoOk: { borderColor: colors.success },
  descAvisoPend: { borderColor: colors.warning },
  descAvisoTexts: { flex: 1, gap: 4 },
  descAvisoText: { fontSize: 12, color: colors.text },
  // Contador del descuento: [ − ] 5% [ + ].
  contador: {
    height: 42,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: radius.sm + 2,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 4,
  },
  contadorBoton: {
    width: 34,
    height: 34,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
  },
  contadorBotonOff: { backgroundColor: colors.surface },
  contadorValor: { fontSize: 16, fontWeight: '700', color: colors.text },
  contadorValorOff: { color: colors.textDisabled },
  contadorNota: { fontSize: 11, color: colors.textMuted },
  contadorValorSobreTope: { color: '#B85F00' },
  contadorSobreTope: {
    fontSize: 11,
    fontWeight: '700',
    color: '#B85F00',
    backgroundColor: '#FEEBD3',
    borderRadius: radius.sm,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  // Card del artículo.
  artCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm + 4,
    backgroundColor: colors.background,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.sm + 4,
    marginTop: spacing.sm + 2,
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
    elevation: 1,
  },
  artCardAgregado: { borderColor: colors.success, borderLeftWidth: 4 },
  artBody: { flex: 1, gap: 4 },
  artTop: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  codeChip: {
    alignSelf: 'flex-start',
    backgroundColor: colors.surface,
    borderRadius: radius.sm - 2,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
  },
  codeText: { fontSize: 12, fontWeight: '700', color: colors.text, fontVariant: ['tabular-nums'] },
  enPedido: {
    flexShrink: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#E3F2F1',
    borderRadius: radius.pill,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
  },
  enPedidoText: { fontSize: 11, fontWeight: '700', color: colors.success },
  artNombre: { fontSize: 14, fontWeight: '700', color: colors.text },
  artMeta: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  artMetaText: { flexShrink: 1, fontSize: 12, color: colors.textMuted },
  artPrecioBox: { alignItems: 'flex-end' },
  artPrecio: { fontSize: 16, fontWeight: '800', color: colors.text, fontVariant: ['tabular-nums'] },
  artUnidad: { fontSize: 11, color: colors.textMuted, marginTop: 1 },
  // Popup de captura.
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
  sheet: {
    maxHeight: '92%',
    backgroundColor: colors.background,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    paddingTop: spacing.md + 4,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    paddingHorizontal: spacing.md + 4,
    paddingBottom: spacing.sm,
  },
  sheetTitulo: { flex: 1, gap: 6 },
  sheetNombre: { fontSize: 17, fontWeight: '700', color: colors.text },
  sheetContent: { paddingHorizontal: spacing.md + 4, paddingBottom: spacing.md, gap: spacing.sm + 4 },
  stockRow: { flexDirection: 'row', gap: spacing.sm },
  stockItem: {
    flex: 1,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: spacing.sm + 2,
  },
  stockLabel: { fontSize: 10, fontWeight: '700', letterSpacing: 0.5, color: colors.textMuted },
  stockValor: { fontSize: 14, fontWeight: '700', color: colors.text, marginTop: 2 },
  seccion: { fontSize: 11, fontWeight: '700', letterSpacing: 0.5, color: colors.textMuted, marginTop: spacing.xs },
  totales: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  totalFila: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: spacing.xs + 2,
  },
  totalLabel: { fontSize: 14, color: colors.textMuted },
  totalValor: { fontSize: 14, color: colors.text, fontVariant: ['tabular-nums'] },
  totalLabelFuerte: { fontSize: 15, fontWeight: '700', color: colors.text },
  totalValorFuerte: { fontSize: 20, fontWeight: '800', color: ACCENT, fontVariant: ['tabular-nums'] },
  agregarButton: {
    height: 50,
    marginHorizontal: spacing.md + 4,
    marginTop: spacing.sm,
    borderRadius: radius.md,
    backgroundColor: ACCENT,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  agregarText: { fontSize: 16, fontWeight: '700', color: colors.onPrimary },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: spacing.sm + 4 },
  field: { width: '48%', gap: 4 },
  label: { fontSize: 12, color: colors.textMuted },
  input: {
    height: 42,
    paddingHorizontal: spacing.sm + 4,
    borderRadius: radius.sm + 2,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    fontSize: 15,
    color: colors.text,
    textAlign: 'right',
  },
  inputDisabled: { backgroundColor: colors.surface, color: colors.textMuted },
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
  alerta: { color: colors.error },
  empty: { fontSize: 13, color: colors.textMuted, textAlign: 'center', paddingHorizontal: spacing.md },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    backgroundColor: colors.background,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  barButton: {
    width: 48,
    height: 48,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  barSecondary: { backgroundColor: colors.primarySoft },
  beneficiosBoton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginHorizontal: spacing.md,
    marginTop: spacing.sm,
    paddingVertical: spacing.sm + 2,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: ACCENT,
    backgroundColor: colors.primarySoft,
  },
  beneficiosBotonText: { flex: 1, fontSize: 15, fontWeight: '700', color: ACCENT },
  barPrimary: { backgroundColor: ACCENT },
  badge: {
    position: 'absolute',
    top: -4,
    right: -4,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 4,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { fontSize: 11, fontWeight: '700', color: colors.onPrimary },
  barTotal: { flex: 1, alignItems: 'center' },
  barTotalLabel: { fontSize: 12, color: colors.textMuted },
  barTotalValue: { fontSize: 18, fontWeight: '700', color: colors.text, fontVariant: ['tabular-nums'] },
  pressed: { opacity: 0.8 },
  fleteAviso: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    backgroundColor: colors.background,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  fleteAvisoText: { flex: 1, fontSize: 12, fontWeight: '600', color: colors.text },
});
