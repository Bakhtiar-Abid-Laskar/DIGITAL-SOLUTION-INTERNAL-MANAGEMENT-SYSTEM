import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { AppPressable } from '../components/common/AppPressable';
import { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  LayoutDashboard,
  ClipboardList,
  CalendarCheck,
  Wrench,
  Plus,
  Users,
  BarChart3,
  Package,
  Menu,
  Edit3,
  Banknote,
  DollarSign,
} from 'lucide-react-native';
import { colors, FLAT_TAB_HEIGHT, shadow } from '../tokens';

// ---------------------------------------------------------------------------
// Icon map — route name → Lucide icon
// ---------------------------------------------------------------------------
const ICONS: Record<string, React.ElementType> = {
  Dashboard:     LayoutDashboard,
  Overview:      LayoutDashboard,
  Jobs:          ClipboardList,
  'My Jobs':     Wrench,
  Attendance:    CalendarCheck,
  'New Job':     Plus,
  'Add':         Plus,
  'Update Work': Edit3,
  Users:         Users,
  Customers:     Users,
  Reports:       BarChart3,
  Inventory:     Package,
  More:          Menu,
  Salary:        Banknote,
  Payments:      Banknote,
  Sales:         DollarSign,
};

// Route names that render as the center FAB instead of a normal tab
const FAB_ROUTES = new Set(['New Job', 'Add']);

const TAB_BAR_HEIGHT = FLAT_TAB_HEIGHT; // internal sizing constant

export default function CustomTabBar({ state, descriptors, navigation }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();

  // Single unified Gravitas brand accent for active state
  const activeColor = colors.primary;

  // Safe-area bottom padding baked directly into the bar
  const safeBottom = insets.bottom;

  return (
    <View style={[styles.bar, { paddingBottom: safeBottom, minHeight: FLAT_TAB_HEIGHT + safeBottom }]}>
      {state.routes.map((route, index) => {
        const { options } = descriptors[route.key];
        const label =
          options.tabBarLabel !== undefined
            ? String(options.tabBarLabel)
            : options.title !== undefined
            ? options.title
            : route.name;

        const isFocused = state.index === index;
        const isFab = FAB_ROUTES.has(route.name);



        const Icon = ICONS[route.name] ?? ClipboardList;

        const onPress = () => {
          const event = navigation.emit({
            type: 'tabPress',
            target: route.key,
            canPreventDefault: true,
          });
          // For FAB routes: the tab listener (in ReceptionistTabs / AdminTabs)
          // calls e.preventDefault() and shows the bottom sheet.
          // We must NOT guard on isFocused here — the listener fires regardless.
          if (!isFab && !isFocused && !event.defaultPrevented) {
            navigation.navigate(route.name, route.params as any);
          }
        };

        // ── Center FAB ────────────────────────────────────────────────────
        if (isFab) {
          return (
            <View key={route.key} style={styles.fabSlot}>
              <AppPressable
                accessibilityRole="button"
                accessibilityLabel={label}
                onPress={onPress}
                style={[styles.fab, { backgroundColor: activeColor }]}
                activeOpacity={0.85}
              >
                <Icon size={26} color={colors.textInverse} strokeWidth={2.5} />
              </AppPressable>
            </View>
          );
        }

        // ── Regular tab item ──────────────────────────────────────────────
        const iconColor  = isFocused ? activeColor : colors.textMuted;
        const labelColor = isFocused ? activeColor : colors.textMuted;

        return (
          <AppPressable
            key={route.key}
            accessibilityRole="button"
            accessibilityState={isFocused ? { selected: true } : {}}
            accessibilityLabel={options.tabBarAccessibilityLabel ?? `Navigate to ${label}`}
            onPress={onPress}
            style={styles.tabItem}
            activeOpacity={0.7}
          >
            {isFocused ? <View style={styles.activeIndicator} /> : null}
            <Icon size={22} color={iconColor} strokeWidth={isFocused ? 2.5 : 2} />
            <Text style={[styles.tabLabel, isFocused && styles.tabLabelActive, { color: labelColor }]} numberOfLines={1}>
              {label}
            </Text>
          </AppPressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.borderSubtle,
    ...shadow.nav,
  },
  tabItem: {
    flex: 1,
    minHeight: FLAT_TAB_HEIGHT,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    paddingTop: 8,
    paddingBottom: 4,
    position: 'relative',
  },
  activeIndicator: {
    position: 'absolute',
    top: 0,
    width: 28,
    height: 3,
    borderBottomLeftRadius: 3,
    borderBottomRightRadius: 3,
    backgroundColor: colors.primary,
  },
  tabLabel: {
    fontSize: 10,
    fontWeight: '600',
    letterSpacing: 0.1,
  },
  tabLabelActive: {
    fontWeight: '700',
  },
  // The FAB slot takes the same flex-1 space as a regular tab so layout stays symmetric
  fabSlot: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingBottom: 4,
  },
  fab: {
    width: 56,
    height: 56,
    borderRadius: 28,
    borderWidth: 4,
    borderColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: -18,
    ...shadow.fab,
  },
});
