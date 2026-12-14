import React, { useState } from 'react';
import { View, Text, StyleSheet, TextInput, Platform, TouchableOpacity } from 'react-native';
import { formatCurrency, formatSignedCurrency, DiscountType, sanitizeNumericDraft, normalizeNumericBlur } from '@repairshop/shared';
import { colors, radius, spacing, typography, shadow } from '../../tokens';

interface ItemizedBillTotalsProps {
  subtotal: number;
  discount?: number;
  discountType?: DiscountType;
  discountInput?: string;
  onChangeDiscountType?: (type: DiscountType) => void;
  onChangeDiscountInput?: (val: string) => void;
  totalTax: number;
  roundOff?: number;
  grandTotal: number;
  editable?: boolean;
  onUpdateGrandTotal?: (newTotal: number) => void;
}

export default function ItemizedBillTotals({
  subtotal,
  discount = 0,
  discountType = 'flat',
  discountInput = '',
  onChangeDiscountType,
  onChangeDiscountInput,
  totalTax,
  roundOff = 0,
  grandTotal,
  editable = false,
  onUpdateGrandTotal,
}: ItemizedBillTotalsProps) {
  const [grandTotalInput, setGrandTotalInput] = useState<string | null>(null);

  const formattedRoundOff = formatSignedCurrency(roundOff);

  return (
    <View style={styles.card}>
      <Text style={styles.sectionTitle}>Bill Totals</Text>

      {/* Subtotal */}
      <View style={styles.row}>
        <Text style={styles.label}>Subtotal (Pre-Tax)</Text>
        <Text style={styles.value}>{formatCurrency(subtotal)}</Text>
      </View>

      {/* Discount (Pre-GST) */}
      {onChangeDiscountInput ? (
        <View style={styles.discountBox}>
          <View style={styles.discountHeader}>
            <Text style={styles.label}>Discount (Pre-GST)</Text>
            {onChangeDiscountType && (
              <View style={styles.discountToggle}>
                <TouchableOpacity
                  style={[styles.toggleBtn, discountType === 'flat' && styles.toggleBtnActive]}
                  onPress={() => onChangeDiscountType('flat')}
                >
                  <Text style={[styles.toggleText, discountType === 'flat' && styles.toggleTextActive]}>₹</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.toggleBtn, discountType === 'percent' && styles.toggleBtnActive]}
                  onPress={() => onChangeDiscountType('percent')}
                >
                  <Text style={[styles.toggleText, discountType === 'percent' && styles.toggleTextActive]}>%</Text>
                </TouchableOpacity>
              </View>
            )}
          </View>
          <View style={styles.discountInputRow}>
            <TextInput
              style={styles.discountInput}
              keyboardType="decimal-pad"
              value={discountInput}
              onChangeText={(txt) => onChangeDiscountInput(sanitizeNumericDraft(txt, true))}
              onBlur={() => onChangeDiscountInput(normalizeNumericBlur(discountInput, { min: 0, max: discountType === 'percent' ? 100 : undefined, keepEmptyOnBlur: true }).text)}
              placeholder={discountType === 'percent' ? '0 %' : '0.00'}
              placeholderTextColor={colors.textMuted}
            />
            <Text style={[styles.value, { color: colors.error }]}>- {formatCurrency(discount)}</Text>
          </View>
        </View>
      ) : discount > 0 ? (
        <View style={styles.row}>
          <Text style={styles.label}>Discount (Pre-Tax)</Text>
          <Text style={[styles.value, { color: colors.error }]}>- {formatCurrency(discount)}</Text>
        </View>
      ) : null}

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
  discountBox: {
    backgroundColor: colors.background,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.sm,
    marginVertical: spacing.xs,
    gap: 6,
  },
  discountHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  discountToggle: {
    flexDirection: 'row',
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
    backgroundColor: colors.surface,
  },
  toggleBtn: {
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  toggleBtnActive: {
    backgroundColor: colors.primary,
  },
  toggleText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  toggleTextActive: {
    color: '#FFFFFF',
  },
  discountInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  discountInput: {
    flex: 1,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.sm,
    height: 36,
    textAlign: 'right',
    fontSize: 13,
    fontWeight: '600',
    color: colors.textPrimary,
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
