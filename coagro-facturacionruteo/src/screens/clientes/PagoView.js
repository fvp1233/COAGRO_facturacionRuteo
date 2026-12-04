import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';

import CenteredHeader from '../../components/ui/CenteredHeader';
import CuentaBancoSelect from '../../components/cobros/CuentaBancoSelect';
import { getCuentasBanco } from '../../repositories/cuentasBanco';
import {
  FORMAS_PAGO,
  MAX_NOTAS_RECIBO,
  claveCuenta,
  cuentaDeForma,
  getPagosDocumento,
  registrarPago,
  usaCuentaPrincipal,
} from '../../repositories/pagos';
import { formatMonto } from '../../utils/formato';
import { colors, radius, spacing } from '../../theme';

const METODOS = [
  { key: 'cheques', label: 'Cheques', icon: 'file-text' },
  { key: 'efectivo', label: 'Efectivo', icon: 'dollar-sign' },
  { key: 'transferencia', label: 'Transferencia', icon: 'repeat' },
  { key: 'deposito', label: 'Depósito', icon: 'briefcase' },
  { key: 'transfer365', label: 'Transfer 365', icon: 'send' },
  { key: 'link', label: 'Link de pago', icon: 'link' },
];

// Formas que entran a una cuenta de la empresa con un número de referencia: misma captura (lista de
// monto + referencia + cuenta). soloDigitos: la referencia solo admite dígitos.
const BANCARIOS = {
  transferencia: {
    forma: 'TRANSFERENCIA',
    titulo: 'Transferencia',
    etiqueta: 'transferencia',
    referencia: 'No. de transacción (dígitos)',
    soloDigitos: true,
    sinReferencia: 'Cada transferencia debe tener el número de transacción.',
  },
  deposito: {
    forma: 'DEPOSITO',
    titulo: 'Depósito',
    etiqueta: 'depósito',
    referencia: 'No. de boleta (dígitos)',
    soloDigitos: true,
    sinReferencia: 'Cada depósito debe tener el número de boleta.',
  },
  transfer365: {
    forma: 'TRANSFER365',
    titulo: 'Transfer 365',
    etiqueta: 'Transfer 365',
    referencia: 'No. de referencia',
    soloDigitos: false,
    sinReferencia: 'Cada Transfer 365 debe tener el número de referencia.',
  },
  link: {
    forma: 'LINK_PAGO',
    titulo: 'Link de pago',
    etiqueta: 'link de pago',
    referencia: 'No. de autorización',
    soloDigitos: false,
    sinReferencia: 'Cada link de pago debe tener el número de autorización o referencia.',
  },
};
const CLAVES_BANCARIAS = Object.keys(BANCARIOS);

// Referencia sin espacios: solo dígitos, o letras, dígitos y guiones (se guarda en REF del servidor).
const limpiarReferencia = (v, soloDigitos) => (soloDigitos ? v.replace(/\D/g, '') : v.replace(/[^A-Za-z0-9-]/g, ''));

// Diferencias menores a medio centavo se toman como cero.
const EPS = 0.005;

// Texto de un campo de monto → número (acepta coma o punto como decimal). Vacío o inválido = 0.
const aNumero = (texto) => {
  const n = Number(String(texto ?? '').replace(/\s/g, '').replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n : 0;
};

// Monto → texto para un campo (dos decimales, sin separador de miles).
const aTexto = (n) => (n > 0 ? (Math.round(n * 100) / 100).toFixed(2) : '');

const dos = (n) => String(n).padStart(2, '0');
const hoyTexto = () => {
  const d = new Date();
  return `${dos(d.getDate())}/${dos(d.getMonth() + 1)}/${d.getFullYear()}`;
};

// DD/MM/AAAA válida.
const fechaValida = (texto) => {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(texto ?? '');
  if (!m) return false;
  const d = new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
  return d.getDate() === Number(m[1]) && d.getMonth() === Number(m[2]) - 1;
};

// 'YYYY-MM-DD HH:MM:SS' → 'DD/MM/YY HH:MM'.
const formatFechaHora = (v) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/.exec(v ?? '');
  return m ? `${m[3]}/${m[2]}/${m[1].slice(2)} ${m[4]}:${m[5]}` : v ?? '';
};

let siguienteId = 1;
const chequeVacio = () => ({ id: siguienteId++, numero: '', banco: '', cuenta: '', fecha: hoyTexto(), monto: '' });
// Transferencia o depósito del cliente. cuenta: cuenta de la empresa a la que entró; null = la cuenta
// principal del recibo (la sigue mientras el cobrador no elija otra).
const bancariaVacia = () => ({ id: siguienteId++, monto: '', transaccion: '', cuenta: null });

// Forma de pago de la pantalla ('cheques', 'efectivo', ...) -> FORMA de COBRO_PAGO_DET.
const FORMA_DE_METODO = {
  cheques: 'CHEQUE',
  efectivo: 'EFECTIVO',
  ...Object.fromEntries(CLAVES_BANCARIAS.map((k) => [k, BANCARIOS[k].forma])),
};

function Campo({ label, value, onChangeText, placeholder, keyboardType }) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={styles.campo}>
      <Text style={styles.campoLabel}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.textDisabled}
        keyboardType={keyboardType}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        style={[styles.input, focused && styles.inputFocused]}
      />
    </View>
  );
}

// Valor de solo lectura (montos calculados).
function Valor({ label, valor, fuerte, alerta }) {
  return (
    <View style={styles.campo}>
      <Text style={styles.campoLabel}>{label}</Text>
      <View style={[styles.readonly, fuerte && styles.readonlyFuerte]}>
        <Text
          style={[styles.readonlyText, fuerte && styles.readonlyTextFuerte, alerta && styles.textoAlerta]}
          numberOfLines={1}
        >
          {formatMonto(valor)}
        </Text>
      </View>
    </View>
  );
}

// Botón que pone en esta forma de pago lo que falta para completar el saldo del documento.
function Completar({ onPress, disabled }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [styles.completar, disabled && styles.deshabilitado, pressed && styles.pressed]}
    >
      <Feather name="zap" size={14} color={colors.primary} />
      <Text style={styles.completarText}>Completar con el saldo</Text>
    </Pressable>
  );
}

// Fila "Forma ......... $monto" (desglose del pago y abonos anteriores).
function LineaMonto({ label, detalle, monto, fuerte }) {
  return (
    <View style={styles.linea}>
      <View style={styles.lineaTextos}>
        <Text style={[styles.lineaLabel, fuerte && styles.lineaFuerte]}>{label}</Text>
        {detalle ? <Text style={styles.lineaDetalle}>{detalle}</Text> : null}
      </View>
      <Text style={[styles.lineaMonto, fuerte && styles.lineaFuerte]}>{formatMonto(monto)}</Text>
    </View>
  );
}

const detalleCheque = (c) =>
  [c.numero && `Ch. ${c.numero}`, c.banco && c.banco.trim(), c.cuenta && `Cta. ${c.cuenta}`, c.fecha].filter(Boolean).join(' · ');

const PREFIJO_DETALLE = { DEPOSITO: 'Boleta', TRANSFERENCIA: 'Trans.', TRANSFER365: 'Ref.', LINK_PAGO: 'Ref.' };
const detalleBancario = (forma, transaccion) => (transaccion ? `${PREFIJO_DETALLE[forma] ?? 'Ref.'} ${transaccion}` : null);

const claveDoc = (d) => `${d.codTipo}|${d.documento}`;
const aCentavos = (n) => Math.round(Number(n) * 100);

// Nombre corto de una cuenta de la empresa: "Nombre · Cta. 123" (la del efectivo: "Efectivo · Cta. Efectivo").
const nombreCuenta = (c) => {
  if (!c) return null;
  if (c.efectivo) return 'Efectivo · Cta. Efectivo';
  return [c.nombre || c.banco, `Cta. ${c.cuenta}`].filter(Boolean).join(' · ');
};

// Pantalla de pago de uno o VARIOS documentos (Cobros > Documentos a cobrar > Pagar / Pagar varios
// documentos). Con varios, las formas de pago son del recibo completo y "Reparto por documento"
// indica cuánto se abona a cada uno: automático en el orden de la lista (cada documento se cubre
// completo antes de pasar al siguiente) o editado a mano. Se guarda un solo recibo.
// - Pago híbrido: se pueden combinar cheques (varios), efectivo, transferencia y depósito; los montos
//   de todas las formas se suman en "pagado".
// - Abonos: se puede pagar solo una parte del saldo (documento de $100 → abona $20 → quedan $80).
//   Cada abono se guarda en el equipo (COBRO_PAGO) y el saldo del documento ya viene con los abonos
//   anteriores descontados, así que el siguiente pago parte del saldo que quedó.
// Montos:
// - Saldo total: suma de los saldos de todos los documentos pendientes del cliente.
// - Total a pagar: lo que se debe pagar de este documento (su saldo actual).
// - Saldo restante: total a pagar − pagado.
// - Saldo pendiente: saldo del documento − pagado (lo que le faltará pagar a este documento).
// Cada pago es un RECIBO (número = RUTA_CONSECUT_RT.RECIBO de la ruta). El cliente puede repartirlo
// entre varias cuentas de banco: cada transferencia y cada depósito lleva su cuenta (por defecto la
// principal) y el efectivo y los cheques van a la cuenta principal (ver pagos.FORMAS_CUENTA_PRINCIPAL).
// Con un solo banco se usa igual que siempre: se elige la principal y todo entra ahí.
// documentos: [{ ...doc, saldo, aPagar }] (saldo y monto a pagar en la moneda del cobro), todos de la
// misma compañía. Con uno solo la pantalla es la de siempre.
// onPagado({ idPago, recibo, pagado, saldoPendiente, documentos }) se llama después de guardar el pago
// (documentos: números de los documentos abonados).
// onVerRecibo(idPago) abre el recibo de un abono anterior.
export default function PagoView({
  cliente,
  ruta,
  documentos,
  moneda,
  saldoTotal,
  onBack,
  onPagado,
  onVerRecibo,
}) {
  const insets = useSafeAreaInsets();
  const documento = documentos[0];
  const varios = documentos.length > 1;
  // Con varios documentos, "saldo del documento" y "total a pagar" son la suma de todos.
  const saldoDocumento = documentos.reduce((s, d) => s + d.saldo, 0);
  const totalAPagar = documentos.reduce((s, d) => s + d.aPagar, 0);
  // Reparto editado a mano (claveDoc -> texto del monto) o null = automático.
  const [reparto, setReparto] = useState(null);
  const [metodo, setMetodo] = useState('cheques');
  const [cheques, setCheques] = useState(() => [chequeVacio()]);
  const [efectivo, setEfectivo] = useState('');
  // Listas de las formas bancarias (transferencia, depósito, Transfer 365, link), por clave de BANCARIOS.
  const [bancarios, setBancarios] = useState(() =>
    Object.fromEntries(CLAVES_BANCARIAS.map((k) => [k, [bancariaVacia()]]))
  );
  const setBancario = (key) => (fn) => setBancarios((b) => ({ ...b, [key]: fn(b[key]) }));
  // Cuenta principal del recibo ({ clave, compania, banco, cuenta, nombre, moneda }) o null: la del
  // efectivo y los cheques, y la que toman por defecto las transferencias y los depósitos.
  const [cuentaPrincipal, setCuentaPrincipal] = useState(null);
  const [abonos, setAbonos] = useState([]);
  const [cuentas, setCuentas] = useState([]);
  const [guardando, setGuardando] = useState(false);
  // Notas del recibo (alCXC_ENC_DEP.NOTAS, máx. 80).
  const [notas, setNotas] = useState('');

  // Cuentas de banco de la compañía del documento (Datos > Cargar datos).
  useEffect(() => {
    let cancelado = false;
    getCuentasBanco({ compania: documento.compania })
      .then((lista) => {
        if (!cancelado) setCuentas(lista);
      })
      .catch(() => {});
    return () => {
      cancelado = true;
    };
  }, [documento.compania]);

  // Abonos ya registrados a este documento (solo cuando se paga uno).
  useEffect(() => {
    let cancelado = false;
    if (varios) return undefined;
    getPagosDocumento({ cliente: cliente.codigo, ruta, codTipo: documento.codTipo, documento: documento.documento })
      .then((lista) => {
        if (!cancelado) setAbonos(lista);
      })
      .catch(() => {});
    return () => {
      cancelado = true;
    };
  }, [cliente.codigo, ruta, documento.codTipo, documento.documento, varios]);

  const sumaMontos = (lista) => lista.reduce((s, x) => s + aNumero(x.monto), 0);
  const montos = useMemo(
    () => ({
      cheques: sumaMontos(cheques),
      efectivo: aNumero(efectivo),
      ...Object.fromEntries(CLAVES_BANCARIAS.map((k) => [k, sumaMontos(bancarios[k])])),
    }),
    [cheques, efectivo, bancarios],
  );
  // Cuenta en la que entra una forma bancaria (la suya o la principal).
  const cuentaBancaria = (x) => x.cuenta ?? cuentaPrincipal;
  // Cuenta del efectivo de la compañía (la define la oficina en el servidor) o null. Con ella el
  // efectivo no pide cuenta.
  const cuentaEfectivo = cuentas.find((c) => c.efectivo) ?? null;
  // Cuentas que se pueden elegir (la del efectivo no: esa la pone el servidor).
  const cuentasElegibles = cuentaEfectivo ? cuentas.filter((c) => !c.efectivo) : cuentas;
  const pagado = METODOS.reduce((s, m) => s + montos[m.key], 0);
  const saldoRestante = totalAPagar - pagado;
  const saldoPendiente = saldoDocumento - pagado;
  const formasUsadas = METODOS.filter((m) => montos[m.key] > 0);
  const completo = pagado > 0 && Math.abs(saldoPendiente) <= EPS;
  const abonadoAntes = abonos.reduce((s, a) => s + a.monto, 0);

  // Reparto automático de lo pagado: en el orden de la lista, cada documento hasta su saldo (en
  // centavos, para que sume exacto).
  const repartoAuto = (() => {
    let resto = aCentavos(pagado);
    return documentos.map((d) => {
      const toma = Math.max(0, Math.min(aCentavos(d.saldo), resto));
      resto -= toma;
      return toma / 100;
    });
  })();
  // Lo que se abona a cada documento (mismo orden que documentos).
  const aplicados = documentos.map((d, i) => (reparto ? aNumero(reparto[claveDoc(d)]) : repartoAuto[i]));
  const totalAplicado = aplicados.reduce((s, a) => s + a, 0);

  const cambiarReparto = (doc, valor) =>
    setReparto((r) => ({
      ...(r ?? Object.fromEntries(documentos.map((d, i) => [claveDoc(d), aTexto(repartoAuto[i])]))),
      [claveDoc(doc)]: valor,
    }));

  // Lo que le falta al pago sin contar lo que ya tiene la forma `key`.
  const faltaSin = (key) => Math.max(0, saldoDocumento - (pagado - montos[key]));

  const cambiarCheque = (id, campo, valor) =>
    setCheques((lista) => lista.map((c) => (c.id === id ? { ...c, [campo]: valor } : c)));

  // En cheques se completa el último cheque.
  const completarCheques = () => {
    const ultimo = cheques[cheques.length - 1];
    const falta = Math.max(0, saldoDocumento - (pagado - aNumero(ultimo.monto)));
    cambiarCheque(ultimo.id, 'monto', aTexto(falta));
  };

  // ¿Alguna forma con monto necesita la cuenta principal (cheques; efectivo solo sin cuenta de efectivo)?
  const usaPrincipal = METODOS.some(
    (m) => montos[m.key] > 0 && usaCuentaPrincipal(FORMA_DE_METODO[m.key], cuentaEfectivo)
  );
  // Se muestra el selector de la cuenta principal si puede hacer falta: sin cuenta de efectivo, o con
  // cheques. Con solo efectivo (y cuenta de efectivo) no se pide nada.
  const pidePrincipal = !cuentaEfectivo || metodo === 'cheques' || montos.cheques > 0 || Boolean(cuentaPrincipal);

  const validar = () => {
    if (pagado <= 0) return 'Ingresa el monto de al menos una forma de pago.';
    if (usaPrincipal && !cuentaPrincipal) {
      return cuentaEfectivo
        ? 'Selecciona la cuenta principal del recibo (donde se depositarán los cheques).'
        : 'Selecciona la cuenta principal del recibo (donde se depositarán el efectivo y los cheques).';
    }
    if (pagado - saldoDocumento > EPS) {
      return varios
        ? `El monto pagado (${formatMonto(pagado)}) supera el saldo de los documentos (${formatMonto(saldoDocumento)}).`
        : `El monto pagado (${formatMonto(pagado)}) supera el saldo del documento (${formatMonto(saldoDocumento)}).`;
    }
    if (varios) {
      const excedido = documentos.find((d, i) => aplicados[i] - d.saldo > EPS);
      if (excedido) {
        return `Lo abonado al documento ${excedido.documento} supera su saldo (${formatMonto(excedido.saldo)}).`;
      }
      if (Math.abs(totalAplicado - pagado) > EPS) {
        return `Lo repartido entre los documentos (${formatMonto(totalAplicado)}) no es igual al total pagado (${formatMonto(pagado)}). Ajusta el reparto o toca "Repartir automático".`;
      }
    }
    for (const c of cheques) {
      if (!aNumero(c.monto)) continue;
      if (!c.numero.trim() || !c.cuenta.trim()) return 'Cada cheque con monto debe tener número de cheque y número de cuenta.';
      if (!fechaValida(c.fecha)) return `La fecha del cheque ${c.numero} no es válida (DD/MM/AAAA).`;
    }
    for (const key of CLAVES_BANCARIAS) {
      const { etiqueta, sinReferencia } = BANCARIOS[key];
      for (const t of bancarios[key]) {
        if (!aNumero(t.monto)) continue;
        if (!t.transaccion.trim()) return sinReferencia;
        if (!cuentaBancaria(t)) return `Selecciona la cuenta de banco de cada ${etiqueta}.`;
      }
    }
    return null;
  };

  // Formas bancarias: se guarda su número (transacción, boleta, referencia) y la cuenta a la que entró.
  const formasBancarias = (key) =>
    bancarios[key]
      .filter((t) => aNumero(t.monto))
      .map((t) => ({
        forma: BANCARIOS[key].forma,
        monto: aNumero(t.monto),
        transaccion: t.transaccion.trim(),
        cuentaDeposito: cuentaBancaria(t),
      }));

  // Formas de pago con monto, en el formato de COBRO_PAGO_DET.
  const formasDelPago = () => [
    ...cheques
      .filter((c) => aNumero(c.monto))
      .map((c) => ({
        forma: 'CHEQUE',
        monto: aNumero(c.monto),
        numeroCheque: c.numero.trim(),
        banco: c.banco.trim() || null,
        cuenta: c.cuenta.trim(),
        fecha: c.fecha,
      })),
    ...(montos.efectivo ? [{ forma: 'EFECTIVO', monto: montos.efectivo }] : []),
    ...CLAVES_BANCARIAS.flatMap((key) => formasBancarias(key)),
  ];

  // Lo que entra en cada cuenta con las formas capturadas: [{ cuenta, monto, formas }], en orden de
  // aparición (formas: 'EFECTIVO', 'CHEQUE', ... que van a esa cuenta).
  const porCuenta = (() => {
    const m = new Map();
    for (const f of formasDelPago()) {
      const c = cuentaDeForma(f, cuentaPrincipal, cuentaEfectivo);
      if (!c) continue;
      const actual = m.get(claveCuenta(c)) ?? { cuenta: c, monto: 0, formas: [] };
      m.set(claveCuenta(c), { ...actual, monto: actual.monto + f.monto, formas: [...actual.formas, f.forma] });
    }
    return [...m.values()];
  })();
  const variasCuentas = porCuenta.length > 1;

  const guardar = async () => {
    setGuardando(true);
    try {
      const { id, recibo } = await registrarPago({
        cliente: cliente.codigo,
        ruta,
        compania: documento.compania,
        moneda,
        cuentaPrincipal,
        cuentaEfectivo,
        notas,
        formas: formasDelPago(),
        documentos: documentos.map((d, i) => ({
          codTipo: d.codTipo,
          documento: d.documento,
          saldoAnterior: d.saldo,
          saldoServidor: moneda === 'Dólar' ? d.saldoServidorDolar : d.saldoServidorLocal,
          monto: aplicados[i],
        })),
      });
      onPagado?.({
        idPago: id,
        recibo,
        pagado,
        saldoPendiente: Math.max(0, saldoPendiente),
        documentos: documentos.filter((_, i) => aplicados[i] > EPS).map((d) => d.documento),
      });
    } catch (e) {
      Alert.alert('No se pudo guardar el pago', e?.message || 'Error al insertar en la base local.');
      setGuardando(false);
    }
  };

  const confirmar = () => {
    if (guardando) return;
    const error = validar();
    if (error) {
      Alert.alert('Revisa el pago', error);
      return;
    }
    const formas = [
      ...formasUsadas.map((m) => `• ${m.label}: ${formatMonto(montos[m.key])}`),
      ...(porCuenta.length
        ? ['', variasCuentas ? 'Por cuenta:' : 'Cuenta:', ...porCuenta.map((x) => `• ${nombreCuenta(x.cuenta)}: ${formatMonto(x.monto)}`)]
        : []),
    ].join('\n');
    const mensaje = varios
      ? [
          `Un recibo por ${formatMonto(pagado)} para ${documentos.length} documentos:`,
          ...documentos
            .map((d, i) => [d, aplicados[i]])
            .filter(([, a]) => a > EPS)
            .map(([d, a]) => `• ${d.documento}: ${formatMonto(a)}${d.saldo - a > EPS ? ` (quedan ${formatMonto(d.saldo - a)})` : ' (cancelado)'}`),
        ].join('\n')
      : completo
        ? `Se paga el documento ${documento.documento} por completo (${formatMonto(pagado)}).`
        : `Abono de ${formatMonto(pagado)} al documento ${documento.documento}.\nQuedarán pendientes ${formatMonto(saldoPendiente)}.`;
    Alert.alert(completo ? 'Confirmar pago' : 'Confirmar abono', `${mensaje}\n\n${formas}`, [
      { text: 'Cancelar', style: 'cancel' },
      { text: completo ? 'Pagar' : 'Abonar', onPress: guardar },
    ]);
  };

  // Formas bancarias (transferencia, depósito, Transfer 365, link de pago): una lista (como los
  // cheques), cada una con su monto, su referencia y la cuenta de la empresa a la que entró.
  // "Completar" llena la última.
  const renderBancario = (key) => {
    const { titulo, etiqueta, referencia, soloDigitos } = BANCARIOS[key];
    const lista = bancarios[key];
    const setLista = setBancario(key);
    const ultimo = lista[lista.length - 1];
    const cambiar = (id, campo, valor) => setLista((l) => l.map((x) => (x.id === id ? { ...x, [campo]: valor } : x)));
    const faltaUltimo = Math.max(0, saldoDocumento - (pagado - aNumero(ultimo.monto)));
    return (
      <>
        <Valor label="Total a pagar" valor={saldoTotal} />
        {lista.map((x, i) => (
          <View key={x.id} style={styles.cheque}>
            <View style={styles.chequeHeader}>
              <Text style={styles.chequeTitulo}>{titulo} {i + 1}</Text>
              {lista.length > 1 ? (
                <Pressable hitSlop={10} onPress={() => setLista((l) => l.filter((y) => y.id !== x.id))}>
                  <Feather name="trash-2" size={18} color={colors.primary} />
                </Pressable>
              ) : null}
            </View>
            <View style={styles.fila}>
              <Campo
                label={`Monto ${etiqueta}`}
                value={x.monto}
                onChangeText={(v) => cambiar(x.id, 'monto', v)}
                placeholder="0.00"
                keyboardType="decimal-pad"
              />
              <Campo
                label={referencia}
                value={x.transaccion}
                onChangeText={(v) => cambiar(x.id, 'transaccion', limpiarReferencia(v, soloDigitos))}
                keyboardType={soloDigitos ? 'number-pad' : 'default'}
              />
            </View>
            <CuentaBancoSelect
              label={x.cuenta || !cuentaBancaria(x) ? 'Cuenta a la que entró' : 'Cuenta a la que entró (la principal)'}
              cuentas={cuentasElegibles}
              value={cuentaBancaria(x)?.clave ?? null}
              onChange={(c) => cambiar(x.id, 'cuenta', c)}
            />
          </View>
        ))}
        <View style={styles.fila}>
          <Pressable
            onPress={() => setLista((l) => [...l, bancariaVacia()])}
            style={({ pressed }) => [styles.agregar, pressed && styles.pressed]}
          >
            <Feather name="plus" size={16} color={colors.primary} />
            <Text style={styles.agregarText}>Agregar {etiqueta}</Text>
          </Pressable>
        </View>
        <Completar disabled={faltaUltimo <= EPS} onPress={() => cambiar(ultimo.id, 'monto', aTexto(faltaUltimo))} />
        <View style={styles.fila}>
          <Valor label="Saldo restante" valor={saldoRestante} alerta={saldoRestante < -EPS} />
          <Valor label="Saldo pendiente" valor={saldoPendiente} alerta={saldoPendiente < -EPS} />
        </View>
      </>
    );
  };

  const renderMetodo = () => {
    switch (metodo) {
      case 'cheques':
        return (
          <>
            {cheques.map((c, i) => (
              <View key={c.id} style={styles.cheque}>
                <View style={styles.chequeHeader}>
                  <Text style={styles.chequeTitulo}>Cheque {i + 1}</Text>
                  {cheques.length > 1 ? (
                    <Pressable hitSlop={10} onPress={() => setCheques((lista) => lista.filter((x) => x.id !== c.id))}>
                      <Feather name="trash-2" size={18} color={colors.primary} />
                    </Pressable>
                  ) : null}
                </View>
                <View style={styles.fila}>
                  <Campo label="Número de cheque" value={c.numero} onChangeText={(v) => cambiarCheque(c.id, 'numero', v)} keyboardType="number-pad" />
                  <Campo label="Banco del cheque" value={c.banco} onChangeText={(v) => cambiarCheque(c.id, 'banco', v)} />
                </View>
                <Campo label="Número de cuenta" value={c.cuenta} onChangeText={(v) => cambiarCheque(c.id, 'cuenta', v)} keyboardType="number-pad" />
                <View style={styles.fila}>
                  <Campo label="Fecha" value={c.fecha} onChangeText={(v) => cambiarCheque(c.id, 'fecha', v)} placeholder="DD/MM/AAAA" />
                  <Campo label="Monto" value={c.monto} onChangeText={(v) => cambiarCheque(c.id, 'monto', v)} placeholder="0.00" keyboardType="decimal-pad" />
                </View>
              </View>
            ))}
            <View style={styles.fila}>
              <Pressable
                onPress={() => setCheques((lista) => [...lista, chequeVacio()])}
                style={({ pressed }) => [styles.agregar, pressed && styles.pressed]}
              >
                <Feather name="plus" size={16} color={colors.primary} />
                <Text style={styles.agregarText}>Agregar cheque</Text>
              </Pressable>
            </View>
            <Completar
              disabled={Math.max(0, saldoDocumento - (pagado - aNumero(cheques[cheques.length - 1].monto))) <= EPS}
              onPress={completarCheques}
            />
            <View style={styles.fila}>
              <Valor label="Total de cheques" valor={montos.cheques} fuerte />
              <Valor label="Saldo pendiente" valor={saldoPendiente} alerta={saldoPendiente < -EPS} />
            </View>
          </>
        );
      case 'efectivo':
        return (
          <>
            <View style={styles.fila}>
              <Valor label="Total a pagar" valor={totalAPagar} />
              <Campo label="Monto efectivo" value={efectivo} onChangeText={setEfectivo} placeholder="0.00" keyboardType="decimal-pad" />
            </View>
            <Completar
              disabled={faltaSin('efectivo') <= EPS}
              onPress={() => setEfectivo(aTexto(faltaSin('efectivo')))}
            />
            <View style={styles.fila}>
              <Valor label="Saldo restante" valor={saldoRestante} alerta={saldoRestante < -EPS} />
              <Valor label="Saldo pendiente" valor={saldoPendiente} alerta={saldoPendiente < -EPS} />
            </View>
          </>
        );
      default:
        return renderBancario(metodo);
    }
  };

  // Avance del pago sobre el saldo del documento (0..1).
  const avance = saldoDocumento > 0 ? Math.min(1, pagado / saldoDocumento) : 0;

  return (
    <View style={[styles.root, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
      <StatusBar style="dark" />
      <CenteredHeader info={'Registra el pago del documento: elige la cuenta principal del recibo y escribe el monto en cada forma de pago. Puedes combinar formas, repartir transferencias, depósitos, Transfer 365 y links de pago en varias cuentas o abonar solo una parte.'} title="Pagar" onBack={onBack} />

      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.infoCard}>
          <Text style={styles.clientName} numberOfLines={1}>{cliente.nombre}</Text>
          <Text style={styles.clientMeta}>
            {varios ? `${documentos.length} documentos` : `Documento ${documento.documento}`} · Moneda {moneda}
          </Text>
          {varios ? (
            <Text style={styles.clientMeta} numberOfLines={2}>
              {documentos.map((d) => d.documento).join(', ')}
            </Text>
          ) : null}
          <View style={styles.saldoDoc}>
            <Text style={styles.saldoLabel}>{varios ? 'SALDO DE LOS DOCUMENTOS' : 'SALDO DEL DOCUMENTO'}</Text>
            <Text style={styles.saldoDocValor}>{formatMonto(saldoDocumento)}</Text>
            {abonadoAntes > 0 ? (
              <Text style={styles.saldoNota}>Ya tiene {formatMonto(abonadoAntes)} abonados en este equipo</Text>
            ) : null}
          </View>
          <View style={styles.saldoTotalFila}>
            <Text style={styles.saldoTotalLabel}>Saldo total del cliente</Text>
            <Text style={styles.saldoTotalValor}>{formatMonto(saldoTotal)}</Text>
          </View>
        </View>

        {pidePrincipal ? (
          <View style={styles.card}>
            <CuentaBancoSelect
              label={cuentaEfectivo ? 'Cuenta principal del recibo (cheques)' : 'Cuenta principal del recibo'}
              cuentas={cuentasElegibles}
              value={cuentaPrincipal?.clave ?? null}
              onChange={setCuentaPrincipal}
            />
            <Text style={styles.lineaDetalle}>
              {cuentaEfectivo
                ? 'Donde se depositarán los cheques. Las transferencias, depósitos, Transfer 365 y links de pago entran aquí, salvo que les elijas otra cuenta. El efectivo no necesita cuenta.'
                : 'Donde se depositarán el efectivo y los cheques. Las transferencias, depósitos, Transfer 365 y links de pago entran aquí, salvo que les elijas otra cuenta.'}
            </Text>
          </View>
        ) : null}
        {cuentaEfectivo && (metodo === 'efectivo' || montos.efectivo > 0) ? (
          <View style={styles.cuentaFormas}>
            <Feather name="dollar-sign" size={14} color={colors.primaryDark} />
            <Text style={styles.cuentaFormasTexto}>
              El efectivo no necesita cuenta: se registra en {nombreCuenta(cuentaEfectivo)}
            </Text>
          </View>
        ) : null}

        <Text style={styles.seccion}>Formas de pago</Text>
        <Text style={styles.ayuda}>
          Puedes combinar varias formas y pagar solo una parte (abono); lo que falte queda pendiente.
        </Text>
        <View style={styles.metodos}>
          {METODOS.map((m) => {
            const activo = m.key === metodo;
            const usado = montos[m.key] > 0;
            return (
              <Pressable
                key={m.key}
                onPress={() => setMetodo(m.key)}
                style={({ pressed }) => [styles.metodo, activo && styles.metodoActivo, pressed && styles.pressed]}
              >
                <View style={styles.metodoTop}>
                  <Feather name={m.icon} size={18} color={activo ? colors.onPrimary : colors.textMuted} />
                  {usado ? (
                    <Feather name="check-circle" size={16} color={activo ? colors.onPrimary : colors.success} />
                  ) : null}
                </View>
                <Text style={[styles.metodoText, activo && styles.metodoTextActivo]} numberOfLines={1}>
                  {m.label}
                </Text>
                <Text style={[styles.metodoMonto, activo && styles.metodoTextActivo]} numberOfLines={1}>
                  {usado ? formatMonto(montos[m.key]) : '—'}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <View style={styles.card}>{renderMetodo()}</View>

        {varios ? (
          <View style={styles.card}>
            <View style={styles.cardHeader}>
              <Text style={styles.cardTitulo}>Reparto por documento</Text>
              <View style={styles.tag}>
                <Text style={styles.tagText}>{reparto ? 'MANUAL' : 'AUTOMÁTICO'}</Text>
              </View>
            </View>
            <Text style={styles.lineaDetalle}>
              {reparto
                ? 'Escribe cuánto se abona a cada documento: la suma debe ser igual al total pagado.'
                : 'Lo pagado se aplica en orden: cada documento se cancela antes de pasar al siguiente. Puedes cambiar los montos.'}
            </Text>
            {documentos.map((d, i) => {
              const queda = d.saldo - aplicados[i];
              return (
                <View key={claveDoc(d)} style={styles.repartoFila}>
                  <View style={styles.lineaTextos}>
                    <Text style={styles.lineaLabel}>{d.documento}</Text>
                    <Text style={styles.lineaDetalle}>Saldo {formatMonto(d.saldo)}</Text>
                    <Text style={[styles.lineaDetalle, queda < -EPS && styles.textoAlerta]}>
                      {queda <= EPS && queda >= -EPS ? 'Queda cancelado' : `Quedan ${formatMonto(queda)}`}
                    </Text>
                  </View>
                  <TextInput
                    value={reparto ? reparto[claveDoc(d)] ?? '' : aTexto(aplicados[i])}
                    onChangeText={(v) => cambiarReparto(d, v)}
                    placeholder="0.00"
                    placeholderTextColor={colors.textDisabled}
                    keyboardType="decimal-pad"
                    style={[styles.input, styles.repartoInput]}
                  />
                </View>
              );
            })}
            <View style={styles.separador} />
            <View style={styles.linea}>
              <Text style={[styles.lineaLabel, styles.lineaTextos]}>Repartido</Text>
              <Text
                style={[
                  styles.lineaMonto,
                  Math.abs(totalAplicado - pagado) > EPS && styles.textoAlerta,
                ]}
              >
                {formatMonto(totalAplicado)} de {formatMonto(pagado)}
              </Text>
            </View>
            {reparto ? (
              <Pressable
                onPress={() => setReparto(null)}
                style={({ pressed }) => [styles.completar, pressed && styles.pressed]}
              >
                <Feather name="refresh-cw" size={14} color={colors.primary} />
                <Text style={styles.completarText}>Repartir automático</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}

        {formasUsadas.length ? (
          <View style={styles.card}>
            <View style={styles.cardHeader}>
              <Text style={styles.cardTitulo}>Desglose del pago</Text>
              {formasUsadas.length > 1 ? (
                <View style={styles.tag}>
                  <Text style={styles.tagText}>HÍBRIDO</Text>
                </View>
              ) : null}
            </View>
            {cheques
              .filter((c) => aNumero(c.monto))
              .map((c) => (
                <LineaMonto
                  key={c.id}
                  label="Cheque"
                  detalle={detalleCheque(c)}
                  monto={aNumero(c.monto)}
                />
              ))}
            {montos.efectivo ? <LineaMonto label="Efectivo" monto={montos.efectivo} /> : null}
            {CLAVES_BANCARIAS.flatMap((key) =>
              bancarios[key]
                .filter((x) => aNumero(x.monto))
                .map((x) => (
                  <LineaMonto
                    key={x.id}
                    label={BANCARIOS[key].titulo}
                    detalle={[detalleBancario(BANCARIOS[key].forma, x.transaccion), variasCuentas ? nombreCuenta(cuentaBancaria(x)) : null]
                      .filter(Boolean)
                      .join(' · ')}
                    monto={aNumero(x.monto)}
                  />
                ))
            )}
            <View style={styles.separador} />
            <LineaMonto label="Total pagado" monto={pagado} fuerte />
            {porCuenta.length ? (
              <>
                <View style={styles.separador} />
                <Text style={styles.lineaDetalle}>
                  {variasCuentas ? 'Por cuenta (se envía un depósito por cuenta, mismo recibo)' : 'Cuenta del recibo'}
                </Text>
                {porCuenta.map((x) => (
                  <LineaMonto
                    key={claveCuenta(x.cuenta)}
                    label={nombreCuenta(x.cuenta)}
                    monto={x.monto}
                  />
                ))}
              </>
            ) : null}
          </View>
        ) : null}

        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <Text style={styles.cardTitulo}>Notas del recibo</Text>
            <Text style={styles.lineaDetalle}>
              {notas.length}/{MAX_NOTAS_RECIBO}
            </Text>
          </View>
          <TextInput
            value={notas}
            onChangeText={setNotas}
            placeholder="Opcional: observaciones del cobro"
            placeholderTextColor={colors.textDisabled}
            maxLength={MAX_NOTAS_RECIBO}
            multiline
            style={styles.notas}
          />
        </View>

        {abonos.length ? (
          <View style={styles.card}>
            <Text style={styles.cardTitulo}>Abonos anteriores</Text>
            {abonos.map((a) => (
              <Pressable
                key={a.id}
                onPress={() => onVerRecibo?.(a.id)}
                disabled={!onVerRecibo}
                style={({ pressed }) => [styles.abono, pressed && styles.pressed]}
              >
                <LineaMonto
                  label={`${a.recibo ? `Recibo ${a.recibo} · ` : ''}${formatFechaHora(a.fecha)}`}
                  detalle={a.formas.map((f) => FORMAS_PAGO[f.forma] ?? f.forma).join(' + ')}
                  monto={a.monto}
                  fuerte
                />
                {a.saldoNuevo != null ? (
                  <Text style={styles.lineaDetalle}>Saldo después del abono: {formatMonto(Math.max(0, a.saldoNuevo))}</Text>
                ) : null}
              </Pressable>
            ))}
          </View>
        ) : null}
      </ScrollView>

      <View style={styles.footer}>
        <View style={styles.totales}>
          <View>
            <Text style={styles.saldoLabel}>TOTAL A PAGAR</Text>
            <Text style={styles.totalValor}>{formatMonto(totalAPagar)}</Text>
          </View>
          <View style={styles.totalDerecha}>
            <Text style={styles.saldoLabel}>SALDO PENDIENTE</Text>
            <Text style={[styles.totalValor, saldoPendiente < -EPS && styles.textoAlerta]}>
              {formatMonto(saldoPendiente)}
            </Text>
          </View>
        </View>
        <View style={styles.barra}>
          <View style={[styles.barraAvance, { width: `${avance * 100}%` }]} />
        </View>
        <Text style={styles.pagadoText}>
          Pagado {formatMonto(pagado)}
          {pagado > 0 && !completo && saldoPendiente > 0 ? ' · Abono parcial' : ''}
          {completo ? ' · Pago completo' : ''}
        </Text>
        <Pressable
          onPress={confirmar}
          disabled={guardando}
          style={({ pressed }) => [styles.payButton, guardando && styles.deshabilitado, pressed && styles.pressed]}
        >
          {guardando ? (
            <ActivityIndicator size="small" color={colors.onPrimary} />
          ) : (
            <Feather name="check" size={22} color={colors.onPrimary} />
          )}
          <Text style={styles.payText}>{pagado > 0 && !completo ? 'Abonar' : 'Pagar'}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
  content: { padding: spacing.md, gap: spacing.md },
  infoCard: {
    backgroundColor: colors.background,
    borderRadius: radius.md,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  clientName: { fontSize: 15, fontWeight: '700', color: colors.text },
  clientMeta: { fontSize: 12, color: colors.textMuted, marginTop: 2 },
  saldoDoc: {
    alignItems: 'center',
    marginTop: spacing.md,
    paddingTop: spacing.sm + 4,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  saldoLabel: { fontSize: 11, fontWeight: '700', letterSpacing: 0.5, color: colors.textMuted },
  saldoDocValor: { fontSize: 28, fontWeight: '800', color: colors.text, marginTop: 2 },
  saldoNota: { fontSize: 11, color: colors.success, marginTop: 2, fontWeight: '600' },
  saldoTotalFila: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: spacing.sm + 4,
    backgroundColor: colors.surface,
    borderRadius: radius.sm + 2,
    paddingHorizontal: spacing.sm + 4,
    paddingVertical: spacing.sm,
  },
  saldoTotalLabel: { fontSize: 12, color: colors.textMuted },
  saldoTotalValor: { fontSize: 14, fontWeight: '700', color: colors.text },
  seccion: { fontSize: 14, fontWeight: '700', color: colors.text, marginBottom: -spacing.sm },
  ayuda: { fontSize: 12, color: colors.textMuted, marginBottom: -spacing.xs },
  metodos: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  metodo: {
    flexBasis: '47%',
    flexGrow: 1,
    backgroundColor: colors.background,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.sm + 4,
    gap: 2,
  },
  metodoActivo: { backgroundColor: colors.primary, borderColor: colors.primary },
  metodoTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  metodoText: { fontSize: 14, fontWeight: '700', color: colors.text, marginTop: 4 },
  metodoMonto: { fontSize: 12, color: colors.textMuted },
  metodoTextActivo: { color: colors.onPrimary },
  card: {
    backgroundColor: colors.background,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    gap: spacing.sm + 4,
  },
  cardHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  cardTitulo: { fontSize: 14, fontWeight: '700', color: colors.text },
  tag: {
    backgroundColor: colors.primarySoft,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 3,
  },
  tagText: { fontSize: 11, fontWeight: '700', color: colors.primaryDark },
  fila: { flexDirection: 'row', gap: spacing.sm },
  campo: { flex: 1 },
  campoLabel: { fontSize: 12, color: colors.textMuted, marginBottom: spacing.xs },
  input: {
    height: 44,
    borderRadius: radius.sm + 2,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.sm + 2,
    fontSize: 14,
    color: colors.text,
  },
  inputFocused: { borderColor: colors.primary, backgroundColor: colors.background },
  notas: {
    minHeight: 64,
    borderRadius: radius.sm + 2,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: spacing.sm,
    fontSize: 14,
    color: colors.text,
    textAlignVertical: 'top',
  },
  readonly: {
    height: 44,
    borderRadius: radius.sm + 2,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.sm + 2,
    justifyContent: 'center',
  },
  readonlyFuerte: { backgroundColor: colors.primarySoft },
  readonlyText: { fontSize: 14, fontWeight: '600', color: colors.text },
  readonlyTextFuerte: { fontWeight: '800', color: colors.primaryDark },
  textoAlerta: { color: '#A31A13' },
  completar: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: spacing.xs + 2,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.primarySoft,
  },
  completarText: { fontSize: 12, fontWeight: '700', color: colors.primaryDark },
  cheque: {
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    padding: spacing.sm + 4,
    gap: spacing.sm + 2,
  },
  chequeHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  chequeTitulo: { fontSize: 13, fontWeight: '700', color: colors.text },
  agregar: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs + 2,
    height: 40,
    borderRadius: radius.md,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.primary,
  },
  agregarText: { fontSize: 14, fontWeight: '600', color: colors.primary },
  linea: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  lineaTextos: { flex: 1 },
  lineaLabel: { fontSize: 14, color: colors.text },
  lineaDetalle: { fontSize: 12, color: colors.textMuted, marginTop: 1 },
  lineaMonto: { fontSize: 14, fontWeight: '600', color: colors.text },
  lineaFuerte: { fontWeight: '800' },
  separador: { height: 1, backgroundColor: colors.border },
  cuentaFormas: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs + 2,
    alignSelf: 'flex-start',
    backgroundColor: colors.primarySoft,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 4,
  },
  cuentaFormasTexto: { fontSize: 12, fontWeight: '700', color: colors.primaryDark, flexShrink: 1 },
  repartoFila: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  repartoInput: { width: 120, textAlign: 'right' },
  abono: {
    backgroundColor: colors.surface,
    borderRadius: radius.sm + 2,
    padding: spacing.sm + 2,
  },
  footer: {
    padding: spacing.md,
    gap: spacing.sm,
    backgroundColor: colors.background,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  totales: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.sm },
  totalDerecha: { alignItems: 'flex-end' },
  totalValor: { fontSize: 20, fontWeight: '800', color: colors.text, marginTop: 1 },
  barra: { height: 6, borderRadius: radius.pill, backgroundColor: colors.surface, overflow: 'hidden' },
  barraAvance: { height: '100%', backgroundColor: colors.success },
  pagadoText: { fontSize: 12, color: colors.textMuted },
  payButton: {
    height: 48,
    borderRadius: radius.md,
    backgroundColor: colors.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  payText: { fontSize: 15, fontWeight: '700', color: colors.onPrimary },
  deshabilitado: { opacity: 0.5 },
  pressed: { opacity: 0.7 },
});
