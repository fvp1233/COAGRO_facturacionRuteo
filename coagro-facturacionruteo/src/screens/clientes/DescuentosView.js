import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';

import CenteredHeader from '../../components/ui/CenteredHeader';
import Pagination from '../../components/ui/Pagination';
import Checkbox from '../../components/ui/Checkbox';
import SearchBar from '../../components/ui/SearchBar';
import ValorOculto from '../../components/ui/ValorOculto';
import PromocionesLista from '../../components/promociones/PromocionesLista';
import {
  ClienteHistorialCard,
  Dato,
  DetalleSheet,
  Etiqueta,
  TabsHistorial,
  historialStyles,
} from '../../components/historial/HistorialComun';
import { getDescuentosCliente, TIPO_PORCENTAJE, VIGENCIA } from '../../repositories/descuentos';
import {
  beneficioDePromos,
  esPromoDescuento,
  getPromocionesCliente,
  porCadaBonificacion,
  promosDeBeneficio,
  TIPO_BONIFICACION,
} from '../../repositories/promociones';
import { condicionIncluye, getCondicionesClienteConsulta } from '../../repositories/condicionesCliente';
import { getArticulosPedido } from '../../repositories/articulos';
import { getDatosPedido } from '../../repositories/pedidos';
import { getRutaActiva } from '../../repositories/rutaActiva';
import { getTipoCliCliente } from '../../repositories/clienteCambios';
import { formatCantidad, formatFechaDoc, formatMonto, formatPorcentaje } from '../../utils/formato';
import { normalizar } from '../../utils/text';
import { colors, radius, spacing } from '../../theme';

const h = historialStyles;

const TABS = [
  { key: 'descuentos', label: 'Descuentos' },
  { key: 'promociones', label: 'Promociones' },
];

const SEARCH_MODES = [
  { key: 'descripcion', label: 'Artículo', icon: 'package' },
  { key: 'articulo', label: 'Código', icon: 'hash' },
];

// Registros por página (el usuario puede elegir otro tamaño en la barra de paginación).
const PAGE_SIZE = 10;

// Etiqueta y color (línea izquierda) de cada vigencia.
const VIGENCIAS = {
  [VIGENCIA.vigente]: { texto: 'Vigente', tono: 'verde', color: colors.success },
  [VIGENCIA.proximo]: { texto: 'Próximo', tono: 'ambar', color: colors.warning },
  [VIGENCIA.vencido]: { texto: 'Vencido', tono: 'rojo', color: colors.textDisabled },
};

const clave = (d) => `${d.compania}|${d.articulo}|${d.cantMin}|${d.cantMax}|${d.fechaInicio}|${d.fechaFin}`;

// Valor del descuento según TIPO: 'P' = porcentaje; otro = monto.
const valorDescuento = (d) => (d.tipo === TIPO_PORCENTAJE ? formatPorcentaje(d.monto) : formatMonto(d.monto));

// De dónde sale cada descuento de la lista.
const ORIGENES = {
  cliente: { texto: 'Descuento del cliente', icon: 'user' },
  promocion: { texto: 'Promoción', icon: 'gift' },
  condicion: { texto: 'Condición del cliente', icon: 'award' },
};
// A quién va dirigida la promoción (FR_PROMOCION.DESTINO).
const PARA = { T: 'todos los clientes', K: 'su tipo de cliente', R: 'su ruta', C: 'este cliente' };
const SIN_FIN = '9999-12-31';
const orden = { [VIGENCIA.vigente]: 0, [VIGENCIA.proximo]: 1, [VIGENCIA.vencido]: 2 };

// Artículo(s) que cubre un alcance: 'A' el artículo, 'L' su línea, 'T' los que contienen el texto.
const textoAlcance = (alcance, valor, descripcion) =>
  alcance === 'A' ? descripcion || valor : alcance === 'L' ? `Línea ${valor}` : `Artículos que contienen «${valor}»`;
const textoDesde = (min) => (Number(min) > 0 ? `Desde ${formatCantidad(min)} unidades` : 'Cualquier cantidad');
const textoVigencia = (ini, fin) =>
  !fin || fin >= SIN_FIN ? `Desde ${formatFechaDoc(ini)} (sin vencimiento)` : `${formatFechaDoc(ini)} al ${formatFechaDoc(fin)}`;

// Lista de la pestaña Descuentos: todo lo que baja el precio de un artículo para este cliente.
//  - DESCUENTO_CLIART del cliente.
//  - Promociones D y P dirigidas al cliente por cualquier destino (todos, ruta, cliente o tipo de
//    cliente): UNA tarjeta por promoción (grupo) con todos sus artículos en `productos`.
//  - Condiciones del cliente (FR_CONDICION_CLIENTE): descuento máximo y/o precio especial.
// Cada renglón: { key, origen, alcance/alcanceValor ('A' código, 'L' línea, 'T' texto),
// articulo (código si es un artículo puntual; null si es línea/texto),
// descripcion, codigo (para mostrar), detalle, cantidad, cantMin, vigencia, vigenciaTexto, valor }.
// Las promociones traen además grupo: true, destino, productos [{ id, alcance, valor, texto, codigo,
// valorTexto, cantidad, cantMin }] y buscar (texto con sus artículos para el buscador).
// tipoCliTexto: nombre del tipo de cliente del cliente ("02 - AGROSERVICIO"), para las de destino 'K'.
function armarLista(descuentos, promociones, condiciones, tipoCliTexto) {
  const items = [];
  for (const d of descuentos) {
    items.push({
      key: `cli|${clave(d)}`,
      origen: 'cliente',
      // Beneficio que la captura aplica a la línea (fuentesLinea en PedidoArticulosView).
      beneficio: 'cliente',
      alcance: 'A',
      alcanceValor: d.articulo,
      articulo: d.articulo,
      descripcion: d.descripcion || d.articulo,
      codigo: d.descripcion ? d.articulo : null,
      detalle: null,
      cantidad: `De ${formatCantidad(d.cantMin)} a ${formatCantidad(d.cantMax)} unidades`,
      cantMin: d.cantMin,
      vigencia: d.vigencia,
      vigenciaTexto: textoVigencia(d.fechaInicio, d.fechaFin),
      valor: `Hasta ${valorDescuento(d)}`,
    });
  }
  for (const p of promociones) {
    // Solo las de descuento ('D' / 'P'); las bonificaciones ('B') están en la pestaña Promociones.
    if (!esPromoDescuento(p)) continue;
    const productos = [];
    for (const pr of p.productos) {
      const valores = [];
      if (Number(pr.descuento) > 0) valores.push(`Hasta ${formatPorcentaje(pr.descuento)}`);
      if (pr.precioEspecial != null && pr.precioEspecial !== '') valores.push(`Precio especial ${formatMonto(pr.precioEspecial)}`);
      if (!valores.length) continue;
      productos.push({
        id: pr.id,
        alcance: pr.alcance,
        valor: pr.valor,
        texto: textoAlcance(pr.alcance, pr.valor, pr.descripcion),
        codigo: pr.alcance === 'A' ? pr.valor : null,
        valorTexto: valores.join(' · '),
        cantidad: textoDesde(pr.cantidadMin),
        cantMin: Number(pr.cantidadMin) || 0,
      });
    }
    if (!productos.length) continue;
    // Valor de la tarjeta: el mismo de todos sus artículos, o "Hasta" el mayor % si varía.
    const valoresDistintos = [...new Set(productos.map((x) => x.valorTexto))];
    const maxDesc = Math.max(0, ...p.productos.map((pr) => Number(pr.descuento) || 0));
    const valor =
      valoresDistintos.length === 1
        ? valoresDistintos[0]
        : [maxDesc > 0 ? `Hasta ${formatPorcentaje(maxDesc)}` : null, productos.some((x) => /Precio especial/.test(x.valorTexto)) ? 'Precios especiales' : null]
            .filter(Boolean)
            .join(' · ');
    const minimos = [...new Set(productos.map((x) => x.cantMin))];
    const destino = p.destino;
    items.push({
      key: `promo|${p.id}`,
      origen: 'promocion',
      beneficio: `promo:${p.id}`,
      grupo: true,
      destino,
      productos,
      alcance: null,
      alcanceValor: null,
      articulo: null,
      descripcion: `«${p.titulo || `Promoción ${p.id}`}»`,
      codigo: null,
      detalle:
        destino === 'K'
          ? `para su tipo de cliente${tipoCliTexto ? ` (${tipoCliTexto})` : ''}`
          : `para ${PARA[destino] ?? 'este cliente'}`,
      cantidad: minimos.length === 1 ? textoDesde(minimos[0]) : 'Cantidad mínima según el artículo',
      cantMin: Math.min(...minimos),
      vigencia: p.vigencia,
      vigenciaTexto: textoVigencia(p.fechaInicio, p.fechaFin),
      valor,
      buscar: productos.map((x) => `${x.texto} ${x.codigo ?? ''}`).join(' '),
      codigos: productos.map((x) => x.codigo ?? '').join(' '),
    });
  }
  for (const c of condiciones) {
    const valores = [];
    if (c.precioEspecial != null) valores.push(`Precio especial ${formatMonto(c.precioEspecial)}`);
    if (c.descuentoMax != null && c.descuentoMax > 0) valores.push(`Hasta ${formatPorcentaje(c.descuentoMax)}`);
    if (!valores.length) continue;
    const porArticulo = c.alcance === 'A';
    items.push({
      key: `cond|${c.id}`,
      origen: 'condicion',
      beneficio: 'condicion',
      alcance: c.alcance,
      alcanceValor: c.valor,
      articulo: porArticulo ? c.valor : null,
      descripcion: textoAlcance(c.alcance, c.valor, c.descripcion),
      codigo: porArticulo && c.descripcion ? c.valor : null,
      detalle: 'Solo para este cliente',
      cantidad: textoDesde(c.cantidadMin),
      cantMin: c.cantidadMin ?? 0,
      vigencia: c.vigencia,
      vigenciaTexto: textoVigencia(c.fechaInicio, c.fechaFin),
      valor: valores.join(' · '),
    });
  }
  // Primero los vigentes, luego los próximos y al final los vencidos; dentro, por artículo.
  return items.sort(
    (a, b) => orden[a.vigencia] - orden[b.vigencia] || String(a.descripcion).localeCompare(String(b.descripcion))
  );
}

// "02 - AGROSERVICIO" a partir del detalle "para su tipo de cliente (02 - AGROSERVICIO)" (null si no viene).
const tipoCliNombre = (detalle) => /\(([^)]+)\)\s*$/.exec(detalle ?? '')?.[1] ?? null;

// Card de un descuento: artículo (o línea/texto), de dónde sale, cantidad, vigencia y el valor oculto
// ("Ver descuento"). Al tocarla se abre el popup para hacer un pedido o una cotización con ese artículo.
// onMarcar (solo vigentes): casilla para juntarlo con otros y aplicarlos en cola; marcado = está en
// la selección; nArticulos = artículos elegidos (descuentos por línea/texto).
function DescuentoCard({ item: d, onPress, onMarcar, marcado = false, nArticulos = 0 }) {
  const v = VIGENCIAS[d.vigencia];
  const o = ORIGENES[d.origen];
  const vencido = d.vigencia === VIGENCIA.vencido;
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [h.card, { borderLeftColor: v.color }, marcado && styles.cardMarcada, pressed && h.pressed]}
    >
      {onMarcar ? (
        <Pressable onPress={onMarcar} hitSlop={10} style={styles.marca}>
          <View style={[styles.caja, marcado && styles.cajaMarcada]}>
            {marcado ? <Feather name="check" size={14} color={colors.onPrimary} /> : null}
          </View>
        </Pressable>
      ) : null}
      <View style={[h.cardTexts, vencido && styles.atenuada]}>
        {d.grupo && d.destino === 'K' ? (
          <View style={styles.chipTipo}>
            <Feather name="tag" size={11} color={colors.primary} />
            <Text style={styles.chipTipoText} numberOfLines={1}>
              TIPO DE CLIENTE{tipoCliNombre(d.detalle) ? ` · ${tipoCliNombre(d.detalle)}` : ''}
            </Text>
          </View>
        ) : null}
        <Text style={h.cardNumero} numberOfLines={2}>{d.descripcion}</Text>
        {d.grupo ? (
          <View style={h.cardMeta}>
            <Feather name="package" size={12} color={colors.textMuted} />
            <Text style={h.cardMetaText}>
              {d.productos.length} {d.productos.length === 1 ? 'artículo' : 'artículos'} en esta promoción
            </Text>
          </View>
        ) : null}
        {marcado && !d.articulo ? (
          <Text style={styles.elegidos}>
            {nArticulos} {nArticulos === 1 ? 'artículo elegido' : 'artículos elegidos'}
          </Text>
        ) : null}
        {d.codigo ? (
          <View style={h.cardMeta}>
            <Feather name="hash" size={12} color={colors.textMuted} />
            <Text style={h.cardMetaText}>{d.codigo}</Text>
          </View>
        ) : null}
        <View style={h.cardMeta}>
          <Feather name={o.icon} size={12} color={colors.textMuted} />
          <Text style={h.cardMetaText} numberOfLines={2}>
            {o.texto}
            {d.detalle ? ` ${d.detalle}` : ''}
          </Text>
        </View>
        <View style={h.cardMeta}>
          <Feather name="layers" size={12} color={colors.textMuted} />
          <Text style={h.cardMetaText}>{d.cantidad}</Text>
        </View>
        <View style={h.cardMeta}>
          <Feather name="calendar" size={12} color={colors.textMuted} />
          <Text style={h.cardMetaText}>{d.vigenciaTexto}</Text>
        </View>
      </View>
      <View style={h.cardDerecha}>
        <Etiqueta texto={v.texto} tono={v.tono} />
        {/* El tope no va en primer plano: se consulta tocando "Ver descuento". */}
        <ValorOculto valor={d.valor} style={vencido && styles.atenuada} />
      </View>
      <Feather name="chevron-right" size={18} color={colors.textDisabled} />
    </Pressable>
  );
}

// Validar > Descuentos y promociones del cliente. Dos pestañas:
// - Descuentos: todo lo que baja el precio para el cliente (armarLista): DESCUENTO_CLIART, promociones
//   de descuento D/P dirigidas a él por cualquier destino (incluido su tipo de cliente) y sus condiciones.
// - Promociones: FR_PROMOCION activas para el cliente o su ruta (PromocionesLista).
// Atajo: al tocar un descuento, un popup ofrece Hacer pedido / Hacer cotización;
// onHacerDocumento('pedido' | 'cotizacion', descuento) abre la captura con ese artículo.
// tab / onTabChange: pestaña abierta (la guarda el contenedor para volver a ella desde el pedido).
// modoPedido: abierta DESDE un pedido o cotización (botón "Descuentos y promociones" de la captura).
// Se marcan descuentos y promociones de las dos pestañas (también varias promociones del mismo artículo,
// p. ej. "2 Credelio = 1 Drontal" y "2 Credelio = 1 Asuntol") y onAgregarAlPedido(cola) los devuelve al
// documento abierto. tipoDocumento: TIPOS_PEDIDO del documento (para los textos).
export default function DescuentosView({
  cliente,
  ruta,
  onBack,
  onHacerDocumento,
  tab: tabInicial = 'descuentos',
  onTabChange,
  modoPedido = false,
  onAgregarAlPedido,
  tipoDocumento,
}) {
  const insets = useSafeAreaInsets();
  const [tab, setTabLocal] = useState(tabInicial);
  const setTab = (t) => {
    setTabLocal(t);
    onTabChange?.(t);
  };
  const [descuentos, setDescuentos] = useState([]);
  const [promociones, setPromociones] = useState([]);
  const [condiciones, setCondiciones] = useState([]);
  // Tipo de cliente del cliente ("02 - AGROSERVICIO"), para identificar las promociones de su tipo.
  const [tipoCliTexto, setTipoCliTexto] = useState(null);
  // ISO de la última carga de descuentos; null = nunca se descargaron.
  const [descargado, setDescargado] = useState(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');
  const [searchMode, setSearchMode] = useState(SEARCH_MODES[0].key);
  const [texto, setTexto] = useState('');
  const [ocultarVencidos, setOcultarVencidos] = useState(true);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(PAGE_SIZE);
  const scrollRef = useRef(null);
  // Descuento tocado (abre el popup); null = cerrado.
  const [elegido, setElegido] = useState(null);
  // Descuentos marcados para aplicarlos en cola en un pedido o cotización:
  // Map key -> { item, articulos: [{ codigo, descripcion, cantMin }] } (bloque o línea/texto: los elegidos).
  const [marcados, setMarcados] = useState(() => new Map());
  // Promociones marcadas en la pestaña Promociones (PromocionesLista):
  // Map promoId -> { item: promo, articulos: [{ codigo, descripcion }] }.
  const [marcadosPromo, setMarcadosPromo] = useState(() => new Map());
  // Artículos que el cliente puede comprar (los mismos de la captura: ruta activa + su lista de
  // precios), para elegir en los descuentos por línea o texto. null = aún no se leen.
  const [vendibles, setVendibles] = useState(null);
  // Selector de artículos de un bloque de promoción o un descuento por línea/texto:
  // { item, opciones, noDisponibles, elegidos: Set } o null.
  const [selector, setSelector] = useState(null);

  useEffect(() => {
    let cancelado = false;
    // Las tres fuentes por separado: si una falla, las demás se muestran igual y se avisa cuál faltó.
    Promise.allSettled([
      getDescuentosCliente(cliente.codigo),
      getPromocionesCliente(cliente.codigo, ruta),
      getCondicionesClienteConsulta(cliente.codigo),
      getTipoCliCliente(cliente.codigo),
    ])
      .then(([d, p, c, t]) => {
        if (cancelado) return;
        // El nombre del tipo es solo para mostrar: si no se puede leer, no se avisa.
        if (t.status === 'fulfilled' && t.value.tipoCli) {
          const tipo = t.value.tipos.find((x) => String(x.codigo).trim() === t.value.tipoCli);
          setTipoCliTexto(tipo ? `${t.value.tipoCli} - ${tipo.descripcion}` : t.value.tipoCli);
        }
        const fallas = [];
        if (d.status === 'fulfilled') {
          setDescuentos(d.value.descuentos);
          setDescargado(d.value.descargado);
        } else fallas.push(`descuentos del cliente (${d.reason?.message || 'error'})`);
        if (p.status === 'fulfilled') setPromociones(p.value.promociones);
        else fallas.push(`promociones (${p.reason?.message || 'error'})`);
        if (c.status === 'fulfilled') setCondiciones(c.value);
        else fallas.push(`condiciones del cliente (${c.reason?.message || 'error'})`);
        if (fallas.length) {
          setError(`No se pudieron leer: ${fallas.join('; ')}. Haz Datos > Cargar datos; si sigue, reporta este mensaje a soporte.`);
        }
      })
      .finally(() => {
        if (!cancelado) setCargando(false);
      });
    return () => {
      cancelado = true;
    };
  }, [cliente.codigo, ruta]);

  const lista = useMemo(
    () => armarLista(descuentos, promociones, condiciones, tipoCliTexto),
    [descuentos, promociones, condiciones, tipoCliTexto]
  );

  const filtrados = useMemo(() => {
    const q = normalizar(texto);
    // Artículo: descripción (o línea/texto), código y el título de la promoción. Código: solo el código.
    const campo = (d) =>
      searchMode === 'articulo'
        ? `${d.articulo ?? ''} ${d.codigos ?? ''}`
        : `${d.descripcion} ${d.codigo ?? ''} ${d.detalle ?? ''} ${d.buscar ?? ''}`;
    return lista.filter(
      (d) => (!ocultarVencidos || d.vigencia !== VIGENCIA.vencido) && (!q || normalizar(campo(d)).includes(q))
    );
  }, [lista, searchMode, texto, ocultarVencidos]);

  // Al cambiar la búsqueda se vuelve a la primera página.
  useEffect(() => {
    setPage(1);
  }, [texto, searchMode, ocultarVencidos]);

  const pagina = useMemo(() => filtrados.slice((page - 1) * pageSize, page * pageSize), [filtrados, page, pageSize]);

  const irAPagina = (n) => {
    setPage(n);
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  };

  const vencidos = lista.filter((d) => d.vigencia === VIGENCIA.vencido).length;

  const leerVendibles = async () => {
    if (vendibles) return vendibles;
    const datos = await getDatosPedido(cliente.codigo, ruta);
    if (!datos.cliente) {
      throw new Error('El cliente no tiene datos comerciales en el equipo (CLIENTE_CIA). Haz Datos > Cargar datos.');
    }
    const activa = await getRutaActiva();
    const r = await getArticulosPedido(activa, datos.cliente.nivelPrecio, datos.cliente.moneda);
    if (!r.articulos.length) throw new Error(r.aviso || 'No hay artículos con precio para este cliente en la ruta activa.');
    setVendibles(r.articulos);
    return r.articulos;
  };

  // Artículos que se pueden elegir de un descuento: los vendibles que cubre (un bloque de promoción:
  // los de sus productos; uno por línea/texto: los de su alcance), cada uno con su cantidad mínima.
  // noDisponibles: artículos puntuales del bloque que el cliente no puede comprar (sin precio o fuera
  // de la ruta activa).
  const opcionesDe = (d, todos) => {
    if (!d.grupo) {
      const opciones = todos
        .filter((a) => condicionIncluye({ alcance: d.alcance, valor: d.alcanceValor }, a))
        .map((a) => ({ ...a, cantMin: Number(d.cantMin) || 0 }));
      return { opciones, noDisponibles: 0 };
    }
    const opciones = [];
    for (const a of todos) {
      const suyos = d.productos.filter((x) => condicionIncluye({ alcance: x.alcance, valor: x.valor }, a));
      if (suyos.length) opciones.push({ ...a, cantMin: Math.max(...suyos.map((x) => x.cantMin)) });
    }
    const vendibles = new Set(opciones.map((a) => String(a.codigo).trim().toUpperCase()));
    const noDisponibles = d.productos.filter(
      (x) => x.codigo && !vendibles.has(String(x.codigo).trim().toUpperCase())
    ).length;
    return { opciones, noDisponibles };
  };

  // Abre la lista de artículos de un descuento (bloque de promoción o línea/texto) para elegir cuáles
  // aplicar; si ya estaba marcado, con sus elegidos.
  const elegirArticulos = async (d) => {
    try {
      const todos = await leerVendibles();
      const { opciones, noDisponibles } = opcionesDe(d, todos);
      if (!opciones.length) {
        Alert.alert(
          'Sin artículos',
          `Ningún artículo de ${d.descripcion} tiene precio para este cliente en la ruta activa.`
        );
        return;
      }
      const previos = marcados.get(d.key)?.articulos.map((a) => a.codigo) ?? [];
      setSelector({ item: d, opciones, noDisponibles, elegidos: new Set(previos) });
    } catch (e) {
      Alert.alert(
        'No se pudieron leer los artículos',
        `${e?.message || String(e)}\n\nSi el problema sigue, reporta este mensaje a soporte.`
      );
    }
  };

  // Marca o desmarca un descuento. Uno de un artículo puntual entra directo; un bloque de promoción o
  // uno por línea/texto abre la lista de sus artículos para elegir cuáles.
  const marcar = (d) => {
    if (marcados.has(d.key)) {
      const m = new Map(marcados);
      m.delete(d.key);
      setMarcados(m);
      return;
    }
    if (d.articulo) {
      setMarcados(
        new Map(marcados).set(d.key, {
          item: d,
          articulos: [{ codigo: d.articulo, descripcion: d.descripcion, cantMin: Number(d.cantMin) || 0, beneficio: d.beneficio }],
        })
      );
      return;
    }
    elegirArticulos(d);
  };

  const confirmarSelector = () => {
    const { item, opciones, elegidos } = selector;
    setSelector(null);
    const m = new Map(marcados);
    if (!elegidos.size) {
      m.delete(item.key);
      setMarcados(m);
      return;
    }
    const articulos = opciones
      .filter((a) => elegidos.has(a.codigo))
      .map((a) => ({ codigo: a.codigo, descripcion: a.descripcion, cantMin: a.cantMin, beneficio: item.beneficio }));
    setMarcados(m.set(item.key, { item, articulos }));
  };

  // Cola para la captura: los artículos de los descuentos marcados, en el orden de la lista. Si un
  // artículo sale en dos descuentos va una sola vez, con la mayor cantidad mínima.
  const colaMarcados = () => {
    const porCodigo = new Map();
    for (const d of lista) {
      const m = marcados.get(d.key);
      if (!m) continue;
      for (const a of m.articulos) {
        const previo = porCodigo.get(a.codigo);
        const cantMin = Math.max(Number(previo?.cantMin) || 0, Number(a.cantMin ?? d.cantMin) || 0);
        const beneficio = a.beneficio ?? d.beneficio ?? null;
        // Si el mismo artículo se marcó con dos beneficios distintos, la captura pregunta cuál aplicar.
        porCodigo.set(a.codigo, {
          codigo: a.codigo,
          cantMin,
          descripcion: a.descripcion,
          beneficio: previo && previo.beneficio !== beneficio ? null : beneficio,
        });
      }
    }
    return [...porCodigo.values()];
  };
  const nArticulosMarcados = [...marcados.values()].reduce((n, m) => n + m.articulos.length, 0);

  // Cola de las promociones marcadas. Cada artículo va una vez con TODAS las promociones en que se eligió
  // (beneficio 'promo:<ID>' o, con varias, 'promo:<ID>*<veces>,...': cada una con sus veces como tope).
  // Cantidad inicial: si en la promoción se eligió solo ese artículo, su "por cada" × veces (sumado entre
  // promociones: 2 Credelio por Drontal + 2 por Asuntol = 4); si se combinan varios artículos, 1 (la
  // promoción suma las unidades de todos y la captura dice cuánto falta).
  const colaPromos = () => {
    const porCodigo = new Map();
    for (const { item, articulos, veces = 1 } of marcadosPromo.values()) {
      const esB = String(item.tipo ?? '').trim().toUpperCase() === TIPO_BONIFICACION;
      const paso = esB
        ? porCadaBonificacion(item)
        : Math.max(0, ...item.productos.map((x) => Number(x.cantidadMin) || 0));
      for (const a of articulos) {
        const x = porCodigo.get(a.codigo) ?? { codigo: a.codigo, descripcion: a.descripcion, cantMin: 0, promos: [] };
        if (articulos.length === 1) x.cantMin += paso * veces;
        x.promos.push({ id: String(item.id), veces });
        porCodigo.set(a.codigo, x);
      }
    }
    return [...porCodigo.values()].map((x) => ({
      codigo: x.codigo,
      descripcion: x.descripcion,
      cantMin: Math.max(1, x.cantMin),
      beneficio: x.promos.length === 1 ? `promo:${x.promos[0].id}` : beneficioDePromos(x.promos),
    }));
  };

  // Cola con lo marcado en las DOS pestañas (modo pedido). Si un artículo sale en las dos: dos
  // beneficios de promociones se juntan; si no (p. ej. descuento del cliente + promoción), la captura
  // pregunta cuál aplicar.
  const colaPedido = () => {
    const m = new Map(colaMarcados().map((x) => [x.codigo, x]));
    for (const x of colaPromos()) {
      const previo = m.get(x.codigo);
      if (!previo) {
        m.set(x.codigo, x);
        continue;
      }
      const a = promosDeBeneficio(previo.beneficio);
      const b = promosDeBeneficio(x.beneficio);
      const juntas = a.length && b.length ? [...a, ...b.filter((p) => !a.some((q) => q.id === p.id))] : null;
      m.set(x.codigo, {
        ...x,
        cantMin: Math.max(Number(previo.cantMin) || 0, x.cantMin),
        beneficio: juntas
          ? beneficioDePromos(juntas.length > 1 ? juntas.map((p) => ({ ...p, veces: p.veces ?? 1 })) : juntas)
          : previo.beneficio === x.beneficio
            ? x.beneficio
            : null,
      });
    }
    return [...m.values()];
  };
  const nArticulosPromo = [...marcadosPromo.values()].reduce((n, m) => n + m.articulos.length, 0);

  // Barra de abajo de la pestaña activa: cuántos marcados y la cola que se aplica. En modo pedido,
  // lo de las dos pestañas junto.
  const enPromos = tab === 'promociones';
  const nMarcados = modoPedido ? marcados.size + marcadosPromo.size : enPromos ? marcadosPromo.size : marcados.size;
  const nArticulosBarra = modoPedido
    ? colaPedido().length
    : enPromos
      ? nArticulosPromo
      : nArticulosMarcados;
  // "al pedido" / "a la cotización".
  const alDocumento = (tipoDocumento?.el ?? 'el pedido').replace(/^el /, 'al ').replace(/^la /, 'a la ');
  const agregarAlPedido = () => {
    const cola = colaPedido();
    if (!cola.length) return;
    onAgregarAlPedido?.(cola);
  };

  const hacerConMarcados = (tipoDoc) => {
    const cola = enPromos ? colaPromos() : colaMarcados();
    if (enPromos) setMarcadosPromo(new Map());
    else setMarcados(new Map());
    onHacerDocumento?.(tipoDoc, cola);
  };

  const vacio = cargando
    ? 'Cargando los descuentos...'
    : !descargado
      ? 'No hay descuentos descargados. Ve a Datos > Cargar datos.'
      : lista.length
        ? 'Ningún descuento coincide con la búsqueda'
        : 'Este cliente no tiene descuentos registrados';

  return (
    <View style={[h.root, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
      <StatusBar style="dark" />
      <CenteredHeader
        info={
          modoPedido
            ? `Marca los descuentos y las promociones que quieres ${alDocumento === 'al pedido' ? 'en el pedido' : 'en la cotización'}, de las dos pestañas. Puedes juntar varias promociones del mismo artículo (p. ej. una que regala Drontal y otra que regala Asuntol): cada una se lleva las veces que elijas. Con "Agregar" vuelves ${alDocumento} y se abren uno tras otro.`
            : 'Descuentos: todo lo que baja el precio para este cliente (sus descuentos, sus condiciones y las promociones de descuento, también las de su tipo de cliente). Toca uno para hacer un pedido con ese artículo, o marca varios con su casilla y aplícalos uno tras otro. En Promociones, la casilla de una promoción abre sus artículos para elegir cualquiera de ellos.'
        }
        title={modoPedido ? 'Agregar descuentos y promociones' : 'Descuentos y promociones'}
        onBack={onBack}
      />

      <ScrollView ref={scrollRef} contentContainerStyle={h.content} keyboardShouldPersistTaps="handled">
        <ClienteHistorialCard cliente={cliente} ruta={ruta} descargado={descargado} />

        <TabsHistorial tabs={TABS} tab={tab} onChange={setTab} />

        {tab === 'descuentos' ? (
          <>
            {error ? <Text style={h.error}>{error}</Text> : null}

            <SearchBar
              modes={SEARCH_MODES}
              mode={searchMode}
              onModeChange={setSearchMode}
              query={texto}
              onQueryChange={setTexto}
            />
            {vencidos ? (
              <Checkbox
                label={`Ocultar vencidos (${vencidos})`}
                checked={ocultarVencidos}
                onChange={setOcultarVencidos}
              />
            ) : null}

            {filtrados.length ? (
              <View style={h.lista}>
                <Text style={h.contador}>
                  {filtrados.length} {filtrados.length === 1 ? 'descuento' : 'descuentos'}
                </Text>
                {pagina.map((d) => (
                  <DescuentoCard
                    key={d.key}
                    item={d}
                    onPress={() => setElegido(d)}
                    onMarcar={d.vigencia === VIGENCIA.vigente ? () => marcar(d) : undefined}
                    marcado={marcados.has(d.key)}
                    nArticulos={marcados.get(d.key)?.articulos.length ?? 0}
                  />
                ))}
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
            ) : (
              <View style={h.empty}>
                {cargando ? (
                  <ActivityIndicator color={colors.primary} />
                ) : (
                  <Feather name="tag" size={28} color={colors.textDisabled} />
                )}
                <Text style={h.emptyText}>{vacio}</Text>
              </View>
            )}
          </>
        ) : (
          <PromocionesLista
            cliente={cliente}
            ruta={ruta}
            tipoCliTexto={tipoCliTexto}
            marcados={marcadosPromo}
            onMarcadosChange={setMarcadosPromo}
            leerVendibles={leerVendibles}
            onIrArriba={() => scrollRef.current?.scrollTo({ y: 0, animated: false })}
          />
        )}
      </ScrollView>

      {/* Descuentos o promociones marcados: se aplican en cola (la captura abre un artículo tras otro). */}
      {nMarcados ? (
        <View style={styles.barra}>
          <View style={styles.barraTextos}>
            <Text style={styles.barraTitulo}>
              {nMarcados}{' '}
              {modoPedido
                ? nMarcados === 1
                  ? 'seleccionado'
                  : 'seleccionados'
                : enPromos
                ? nMarcados === 1
                  ? 'promoción'
                  : 'promociones'
                : nMarcados === 1
                  ? 'descuento'
                  : 'descuentos'}{' '}
              · {nArticulosBarra} {nArticulosBarra === 1 ? 'artículo' : 'artículos'}
            </Text>
            <Pressable
              onPress={() => {
                if (modoPedido || enPromos) setMarcadosPromo(new Map());
                if (modoPedido || !enPromos) setMarcados(new Map());
              }}
              hitSlop={8}
            >
              <Text style={styles.barraLimpiar}>Quitar selección</Text>
            </Pressable>
          </View>
          <View style={styles.barraBotones}>
            {modoPedido ? (
              <Pressable onPress={agregarAlPedido} style={({ pressed }) => [styles.barraBoton, pressed && h.pressed]}>
                <Feather name="plus-circle" size={16} color={colors.onPrimary} />
                <Text style={styles.barraBotonText}>Agregar {alDocumento}</Text>
              </Pressable>
            ) : (
              [
                { key: 'pedido', label: 'Hacer pedido', icon: 'shopping-cart' },
                { key: 'cotizacion', label: 'Hacer cotización', icon: 'file-text' },
              ].map((b) => (
                <Pressable
                  key={b.key}
                  onPress={() => hacerConMarcados(b.key)}
                  style={({ pressed }) => [styles.barraBoton, pressed && h.pressed]}
                >
                  <Feather name={b.icon} size={16} color={colors.onPrimary} />
                  <Text style={styles.barraBotonText}>{b.label}</Text>
                </Pressable>
              ))
            )}
          </View>
        </View>
      ) : null}

      {/* Elegir los artículos de un descuento por línea o texto. */}
      <DetalleSheet
        visible={Boolean(selector)}
        tipo="ELIGE LOS ARTÍCULOS"
        numero={selector ? selector.item.descripcion : ''}
        onClose={() => setSelector(null)}
      >
        {selector ? (
          <>
            {selector.noDisponibles ? (
              <Text style={h.aviso}>
                {selector.noDisponibles} {selector.noDisponibles === 1 ? 'artículo' : 'artículos'} de la promoción no{' '}
                {selector.noDisponibles === 1 ? 'tiene' : 'tienen'} precio para este cliente en la ruta activa y no se
                {selector.noDisponibles === 1 ? ' muestra' : ' muestran'}.
              </Text>
            ) : null}
            <Checkbox
              label={`Todos (${selector.opciones.length})`}
              checked={selector.elegidos.size === selector.opciones.length}
              onChange={(v) =>
                setSelector({ ...selector, elegidos: new Set(v ? selector.opciones.map((a) => a.codigo) : []) })
              }
            />
            {selector.opciones.map((a) => (
              <Checkbox
                key={a.codigo}
                label={`${a.descripcion} (${a.codigo})${a.cantMin > 1 ? ` · desde ${formatCantidad(a.cantMin)}` : ''}`}
                checked={selector.elegidos.has(a.codigo)}
                onChange={(v) => {
                  const elegidos = new Set(selector.elegidos);
                  if (v) elegidos.add(a.codigo);
                  else elegidos.delete(a.codigo);
                  setSelector({ ...selector, elegidos });
                }}
              />
            ))}
            <Pressable
              onPress={confirmarSelector}
              style={({ pressed }) => [h.printButton, (pressed || !selector.elegidos.size) && h.pressed]}
            >
              <Feather name="check" size={18} color={colors.onPrimary} />
              <Text style={h.printText}>
                {selector.elegidos.size
                  ? `Agregar ${selector.elegidos.size} a la selección`
                  : marcados.has(selector.item.key)
                    ? 'Quitar de la selección'
                    : 'Elige al menos un artículo'}
              </Text>
            </Pressable>
          </>
        ) : null}
      </DetalleSheet>

      {/* Popup del descuento: atajo para hacer un pedido o una cotización con el artículo. */}
      <DetalleSheet
        visible={Boolean(elegido)}
        tipo="DESCUENTO"
        numero={elegido ? elegido.descripcion : ''}
        etiquetas={elegido ? <Etiqueta texto={VIGENCIAS[elegido.vigencia].texto} tono={VIGENCIAS[elegido.vigencia].tono} /> : null}
        onClose={() => setElegido(null)}
      >
        {elegido ? (
          <>
            {elegido.grupo && elegido.destino === 'K' ? (
              <View style={styles.chipTipo}>
                <Feather name="tag" size={11} color={colors.primary} />
                <Text style={styles.chipTipoText}>
                  TIPO DE CLIENTE{tipoCliNombre(elegido.detalle) ? ` · ${tipoCliNombre(elegido.detalle)}` : ''}
                </Text>
              </View>
            ) : null}
            <View style={h.datos}>
              {elegido.articulo ? <Dato label="Código" value={elegido.articulo} /> : null}
              <Dato
                label="Origen"
                value={`${ORIGENES[elegido.origen].texto}${elegido.detalle ? ` ${elegido.detalle}` : ''}`}
              />
              <Dato label="Cantidad" value={elegido.cantidad} />
              <Dato label="Vigencia" value={elegido.vigenciaTexto} />
            </View>
            <ValorOculto valor={`Máximo: ${elegido.valor}`} etiqueta="Ver descuento máximo" />
            {elegido.grupo ? (
              <View style={styles.productos}>
                <Text style={h.seccionLabel}>
                  {elegido.productos.length} {elegido.productos.length === 1 ? 'ARTÍCULO' : 'ARTÍCULOS'}
                </Text>
                {elegido.productos.map((x) => (
                  <View key={x.id} style={styles.producto}>
                    <Text style={styles.productoNombre} numberOfLines={2}>
                      {x.texto}
                      {x.codigo && x.texto !== x.codigo ? ` (${x.codigo})` : ''}
                    </Text>
                    <Text style={styles.productoMeta}>{x.cantidad}</Text>
                  </View>
                ))}
              </View>
            ) : null}
            <Text style={h.aviso}>
              En el pedido el descuento empieza en 0%: súbelo con el contador hasta lo negociado. Si hay varios
              descuentos para el mismo artículo no se suman: se aplica el de menor precio.
            </Text>
            {elegido.vigencia !== VIGENCIA.vigente ? (
              <Text style={h.aviso}>
                Este descuento no está vigente hoy: el artículo se agregará sin este descuento.
              </Text>
            ) : null}
            {!elegido.articulo && !elegido.grupo ? (
              <Text style={h.aviso}>
                Este descuento aplica a varios artículos: se abrirá la lista para que busques el artículo y el
                descuento se aplicará al agregarlo.
              </Text>
            ) : null}
            {elegido.grupo ? (
              // Bloque de promoción: se eligen sus artículos y se aplican en cola desde la barra de abajo.
              elegido.vigencia === VIGENCIA.vigente ? (
                <Pressable
                  onPress={() => {
                    const d = elegido;
                    setElegido(null);
                    elegirArticulos(d);
                  }}
                  style={({ pressed }) => [h.printButton, pressed && h.pressed]}
                >
                  <Feather name="check-square" size={18} color={colors.onPrimary} />
                  <Text style={h.printText}>Elegir artículos para el pedido</Text>
                </Pressable>
              ) : null
            ) : modoPedido ? (
              // Desde un documento abierto: este descuento se agrega a la selección (o se eligen sus
              // artículos si es por línea / texto) y se aplica con "Agregar" de la barra.
              elegido.vigencia === VIGENCIA.vigente ? (
                <Pressable
                  onPress={() => {
                    const d = elegido;
                    setElegido(null);
                    if (!marcados.has(d.key)) marcar(d);
                  }}
                  style={({ pressed }) => [h.printButton, pressed && h.pressed]}
                >
                  <Feather name="check-square" size={18} color={colors.onPrimary} />
                  <Text style={h.printText}>
                    {marcados.has(elegido.key)
                      ? 'Ya está en la selección'
                      : elegido.articulo
                        ? 'Agregar a la selección'
                        : 'Elegir artículos'}
                  </Text>
                </Pressable>
              ) : null
            ) : [
              { key: 'pedido', label: 'Hacer pedido', icon: 'shopping-cart' },
              { key: 'cotizacion', label: 'Hacer cotización', icon: 'file-text' },
            ].map((b) => (
              <Pressable
                key={b.key}
                onPress={() => {
                  const d = elegido;
                  setElegido(null);
                  onHacerDocumento?.(b.key, { articulo: d.articulo, cantMin: d.cantMin, beneficio: d.beneficio });
                }}
                style={({ pressed }) => [h.printButton, pressed && h.pressed]}
              >
                <Feather name={b.icon} size={18} color={colors.onPrimary} />
                <Text style={h.printText}>{b.label}</Text>
              </Pressable>
            ))}
          </>
        ) : null}
      </DetalleSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  atenuada: { opacity: 0.55 },
  cardMarcada: { backgroundColor: colors.primarySoft },
  marca: { justifyContent: 'center', paddingRight: spacing.sm },
  caja: {
    width: 22,
    height: 22,
    borderRadius: radius.sm,
    borderWidth: 2,
    borderColor: colors.textDisabled,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cajaMarcada: { backgroundColor: colors.primary, borderColor: colors.primary },
  elegidos: { fontSize: 12, fontWeight: '600', color: colors.primary },
  chipTipo: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 4,
    backgroundColor: colors.primarySoft,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    marginBottom: 2,
  },
  chipTipoText: { fontSize: 10, fontWeight: '700', letterSpacing: 0.3, color: colors.primary },
  productos: { gap: spacing.xs },
  producto: {
    paddingVertical: spacing.xs,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  productoNombre: { fontSize: 13, color: colors.text },
  productoMeta: { fontSize: 11, color: colors.textMuted },
  barra: {
    padding: spacing.md,
    gap: spacing.sm,
    backgroundColor: colors.background,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  barraTextos: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  barraTitulo: { fontSize: 13, fontWeight: '700', color: colors.text },
  barraLimpiar: { fontSize: 13, fontWeight: '600', color: colors.textMuted },
  barraBotones: { flexDirection: 'row', gap: spacing.sm },
  barraBoton: {
    flex: 1,
    height: 44,
    borderRadius: radius.md,
    backgroundColor: colors.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
  },
  barraBotonText: { fontSize: 14, fontWeight: '700', color: colors.onPrimary },
});
