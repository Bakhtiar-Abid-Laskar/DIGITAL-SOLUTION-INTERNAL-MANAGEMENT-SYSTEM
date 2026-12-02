import React from 'react';
import { Text, StyleSheet, Pressable, ActivityIndicator, ViewStyle, StyleProp } from 'react-native';
import { colors, radius, spacing, typography } from '../../tokens';

interface ButtonProps {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'destructive';
  loading?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export default function Button({
  label,
  onPress,
  variant = 'primary',
  loading = false,
  disabled = false,
  style,
  testID,
}: ButtonProps) {
  const getVariantStyles = () => {
    switch (variant) {
      case 'secondary':
        return {
          button: styles.secondaryButton,
          pressed: styles.secondaryPressed,
          text: styles.secondaryText,
          indicatorColor: colors.textPrimary,
        };
      case 'destructive':
        return {
          button: styles.destructiveButton,
          pressed: styles.destructivePressed,
          text: styles.destructiveText,
          indicatorColor: colors.textInverse,
        };
      case 'primary':
      default:
        return {
          button: styles.primaryButton,
          pressed: styles.primaryPressed,
          text: styles.primaryText,
          indicatorColor: colors.textInverse,
        };
    }
  };

  const vStyles = getVariantStyles();
  const isDisabled = disabled || loading;

  return (
    <Pressable
      onPress={onPress}
      disabled={isDisabled}
      style={({ pressed }) => [
        styles.baseButton,
        vStyles.button,
        pressed && !isDisabled && vStyles.pressed,
        disabled && styles.disabled,
        style,
      ]}
      accessibilityRole="button"
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      testID={testID}
    >
      {loading ? (
        <ActivityIndicator color={vStyles.indicatorColor} size="small" />
      ) : (
        <Text style={[styles.baseText, vStyles.text]}>{label}</Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  baseButton: {
    minHeight: 48,
    borderRadius: radius.md,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: spacing.xl,
    flexDirection: 'row',
  },
  primaryButton: {
    backgroundColor: colors.primary,
  },
  primaryPressed: {
    backgroundColor: colors.accentDark,
  },
  secondaryButton: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderControl,
  },
  secondaryPressed: {
    backgroundColor: colors.surfaceSubtle,
  },
  destructiveButton: {
    backgroundColor: colors.error,
  },
  destructivePressed: {
    opacity: 0.88,
  },
  disabled: {
    opacity: 0.5,
  },
  baseText: {
    ...typography.bodyBold,
  },
  primaryText: {
    color: colors.textInverse,
  },
  secondaryText: {
    color: colors.textPrimary,
  },
  destructiveText: {
    color: colors.textInverse,
  },
});
