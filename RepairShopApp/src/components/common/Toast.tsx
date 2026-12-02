import React, { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { AppPressable } from './AppPressable';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  runOnJS,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react-native';
import { ANIM, colors, radius, shadow, spacing, typography } from '../../tokens';

type ToastType = 'success' | 'error' | 'info';

interface ToastProps {
  id?: number;
  visible: boolean;
  title: string;
  message?: string;
  type: ToastType;
  onHide: () => void;
  duration?: number;
}

export function Toast({ id, visible, title, message, type, onHide, duration = 4000 }: ToastProps) {
  const insets = useSafeAreaInsets();

  // Animate the banner vertically (quiet timing)
  const translateY = useSharedValue(-120);
  const opacity = useSharedValue(0);

  useEffect(() => {
    if (visible) {
      translateY.value = withTiming(insets.top + spacing.md, { duration: ANIM.duration_standard });
      opacity.value = withTiming(1, { duration: ANIM.duration_fast });

      const timeout = setTimeout(() => {
        handleDismiss();
      }, duration);

      return () => clearTimeout(timeout);
    } else {
      translateY.value = withTiming(-120, { duration: ANIM.duration_fast });
      opacity.value = withTiming(0, { duration: ANIM.duration_fast });
    }
  }, [visible, insets.top, id, duration]);

  const handleDismiss = () => {
    translateY.value = withTiming(-120, { duration: ANIM.duration_fast }, (finished) => {
      if (finished) {
        runOnJS(onHide)();
      }
    });
    opacity.value = withTiming(0, { duration: ANIM.duration_fast });
  };

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.value }],
    opacity: opacity.value,
  }));

  const palette = (() => {
    switch (type) {
      case 'success':
        return {
          bg: colors.successBg,
          border: colors.successBorder,
          accent: colors.success,
          icon: <CheckCircle2 color={colors.success} size={20} />,
        };
      case 'error':
        return {
          bg: colors.errorBg,
          border: colors.errorBorder,
          accent: colors.error,
          icon: <AlertCircle color={colors.error} size={20} />,
        };
      case 'info':
      default:
        return {
          bg: colors.statusInProgressBg,
          border: colors.statusInProgressBorder,
          accent: colors.accent,
          icon: <Info color={colors.accentBlue} size={20} />,
        };
    }
  })();

  if (!visible) return null;

  return (
    <View style={styles.overlay} pointerEvents="box-none">
      <Animated.View
        style={[styles.container, animatedStyle]}
        pointerEvents="box-none"
        accessibilityLiveRegion="polite"
      >
        <View
          style={[
            styles.content,
            {
              backgroundColor: palette.bg,
              borderColor: palette.border,
              borderLeftColor: palette.accent,
            },
          ]}
          pointerEvents="auto"
        >
          <View style={styles.iconContainer}>{palette.icon}</View>
          <View style={styles.textContainer}>
            <Text style={styles.title}>{title}</Text>
            {message && <Text style={styles.message}>{message}</Text>}
          </View>
          <AppPressable
            style={styles.closeButton}
            onPress={handleDismiss}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel="Dismiss notification"
          >
            <X color={colors.textSecondary} size={18} />
          </AppPressable>
        </View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  // Full-screen overlay that passes touch events through, except to the banner itself
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 999999,
    elevation: 999999,
  },
  container: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 999999,
    elevation: 999999,
    paddingHorizontal: spacing.md,
    alignItems: 'center',
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderLeftWidth: 3,
    padding: spacing.md,
    paddingRight: spacing.xs,
    ...shadow.overlay,
    width: '100%',
    maxWidth: 400,
  },
  iconContainer: {
    marginRight: spacing.sm,
  },
  textContainer: {
    flex: 1,
    marginRight: spacing.xs,
  },
  title: {
    ...typography.bodyBold,
    color: colors.textPrimary,
  },
  message: {
    ...typography.body,
    color: colors.textSecondary,
    marginTop: 2,
  },
  closeButton: {
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.sm,
  },
});
