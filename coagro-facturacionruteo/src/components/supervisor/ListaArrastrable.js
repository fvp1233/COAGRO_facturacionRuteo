import { useRef, useState } from 'react';
import { Animated, PanResponder, StyleSheet, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';

import { colors } from '../../theme';

const GAP = 8;

// Lista que se ordena arrastrando la manija (≡) de cada fila. Hecha con PanResponder (solo JavaScript:
// sin módulos nativos nuevos, que romperían las actualizaciones por internet; ver modulosNativos.js).
// - items, keyOf(item): la lista y su clave.
// - renderItem(item, index, manija): dibuja la fila; `manija` es el elemento para arrastrar.
// - onOrdenar(nuevaLista): al soltar en otra posición.
// - onArrastre(activo): avisa al empezar / terminar (el ScrollView padre debe dejar de desplazarse).
// - deshabilitada: oculta el arrastre (p. ej. mientras se guarda).
// No se desplaza sola al llegar al borde: para mover lejos se usa "Mover" con la posición.
export default function ListaArrastrable({ items, keyOf, renderItem, onOrdenar, onArrastre, deshabilitada = false }) {
  const [arrastre, setArrastre] = useState(null); // { index, destino }
  const arrastreRef = useRef(null);
  const alturas = useRef({});
  const dy = useRef(new Animated.Value(0)).current;

  const altura = (i) => alturas.current[keyOf(items[i])] ?? 0;

  const inicio = (index) => {
    dy.setValue(0);
    arrastreRef.current = { index, destino: index };
    setArrastre(arrastreRef.current);
    onArrastre?.(true);
  };

  const mover = (desplazamiento) => {
    const a = arrastreRef.current;
    if (!a) return;
    dy.setValue(desplazamiento);
    // Centro de la fila arrastrada sobre las posiciones originales.
    let top = 0;
    for (let k = 0; k < a.index; k += 1) top += altura(k);
    const centro = top + altura(a.index) / 2 + desplazamiento;
    let destino = 0;
    let acumulado = 0;
    for (let k = 0; k < items.length; k += 1) {
      acumulado += altura(k);
      destino = k;
      if (centro < acumulado) break;
    }
    if (destino !== a.destino) {
      arrastreRef.current = { ...a, destino };
      setArrastre(arrastreRef.current);
    }
  };

  const soltar = () => {
    const a = arrastreRef.current;
    arrastreRef.current = null;
    setArrastre(null);
    dy.setValue(0);
    onArrastre?.(false);
    if (!a || a.destino === a.index) return;
    const nueva = [...items];
    const [movido] = nueva.splice(a.index, 1);
    nueva.splice(a.destino, 0, movido);
    onOrdenar?.(nueva);
  };

  // Desplazamiento de las demás filas para abrir el hueco donde caería la arrastrada.
  const corrimiento = (k) => {
    if (!arrastre || k === arrastre.index) return 0;
    const { index, destino } = arrastre;
    const h = altura(index);
    if (index < destino && k > index && k <= destino) return -h;
    if (destino < index && k >= destino && k < index) return h;
    return 0;
  };

  return (
    <View>
      {items.map((item, index) => {
        const key = keyOf(item);
        const activa = arrastre?.index === index;
        return (
          <Animated.View
            key={key}
            onLayout={(e) => {
              alturas.current[key] = e.nativeEvent.layout.height;
            }}
            style={[
              styles.fila,
              activa
                ? [styles.activa, { transform: [{ translateY: dy }] }]
                : { transform: [{ translateY: corrimiento(index) }] },
            ]}
          >
            {renderItem(
              item,
              index,
              deshabilitada ? null : (
                <Manija index={index} onInicio={inicio} onMover={mover} onSoltar={soltar} activa={activa} />
              )
            )}
          </Animated.View>
        );
      })}
    </View>
  );
}

// Manija de arrastre: su PanResponder se crea una vez y llama a los handlers más recientes (ref).
function Manija({ index, onInicio, onMover, onSoltar, activa }) {
  const props = useRef({});
  props.current = { index, onInicio, onMover, onSoltar };
  const responder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onShouldBlockNativeResponder: () => true,
      onPanResponderGrant: () => props.current.onInicio(props.current.index),
      onPanResponderMove: (_, g) => props.current.onMover(g.dy),
      onPanResponderRelease: () => props.current.onSoltar(),
      onPanResponderTerminate: () => props.current.onSoltar(),
    })
  ).current;

  return (
    <View {...responder.panHandlers} hitSlop={8} style={styles.manija}>
      <MaterialCommunityIcons name="drag-horizontal-variant" size={24} color={activa ? colors.primary : colors.textMuted} />
    </View>
  );
}

const styles = StyleSheet.create({
  fila: { paddingBottom: GAP },
  activa: { zIndex: 10, elevation: 8, opacity: 0.95 },
  manija: { paddingHorizontal: 6, paddingVertical: 10, justifyContent: 'center' },
});
