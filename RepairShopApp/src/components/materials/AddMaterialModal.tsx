import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, TextInput, ActivityIndicator, Modal } from 'react-native';
import { AppPressable } from '../common/AppPressable';
import Button from '../common/Button';
import { Package, ScanLine, Hash } from 'lucide-react-native';
import { supabase } from '../../lib/supabase';
import { colors, radius, spacing, typography } from '../../tokens';
import ModalShell from '../common/ModalShell';
import { useToast } from '../../context/ToastContext';
import { useAuth } from '../../context/AuthContext';
import { useNavigation } from '@react-navigation/native';
import { validateJobMaterial } from '../../lib/shared/src/jobMaterials';
import { normalizeNumericBlur, sanitizeNumericDraft } from '@repairshop/shared';
import { CameraBarcodeScannerModalMobile } from '../common/CameraBarcodeScannerModalMobile';
import { mapErrorToUserMessage } from '../../utils/errorMessages';
import { assertJobUnlockedForActor, isJobLockedError } from '../../utils/jobLockGuard';

interface AddMaterialModalProps {
  visible: boolean;
  jobId: string;
  onClose: () => void;
  onAdded: () => void;
}

type InventorySuggestion = {
  id: string;
  item_name: string;
  quantity: number;
  cost_price: number;
  unit: string;
  product_id?: string;
};

export default function AddMaterialModal({ visible, jobId, onClose, onAdded }: AddMaterialModalProps) {
  const [state, setState] = React.useReducer(
    (prev: any, next: any) => ({ ...prev, ...next }),
    {
      name: '',
      serialNumber: '',
      selectedInventoryId: null as string | null,
      selectedProductId: null as string | null,
      quantity: '1',
      unitCost: '',
      photoUri: null as string | null,
      suggestions: [] as InventorySuggestion[],
      suggestionsLoading: false,
      showSuggestions: false,
      selectedStock: null as number | null,
      isCameraActive: false,
      isScannerOpen: false,
      loading: false,
    }
  );

  const {
    name,
    serialNumber,
    selectedInventoryId,
    selectedProductId,
    quantity,
    unitCost,
    suggestions,
    suggestionsLoading,
    showSuggestions,
    selectedStock,
    isScannerOpen,
    loading,
  } = state;

  const { showToast } = useToast();
  const navigation = useNavigation<any>();

  useEffect(() => {
    if (!name.trim() || name.trim().length < 2 || !showSuggestions) { setState({ suggestions: [] }); return; }
    let isMounted = true;
    const timeoutId = setTimeout(() => {
      setState({ suggestionsLoading: true });
      void (async () => {
        try {
          const { data, error } = await supabase.from('inventory_stock_view')
            .select('id, product_id, name, unit, quantity, selling_rate')
            .ilike('name', `%${name.trim()}%`)
            .order('name', { ascending: true })
            .limit(6);
          if (!isMounted) return;
          if (!error && data) {
            const mapped: InventorySuggestion[] = data.map((row: any) => ({
              id: row.id, product_id: row.product_id,
              item_name: row.name, quantity: Number(row.quantity ?? 0),
              cost_price: Number(row.selling_rate ?? 0), unit: row.unit,
            }));
            mapped.sort((a, b) => a.item_name.localeCompare(b.item_name));
            setState({ suggestions: mapped });
          } else { setState({ suggestions: [] }); }
        } catch { if (isMounted) setState({ suggestions: [] }); }
        finally { if (isMounted) setState({ suggestionsLoading: false }); }
      })();
    }, 200);
    return () => { isMounted = false; clearTimeout(timeoutId); };
  }, [name, showSuggestions]);

  const selectSuggestion = (item: InventorySuggestion) => {
    if (item.quantity <= 0) showToast({ title: 'Out of Stock Warning', message: `"${item.item_name}" currently has 0 stock.`, type: 'info' });
    setState({
      name: item.item_name, unitCost: String(item.cost_price || 0),
      selectedInventoryId: item.id, selectedProductId: item.product_id || null,
      selectedStock: item.quantity, showSuggestions: false, suggestions: []
    });
  };

  const reset = () => {
    setState({
      name: '', serialNumber: '', selectedInventoryId: null, selectedProductId: null, selectedStock: null,
      quantity: '1', unitCost: '', photoUri: null, isCameraActive: false, isScannerOpen: false,
      suggestions: [], showSuggestions: false
    });
  };

  const handleClose = () => { reset(); onClose(); };

  const { user, role } = useAuth();

  const submit = async () => {
    if (!name.trim()) return showToast({ title: 'Error', message: 'Material name is required.', type: 'error' });
    const trimmedSerial = (serialNumber || '').trim();

    const q = parseFloat(quantity), c = parseFloat(unitCost || '0');
    if (isNaN(q) || q <= 0) return showToast({ title: 'Error', message: 'Quantity must be > 0.', type: 'error' });
    if (isNaN(c) || c < 0) return showToast({ title: 'Error', message: 'Unit cost must be >= 0.', type: 'error' });
    if (selectedStock !== null && q > selectedStock) {
      return showToast({ title: 'Insufficient Stock', message: `Only ${selectedStock} unit(s) available for "${name.trim()}".`, type: 'error' });
    }

    const validation = validateJobMaterial({
      material_name: name.trim(),
      serial_number: trimmedSerial || undefined,
      quantity: q,
      unit_cost: c,
    });
    if (!validation.valid) {
      return showToast({ title: 'Validation Error', message: validation.error || 'Invalid material details.', type: 'error' });
    }

    setState({ loading: true });
    try {
      await assertJobUnlockedForActor(jobId, role);
      const { error } = await supabase.from('job_materials').insert({
        job_id: jobId,
        material_name: name.trim(),
        serial_number: trimmedSerial || null,
        qty_taken: q,
        quantity: q,
        added_qty: q,
        used_qty: q,
        remaining_qty: 0,
        unit_cost: c,
        product_id: selectedProductId || null,
        inventory_id: selectedInventoryId || null,
        technician_id: user?.id || null,
        checkout_status: 'checked_out',
      });
      if (error) throw error;
      showToast({ title: 'Success', message: 'Material added successfully.', type: 'success' });
      handleClose(); onAdded();
    } catch (e: any) {
      showToast({
        title: isJobLockedError(e) ? 'Job Locked' : 'Error',
        message: mapErrorToUserMessage(e) || 'Failed to add material.',
        type: 'error',
      });
      if (isJobLockedError(e)) {
        handleClose();
        onAdded();
      }
    } finally { setState({ loading: false }); }
  };

  return (
    <ModalShell visible={visible} onClose={handleClose}>
      <View style={styles.formContainer}>
        <Text style={styles.title}>Add Material</Text>

        <View style={{ zIndex: 10 }}>
          <TextInput
            style={styles.input}
            placeholder="Material / Inventory Name *"
            placeholderTextColor={colors.textMuted}
            value={name}
            onChangeText={(v) => {
              setState({
                name: v, selectedInventoryId: null, selectedProductId: null,
                selectedStock: null, showSuggestions: true
              });
            }}
            onFocus={() => setState({ showSuggestions: true })}
          />

          {showSuggestions && (suggestions.length > 0 || suggestionsLoading) ? (
            <View style={styles.suggestionsContainer}>
              {suggestionsLoading ? (
                <View style={styles.suggestionItem}>
                  <ActivityIndicator size="small" color={colors.navBackground} />
                  <Text style={styles.suggestionText}>Searching inventory...</Text>
                </View>
              ) : (
                suggestions.map((item: InventorySuggestion) => {
                  const isOutOfStock = item.quantity <= 0;
                  return (
                    <AppPressable key={item.id} style={[styles.suggestionItem, isOutOfStock && { opacity: 0.6 }]} onPress={() => selectSuggestion(item)}>
                      <Package size={16} color={isOutOfStock ? colors.error : colors.textMuted} style={{ marginRight: spacing.xs }} />
                      <View style={{ flex: 1 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                          <Text style={styles.suggestionName}>{item.item_name}</Text>
                          {isOutOfStock ? <Text style={{ color: colors.error, ...typography.caption, fontWeight: '700' }}>Out of Stock</Text> : null}
                        </View>
                        <Text style={styles.suggestionMeta}>Stock: {item.quantity} {item.unit || 'Pcs'}</Text>
                      </View>
                    </AppPressable>
                  );
                })
              )}
            </View>
          ) : null}
        </View>

        {/* Serial Number Input (Optional) + Camera Barcode Scanner */}
        <View style={styles.serialInputRow}>
          <TextInput
            style={[styles.input, styles.serialInput]}
            placeholder="Serial Number (Optional)"
            placeholderTextColor={colors.textMuted}
            value={serialNumber}
            onChangeText={(val) => setState({ serialNumber: val })}
            autoCapitalize="characters"
          />
          <AppPressable
            style={styles.scanBtn}
            onPress={() => setState({ isScannerOpen: true })}
            accessibilityRole="button"
            accessibilityLabel="Scan barcode or serial"
          >
            <ScanLine size={20} color={colors.primary} />
          </AppPressable>
        </View>

        <TextInput
          style={styles.input}
          placeholder="Qty Taken (Incl. Buffer) *" placeholderTextColor={colors.textMuted}
          keyboardType="decimal-pad"
          value={quantity}
          onChangeText={(val) => setState({ quantity: sanitizeNumericDraft(val) })}
          onBlur={() => setState({ quantity: normalizeNumericBlur(quantity, { min: 0.01, fallback: 1, keepEmptyOnBlur: true }).text })}
        />

        {loading ? (
          <View style={styles.loadingContainer}>
            <ActivityIndicator size="large" color={colors.navBackground} />
            <Text style={{ marginTop: spacing.sm, ...typography.bodyBold, color: colors.textSecondary }}>Uploading material details...</Text>
          </View>
        ) : (
          <>
            <View style={styles.row}>
              <Button label="Cancel" onPress={handleClose} variant="secondary" style={{ flex: 1, marginRight: spacing.sm }} />
              <Button label="Save" onPress={submit} style={{ flex: 1 }} />
            </View>
            <AppPressable style={styles.allotmentBtn} onPress={() => { handleClose(); navigation.navigate('AllottedMaterials', { jobId }); }}>
              <Package size={16} color={colors.primary} style={{ marginRight: spacing.sm }} />
              <Text style={styles.allotmentBtnText}>Or Pick from Allotted Materials</Text>
            </AppPressable>
          </>
        )}
      </View>

      <CameraBarcodeScannerModalMobile
        visible={isScannerOpen}
        onClose={() => setState({ isScannerOpen: false })}
        onScan={(scanned) => {
          setState({ serialNumber: scanned, isScannerOpen: false });
          showToast({ title: 'Barcode Scanned', message: scanned, type: 'info' });
        }}
        title="Scan Part Serial Number"
      />
    </ModalShell>
  );
}

const styles = StyleSheet.create({
  loadingContainer: { padding: spacing.xl, alignItems: 'center', justifyContent: 'center' },
  formContainer: { paddingVertical: spacing.sm },
  title: { color: colors.textPrimary, ...typography.h2, marginBottom: spacing.xl },
  input: {
    backgroundColor: colors.backgroundAlt, color: colors.textPrimary, ...typography.body,
    padding: spacing.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, marginBottom: spacing.md,
  },
  serialInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.md,
  },
  serialInput: {
    flex: 1,
    marginBottom: 0,
    fontFamily: 'Inter-Medium',
  },
  scanBtn: {
    marginLeft: spacing.sm,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  row: { flexDirection: 'row' },
  suggestionsContainer: {
    backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border,
    borderRadius: radius.md, marginTop: -spacing.sm, marginBottom: spacing.md,
    maxHeight: 220, overflow: 'hidden',
  },
  suggestionItem: {
    flexDirection: 'row', alignItems: 'center', padding: spacing.md,
    borderBottomWidth: 1, borderBottomColor: colors.border,
  },
  suggestionText: { marginLeft: spacing.sm, ...typography.body, color: colors.textSecondary },
  suggestionName: { ...typography.bodyBold, color: colors.textPrimary, flex: 1 },
  suggestionMeta: { ...typography.caption, color: colors.textSecondary, marginTop: 2 },
  allotmentBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    paddingVertical: spacing.md, marginTop: spacing.sm,
  },
  allotmentBtnText: { ...typography.bodyBold, color: colors.primary },
});
