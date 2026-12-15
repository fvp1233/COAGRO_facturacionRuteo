import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';

import Checkbox from '../ui/Checkbox';
import Pagination from '../ui/Pagination';
import SearchBar from '../ui/SearchBar';
import ValorOculto from '../ui/ValorOculto';
import { Dato, DetalleSheet, Etiqueta, historialStyles } from '../historial/HistorialComun';
import { claveArticulo, VIGENCIA } from '../../repositories/descuentos';
import {
  ALCANCE,
  DESTINO,
  descuentoBonificacion,
  esPromoDescuento,
  getPromocionesCliente,
  porCadaBonificacion,
  productoIncluye,
  TIPO_BONIFICACION,
} from '../../repositories/promociones';
import { formatCantidad, formatFechaDoc, formatMonto, formatPorcentaje } from '../../utils/formato';
import { normalizar } from '../../utils/text';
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
// mínima (proporcional: el doble de la mínima regala el doble).
function Bonificacion({ promo }) {
  if (!promo.bonificados?.length) return null;
  return (
    <View style={styles.bonificacion}>
      <Feather name="gift" size={14} color={colors.success} />
      <Text style={styles.bonificacionText}>
        Regala {textoRegalosPromo(promo.bonificados)}
        {porCadaBonificacion(promo) > 0 ? ` por cada ${formatCantidad(porCadaBonificacion(promo))} unid.` : ''}
      </Text>
    </View>
  );
}

// Card compacta de una promoción (mismo esquema que las promociones de Descuentos): destino, título,
// cuántos artículos entran, el regalo y la vigencia; los productos se ven en el popup.
// onMarcar (solo vigentes): casilla para elegir sus artículos y juntarlos con otros en la barra de abajo;
// marcado = está en la selección; nArticulos = artículos elegidos.
function PromocionCard({ promo, tipoCliTexto, onPress, onMarcar, marcado = false, nArticulos = 0, veces = 1 }) {
  const v = VIGENCIAS[promo.vigencia];
  const vencida = promo.vigencia === VIGENCIA.vencido;
  const unico = promo.productos.length === 1 ? promo.productos[0] : null;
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
      <View style={[h.cardTexts, vencida && styles.atenuada]}>
        {promo.destino === DESTINO.tipoCliente ? (
          <View style={styles.chipTipo}>
            <Feather name="tag" size={11} color={colors.primary} />
            <Text style={styles.chipTipoText} numberOfLines={1}>
              TIPO DE CLIENTE{tipoCliTexto ? ` · ${tipoCliTexto}` : ''}
            </Text>
          </View>
        ) : null}
        <Text style={h.cardNumero} numberOfLines={2}>«{tituloPromo(promo)}»</Text>
        {promo.descripcion ? (
          <Text style={styles.descripcionCard} numberOfLines={2}>{promo.descripcion}</Text>
        ) : null}
        <View style={h.cardMeta}>
          <Feather name="package" size={12} color={colors.textMuted} />
          <Text style={h.cardMetaText} numberOfLines={2}>
            {unico
              ? textoAlcance(unico)
              : `${promo.productos.length} ${promo.productos.length === 1 ? 'artículo' : 'artículos'} en esta promoción`}
          </Text>
        </View>
        {marcado ? (
          <Text style={styles.elegidos}>
            {nArticulos} {nArticulos === 1 ? 'artículo elegido' : 'artículos elegidos'} · {veces}{' '}
            {veces === 1 ? 'vez' : 'veces'}
          </Text>
        ) : null}
        {promo.destino !== DESTINO.tipoCliente ? (
          <View style={h.cardMeta}>
            <Feather name={iconoDestino(promo.destino)} size={12} color={colors.textMuted} />
            <Text style={h.cardMetaText}>Para {textoDestino(promo.destino)}</Text>
          </View>
        ) : null}
        <Bonificacion promo={promo} />
        <View style={h.cardMeta}>
          <Feather name="calendar" size={12} color={colors.textMuted} />
          <Text style={h.cardMetaText}>
            {formatFechaDoc(promo.fechaInicio) || '—'} al {formatFechaDoc(promo.fechaFin) || '—'}
          </Text>
        </View>
      </View>
      <View style={h.cardDerecha}>
        <Etiqueta texto={v.texto} tono={v.tono} />
      </View>
      <Feather name="chevron-right" size={18} color={colors.textDisabled} />
    </Pressable>
  );
}

const SEARCH_MODES = [
  { key: 'descripcion', label: 'Artículo', icon: 'package' },
  { key: 'codigo', label: 'Código', icon: 'hash' },
];

// Registros por página (el usuario puede elegir otro tamaño en la barra de paginación).
const PAGE_SIZE = 10;

// Texto en el que busca cada modo. Artículo: título, descripción, productos y regalos. Código: los
// códigos de los productos por artículo y de los regalos.
const textoBusqueda = (p, modo) =>
  modo === 'codigo'
    ? [...p.productos.filter((x) => x.alcance === ALCANCE.articulo).map((x) => x.valor), ...(p.bonificados ?? []).map((r) => r.articulo)].join(' ')
    : [
        p.titulo,
        p.descripcion,
        ...p.productos.map((x) => `${textoAlcance(x)} ${x.valor}`),
        ...(p.bonificados ?? []).map((r) => r.descripcion ?? ''),
      ].join(' ');

// Pestaña Promociones de Validar > Descuentos y promociones: las promociones con regalo (las de
// descuento van en la pestaña Descuentos), con buscador y paginación, en cards compactas.
// Igual que las promociones de Descuentos: la casilla de una card abre la lista de sus artículos para
// elegir CUALQUIERA de ellos (p. ej. un Credelio de 112.5 y otro de 450 mg); los elegidos de todas las
// promociones marcadas se aplican en cola desde la barra de abajo (DescuentosView), cada uno con su
// promoción. Al tocar la card se abre el detalle.
//   marcados: Map promoId -> { item: promo, articulos: [{ codigo, descripcion }], veces } (lo guarda
//   DescuentosView; veces = cuántas veces se lleva la promoción).
//   onMarcadosChange(Map). leerVendibles(): artículos con precio del cliente en la ruta activa.
//   tipoCliTexto: "02 - AGROSERVICIO" (promociones de su tipo de cliente). onIrArriba: al cambiar de página.
export default function PromocionesLista({
  cliente,
  ruta,
  tipoCliTexto,
  marcados,
  onMarcadosChange,
  leerVendibles,
  onIrArriba,
}) {
  const [promociones, setPromociones] = useState([]);
  const [descargado, setDescargado] = useState(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');
  const [ocultarVencidas, setOcultarVencidas] = useState(true);
  const [searchMode, setSearchMode] = useState(SEARCH_MODES[0].key);
  const [texto, setTexto] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(PAGE_SIZE);
  // Promoción tocada (abre el detalle).
  const [elegida, setElegida] = useState(null);
  // Selector de artículos de una promoción: { promo, opciones, noDisponibles, elegidos: Set } o null.
  const [selector, setSelector] = useState(null);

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
  const filtradas = useMemo(() => {
    const q = normalizar(texto);
    return promociones.filter(
      (p) =>
        (!ocultarVencidas || p.vigencia !== VIGENCIA.vencido) &&
        (!q || normalizar(textoBusqueda(p, searchMode)).includes(q))
    );
  }, [promociones, ocultarVencidas, texto, searchMode]);

  // Al cambiar la búsqueda se vuelve a la primera página.
  useEffect(() => {
    setPage(1);
  }, [texto, searchMode, ocultarVencidas]);

  const pagina = useMemo(() => filtradas.slice((page - 1) * pageSize, page * pageSize), [filtradas, page, pageSize]);

  const irAPagina = (n) => {
    setPage(n);
    onIrArriba?.();
  };

  // Artículos vendibles que entran en algún producto de la promoción (ALCANCE 'A' código, 'L' línea,
  // 'T' texto en la descripción), cada uno una vez. noDisponibles: productos por artículo que el cliente
  // no puede comprar (sin precio o fuera de la ruta activa).
  const opcionesDe = (promo, todos) => {
    const opciones = todos.filter((a) => promo.productos.some((x) => productoIncluye(x, a)));
    const vendibles = new Set(opciones.map((a) => claveArticulo(a.codigo)));
    const noDisponibles = promo.productos.filter(
      (x) => x.alcance === ALCANCE.articulo && !vendibles.has(claveArticulo(x.valor))
    ).length;
    return { opciones, noDisponibles };
  };

  // Abre la lista de artículos de la promoción para elegir cuáles llevar y cuántas veces; si ya estaba
  // marcada, con lo que tenía. Con un solo artículo, ya viene elegido.
  const elegirArticulos = async (promo) => {
    try {
      const todos = await leerVendibles();
      const { opciones, noDisponibles } = opcionesDe(promo, todos);
      if (!opciones.length) {
        Alert.alert(
          'Sin artículos',
          `Ningún artículo de «${tituloPromo(promo)}» tiene precio para este cliente en la ruta activa.`
        );
        return;
      }
      const previos = marcados.get(promo.id)?.articulos.map((a) => a.codigo) ?? [];
      setSelector({
        promo,
        opciones,
        noDisponibles,
        elegidos: new Set(previos.length ? previos : opciones.length === 1 ? [opciones[0].codigo] : []),
        veces: marcados.get(promo.id)?.veces ?? 1,
      });
    } catch (e) {
      Alert.alert(
        'No se pudieron leer los artículos',
        `${e?.message || String(e)}\n\nSi el problema sigue, reporta este mensaje a soporte.`
      );
    }
  };

  // Marca o desmarca una promoción (marcarla abre la lista de sus artículos).
  const marcar = (promo) => {
    if (marcados.has(promo.id)) {
      const m = new Map(marcados);
      m.delete(promo.id);
      onMarcadosChange(m);
      return;
    }
    elegirArticulos(promo);
  };

  const confirmarSelector = () => {
    const { promo, opciones, elegidos, veces } = selector;
    setSelector(null);
    const m = new Map(marcados);
    if (!elegidos.size) {
      m.delete(promo.id);
      onMarcadosChange(m);
      return;
    }
    const articulos = opciones
      .filter((a) => elegidos.has(a.codigo))
      .map((a) => ({ codigo: a.codigo, descripcion: a.descripcion }));
    onMarcadosChange(m.set(promo.id, { item: promo, articulos, veces }));
  };

  const vacio = cargando
    ? 'Cargando las promociones...'
    : !descargado
      ? 'No hay promociones descargadas. Ve a Datos > Cargar datos.'
      : promociones.length
        ? texto
          ? 'Ninguna promoción coincide con la búsqueda'
          : 'No hay promociones vigentes ni próximas'
        : 'Este cliente no tiene promociones con regalo. Los descuentos (también los de su tipo de cliente) están en la pestaña Descuentos.';

  return (
    <>
      {error ? <Text style={h.error}>{error}</Text> : null}

      <SearchBar
        modes={SEARCH_MODES}
        mode={searchMode}
        onModeChange={setSearchMode}
        query={texto}
        onQueryChange={setTexto}
      />
      {vencidas ? (
        <Checkbox label={`Ocultar vencidas (${vencidas})`} checked={ocultarVencidas} onChange={setOcultarVencidas} />
      ) : null}

      {filtradas.length ? (
        <View style={h.lista}>
          <Text style={h.contador}>
            {filtradas.length} {filtradas.length === 1 ? 'promoción' : 'promociones'}
          </Text>
          {pagina.map((p) => (
            <PromocionCard
              key={p.id}
              promo={p}
              tipoCliTexto={tipoCliTexto}
              onPress={() => setElegida(p)}
              onMarcar={p.vigencia === VIGENCIA.vigente ? () => marcar(p) : undefined}
              marcado={marcados.has(p.id)}
              nArticulos={marcados.get(p.id)?.articulos.length ?? 0}
              veces={marcados.get(p.id)?.veces ?? 1}
            />
          ))}
          <Pagination
            page={page}
            pageSize={pageSize}
            total={filtradas.length}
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
            <Feather name="gift" size={28} color={colors.textDisabled} />
          )}
          <Text style={h.emptyText}>{vacio}</Text>
        </View>
      )}

      {/* Elegir CUALQUIERA de los artículos de la promoción (la promoción suma sus unidades). */}
      <DetalleSheet
        visible={Boolean(selector)}
        tipo="ELIGE LOS ARTÍCULOS"
        numero={selector ? `«${tituloPromo(selector.promo)}»` : ''}
        onClose={() => setSelector(null)}
      >
        {selector ? (
          <>
            <Text style={styles.nota}>
              Puedes combinar cualquiera de estos artículos: la promoción suma sus unidades. En la captura se
              abren uno tras otro y se indica cuánto falta para el siguiente regalo.
            </Text>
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
                label={`${a.descripcion} (${a.codigo})${a.existencia > 0 ? '' : ' · sin existencia'}`}
                checked={selector.elegidos.has(a.codigo)}
                onChange={(v) => {
                  const elegidos = new Set(selector.elegidos);
                  if (v) elegidos.add(a.codigo);
                  else elegidos.delete(a.codigo);
                  setSelector({ ...selector, elegidos });
                }}
              />
            ))}
            {/* Cuántas veces se lleva la promoción: con varias promociones en el mismo artículo cada una
                se queda con sus veces (el resto de la cantidad pasa a las otras). */}
            <View style={styles.veces}>
              <View style={styles.flex}>
                <Text style={styles.vecesTitulo}>
                  Llevar la promoción {selector.veces} {selector.veces === 1 ? 'vez' : 'veces'}
                </Text>
                <Text style={styles.vecesMeta}>
                  {porCadaBonificacion(selector.promo) > 0
                    ? `${formatCantidad(porCadaBonificacion(selector.promo) * selector.veces)} unid. entre los artículos elegidos`
                    : ''}
                  {selector.promo.bonificados?.length
                    ? ` · regalo: ${textoRegalosPromo(
                        selector.promo.bonificados.map((r) => ({ ...r, cantidad: r.cantidad * selector.veces }))
                      )}`
                    : ''}
                </Text>
              </View>
              <Pressable
                onPress={() => setSelector({ ...selector, veces: Math.max(1, selector.veces - 1) })}
                disabled={selector.veces <= 1}
                hitSlop={6}
                style={({ pressed }) => [styles.vecesBoton, (pressed || selector.veces <= 1) && h.pressed]}
              >
                <Feather name="minus" size={16} color={colors.primary} />
              </Pressable>
              <Pressable
                onPress={() => setSelector({ ...selector, veces: selector.veces + 1 })}
                hitSlop={6}
                style={({ pressed }) => [styles.vecesBoton, pressed && h.pressed]}
              >
                <Feather name="plus" size={16} color={colors.primary} />
              </Pressable>
            </View>
            <Pressable
              onPress={confirmarSelector}
              style={({ pressed }) => [h.printButton, (pressed || !selector.elegidos.size) && h.pressed]}
            >
              <Feather name="check" size={18} color={colors.onPrimary} />
              <Text style={h.printText}>
                {selector.elegidos.size
                  ? `Agregar ${selector.elegidos.size} a la selección`
                  : marcados.has(selector.promo.id)
                    ? 'Quitar de la selección'
                    : 'Elige al menos un artículo'}
              </Text>
            </Pressable>
          </>
        ) : null}
      </DetalleSheet>

      {/* Detalle de la promoción: sus productos y el regalo; desde aquí también se eligen los artículos. */}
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
              <Dato
                label="Para"
                value={
                  elegida.destino === DESTINO.tipoCliente && tipoCliTexto
                    ? `Su tipo de cliente (${tipoCliTexto})`
                    : mayuscula(textoDestino(elegida.destino))
                }
              />
            </View>
            <Bonificacion promo={elegida} />
            <Text style={h.seccionLabel}>
              {elegida.productos.length} {elegida.productos.length === 1 ? 'PRODUCTO' : 'PRODUCTOS'}
            </Text>
            {elegida.productos.map((p) => (
              <ProductoFila key={p.id} producto={p} promo={elegida} />
            ))}
            {!elegida.productos.length ? (
              <Text style={h.aviso}>Esta promoción no tiene artículos configurados.</Text>
            ) : null}
            {elegida.vigencia === VIGENCIA.vigente ? (
              elegida.productos.length ? (
                <Pressable
                  onPress={() => {
                    const p = elegida;
                    setElegida(null);
                    elegirArticulos(p);
                  }}
                  style={({ pressed }) => [h.printButton, pressed && h.pressed]}
                >
                  <Feather name="check-square" size={18} color={colors.onPrimary} />
                  <Text style={h.printText}>Elegir artículos para el pedido</Text>
                </Pressable>
              ) : null
            ) : (
              <Text style={h.aviso}>Esta promoción no está vigente hoy: no se puede aplicar.</Text>
            )}
          </>
        ) : null}
      </DetalleSheet>
    </>
  );
}

const styles = StyleSheet.create({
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
  descripcionCard: { fontSize: 12, color: colors.textMuted },
  nota: { fontSize: 12, color: colors.textMuted },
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
