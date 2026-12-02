import { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';
import { useReducedMotion as useReanimatedReducedMotion } from 'react-native-reanimated';

/**
 * Returns true when the OS or accessibility settings prefer reduced motion.
 * Combines Reanimated's native hook with React Native's AccessibilityInfo subscription.
 */
export function useReducedMotion(): boolean {
  const reanimatedReduced = useReanimatedReducedMotion();
  const [a11yReduced, setA11yReduced] = useState(false);

  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (mounted) setA11yReduced(Boolean(enabled));
      })
      .catch(() => {
        // Ignore on platforms where AccessibilityInfo.isReduceMotionEnabled is unavailable
      });

    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', (enabled) => {
      if (mounted) setA11yReduced(Boolean(enabled));
    });

    return () => {
      mounted = false;
      sub.remove();
    };
  }, []);

  return Boolean(reanimatedReduced || a11yReduced);
}
