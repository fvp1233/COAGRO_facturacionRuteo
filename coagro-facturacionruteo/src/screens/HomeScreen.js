import { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Feather } from '@expo/vector-icons';

import ModuleCard from '../components/home/ModuleCard';
import RutaActivaPicker from '../components/rutas/RutaActivaPicker';
import Copyright from '../components/ui/Copyright';
import { MODULES } from '../constants/modules';
import { getAvisosReasignacion, getRutaActiva, getRutasHandheld, setRutaActiva } from '../repositories/rutaActiva';
import { readConfig } from '../services/localConfig';
import { colors, radius, spacing } from '../theme';

const COLUMNS = 2;

// demo / onSalirDemo: DEMO (temporal) del supervisor viendo la app como vendedor: franja arriba con
// el botón para volver a su vista.
export default function HomeScreen({ onOpenModule, onLogout, demo = false, onSalirDemo }) {
  const insets = useSafeAreaInsets();
  const [rutas, setRutas] = useState([]);
  const [rutaActiva, setRutaActivaState] = useState(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [handheld, setHandheld] = useState(null);
  // Rutas reasignadas (prestadas por un supervisor): vigencia y documentos sin enviar.
  const [avisos, setAvisos] = useState([]);

  // Handheld configurada en este equipo (JSON de la pantalla de Conexión).
  useEffect(() => {
    let cancelado = false;
    readConfig().then((config) => {
      if (!cancelado) setHandheld(config?.connection?.handheld ?? null);
    });
    return () => {
      cancelado = true;
    };
  }, []);

  // Ruta activa: con una sola ruta se usa esa; con varias y ninguna elegida, se pide elegir.
  useEffect(() => {
    let cancelado = false;
    (async () => {
      const lista = await getRutasHandheld();
      const activa = await getRutaActiva(lista);
      const avisosRuta = await getAvisosReasignacion().catch(() => []);
      if (cancelado) return;
      setRutas(lista);
      setRutaActivaState(activa);
      setAvisos(avisosRuta);
    })().catch(() => {
      // sin base local aún: no hay rutas que mostrar
    });
    return () => {
      cancelado = true;
    };
  }, []);

  const debeElegir = rutas.length > 1 && !rutaActiva;

  const elegirRuta = async (ruta) => {
    await setRutaActiva(ruta.codigo);
    setRutaActivaState(ruta);
    setPickerOpen(false);
  };

  const rows = [];
  for (let i = 0; i < MODULES.length; i += COLUMNS) {
    rows.push(MODULES.slice(i, i + COLUMNS));
  }

  return (
    <View
      style={[
        styles.root,
        { paddingTop: insets.top + spacing.sm, paddingBottom: insets.bottom + spacing.md },
      ]}
    >
      <StatusBar style="dark" />

      {demo ? (
        <View style={styles.demo}>
          <Feather name="eye" size={16} color={colors.primaryDark} />
          <Text style={styles.demoTexto}>
            Modo demo (supervisor): lo que registres se envía con el correlativo de esta tablet.
          </Text>
          <Pressable
            onPress={onSalirDemo}
            hitSlop={8}
            style={({ pressed }) => [styles.demoBoton, pressed && styles.pressed]}
          >
            <Text style={styles.demoBotonTexto}>Salir</Text>
          </Pressable>
        </View>
      ) : null}

      <View style={styles.topBar}>
        <Pressable
          onPress={() => setMenuOpen(true)}
          hitSlop={8}
          accessibilityLabel="Más opciones"
          style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
        >
          <Feather name="more-vertical" size={18} color={colors.text} />
        </Pressable>
      </View>

      {avisos.map((a) => (
        <AvisoReasignada key={a.ruta} aviso={a} />
      ))}

      <View style={styles.grid}>
        {rows.map((row, index) => (
          <View key={index} style={styles.row}>
            {row.map((module) => (
              <ModuleCard
                key={module.id}
                {...module}
                style={styles.cell}
                onPress={() => onOpenModule?.(module)}
              />
            ))}
          </View>
        ))}
      </View>

      <Copyright />

      <RutaActivaPicker
        visible={debeElegir || pickerOpen}
        rutas={rutas}
        actual={rutaActiva}
        obligatorio={debeElegir}
        onSelect={elegirRuta}
        onClose={() => setPickerOpen(false)}
      />

      <Modal visible={menuOpen} transparent animationType="fade" onRequestClose={() => setMenuOpen(false)}>
        <Pressable style={styles.menuBackdrop} onPress={() => setMenuOpen(false)}>
          <View style={[styles.menu, { top: insets.top + spacing.sm + 44 }]}>
            {/* Informativo: la handheld configurada en este equipo. */}
            <View style={styles.menuItem}>
              <Feather name="smartphone" size={16} color={colors.textMuted} />
              <View style={styles.menuTexts}>
                <Text style={styles.menuDetail}>Handheld</Text>
                <Text style={styles.menuText} numberOfLines={1}>{handheld ?? 'Sin configurar'}</Text>
              </View>
            </View>
            <View style={styles.menuDivider} />
            {rutas.length > 1 ? (
              <Pressable
                onPress={() => {
                  setMenuOpen(false);
                  setPickerOpen(true);
                }}
                style={({ pressed }) => [styles.menuItem, pressed && styles.menuItemPressed]}
              >
                <Feather name="map-pin" size={16} color={colors.text} />
                <View style={styles.menuTexts}>
                  <Text style={styles.menuText}>Cambiar ruta</Text>
                  {rutaActiva ? (
                    <Text style={styles.menuDetail} numberOfLines={1}>{rutaActiva.label}</Text>
                  ) : null}
                </View>
              </Pressable>
            ) : null}
            <Pressable
              onPress={() => {
                setMenuOpen(false);
                onLogout?.();
              }}
              style={({ pressed }) => [styles.menuItem, pressed && styles.menuItemPressed]}
            >
              <Feather name="log-out" size={16} color={colors.error} />
              <Text style={[styles.menuText, styles.menuDanger]}>Cerrar sesión</Text>
            </Pressable>
          </View>
        </Pressable>
      </Modal>
    </View>
  );
}

// Aviso de una ruta reasignada: hasta cuándo se puede trabajar y, si quedan documentos sin enviar,
// que se envíen antes de esa fecha (después la ruta desaparece del equipo).
function AvisoReasignada({ aviso: a }) {
  const urgente = a.vencida || a.pendientes > 0;
  const docs = `${a.pendientes} ${a.pendientes === 1 ? 'documento' : 'documentos'} sin enviar`;
  let texto;
  if (a.vencida) {
    texto = `La reasignación de la ruta ${a.ruta} terminó${a.hastaTexto ? ` el ${a.hastaTexto}` : ''} y quedan ${docs}. Envíalos ya en Datos o avisa a tu supervisor.`;
  } else if (a.pendientes > 0) {
    texto = `Ruta ${a.ruta} reasignada hasta ${a.hastaTexto || '—'}: tienes ${docs} de esta ruta. Envíalos en Datos antes de esa fecha.`;
  } else {
    texto = `Ruta ${a.ruta}${a.descripcion ? ` (${a.descripcion})` : ''} reasignada hasta ${a.hastaTexto || '—'}.`;
  }
  return (
    <View style={[styles.reasignada, urgente && styles.reasignadaUrgente]}>
      <Feather name={urgente ? 'alert-triangle' : 'repeat'} size={16} color={urgente ? colors.error : colors.warning} />
      <Text style={[styles.reasignadaTexto, urgente && styles.reasignadaTextoUrgente]}>{texto}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  reasignada: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: '#FEF1E0',
    borderRadius: radius.md,
    paddingHorizontal: spacing.sm + 4,
    paddingVertical: spacing.sm,
    marginBottom: spacing.sm,
  },
  reasignadaUrgente: { backgroundColor: colors.errorSoft },
  reasignadaTexto: { flex: 1, fontSize: 12, fontWeight: '600', color: colors.warning },
  reasignadaTextoUrgente: { color: colors.error },
  demo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.primarySoft,
    borderRadius: radius.md,
    paddingHorizontal: spacing.sm + 4,
    paddingVertical: spacing.sm,
    marginBottom: spacing.sm,
  },
  demoTexto: { flex: 1, fontSize: 12, fontWeight: '600', color: colors.primaryDark },
  demoBoton: {
    backgroundColor: colors.primary,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.sm + 4,
    paddingVertical: 6,
  },
  demoBotonTexto: { fontSize: 12, fontWeight: '700', color: colors.onPrimary },
  root: {
    flex: 1,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.md,
  },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    marginBottom: spacing.md,
  },
  iconButton: {
    width: 38,
    height: 38,
    borderRadius: radius.pill,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.7,
  },
  menuBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.15)',
  },
  menu: {
    position: 'absolute',
    right: spacing.md,
    minWidth: 200,
    maxWidth: 280,
    backgroundColor: colors.background,
    borderRadius: radius.md,
    paddingVertical: spacing.xs,
    borderWidth: 1,
    borderColor: colors.border,
    shadowColor: colors.text,
    shadowOpacity: 0.12,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm + 2,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 4,
  },
  menuDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.border,
    marginVertical: spacing.xs,
  },
  menuItemPressed: {
    backgroundColor: colors.surface,
  },
  menuTexts: {
    flexShrink: 1,
  },
  menuText: {
    fontSize: 15,
    color: colors.text,
  },
  menuDetail: {
    fontSize: 12,
    color: colors.textMuted,
    marginTop: 1,
  },
  menuDanger: {
    color: colors.error,
    fontWeight: '600',
  },
  grid: {
    flex: 1,
    gap: spacing.md,
  },
  row: {
    flex: 1,
    flexDirection: 'row',
    gap: spacing.md,
  },
  cell: {
    flex: 1,
  },
});
