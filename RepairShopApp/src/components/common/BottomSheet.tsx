import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  StyleSheet,
  Modal,
  useWindowDimensions,
  Pressable,
  PanResponder,
  Animated as RNAnimated,
} from 'react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withTiming,
  runOnJS,
} from 'react-native-reanimated';
import { X } from 'lucide-react-native';
import { ANIM, colors, radius, shadow, spacing } from '../../tokens';
import { useReducedMotion } from '../../hooks/useReducedMotion';

// NOTE: GestureDetector from react-native-gesture-handler has been intentionally
// removed from this component. React Native Modals mount in a separate native
// view tree, making GestureHandlerRootView coverage unreliable across Expo Go
// and EAS builds. Swipe-to-dismiss is implemented using the built-in PanResponder
// which works identically across all environments with zero native linking issues.

interface BottomSheetProps {
  visible: boolean;
  onClose: () => void;
  children: React.ReactNode;
}

const DISMISS_THRESHOLD = 100;
const DISMISS_VELOCITY = 500;

export default function BottomSheet({ visible, onClose, children }: BottomSheetProps) {
  const { height: screenHeight } = useWindowDimensions();
  const reducedMotion = useReducedMotion();
  const [showModal, setShowModal] = useState(visible);

  // Sync showModal when visible flips to true
  useEffect(() => {
    if (visible) setShowModal(true);
  }, [visible]);

  const translateY    = useSharedValue(screenHeight || 800);
  const opacity       = useSharedValue(0);

  // dragY is a plain RN Animated value used by PanResponder (not Reanimated).
  // We apply it as a second transform so Reanimated's entrance doesn't
  // interfere with the live drag.
  const dragY = useRef(new RNAnimated.Value(0)).current;

  const onCloseRef = useRef(onClose);
  useEffect(() => { onCloseRef.current = onClose; }, [onClose]);

  // ─── Entrance / Exit animation (quiet timing, respects reduced motion) ───
  useEffect(() => {
    if (reducedMotion) {
      dragY.setValue(0);
      translateY.value = visible ? 0 : screenHeight || 800;
      opacity.value = visible ? 1 : 0;
      if (!visible) setShowModal(false);
      return;
    }

    if (visible) {
      dragY.setValue(0);
      translateY.value = withTiming(0, { duration: ANIM.duration_standard });
      opacity.value    = withTiming(1, { duration: ANIM.duration_standard });
    } else {
      translateY.value = withTiming(screenHeight || 800, { duration: ANIM.duration_fast });
      opacity.value    = withTiming(0, { duration: ANIM.duration_fast }, (finished) => {
        if (finished) runOnJS(setShowModal)(false);
      });
    }
  }, [visible, screenHeight, reducedMotion]);

  // ─── Swipe-to-dismiss (built-in PanResponder — no native linking needed) ──
  const panResponder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => g.dy > 8 && Math.abs(g.dy) > Math.abs(g.dx),
      onPanResponderMove: (_, g) => {
        if (g.dy > 0) dragY.setValue(g.dy);
      },
      onPanResponderRelease: (_, g) => {
        if (g.dy > DISMISS_THRESHOLD || g.vy * 1000 > DISMISS_VELOCITY) {
          dragY.setValue(0);
          onCloseRef.current();
        } else {
          RNAnimated.spring(dragY, {
            toValue: 0,
            useNativeDriver: true,
            damping: 26,
            stiffness: 400,
          }).start();
        }
      },
    })
  ).current;

  const animatedBackdropStyle = useAnimatedStyle(() => ({ opacity: opacity.value }));
  const animatedSheetStyle    = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.value }],
  }));

  if (!showModal) return null;

  return (
    <Modal visible={showModal} transparent animationType="none" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <Pressable onPress={onClose} style={StyleSheet.absoluteFill}>
          <Animated.View style={[styles.backdrop, animatedBackdropStyle]} />
        </Pressable>

        <Animated.View style={[styles.sheet, animatedSheetStyle]} accessibilityViewIsModal={true}>
          {/* Drag handle & visible close button */}
          <RNAnimated.View
            style={[styles.handleRow, { transform: [{ translateY: dragY }] }]}
            {...panResponder.panHandlers}
          >
            <View style={styles.handleSpacer} />
            <View style={styles.handle} />
            <Pressable
              onPress={onClose}
              style={styles.closeBtn}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Close sheet"
            >
              <X size={18} color={colors.textSecondary} />
            </Pressable>
          </RNAnimated.View>

          {/* Content is NOT wrapped in the drag responder so taps still work */}
          <RNAnimated.View style={{ transform: [{ translateY: dragY }] }}>
            {children}
          </RNAnimated.View>
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
  },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
    paddingHorizontal: spacing.xl,
    paddingBottom: 32,
    maxHeight: '85%',
    ...shadow.overlay,
  },
  handleRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: spacing.sm,
    paddingBottom: spacing.xs,
  },
  handleSpacer: {
    width: 44,
  },
  handle: {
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
});
