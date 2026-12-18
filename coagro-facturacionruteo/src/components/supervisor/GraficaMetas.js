import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { colorEstadoMeta, diaMes, textoPct } from './formato';
import { colors, spacing } from '../../theme';

const ALTO = 170;
const EJE_Y = 38; // ancho de las etiquetas del eje Y
const MARGEN_DER = 14; // aire para el punto proyectado
const GROSOR = 2.5;
const TRAZO = 6; // largo de cada trazo de la línea punteada
const HUECO = 4;

// Días desde 1970 de 'YYYY-MM-DD...' (UTC, sin desfase de zona horaria); null si no es fecha.
function diaDe(v) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v ?? ''));
  return m ? Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 86400000 : null;
}

// Gráfica del avance de una meta en el mes (sin librerías de gráficas: líneas con Views rotados).
// - Línea continua: serie [{ fecha, cumplimiento }] (cumplimiento acumulado, en %).
// - Línea punteada: del último punto a `proyectado` en la fecha `hasta` (fin del periodo), en el
//   color del estado (VERDE / NARANJA / ROJO).
// - Línea de referencia en 100 %.
// desde / hasta: 'YYYY-MM-DD' del periodo (si faltan, el primer y último día de la serie).
export default function GraficaMetas({ serie = [], desde, hasta, proyectado, estado }) {
  const [ancho, setAncho] = useState(0);

  const puntos = (Array.isArray(serie) ? serie : [])
    .map((p) => ({ dia: diaDe(p.fecha), valor: Number(p.cumplimiento) || 0, fecha: p.fecha }))
    .filter((p) => p.dia != null)
    .sort((a, b) => a.dia - b.dia);

  const ini = diaDe(desde) ?? puntos[0]?.dia ?? null;
  const fin = diaDe(hasta) ?? puntos[puntos.length - 1]?.dia ?? null;
  const proy = proyectado == null || Number.isNaN(Number(proyectado)) ? null : Number(proyectado);
  const colorProy = colorEstadoMeta(estado);

  // Escala Y: al menos hasta 110 %, redondeada a 25 (o 50 si pasa de 200 %). Así la marca de 100 %
  // (la línea de referencia, más marcada) siempre está.
  const maximo = Math.max(110, proy ?? 0, ...puntos.map((p) => p.valor)) * 1.05;
  const paso = maximo > 200 ? 50 : 25;
  const yMax = Math.ceil(maximo / paso) * paso;
  const marcas = [];
  for (let v = 0; v <= yMax; v += paso) marcas.push(v);

  const anchoPlot = Math.max(0, ancho - EJE_Y - MARGEN_DER);
  const dias = ini != null && fin != null ? Math.max(1, fin - ini) : 1;
  const x = (dia) => EJE_Y + (ini == null ? 0 : ((Math.min(Math.max(dia, ini), fin) - ini) / dias) * anchoPlot);
  const y = (v) => ALTO - (Math.max(0, v) / yMax) * ALTO;

  const ultimo = puntos[puntos.length - 1] ?? null;
  const segmentos = [];
  for (let i = 1; i < puntos.length; i += 1) {
    segmentos.push({ x1: x(puntos[i - 1].dia), y1: y(puntos[i - 1].valor), x2: x(puntos[i].dia), y2: y(puntos[i].valor) });
  }
  // Proyección desde el último punto (o desde 0 al inicio del mes si aún no hay ventas).
  const origen = ultimo ?? (ini != null ? { dia: ini, valor: 0 } : null);
  const proyeccion =
    proy != null && origen && fin != null && fin > origen.dia
      ? { x1: x(origen.dia), y1: y(origen.valor), x2: x(fin), y2: y(proy) }
      : null;

  return (
    <View>
      <View style={styles.area} onLayout={(e) => setAncho(e.nativeEvent.layout.width)}>
        {ancho > 0 ? (
          <>
            {marcas.map((v) => (
              <View key={v} style={[styles.marca, { top: y(v) }]}>
                <Text style={[styles.marcaTexto, v === 100 && styles.marcaCien]}>{v} %</Text>
                <View
                  style={[
                    styles.guia,
                    v === 100 ? styles.guiaCien : null,
                    { width: anchoPlot + MARGEN_DER / 2 },
                  ]}
                />
              </View>
            ))}

            {proyeccion ? <Linea {...proyeccion} color={colorProy} punteada /> : null}
            {segmentos.map((s, i) => (
              <Linea key={i} {...s} color={colors.primary} />
            ))}

            {ultimo ? (
              <Punto x={x(ultimo.dia)} y={y(ultimo.valor)} color={colors.primary} />
            ) : null}
            {proyeccion ? (
              <>
                <Punto x={proyeccion.x2} y={proyeccion.y2} color={colorProy} hueco />
                <Text
                  style={[
                    styles.etiquetaProy,
                    { color: colorProy, top: Math.max(0, proyeccion.y2 - 22), right: 0 },
                  ]}
                >
                  {textoPct(proy)}
                </Text>
              </>
            ) : null}
          </>
        ) : null}
      </View>

      <View style={[styles.ejeX, { marginLeft: EJE_Y, marginRight: MARGEN_DER }]}>
        <Text style={styles.ejeXTexto}>{desde ? diaMes(desde) : puntos[0] ? diaMes(puntos[0].fecha) : ''}</Text>
        {ultimo && ultimo.dia !== ini && ultimo.dia !== fin ? (
          <Text style={styles.ejeXTexto}>Hoy: {textoPct(ultimo.valor)}</Text>
        ) : null}
        <Text style={styles.ejeXTexto}>{hasta ? diaMes(hasta) : ''}</Text>
      </View>

      <View style={styles.leyenda}>
        <Leyenda color={colors.primary} texto="Acumulado" />
        {proyeccion ? <Leyenda color={colorProy} texto="Al ritmo actual" punteada /> : null}
        <Leyenda color={colors.text} texto="Meta 100 %" delgada />
      </View>
      {!puntos.length ? <Text style={styles.sinDatos}>Aún no hay ventas registradas en el mes.</Text> : null}
    </View>
  );
}

// Segmento recto de (x1, y1) a (x2, y2): un View rotado; punteada lo divide en trazos.
function Linea({ x1, y1, x2, y2, color, punteada = false }) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const largo = Math.sqrt(dx * dx + dy * dy);
  if (largo < 0.5) return null;
  const angulo = Math.atan2(dy, dx);
  const tramo = (desde, hasta, key) => {
    const l = hasta - desde;
    const cx = x1 + (dx * (desde + l / 2)) / largo;
    const cy = y1 + (dy * (desde + l / 2)) / largo;
    return (
      <View
        key={key}
        style={{
          position: 'absolute',
          left: cx - l / 2,
          top: cy - GROSOR / 2,
          width: l,
          height: GROSOR,
          borderRadius: GROSOR / 2,
          backgroundColor: color,
          transform: [{ rotate: `${angulo}rad` }],
        }}
      />
    );
  };
  if (!punteada) return tramo(0, largo, 0);
  const trazos = [];
  for (let d = 0, k = 0; d < largo; d += TRAZO + HUECO, k += 1) trazos.push(tramo(d, Math.min(d + TRAZO, largo), k));
  return <>{trazos}</>;
}

function Punto({ x, y, color, hueco = false }) {
  const t = 9;
  return (
    <View
      style={{
        position: 'absolute',
        left: x - t / 2,
        top: y - t / 2,
        width: t,
        height: t,
        borderRadius: t / 2,
        borderWidth: 2,
        borderColor: color,
        backgroundColor: hueco ? colors.background : color,
      }}
    />
  );
}

function Leyenda({ color, texto, punteada = false, delgada = false }) {
  return (
    <View style={styles.leyendaItem}>
      {punteada ? (
        <View style={styles.leyendaPunteada}>
          {[0, 1, 2].map((i) => (
            <View key={i} style={[styles.leyendaTrazo, { backgroundColor: color }]} />
          ))}
        </View>
      ) : (
        <View style={[styles.leyendaLinea, { backgroundColor: color }, delgada && styles.leyendaDelgada]} />
      )}
      <Text style={styles.leyendaTexto}>{texto}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  area: { height: ALTO, marginTop: spacing.sm },
  marca: { position: 'absolute', left: 0, right: 0, flexDirection: 'row', alignItems: 'center', marginTop: -7, height: 14 },
  marcaTexto: { width: EJE_Y - 4, fontSize: 10, color: colors.textDisabled, textAlign: 'right', marginRight: 4 },
  marcaCien: { color: colors.text, fontWeight: '800' },
  guia: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border },
  guiaCien: { height: 1.5, backgroundColor: colors.text, opacity: 0.55 },
  etiquetaProy: { position: 'absolute', fontSize: 11, fontWeight: '800' },
  ejeX: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 },
  ejeXTexto: { fontSize: 10, color: colors.textMuted },
  leyenda: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md, marginTop: spacing.sm },
  leyendaItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  leyendaLinea: { width: 16, height: GROSOR, borderRadius: 2 },
  leyendaDelgada: { height: 1.5, opacity: 0.55 },
  leyendaPunteada: { flexDirection: 'row', gap: 2 },
  leyendaTrazo: { width: 4, height: GROSOR, borderRadius: 1 },
  leyendaTexto: { fontSize: 11, color: colors.textMuted },
  sinDatos: { fontSize: 12, color: colors.textMuted, textAlign: 'center', marginTop: spacing.sm },
});
