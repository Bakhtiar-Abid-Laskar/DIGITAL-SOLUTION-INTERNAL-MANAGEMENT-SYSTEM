import React from 'react';
import { View, Text, StyleSheet, TextInput } from 'react-native';
import { AppPressable } from '../common/AppPressable';
import {
  formatCurrency,
  normalizeNumericBlur,
  parseNumericDraft,
  resolveTaxPercent,
  reverseCalcLineFromTotal,
  sanitizeNumericDraft,
} from '@repairshop/shared';
import { colors, radius, spacing, typography, shadow } from '../../tokens';
import { Package, Wrench, Tag, Hash, Trash2, Plus } from 'lucide-react-native';

import { SerialSelectionModalMobile } from '../inventory/SerialSelectionModalMobile';

export interface ItemizedLineItem {
  id: string;
  item_name: string;
  quantity: number;
  quantity_input?: string;
  unit_price: number;      // Editable selling price
  price_input?: string;
  tax_percent: number;     // Editable tax percentage (default 18)
  tax_percent_input?: string;
  hsn_code?: string | null;
  serial_number?: string | null;
  selected_serial_ids?: string[];
  selected_serial_numbers?: string[];
  is_labour?: boolean;
  product_id?: string | null;
  line_total_input?: string;
  is_rate_auto_derived?: boolean;
}

interface ItemizedBillTableProps {
  items: ItemizedLineItem[];
  deviceSerialNumber?: string | null;
  editable?: boolean;
  canRemoveItems?: boolean;
  canRemoveItem?: (item: ItemizedLineItem) => boolean;
  addButtonLabel?: string;
  onUpdateItem?: (id: string, updates: Partial<ItemizedLineItem>) => void;
  onRemoveItem?: (id: string) => void;
  onAddItem?: () => void;
}

export default function ItemizedBillTable({
  items,
  deviceSerialNumber,
  editable = true,
  canRemoveItems = false,
  canRemoveItem,
  addButtonLabel = 'Add Item',
  onUpdateItem,
  onRemoveItem,
  onAddItem,
}: ItemizedBillTableProps) {
  const [activeSerialItem, setActiveSerialItem] = React.useState<ItemizedLineItem | null>(null);
  const handlePriceChange = (id: string, text: string) => {
    const draft = sanitizeNumericDraft(text);
    onUpdateItem?.(id, {
      unit_price: parseNumericDraft(draft, 0),
      price_input: draft,
      line_total_input: undefined,
      is_rate_auto_derived: false,
    });
  };

  const handlePriceBlur = (item: ItemizedLineItem) => {
    const raw = item.price_input ?? (item.unit_price > 0 ? String(item.unit_price) : '');
    const normalized = normalizeNumericBlur(raw, { min: 0, fallback: 0, keepEmptyOnBlur: true });
    onUpdateItem?.(item.id, {
      unit_price: normalized.value,
      price_input: normalized.text,
    });
  };

  const handleTaxChange = (id: string, text: string) => {
    const draft = sanitizeNumericDraft(text);
    onUpdateItem?.(id, {
      tax_percent: resolveTaxPercent(draft, 18),
      tax_percent_input: draft,
      line_total_input: undefined,
      is_rate_auto_derived: false,
    });
  };

  const handleTaxBlur = (item: ItemizedLineItem) => {
    const raw = item.tax_percent_input ?? String(resolveTaxPercent(item.tax_percent, 18));
    const normalized = normalizeNumericBlur(raw, { min: 0, max: 100, fallback: 18, keepEmptyOnBlur: true });
    onUpdateItem?.(item.id, {
      tax_percent: normalized.text === '' ? 18 : normalized.value,
      tax_percent_input: normalized.text,
    });
  };

  const handleQtyChange = (id: string, text: string) => {
    const draft = sanitizeNumericDraft(text);
    onUpdateItem?.(id, {
      quantity: draft === '' ? 0 : parseNumericDraft(draft, 0),
      quantity_input: draft,
      line_total_input: undefined,
      is_rate_auto_derived: false,
    });
  };

  const handleQtyBlur = (item: ItemizedLineItem) => {
    const raw = item.quantity_input ?? String(item.quantity);
    const normalized = normalizeNumericBlur(raw, { min: 1, fallback: 1, keepEmptyOnBlur: true });
    onUpdateItem?.(item.id, {
      quantity: normalized.text === '' ? 0 : normalized.value,
      quantity_input: normalized.text,
    });
  };

  const handleLineTotalChange = (id: string, text: string) => {
    const item = items.find(it => it.id === id);
    if (!item) return;
    const parsed = parseFloat(text);
    if (text === '' || isNaN(parsed)) {
      onUpdateItem?.(id, { line_total_input: text });
      return;
    }
    const targetTotal = Math.max(0, parsed);
    const res = reverseCalcLineFromTotal(
      {
        id,
        qty: Math.max(1, parseNumericDraft(item.quantity_input ?? item.quantity, 1)),
        rate: parseNumericDraft(item.price_input ?? item.unit_price, 0),
        taxPct: resolveTaxPercent(item.tax_percent_input ?? item.tax_percent, 18),
      },
      targetTotal
    );
    onUpdateItem?.(id, {
      unit_price: res.rate,
      price_input: String(res.rate),
      line_total_input: text,
      is_rate_auto_derived: true,
    });
  };

  const handleLineTotalBlur = (id: string) => {
    const item = items.find(it => it.id === id);
    if (!item || item.line_total_input === undefined) return;
    const parsed = parseFloat(item.line_total_input);
    if (!isNaN(parsed) && parsed >= 0) {
      const res = reverseCalcLineFromTotal(
        {
          id,
          qty: Math.max(1, parseNumericDraft(item.quantity_input ?? item.quantity, 1)),
          rate: parseNumericDraft(item.price_input ?? item.unit_price, 0),
          taxPct: resolveTaxPercent(item.tax_percent_input ?? item.tax_percent, 18),
        },
        parsed
      );
      onUpdateItem?.(id, {
        unit_price: res.rate,
        price_input: String(res.rate),
        line_total_input: res.lineTotal.toFixed(2),
        is_rate_auto_derived: true,
      });
    }
  };

  return (
    <View style={styles.container}>
      {/* Device Serial Number Header Banner (if applicable for Job) */}
      {deviceSerialNumber ? (
        <View style={styles.deviceSerialBanner}>
          <Hash size={14} color={colors.primary} />
          <Text style={styles.deviceSerialLabel}>Device S/N:</Text>
          <Text style={styles.deviceSerialValue}>{deviceSerialNumber}</Text>
        </View>
      ) : null}

      {/* Header */}
      <View style={styles.headerRow}>
        <Text style={styles.sectionTitle}>Itemized Charges</Text>
        {onAddItem && (
          <AppPressable style={styles.addBtn} onPress={onAddItem}>
            <Plus size={14} color={colors.textInverse} />
            <Text style={styles.addBtnText}>{addButtonLabel}</Text>
          </AppPressable>
        )}
      </View>

      {/* Line Items List */}
      {items.map((item, index) => {
        const qty = parseNumericDraft(item.quantity_input ?? item.quantity, 0);
        const price = parseNumericDraft(item.price_input ?? item.unit_price, 0);
        const taxRate = resolveTaxPercent(item.tax_percent_input ?? item.tax_percent, 18);
        const lineSubtotal = qty * price;
        const lineTaxAmount = lineSubtotal * (taxRate / 100);
        const lineTotal = lineSubtotal + lineTaxAmount;

        return (
          <View key={item.id || index} style={styles.itemCard}>
            {/* Top row: Item Name & Badges */}
            <View style={styles.itemHeaderRow}>
              <View style={styles.nameContainer}>
                {item.is_labour ? (
                  <Wrench size={16} color={colors.primary} style={styles.typeIcon} />
                ) : (
                  <Package size={16} color={colors.textSecondary} style={styles.typeIcon} />
                )}
                {editable && item.is_labour ? (
                  <TextInput
                    style={styles.itemNameInput}
                    value={item.item_name}
                    onChangeText={(val) => onUpdateItem?.(item.id, { item_name: val })}
                    placeholder="Service charge description"
                    placeholderTextColor={colors.textMuted}
                  />
                ) : (
                  <Text style={styles.itemName} numberOfLines={2}>
                    {item.item_name}
                  </Text>
                )}
              </View>

              <View style={styles.badgesRow}>
                {item.is_labour && (
                  <View style={[styles.badge, styles.badgeLabour]}>
                    <Text style={styles.badgeLabourText}>SERVICE</Text>
                  </View>
                )}
                {item.hsn_code ? (
                  <View style={[styles.badge, styles.badgeHsn]}>
                    <Tag size={10} color={colors.textSecondary} style={{ marginRight: 2 }} />
                    <Text style={styles.badgeHsnText}>HSN: {item.hsn_code}</Text>
                  </View>
                ) : null}
                {onRemoveItem && (canRemoveItem ? canRemoveItem(item) : canRemoveItems) && (
                  <AppPressable
                    style={styles.deleteBtn}
                    onPress={() => onRemoveItem(item.id)}
                    hitSlop={8}
                  >
                    <Trash2 size={16} color={colors.error} />
                  </AppPressable>
                )}
              </View>
            </View>

            {/* Serial Number Selector (for parts/materials) */}
            {!item.is_labour ? (
              <AppPressable
                style={styles.itemSerialRow}
                onPress={() => editable && setActiveSerialItem(item)}
                disabled={!editable}
              >
                <Tag 
                  size={12} 
                  color={item.selected_serial_numbers?.length ? colors.primary : colors.textMuted} 
                  style={{ marginRight: 4 }} 
                />
                <Text 
                  style={[
                    styles.itemSerialText, 
                    item.selected_serial_numbers?.length ? { color: colors.primary, fontWeight: '700' } : null
                  ]}
                  numberOfLines={1}
                >
                  {item.serial_number ? `S/N: ${item.serial_number}` : 'Assign Serial Number...'}
                </Text>
              </AppPressable>
            ) : null}

            {/* Editing Controls Row: Qty | Price (₹) | Tax (%) */}
            <View style={styles.controlsRow}>
              {/* Quantity */}
              <View style={styles.controlGroupSmall}>
                <Text style={styles.controlLabel}>Qty</Text>
                {editable ? (
                  <TextInput
                    style={styles.controlInput}
                    keyboardType="decimal-pad"
                    placeholder="1"
                    placeholderTextColor={colors.textMuted}
                    value={item.quantity_input ?? String(item.quantity)}
                    onChangeText={(val) => handleQtyChange(item.id, val)}
                    onBlur={() => handleQtyBlur(item)}
                  />
                ) : (
                  <View style={styles.controlStaticBox}>
                    <Text style={styles.controlStaticText}>{qty}</Text>
                  </View>
                )}
              </View>

              {/* Price (Editable) */}
              <View style={styles.controlGroupMedium}>
                <View style={styles.priceHeader}>
                  <Text style={styles.controlLabel}>Price (₹)</Text>
                  {item.is_rate_auto_derived && (
                    <Text style={styles.autoTag}>Auto</Text>
                  )}
                </View>
                {editable ? (
                  <TextInput
                    style={styles.controlInput}
                    keyboardType="decimal-pad"
                    value={item.price_input ?? String(price)}
                    onChangeText={(val) => handlePriceChange(item.id, val)}
                    onBlur={() => handlePriceBlur(item)}
                    placeholder="0.00"
                    placeholderTextColor={colors.textMuted}
                  />
                ) : (
                  <View style={styles.controlStaticBox}>
                    <Text style={styles.controlStaticText}>₹{price.toFixed(2)}</Text>
                  </View>
                )}
              </View>

              {/* Tax % (Editable, defaults to 18) */}
              <View style={styles.controlGroupSmall}>
                <Text style={styles.controlLabel}>Tax (%)</Text>
                {editable ? (
                  <TextInput
                    style={styles.controlInput}
                    keyboardType="decimal-pad"
                    value={item.tax_percent_input ?? String(taxRate)}
                    onChangeText={(val) => handleTaxChange(item.id, val)}
                    onBlur={() => handleTaxBlur(item)}
                    placeholder="18"
                    placeholderTextColor={colors.textMuted}
                  />
                ) : (
                  <View style={styles.controlStaticBox}>
                    <Text style={styles.controlStaticText}>{taxRate}%</Text>
                  </View>
                )}
              </View>

              {/* Line Total (Editable) */}
              <View style={styles.lineTotalGroup}>
                <Text style={styles.controlLabelRight}>Line Total</Text>
                {editable ? (
                  <TextInput
                    style={[styles.controlInput, styles.lineTotalInput]}
                    keyboardType="numeric"
                    value={item.line_total_input !== undefined ? item.line_total_input : (lineTotal ? lineTotal.toFixed(2) : '')}
                    onChangeText={(val) => handleLineTotalChange(item.id, val)}
                    onBlur={() => handleLineTotalBlur(item.id)}
                    placeholder="0.00"
                    placeholderTextColor={colors.textMuted}
                  />
                ) : (
                  <Text style={styles.lineTotalValue}>{formatCurrency(lineTotal)}</Text>
                )}
                <Text style={styles.lineTaxSubtext}>
                  (Tax: {formatCurrency(lineTaxAmount)})
                </Text>
              </View>
            </View>
          </View>
        );
      })}

      {activeSerialItem && (
        <SerialSelectionModalMobile
          visible={!!activeSerialItem}
          onClose={() => setActiveSerialItem(null)}
          productId={activeSerialItem.product_id || null}
          productName={activeSerialItem.item_name}
          maxQuantity={Number(activeSerialItem.quantity) || 1}
          selectedSerialIds={activeSerialItem.selected_serial_ids || []}
          selectedSerialNumbers={activeSerialItem.selected_serial_numbers || []}
          legacyFreeText={activeSerialItem.serial_number || ''}
          onConfirm={(ids, numbers, freeText) => {
            onUpdateItem?.(activeSerialItem.id, {
              selected_serial_ids: ids,
              selected_serial_numbers: numbers,
              serial_number: numbers.length > 0 ? numbers.join(', ') : (freeText || null),
            });
            setActiveSerialItem(null);
          }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginBottom: spacing.md,
  },
  deviceSerialBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.accentSubtle,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.statusInProgressBorder,
    marginBottom: spacing.md,
    gap: spacing.xs,
  },
  deviceSerialLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.accentText,
  },
  deviceSerialValue: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.sm,
  },
  sectionTitle: {
    ...typography.h3,
    color: colors.textPrimary,
  },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
    paddingHorizontal: spacing.md,
    minHeight: 44,
    borderRadius: radius.pill,
    gap: 4,
  },
  addBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textInverse,
  },
  itemCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.md,
    marginBottom: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadow.card,
  },
  itemHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: spacing.xs,
  },
  nameContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: spacing.sm,
  },
  typeIcon: {
    marginRight: spacing.xs,
  },
  itemName: {
    ...typography.bodyBold,
    color: colors.textPrimary,
    fontSize: 14,
    flex: 1,
  },
  itemNameInput: {
    ...typography.bodyBold,
    color: colors.textPrimary,
    fontSize: 14,
    flex: 1,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.xs,
    paddingVertical: 4,
  },
  badgesRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  badge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: radius.pill,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  badgeLabour: {
    backgroundColor: colors.accentSubtle,
    borderColor: colors.border,
  },
  badgeLabourText: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.accentText,
  },
  badgeHsn: {
    backgroundColor: colors.backgroundAlt,
    borderColor: colors.borderStrong,
  },
  badgeHsnText: {
    fontSize: 10,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  deleteBtn: {
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 4,
  },
  itemSerialRow: {
    marginBottom: spacing.xs,
    paddingLeft: 22,
  },
  itemSerialText: {
    fontSize: 11,
    color: colors.textMuted,
    fontFamily: 'monospace',
  },
  controlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    marginTop: spacing.xs,
    paddingTop: spacing.xs,
    borderTopWidth: 1,
    borderTopColor: colors.backgroundAlt,
  },
  controlGroupSmall: {
    width: 50,
  },
  controlGroupMedium: {
    flex: 1.1,
  },
  priceHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 2,
  },
  autoTag: {
    fontSize: 9,
    fontWeight: '700',
    color: colors.primary,
    backgroundColor: colors.accentSubtle,
    paddingHorizontal: 3,
    paddingVertical: 1,
    borderRadius: 3,
  },
  lineTotalGroup: {
    flex: 1.2,
    alignItems: 'flex-end',
  },
  lineTotalInput: {
    textAlign: 'right',
    color: colors.primary,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
    width: '100%',
  },
  controlLabel: {
    fontSize: 10,
    fontWeight: '600',
    color: colors.textSecondary,
    marginBottom: 2,
  },
  controlLabelRight: {
    fontSize: 10,
    fontWeight: '600',
    color: colors.textSecondary,
    marginBottom: 2,
    textAlign: 'right',
  },
  controlInput: {
    backgroundColor: colors.background,
    color: colors.textPrimary,
    fontSize: 13,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    paddingHorizontal: 6,
    paddingVertical: 4,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    height: 36,
    textAlign: 'center',
  },
  controlStaticBox: {
    backgroundColor: colors.background,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    height: 36,
    justifyContent: 'center',
    alignItems: 'center',
  },
  controlStaticText: {
    fontSize: 12,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
    color: colors.textPrimary,
  },
  lineTotalValue: {
    fontSize: 13,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    color: colors.textPrimary,
  },
  lineTaxSubtext: {
    fontSize: 9,
    color: colors.textMuted,
  },
});
