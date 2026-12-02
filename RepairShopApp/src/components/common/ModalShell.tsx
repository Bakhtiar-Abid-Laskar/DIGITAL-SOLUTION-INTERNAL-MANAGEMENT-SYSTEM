import React, { useEffect, useState } from 'react';
import { View, StyleSheet, Modal, Pressable, useWindowDimensions, KeyboardAvoidingView, Platform } from 'react-native';
import Animated, { useSharedValue, useAnimatedStyle, withTiming, runOnJS } from 'react-native-reanimated';
import { X } from 'lucide-react-native';
import { ANIM, colors, radius, spacing, shadow } from '../../tokens';
import { useReducedMotion } from '../../hooks/useReducedMotion';

interface ModalShellProps {
  visible: boolean;
  onClose: () => void;
  children: React.ReactNode;
}

export default function ModalShell({ visible, onClose, children }: ModalShellProps) {
  const { height } = useWindowDimensions();
  const reducedMotion = useReducedMotion();
  const translateY = useSharedValue(height || 600);
  const opacity = useSharedValue(0);
  const [shouldRender, setShouldRender] = useState(visible);

  if (visible && !shouldRender) {
    setShouldRender(true);
  }

  useEffect(() => {
    if (reducedMotion) {
      translateY.value = visible ? 0 : height || 600;
      opacity.value = visible ? 1 : 0;
      if (!visible) setShouldRender(false);
      return;
    }

    if (visible) {
      translateY.value = withTiming(0, { duration: ANIM.duration_standard });
      opacity.value = withTiming(1, { duration: ANIM.duration_standard });
    } else {
      translateY.value = withTiming(height || 600, { duration: ANIM.duration_fast });
      opacity.value = withTiming(0, { duration: ANIM.duration_fast }, (finished) => {
        if (finished) {
          runOnJS(setShouldRender)(false);
        }
      });
    }
  }, [visible, height, reducedMotion]);

  const animatedSheetStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.value }],
  }));

  const animatedOverlayStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
  }));

  if (!shouldRender) return null;

  return (
    <Modal
      transparent
      visible={true}
      animationType="none"
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.overlay}
      >
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Dismiss modal">
          <Animated.View style={[styles.backdrop, animatedOverlayStyle]} />
        </Pressable>

        <Animated.View style={[styles.sheet, animatedSheetStyle]} accessibilityViewIsModal={true}>
          <View style={styles.headerBar}>
            <View style={styles.handleSpacer} />
            <View style={styles.dragHandle} />
            <Pressable
              onPress={onClose}
              style={styles.closeBtn}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Close dialog"
            >
              <X size={18} color={colors.textSecondary} />
            </Pressable>
          </View>
          <View style={styles.content}>
            {children}
          </View>
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'transparent',
  },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
  },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
    paddingTop: spacing.sm,
    paddingBottom: Platform.OS === 'ios' ? spacing.xxl + 8 : spacing.xl,
    paddingHorizontal: spacing.xl,
    maxHeight: '85%',
    minHeight: 180,
    ...shadow.overlay,
  },
  headerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.xs,
  },
  handleSpacer: {
    width: 44,
  },
  dragHandle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.borderControl,
    opacity: 0.6,
  },
  closeBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.sm,
  },
  content: {
    flexShrink: 1,
  },
});
