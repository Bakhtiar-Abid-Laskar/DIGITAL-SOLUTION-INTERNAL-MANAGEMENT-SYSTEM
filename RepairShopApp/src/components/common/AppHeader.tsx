import React from 'react';
import { View, Text, StyleSheet, Image } from 'react-native';
import { AppPressable } from './AppPressable';
import { ChevronLeft, Bell } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { colors, typography, radius, spacing } from '../../tokens';

interface AppHeaderProps {
  title?: string;
  showBack?: boolean;
  leftIcon?: React.ReactNode;
  onLeftPress?: () => void;
  leftAccessibilityLabel?: string;
  rightIcon?: React.ReactNode;
  rightLabel?: string;
  onRightPress?: () => void;
  rightAccessibilityLabel?: string;
  isDashboard?: boolean;
  unreadCount?: number;
}

function renderInverseIcon(icon: React.ReactNode): React.ReactNode {
  if (!React.isValidElement(icon) || icon.type === View) {
    return icon;
  }
  const el = icon as React.ReactElement<{ color?: string }>;
  if (el.props && el.props.color === colors.textInverse) {
    return icon;
  }
  return React.cloneElement(el, { color: colors.textInverse });
}

export default function AppHeader({
  title,
  showBack = false,
  leftIcon,
  onLeftPress,
  leftAccessibilityLabel,
  rightIcon,
  rightLabel,
  onRightPress,
  rightAccessibilityLabel,
  isDashboard = false,
  unreadCount = 0,
}: AppHeaderProps) {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <View style={styles.content}>
        {showBack ? (
          <AppPressable
            onPress={() => navigation.goBack()}
            style={styles.iconButton}
            accessible={true}
            accessibilityRole="button"
            accessibilityLabel="Go back"
          >
            <ChevronLeft size={22} color={colors.textInverse} />
          </AppPressable>
        ) : leftIcon ? (
          <AppPressable
            onPress={onLeftPress}
            style={styles.iconButton}
            accessible={true}
            accessibilityRole="button"
            accessibilityLabel={leftAccessibilityLabel ?? 'Header left action'}
          >
            {renderInverseIcon(leftIcon)}
          </AppPressable>
        ) : (
          <View style={styles.iconPlaceholder} />
        )}

        {title ? (
          <Text style={styles.title} numberOfLines={1}>{title}</Text>
        ) : (
          <View style={styles.brandTitleContainer}>
            <Image source={require('../../../assets/logo.png')} style={styles.headerLogo} resizeMode="contain" />
            <Text style={styles.brandTitle}>Digital Solution</Text>
          </View>
        )}

        {rightLabel ? (
          <AppPressable
            onPress={onRightPress}
            style={styles.rightPillButton}
            accessible={true}
            accessibilityRole="button"
            accessibilityLabel={rightAccessibilityLabel ?? rightLabel}
          >
            {rightIcon ? renderInverseIcon(rightIcon) : null}
            <Text style={styles.rightPillLabel} numberOfLines={1}>{rightLabel}</Text>
          </AppPressable>
        ) : rightIcon ? (
          <AppPressable
            onPress={onRightPress}
            style={styles.iconButton}
            accessible={true}
            accessibilityRole="button"
            accessibilityLabel={rightAccessibilityLabel ?? 'Header action'}
          >
            {renderInverseIcon(rightIcon)}
          </AppPressable>
        ) : isDashboard ? (
          <AppPressable
            onPress={onRightPress}
            style={styles.iconButton}
            accessible={true}
            accessibilityRole="button"
            accessibilityLabel="Notifications"
          >
            <View>
              <Bell size={22} color={colors.textInverse} />
              {unreadCount > 0 && (
                <View style={styles.badge}>
                  {unreadCount > 1 ? (
                    <Text style={styles.badgeText}>{unreadCount > 9 ? '9+' : unreadCount}</Text>
                  ) : null}
                </View>
              )}
            </View>
          </AppPressable>
        ) : (
          <View style={styles.iconPlaceholder} />
        )}
      </View>
      <View style={styles.divider} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: colors.brand.navyDark,
  },
  content: {
    height: 56,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.base,
  },
  divider: {
    height: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.10)',
  },
  title: {
    ...typography.h2,
    color: colors.textInverse,
    flex: 1,
    textAlign: 'center',
    letterSpacing: 0.3,
  },
  brandTitleContainer: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
  },
  headerLogo: {
    width: 26,
    height: 26,
  },
  brandTitle: {
    ...typography.h2,
    color: colors.textInverse,
    letterSpacing: 0.2,
  },
  iconButton: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    justifyContent: 'center',
    alignItems: 'center',
  },
  rightPillButton: {
    minHeight: 44,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
  },
  rightPillLabel: {
    ...typography.caption,
    fontFamily: typography.bodyBold.fontFamily,
    fontWeight: '600',
    color: colors.textInverse,
  },
  iconPlaceholder: {
    width: 44,
  },
  badge: {
    position: 'absolute',
    top: -5,
    right: -5,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: colors.error,
    borderWidth: 1.5,
    borderColor: colors.brand.navyDark,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 3,
  },
  badgeText: {
    fontSize: 10,
    lineHeight: 12,
    color: colors.textInverse,
    fontWeight: '700',
  },
});
