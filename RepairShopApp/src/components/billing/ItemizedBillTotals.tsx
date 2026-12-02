import React, { useState } from 'react';
import { View, Text, StyleSheet, TextInput, Platform } from 'react-native';
import { formatCurrency } from '@repairshop/shared';
import { colors, radius, spacing, typography, shadow } from '../../tokens';

interface ItemizedBillTotalsProps {
  subtotal: number;
  totalTax: number;
  roundOff?: number;
  grandTotal: number;
  editable?: boolean;
  onUpdateGrandTotal?: (newTotal: number) => void;
}

export default function ItemizedBillTotals({
  subtotal,
  totalTax,
  roundOff = 0,
  grandTotal,
  editable = false,
  onUpdateGrandTotal,
}: ItemizedBillTotalsProps) {
  const [grandTotalInput, setGrandTotalInput] = useState<string | null>(null);

  const formattedRoundOff =
    roundOff !== 0
      ? `${roundOff > 0 ? '+' : ''}${roundOff.toFixed(2)}`
      : '+0.00';

  return (
    <View style={styles.card}>
      <Text style={styles.sectionTitle}>Bill Totals</Text>

      {/* Subtotal */}
      <View style={styles.row}>
        <Text style={styles.label}>Subtotal (Pre-Tax)</Text>
        <Text style={styles.value}>{formatCurrency(subtotal)}</Text>
      </View>

      {/* Tax Amount */}
      <View style={styles.row}>
        <Text style={styles.label}>Total Tax (Per-Line Computed)</Text>
        <Text style={styles.value}>{formatCurrency(totalTax)}</Text>
      </View>

      {/* Round Off */}
      <View style={styles.row}>
        <Text style={styles.label}>Round Off</Text>
        <Text style={[styles.value, styles.roundOffValue]}>
          {formattedRoundOff}
        </Text>
      </View>

      {/* Divider */}
      <View style={styles.divider} />

      {/* Grand Total */}
      <View style={[styles.row, styles.totalRow]}>
        <Text style={styles.totalLabel}>TOTAL</Text>
        {editable && onUpdateGrandTotal ? (
          <View style={styles.totalInputContainer}>
            <Text style={styles.currencySymbol}>₹</Text>
            <TextInput
              style={styles.totalInput}
              keyboardType="numeric"
              value={
                grandTotalInput !== null
                  ? grandTotalInput
                  : grandTotal
                  ? grandTotal.toFixed(2)
                  : '0.00'
              }
              onChangeText={(text) => {
                setGrandTotalInput(text);
                const parsed = parseFloat(text);
                if (!isNaN(parsed) && parsed >= 0) {
                  onUpdateGrandTotal(parsed);
                }
              }}
              onBlur={() => {
                if (grandTotalInput !== null) {
                  const parsed = parseFloat(grandTotalInput);
                  if (!isNaN(parsed) && parsed >= 0) {
                    onUpdateGrandTotal(parsed);
                  }
                  setGrandTotalInput(null);
                }
              }}
              placeholder="0.00"
              placeholderTextColor={colors.textMuted}
            />
          </View>
        ) : (
          <Text style={styles.totalValue}>{formatCurrency(grandTotal)}</Text>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.md,
    marginBottom: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadow.card,
  },
  sectionTitle: {
    ...typography.h3,
    color: colors.textPrimary,
    marginBottom: spacing.sm,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: spacing.xs,
  },
  label: {
    ...typography.body,
    color: colors.textSecondary,
  },
  value: {
    ...typography.bodyBold,
    fontVariant: ['tabular-nums'],
    color: colors.textPrimary,
  },
  roundOffValue: {
    color: colors.textSecondary,
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
  },
  divider: {
    height: 1,
    backgroundColor: colors.border,
    marginVertical: spacing.xs,
  },
  totalRow: {
    paddingTop: spacing.xs,
  },
  totalLabel: {
    ...typography.h3,
    color: colors.textPrimary,
    fontWeight: '800',
  },
  totalValue: {
    ...typography.h2,
    fontVariant: ['tabular-nums'],
    color: colors.primary,
    fontWeight: '800',
  },
  totalInputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: colors.primary,
    borderRadius: radius.md,
    backgroundColor: colors.background,
    paddingHorizontal: spacing.sm,
    height: 44,
  },
  currencySymbol: {
    ...typography.h3,
    color: colors.primary,
    fontWeight: '700',
    marginRight: 2,
  },
  totalInput: {
    ...typography.h3,
    color: colors.primary,
    fontWeight: '800',
    minWidth: 90,
    textAlign: 'right',
    paddingVertical: 0,
  },
});
