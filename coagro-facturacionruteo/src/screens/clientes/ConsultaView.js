import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';

import CenteredHeader from '../../components/ui/CenteredHeader';
import OptionTile from '../../components/consulta/OptionTile';
import { CONSULTAS_TAB as CONSULTAS } from '../../constants/consultas';
import { colors, radius, spacing } from '../../theme';
import { APP_VERSION } from '../../components/ui/Copyright';
import { getUltimaSincronizacion } from '../../repositories/clientes';
import { getRutaActiva } from '../../repositories/rutaActiva';

const COLUMNS = 2;
const ACCENT = colors.primary;

// Texto de la última carga de datos: "hoy 07:15 a. m.", "ayer …" o la fecha completa.
function textoSincronizacion(iso) {
  const d = iso ? new Date(iso) : null;
  if (!d || Number.isNaN(d.getTime())) return 'Sin datos cargados';
  const hora = d.toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' });
  const dia = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const dias = Math.round((dia(new Date()) - dia(d)) / 86400000);
  if (dias === 0) return `Sincronizado hoy ${hora}`;
  if (dias === 1) return `Sincronizado ayer ${hora}`;
  return `Sincronizado ${d.toLocaleDateString('es', { dateStyle: 'medium' })} ${hora}`;
}

export default function ConsultaView({ onBack, onOpenConsulta }) {
  const [ultima, setUltima] = useState(null);
  const [cargado, setCargado] = useState(false);
  const [ruta, setRuta] = useState(null);

  useEffect(() => {
    let cancelado = false;
    getUltimaSincronizacion()
      .then((v) => !cancelado && setUltima(v))
      .catch(() => {})
      .finally(() => !cancelado && setCargado(true));
    getRutaActiva()
      .then((r) => !cancelado && setRuta(r))
      .catch(() => {});
    return () => {
      cancelado = true;
    };
  }, []);

  const rows = [];
  for (let i = 0; i < CONSULTAS.length; i += COLUMNS) {
    rows.push(CONSULTAS.slice(i, i + COLUMNS));
  }

  return (
    <View style={styles.root}>
      <CenteredHeader info={'Elige qué información del cliente quieres consultar.'} title="Opciones de Consulta" onBack={onBack} />

      <View style={styles.content}>
        <View style={styles.metaRow}>
          <View style={styles.metaLeft}>
            <MaterialCommunityIcons name="shield-check" size={18} color={ACCENT} />
            <Text style={styles.metaTitle}>Módulos de Campo</Text>
          </View>
          <View style={styles.routeChip}>
            <View style={styles.routeDot} />
            <Text style={styles.routeText} numberOfLines={1}>
              {ruta ? `Ruta ${ruta.codigo} Activa` : 'Sin ruta activa'}
            </Text>
          </View>
        </View>

        <View style={styles.grid}>
          {rows.map((row, index) => (
            <View key={index} style={styles.row}>
              {row.map((option) => (
                <OptionTile
                  key={option.id}
                  {...option}
                  style={styles.cell}
                  onPress={() => onOpenConsulta?.(option)}
                />
              ))}
            </View>
          ))}
        </View>

        <View style={styles.status}>
          <View style={styles.statusIcon}>
            <MaterialCommunityIcons name="cloud-check" size={16} color={colors.onPrimary} />
          </View>
          <View style={styles.statusTexts}>
            <Text style={styles.statusTitle}>{ultima || !cargado ? 'Base Local Actualizada' : 'Base Local Vacía'}</Text>
            <Text style={styles.statusSubtitle}>
              {cargado ? textoSincronizacion(ultima) : 'Consultando…'} · Modo offline
            </Text>
          </View>
          <View style={styles.version}>
            <Text style={styles.versionText}>v{APP_VERSION}</Text>
          </View>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  content: {
    flex: 1,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    paddingBottom: spacing.md,
    gap: spacing.sm + 4,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  metaLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  metaTitle: {
    fontSize: 14,
    fontWeight: '500',
    color: colors.text,
  },
  routeChip: {
    flexDirection: 'row',
    flexShrink: 1,
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.primarySoft,
    borderWidth: 1,
    borderColor: colors.primarySoft,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 3,
  },
  routeDot: {
    width: 6,
    height: 6,
    borderRadius: radius.pill,
    backgroundColor: ACCENT,
  },
  routeText: {
    fontSize: 12,
    fontWeight: '700',
    color: ACCENT,
  },
  grid: {
    flex: 1,
    gap: spacing.sm + 2,
  },
  row: {
    flex: 1,
    flexDirection: 'row',
    gap: spacing.sm + 2,
  },
  cell: {
    flex: 1,
  },
  status: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.background,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    gap: spacing.sm + 4,
  },
  statusIcon: {
    width: 28,
    height: 28,
    borderRadius: radius.sm + 2,
    backgroundColor: colors.success,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusTexts: {
    flex: 1,
  },
  statusTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.text,
  },
  statusSubtitle: {
    fontSize: 11,
    color: colors.textMuted,
    marginTop: 1,
  },
  version: {
    backgroundColor: colors.surface,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
  },
  versionText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textMuted,
  },
});
