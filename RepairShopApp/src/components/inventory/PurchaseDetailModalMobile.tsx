import React, { useEffect, useState } from 'react';
import {
  Modal,
  View,
  Text,
  ScrollView,
  StyleSheet,
  Linking,
  Platform,
  ActivityIndicator,
} from 'react-native';
import { Image } from 'expo-image';
import {
  PurchaseWithDetails,
  PurchaseOrderDetails,
  getImageThumbnailUrl,
  getFullImageUrl,
  getSignedUrlCached,
  isGoogleDriveUrl,
  formatCurrency,
  formatDate,
} from '@repairshop/shared';
import { supabase } from '../../lib/supabase';
import { colors, radius, spacing, typography, shadow } from '../../tokens';
import { AppPressable } from '../common/AppPressable';
import {
  X,
  Building2,
  Package,
  Calendar,
  Phone,
  FileText,
  ExternalLink,
  DollarSign,
  User,
  Tag,
} from 'lucide-react-native';

interface PurchaseDetailModalMobileProps {
  purchase: PurchaseWithDetails | null;
  onClose: () => void;
}

export function PurchaseDetailModalMobile({
  purchase,
  onClose,
}: PurchaseDetailModalMobileProps) {
  const [orderDetails, setOrderDetails] = useState<PurchaseOrderDetails | null>(null);
  const [signedInvoiceUrl, setSignedInvoiceUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!purchase?.purchase_id) {
      setOrderDetails(null);
      return;
    }

    let isMounted = true;
    async function loadDetails() {
      setLoading(true);
      try {
        const { data, error } = await supabase.rpc('get_purchase_order_details', {
          p_purchase_id: purchase?.purchase_id,
        });
        if (!isMounted) return;
        if (error) {
          console.warn('Failed to load multi-item PO details on mobile:', error);
          setOrderDetails(null);
        } else {
          setOrderDetails((data as PurchaseOrderDetails) || null);
        }
      } catch (err) {
        if (isMounted) {
          console.warn('Failed to load multi-item PO details on mobile:', err);
          setOrderDetails(null);
        }
      } finally {
        if (isMounted) setLoading(false);
      }
    }

    loadDetails();

    return () => {
      isMounted = false;
    };
  }, [purchase?.purchase_id]);

  const rawInvoiceUrl = orderDetails?.invoice_image_url || purchase?.invoice_image_url || null;

  useEffect(() => {
    let active = true;
    if (!rawInvoiceUrl) {
      setSignedInvoiceUrl(null);
      return;
    }
    if (isGoogleDriveUrl(rawInvoiceUrl)) {
      setSignedInvoiceUrl(rawInvoiceUrl);
      return;
    }
    getSignedUrlCached(supabase, 'purchase-invoices', rawInvoiceUrl)
      .then((resolved) => {
        if (active) setSignedInvoiceUrl(resolved);
      })
      .catch(() => {
        if (active) setSignedInvoiceUrl(null);
      });
    return () => {
      active = false;
    };
  }, [rawInvoiceUrl]);

  if (!purchase) return null;

  const isGDrive = isGoogleDriveUrl(rawInvoiceUrl);
  const fullImageUrl = getFullImageUrl(signedInvoiceUrl) || signedInvoiceUrl;
  const thumbnailUrl = getImageThumbnailUrl(signedInvoiceUrl, 600) || signedInvoiceUrl;
  const hasMultiItems = Boolean(orderDetails?.items && orderDetails.items.length > 0);
  const supplierName = orderDetails?.supplier?.name || purchase.supplier_name;
  const supplierPhone = orderDetails?.supplier?.phone || purchase.supplier_phone;
  const supplierGstin = orderDetails?.supplier?.gstin || purchase.supplier_gstin;
  const supplierAddress = orderDetails?.supplier?.address || purchase.supplier_address;
  const supplierInvoiceNumber = orderDetails?.supplier_invoice_number || purchase.supplier_invoice_number;
  const subtotal = orderDetails?.subtotal ?? purchase.subtotal;
  const taxAmount = orderDetails?.tax_amount ?? purchase.tax_amount;
  const totalAmount = orderDetails?.total_amount ?? purchase.total_amount;

  const handleOpenExternal = async () => {
    const targetUrl = fullImageUrl || signedInvoiceUrl;
    if (!targetUrl) return;
    try {
      await Linking.openURL(targetUrl);
    } catch (err) {
      console.error('Failed to open invoice link:', err);
    }
  };

  return (
    <Modal
      visible={Boolean(purchase)}
      animationType="slide"
      transparent={true}
      onRequestClose={onClose}
    >
      <View style={styles.overlay}>
        <View style={styles.modalContent}>
          {/* Header */}
          <View style={styles.header}>
            <View>
              <View style={styles.poBadge}>
                <Text style={styles.poBadgeText}>{purchase.purchase_code}</Text>
              </View>
              <Text style={styles.title}>Purchase Order Details</Text>
              <Text style={styles.subtitle}>
                {formatDate(purchase.purchase_date)} • {orderDetails?.logged_by_name || purchase.logged_by_name || 'Staff'}
              </Text>
            </View>

            <AppPressable onPress={onClose} style={styles.closeBtn}>
              <X size={20} color={colors.textSecondary} />
            </AppPressable>
          </View>

          {/* Body */}
          <ScrollView
            style={styles.body}
            contentContainerStyle={styles.bodyContent}
          >
            {/* Supplier Info Card */}
            <View style={styles.card}>
              <View style={styles.cardHeader}>
                <Building2 size={15} color={colors.primary} />
                <Text style={styles.cardTitle}>Supplier Details</Text>
              </View>
              <Text style={styles.supplierName}>{supplierName}</Text>
              {supplierPhone ? (
                <Text style={styles.metaRow}>
                  <Phone size={12} color={colors.textMuted} /> {supplierPhone}
                </Text>
              ) : null}
              {supplierGstin ? (
                <Text style={styles.metaRow}>
                  <FileText size={12} color={colors.textMuted} /> GSTIN: {supplierGstin}
                </Text>
              ) : null}
              {supplierAddress ? (
                <Text style={styles.metaRow}>Address: {supplierAddress}</Text>
              ) : null}
            </View>

            {/* Product & Financial Breakdown */}
            <View style={styles.card}>
              <View style={styles.cardHeader}>
                <Package size={15} color={colors.primary} />
                <Text style={styles.cardTitle}>
                  Purchased Product{hasMultiItems ? `s (${orderDetails?.items.length})` : ''}
                </Text>
              </View>

              {loading ? (
                <ActivityIndicator size="small" color={colors.primary} style={{ marginVertical: spacing.sm }} />
              ) : hasMultiItems && orderDetails ? (
                <View style={{ gap: spacing.xs }}>
                  {orderDetails.items.map((item, idx) => (
                    <View key={item.id || idx} style={styles.lineItemCard}>
                      <View style={styles.lineItemTopRow}>
                        <Text style={styles.lineItemTitle} numberOfLines={2}>
                          #{idx + 1} {item.product_name || purchase.product_name}
                        </Text>
                        <Text style={styles.lineItemAmount}>
                          {formatCurrency(item.total_amount || item.purchase_rate * item.quantity)}
                        </Text>
                      </View>
                      {item.sku ? <Text style={styles.skuBadge}>SKU: {item.sku}</Text> : null}
                      <Text style={styles.metaRow}>
                        Qty: {item.quantity} {item.unit || 'Pcs'} @ {formatCurrency(item.purchase_rate)}/unit
                        {item.tax_amount > 0 ? ` (incl. ${formatCurrency(item.tax_amount)} GST)` : ''}
                      </Text>
                      {item.serials && item.serials.length > 0 ? (
                        <View style={styles.serialWrap}>
                          <View style={styles.serialHeaderRow}>
                            <Tag size={11} color={colors.primary} />
                            <Text style={styles.serialHeaderText}>Serials ({item.serials.length})</Text>
                          </View>
                          <View style={styles.serialChips}>
                            {item.serials.map((s) => (
                              <Text key={s.id} style={styles.serialChip}>
                                {s.serial_number} ({s.status})
                              </Text>
                            ))}
                          </View>
                        </View>
                      ) : null}
                    </View>
                  ))}
                </View>
              ) : (
                <>
                  <Text style={styles.productName}>{purchase.product_name}</Text>
                  {purchase.product_sku ? (
                    <Text style={styles.skuBadge}>SKU: {purchase.product_sku}</Text>
                  ) : null}
                  <View style={styles.breakdownRow}>
                    <Text style={styles.breakdownLabel}>Quantity:</Text>
                    <Text style={styles.breakdownValue}>{purchase.quantity} {purchase.product_unit}</Text>
                  </View>
                  <View style={styles.breakdownRow}>
                    <Text style={styles.breakdownLabel}>Rate / Unit:</Text>
                    <Text style={styles.breakdownValue}>{formatCurrency(purchase.purchase_rate)}</Text>
                  </View>
                </>
              )}

              <View style={styles.breakdownBox}>
                <View style={styles.breakdownRow}>
                  <Text style={styles.breakdownLabel}>Subtotal:</Text>
                  <Text style={styles.breakdownValue}>{formatCurrency(subtotal)}</Text>
                </View>

                <View style={styles.breakdownRow}>
                  <Text style={styles.breakdownLabel}>Tax / GST:</Text>
                  <Text style={styles.breakdownValue}>{formatCurrency(taxAmount)}</Text>
                </View>

                <View style={[styles.breakdownRow, styles.totalRow]}>
                  <Text style={styles.totalLabel}>Grand Total:</Text>
                  <Text style={styles.totalValue}>{formatCurrency(totalAmount)}</Text>
                </View>
              </View>
            </View>

            {/* Invoice Reference */}
            {supplierInvoiceNumber ? (
              <View style={styles.card}>
                <Text style={styles.metaLabel}>Supplier Invoice / Bill No:</Text>
                <Text style={styles.metaValue}>{supplierInvoiceNumber}</Text>
              </View>
            ) : null}

            {/* Attached Invoice Document */}
            {rawInvoiceUrl ? (
              <View style={styles.card}>
                <View style={styles.docHeader}>
                  <Text style={styles.cardTitle}>
                    Attached Invoice {isGDrive ? '(Google Drive)' : ''}
                  </Text>
                  {fullImageUrl ? (
                    <AppPressable
                      onPress={handleOpenExternal}
                      style={styles.openExternalBtn}
                    >
                      <Text style={styles.openExternalText}>
                        Open in {isGDrive ? 'Google Drive' : 'Viewer'}
                      </Text>
                      <ExternalLink size={12} color={colors.primary} />
                    </AppPressable>
                  ) : null}
                </View>

                <View style={styles.imageWrapper}>
                  {thumbnailUrl ? (
                    <Image
                      source={{ uri: thumbnailUrl }}
                      style={styles.invoiceImage}
                      contentFit="contain"
                      transition={200}
                      cachePolicy="memory-disk"
                    />
                  ) : (
                    <ActivityIndicator size="small" color={colors.primary} style={{ marginVertical: spacing.lg }} />
                  )}
                </View>
              </View>
            ) : null}
          </ScrollView>

          {/* Footer */}
          <View style={styles.footer}>
            <AppPressable onPress={onClose} style={styles.closeActionBtn}>
              <Text style={styles.closeActionText}>Close</Text>
            </AppPressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
    maxHeight: '90%',
    minHeight: '50%',
    ...shadow.medium,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSubtle,
  },
  poBadge: {
    backgroundColor: colors.tintBlue,
    borderWidth: 1,
    borderColor: colors.borderBlueTint,
    alignSelf: 'flex-start',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: radius.sm,
    marginBottom: 4,
  },
  poBadgeText: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.primary,
    fontVariant: ['tabular-nums'],
  },
  title: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  subtitle: {
    fontSize: 11,
    color: colors.textMuted,
    marginTop: 2,
  },
  closeBtn: {
    minWidth: 44,
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
  },
  body: {
    flex: 1,
  },
  bodyContent: {
    padding: spacing.md,
    gap: spacing.sm,
  },
  card: {
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    padding: spacing.sm,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 6,
  },
  cardTitle: {
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    color: colors.primary,
    letterSpacing: 0.5,
  },
  supplierName: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.textPrimary,
    marginBottom: 4,
  },
  productName: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.textPrimary,
    marginBottom: 4,
  },
  skuBadge: {
    fontSize: 10,
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
    color: colors.textSecondary,
    backgroundColor: colors.surface,
    alignSelf: 'flex-start',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: 8,
  },
  metaRow: {
    fontSize: 12,
    color: colors.textMuted,
    marginTop: 2,
  },
  metaLabel: {
    fontSize: 10,
    fontWeight: '700',
    textTransform: 'uppercase',
    color: colors.textMuted,
  },
  metaValue: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textPrimary,
    marginTop: 2,
  },
  breakdownBox: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.xs,
    marginTop: spacing.xs,
    gap: 4,
  },
  breakdownRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  breakdownLabel: {
    fontSize: 11,
    color: colors.textSecondary,
  },
  breakdownValue: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  totalRow: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: 4,
    marginTop: 2,
  },
  totalLabel: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.primary,
  },
  totalValue: {
    fontSize: 14,
    fontWeight: '800',
    color: colors.primary,
  },
  docHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.xs,
  },
  openExternalBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.tintBlue,
    paddingHorizontal: 10,
    minHeight: 44,
    borderRadius: radius.sm,
  },
  openExternalText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.primary,
  },
  imageWrapper: {
    height: 180,
    backgroundColor: colors.surfaceSubtle,
    borderRadius: radius.md,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  invoiceImage: {
    width: '100%',
    height: '100%',
  },
  footer: {
    padding: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  closeActionBtn: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: 12,
    borderRadius: radius.md,
    alignItems: 'center',
  },
  closeActionText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  lineItemCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.xs,
    gap: 3,
  },
  lineItemTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 8,
  },
  lineItemTitle: {
    flex: 1,
    fontSize: 13,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  lineItemAmount: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  serialWrap: {
    marginTop: 4,
    paddingTop: 4,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  serialHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginBottom: 4,
  },
  serialHeaderText: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.textMuted,
    textTransform: 'uppercase',
  },
  serialChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 4,
  },
  serialChip: {
    fontSize: 10,
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
    color: colors.textSecondary,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    paddingHorizontal: 5,
    paddingVertical: 2,
  },
});
