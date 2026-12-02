import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { formatCurrency } from '@repairshop/shared';
import { AppPressable } from '../common/AppPressable';
import {
  MonitorSmartphone,
  Battery,
  HardDrive,
  Cpu,
  PackageOpen,
  AlertCircle,
  MoreVertical,
} from 'lucide-react-native';
import { categories, colors, radius, spacing, shadow, typography } from '../../tokens';

export type InventoryItem = {
  id: string;
  item_name: string;
  quantity: number;
  unit: string;
  cost_price: number;
  selling_rate?: number;
  location?: string;
  minimum_stock_level?: number;
  low_stock_threshold: number;
  last_updated: string;
  product_id?: string;
  products?: {
    name: string;
    sku: string;
    unit: string;
    hsn_sac: string;
    tax_mode: string;
    cgst_rate: number;
    sgst_rate: number;
    igst_rate: number;
  };
};

export function formatQty(qty: number, unit?: string, suffix?: string): string {
  const cleanQty = Number.isFinite(qty) ? qty : 0;
  const normalizedUnit = (unit || 'pcs').trim().toLowerCase();
  return suffix ? `${cleanQty} ${normalizedUnit} ${suffix}` : `${cleanQty} ${normalizedUnit}`;
}

function getCategoryIcon(name: string, iconColor: string) {
  const lower = name.toLowerCase();
  if (lower.includes('screen') || lower.includes('display')) {
    return <MonitorSmartphone size={22} color={iconColor} />;
  }
  if (lower.includes('battery')) return <Battery size={22} color={iconColor} />;
  if (lower.includes('drive') || lower.includes('ssd') || lower.includes('hdd')) {
    return <HardDrive size={22} color={iconColor} />;
  }
  if (lower.includes('board') || lower.includes('chip') || lower.includes('ram')) {
    return <Cpu size={22} color={iconColor} />;
  }
  return <PackageOpen size={22} color={iconColor} />;
}

interface Props {
  item: InventoryItem;
  isAdmin: boolean;
  onOpenActions: (item: InventoryItem) => void;
}

export const InventoryRow = React.memo(({ item, isAdmin, onOpenActions }: Props) => {
  const isOutOfStock = item.quantity <= 0;
  const isLowStock = !isOutOfStock && item.quantity <= item.low_stock_threshold;
  const unitLower = (item.unit || 'pcs').trim().toLowerCase();

  const iconTint = isOutOfStock
    ? { bg: colors.statusUrgentBg, fg: colors.statusUrgentFg, border: colors.statusUrgentBorder }
    : isLowStock
    ? { bg: colors.statusWaitingBg, fg: colors.statusWaitingFg, border: colors.statusWaitingBorder }
    : { bg: categories.materials.bg, fg: categories.materials.fg, border: categories.materials.border };

  const stockCopy = isOutOfStock
    ? 'Out of stock'
    : isLowStock
    ? formatQty(item.quantity, item.unit, 'left')
    : formatQty(item.quantity, item.unit, 'in stock');

  return (
    <View style={styles.itemCard}>
      <View style={styles.itemHeader}>
        <View style={[styles.itemIconBox, { backgroundColor: iconTint.bg, borderColor: iconTint.border }]}>
          {getCategoryIcon(item.item_name, iconTint.fg)}
        </View>
        <View style={styles.itemTitleContainer}>
          <Text style={styles.itemName} numberOfLines={2}>{item.item_name}</Text>
          <Text style={styles.itemUnit}>
            Cost {formatCurrency(item.cost_price)} / {unitLower}
          </Text>
        </View>
        {isAdmin ? (
          <AppPressable
            style={styles.overflowBtn}
            onPress={() => onOpenActions(item)}
            accessibilityRole="button"
            accessibilityLabel={`Actions for ${item.item_name}`}
          >
            <MoreVertical size={20} color={colors.textSecondary} />
          </AppPressable>
        ) : null}
      </View>

      <View style={styles.itemStats}>
        <View
          style={[
            styles.statBadge,
            isOutOfStock
              ? styles.statBadgeDanger
              : isLowStock
              ? styles.statBadgeWarning
              : styles.statBadgeSuccess,
          ]}
        >
          <Text
            style={[
              styles.statPillText,
              isOutOfStock
                ? styles.statTextDanger
                : isLowStock
                ? styles.statTextWarning
                : styles.statTextSuccess,
            ]}
          >
            {stockCopy}
          </Text>
        </View>
        {isLowStock ? (
          <View style={styles.alertRow}>
            <AlertCircle size={14} color={colors.statusWaitingFg} />
            <Text style={[styles.alertText, { color: colors.statusWaitingFg }]}>
              Low (min {item.low_stock_threshold})
            </Text>
          </View>
        ) : item.location ? (
          <Text style={styles.locationText} numberOfLines={1}>{item.location}</Text>
        ) : null}
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  itemCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.card,
    padding: spacing.md,
    marginBottom: spacing.sm,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    ...shadow.card,
  },
  itemHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.sm,
  },
  itemIconBox: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: spacing.md,
  },
  itemTitleContainer: {
    flex: 1,
    paddingRight: spacing.xs,
  },
  itemName: {
    ...typography.bodyBold,
    color: colors.textPrimary,
    marginBottom: 2,
  },
  itemUnit: {
    ...typography.caption,
    color: colors.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  overflowBtn: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemStats: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing.xs,
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderColor: colors.borderSubtle,
  },
  statBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.pill,
  },
  statBadgeSuccess: { backgroundColor: colors.statusCompletedBg },
  statBadgeWarning: { backgroundColor: colors.statusWaitingBg },
  statBadgeDanger:  { backgroundColor: colors.statusUrgentBg },
  statPillText: {
    ...typography.caption,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  statTextSuccess: { color: colors.statusCompletedFg },
  statTextWarning: { color: colors.statusWaitingFg },
  statTextDanger:  { color: colors.statusUrgentFg },
  alertRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  alertText: {
    ...typography.caption,
    fontWeight: '600',
  },
  locationText: {
    ...typography.caption,
    color: colors.textMuted,
    maxWidth: 120,
  },
});
