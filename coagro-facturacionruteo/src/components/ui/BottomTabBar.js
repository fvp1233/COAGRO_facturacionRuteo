import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Feather, MaterialCommunityIcons } from '@expo/vector-icons';
import { colors, radius, spacing } from '../../theme';

const ICON_FAMILIES = { Feather, MaterialCommunityIcons };
const ACTIVE = colors.primary;
const INACTIVE = colors.textMuted;

// items: [{ key, label, icon: { family, name }, activeIcon?, badge? }]
// badge: número > 0 que se muestra en una burbuja sobre el ícono (p. ej. pendientes por aprobar).
// Si el item define activeIcon, su estado activo es el círculo verde relleno;
// si no, se marca con la barra superior y el punto indicador.
export default function BottomTabBar({ items, activeKey, onChange }) {
  const insets = useSafeAreaInsets();

  return (
    <View style={[styles.bar, { paddingBottom: Math.max(insets.bottom, spacing.sm) }]}>
      {items.map((item) => {
        const active = item.key === activeKey;
        const filled = active && item.activeIcon;
        const icon = filled ? item.activeIcon : item.icon;
        const Icon = ICON_FAMILIES[icon.family];

        return (
          <Pressable key={item.key} style={styles.tab} onPress={() => onChange?.(item.key)}>
            {active && !filled ? <View style={styles.indicator} /> : null}
            <View style={[styles.iconWrap, filled && styles.iconWrapFilled]}>
              <Icon
                name={icon.name}
                size={filled ? 18 : 22}
                color={filled ? colors.onPrimary : active ? ACTIVE : INACTIVE}
              />
              {item.badge > 0 ? (
                <View style={styles.badge}>
                  <Text style={styles.badgeTexto}>{item.badge > 99 ? '99+' : item.badge}</Text>
                </View>
              ) : active && !filled ? (
                <View style={styles.dot} />
              ) : null}
            </View>
            <Text style={[styles.label, active && styles.labelActive]} numberOfLines={1} adjustsFontSizeToFit>
              {item.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    backgroundColor: colors.background,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    paddingTop: spacing.sm,
  },
  tab: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
  },
  indicator: {
    position: 'absolute',
    top: -spacing.sm,
    left: spacing.md,
    right: spacing.md,
    height: 3,
    borderBottomLeftRadius: 3,
    borderBottomRightRadius: 3,
    backgroundColor: ACTIVE,
  },
  iconWrap: {
    width: 32,
    height: 32,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconWrapFilled: {
    backgroundColor: ACTIVE,
    shadowColor: ACTIVE,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.35,
    shadowRadius: 6,
    elevation: 4,
    borderWidth: 3,
    borderColor: colors.primarySoft,
  },
  dot: {
    position: 'absolute',
    top: 2,
    right: 0,
    width: 9,
    height: 9,
    borderRadius: radius.pill,
    backgroundColor: ACTIVE,
    borderWidth: 1.5,
    borderColor: colors.background,
  },
  badge: {
    position: 'absolute',
    top: -4,
    left: 18,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 4,
    borderRadius: radius.pill,
    backgroundColor: ACTIVE,
    borderWidth: 1.5,
    borderColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeTexto: {
    fontSize: 10,
    fontWeight: '800',
    color: colors.onPrimary,
  },
  label: {
    fontSize: 12,
    fontWeight: '600',
    color: INACTIVE,
  },
  labelActive: {
    color: ACTIVE,
    fontWeight: '700',
  },
});
