import { AppPressable } from '../../components/common/AppPressable';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  RefreshControl,
  TextInput,
  ActivityIndicator,
  Image,
  Platform,
} from 'react-native';
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import { Search, Plus, PackageOpen, Layers, History, Building2, ChevronRight, Edit2, PackagePlus, Trash2, AlertCircle, X } from 'lucide-react-native';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../context/AuthContext';
import {
  inventoryStockFilterToMobileTab,
  InventoryStockViewRow,
  PurchaseWithDetails,
  getImageThumbnailUrl,
  getSignedUrlCached,
  isGoogleDriveUrl,
  formatCurrency,
  formatDate,
  parseInventorySummary,
  useDebounceValue,
  buildSafeOrIlikeClause,
} from '@repairshop/shared';
import AppHeader from '../../components/common/AppHeader';
import BottomSheet from '../../components/common/BottomSheet';
import EmptyState from '../../components/common/EmptyState';
import { SkeletonList } from '../../components/common/SkeletonCard';
import { colors, radius, spacing, shadow, typography } from '../../tokens';
import { useBottomInsetPadding } from '../../hooks/useBottomInsetPadding';
import { useToast, showAlert } from '../../context/ToastContext';
import { InventoryRow, InventoryItem, formatQty } from '../../components/inventory/InventoryRow';
import { InventoryFormSheet } from '../../components/inventory/InventoryFormSheet';
import { PurchaseDetailModalMobile } from '../../components/inventory/PurchaseDetailModalMobile';

type TabValue = 'All' | 'Low Stock' | 'Out of Stock';
type MainSection = 'stock' | 'purchases';

const PAGE_SIZE = 20;

export default function InventoryScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const bottomPadding = useBottomInsetPadding('nav');
  const channelName = useRef(`inventory-admin-${Date.now()}`).current;
  const { role } = useAuth();
  const isAdmin = role === 'admin';

  const [mainSection, setMainSection] = useState<MainSection>('stock');
  const [loading, setLoading]       = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [items, setItems]           = useState<InventoryItem[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const debouncedSearchQuery        = useDebounceValue(searchQuery, 300);
  const [isSearchFocused, setIsSearchFocused] = useState(false);
  const [activeTab, setActiveTab]   = useState<TabValue>('All');
  const [page, setPage]             = useState(0);
  const [hasMore, setHasMore]       = useState(true);
  const fetchingMoreRef             = useRef(false);
  const requestSeqRef               = useRef(0);
  const tabCountsReqRef             = useRef(0);
  const purchaseReqRef              = useRef(0);

  // Purchase History State
  const [purchases, setPurchases] = useState<PurchaseWithDetails[]>([]);
  const [purchaseThumbUrls, setPurchaseThumbUrls] = useState<Record<string, string>>({});
  const [purchaseLoading, setPurchaseLoading] = useState(false);
  const [selectedPurchase, setSelectedPurchase] = useState<PurchaseWithDetails | null>(null);

  // Modals
  const [modalVisible, setModalVisible]   = useState(false);
  const [editingItem, setEditingItem]     = useState<InventoryItem | null>(null);
  const [actionItem, setActionItem]       = useState<InventoryItem | null>(null);
  const [counts, setCounts]               = useState<Record<string, number>>({ All: 0, 'Low Stock': 0, 'Out of Stock': 0 });
  const { showToast } = useToast();

  // Form fields for editing existing product
  const [itemName, setItemName] = useState('');
  const [sku, setSku] = useState('');
  const [unit, setUnit] = useState('Pcs');
  const [hsnSac, setHsnSac] = useState('');
  const [taxMode, setTaxMode] = useState<'inclusive' | 'exclusive'>('exclusive');
  const [cgstRate, setCgstRate] = useState('9');
  const [sgstRate, setSgstRate] = useState('9');
  const [igstRate, setIgstRate] = useState('18');
  
  const [costPrice, setCostPrice] = useState('0');
  const [sellingRate, setSellingRate] = useState('0');
  const [quantity, setQuantity] = useState('0');
  const [threshold, setThreshold] = useState('5');
  const [minStockLevel, setMinStockLevel] = useState('0');
  const [location, setLocation] = useState('');
  const [saving,     setSaving]     = useState(false);

  const fetchTabCounts = async () => {
    const reqId = ++tabCountsReqRef.current;
    try {
      const { data, error } = await supabase.rpc('get_inventory_summary', {
        p_search: debouncedSearchQuery.trim() || null,
      });
      if (error) throw error;
      if (reqId !== tabCountsReqRef.current) return;
      const summary = parseInventorySummary(data);
      setCounts({
        All: summary.total_count,
        'Low Stock': summary.low_stock_count,
        'Out of Stock': summary.out_of_stock_count,
      });
    } catch (err) {
      if (reqId === tabCountsReqRef.current) {
        console.error('Error fetching inventory counts:', err);
      }
    }
  };

  const fetchInventory = async (pageNum: number, replace: boolean) => {
    if (!replace && fetchingMoreRef.current) return;
    if (!replace) fetchingMoreRef.current = true;
    const reqId = replace ? ++requestSeqRef.current : requestSeqRef.current;

    try {
      const searchTrim = debouncedSearchQuery.trim();
      let query = supabase
        .from('inventory_stock_view')
        .select('*')
        .order('name', { ascending: true });

      if (activeTab === 'Low Stock') {
        query = query.eq('is_low_stock', true);
      } else if (activeTab === 'Out of Stock') {
        query = query.eq('is_out_of_stock', true);
      }

      const searchClause = buildSafeOrIlikeClause(['name', 'sku'], searchTrim);
      if (searchClause) {
        query = query.or(searchClause);
      }

      const from = pageNum * PAGE_SIZE;
      query = query.range(from, from + PAGE_SIZE - 1);
      const { data, error } = await query;
      if (error) throw error;
      if (reqId !== requestSeqRef.current) return;

      const mapped: InventoryItem[] = ((data || []) as InventoryStockViewRow[]).map((row) => ({
        id: row.id,
        product_id: row.product_id,
        item_name: row.name,
        quantity: Number(row.quantity ?? 0),
        cost_price: Number(row.purchase_rate ?? 0),
        selling_rate: Number(row.selling_rate ?? 0),
        minimum_stock_level: Number(row.minimum_stock_level ?? 0),
        location: row.location ?? undefined,
        unit: row.unit || 'Pcs',
        low_stock_threshold: Number(row.low_stock_threshold ?? 5),
        last_updated: row.last_updated,
        products: {
          name: row.name,
          sku: row.sku || '',
          unit: row.unit || 'Pcs',
          hsn_sac: row.hsn_sac || '',
          tax_mode: row.tax_mode || 'exclusive',
          cgst_rate: Number(row.cgst_rate ?? 9),
          sgst_rate: Number(row.sgst_rate ?? 9),
          igst_rate: Number(row.igst_rate ?? 18),
        },
      }));

      if (replace) {
        setItems(mapped);
      } else {
        setItems(prev => {
          const seen = new Set(prev.map(i => i.id));
          return [...prev, ...mapped.filter(i => !seen.has(i.id))];
        });
      }
      setHasMore((data || []).length === PAGE_SIZE);
    } catch (err) {
      if (reqId === requestSeqRef.current) {
        console.error('Error fetching inventory:', err);
      }
    } finally {
      if (!replace) fetchingMoreRef.current = false;
      if (reqId === requestSeqRef.current) {
        setLoading(false);
        setRefreshing(false);
        setLoadingMore(false);
      }
    }
  };

  const fetchPurchaseHistory = async () => {
    const reqId = ++purchaseReqRef.current;
    setPurchaseLoading(true);
    try {
      const { data, error } = await supabase.rpc('get_purchase_history', {
        p_search: debouncedSearchQuery.trim() || null,
        p_limit: 30,
        p_offset: 0,
      });
      if (error) throw error;
      if (reqId !== purchaseReqRef.current) return;
      const rows = (data || []) as PurchaseWithDetails[];
      setPurchases(rows);

      const urlEntries = await Promise.all(
        rows
          .filter((row) => Boolean(row.invoice_image_url))
          .map(async (row) => {
            try {
              const resolved = await getSignedUrlCached(supabase, 'purchase-invoices', row.invoice_image_url);
              const thumb = resolved && isGoogleDriveUrl(row.invoice_image_url) ? getImageThumbnailUrl(resolved, 150) : resolved;
              return thumb ? ([row.purchase_id, thumb] as const) : null;
            } catch {
              return null;
            }
          })
      );
      if (reqId === purchaseReqRef.current) {
        const nextMap: Record<string, string> = {};
        urlEntries.forEach((entry) => {
          if (entry) nextMap[entry[0]] = entry[1];
        });
        setPurchaseThumbUrls(nextMap);
      }
    } catch (err) {
      if (reqId === purchaseReqRef.current) {
        console.error('Error fetching mobile purchase history:', err);
      }
    } finally {
      if (reqId === purchaseReqRef.current) {
        setPurchaseLoading(false);
      }
    }
  };

  const fetchInventoryRef = useRef(fetchInventory);
  useEffect(() => { fetchInventoryRef.current = fetchInventory; });
  const fetchTabCountsRef = useRef(fetchTabCounts);
  useEffect(() => { fetchTabCountsRef.current = fetchTabCounts; });
  const fetchPurchaseHistoryRef = useRef(fetchPurchaseHistory);
  useEffect(() => { fetchPurchaseHistoryRef.current = fetchPurchaseHistory; });

  useEffect(() => {
    const channel = supabase.channel(channelName)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'inventory' }, () => {
        fetchInventoryRef.current(0, true);
        fetchTabCountsRef.current();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'products' }, () => {
        fetchInventoryRef.current(0, true);
        fetchTabCountsRef.current();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'purchases' }, () => {
        fetchPurchaseHistoryRef.current();
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, []);

  useEffect(() => {
    const nextFilter = route.params?.filter;
    const nextSearch = route.params?.search;
    const nextSection = route.params?.section;
    if (nextFilter !== undefined || nextSearch !== undefined || nextSection !== undefined) {
      if (nextSection === 'stock' || nextSection === 'purchases') {
        setMainSection(nextSection);
      }
      const mappedTab = inventoryStockFilterToMobileTab(nextFilter);
      if (mappedTab) {
        setMainSection('stock');
        setActiveTab(mappedTab);
      }
      if (typeof nextSearch === 'string') {
        setSearchQuery(nextSearch);
      }
      setPage(0);
      navigation.setParams({ filter: undefined, search: undefined, section: undefined });
    }
  }, [route.params?.filter, route.params?.search, route.params?.section, navigation]);

  useFocusEffect(useCallback(() => {
    setPage(0); setLoading(true);
    fetchTabCounts(); fetchInventory(0, true);
    if (mainSection === 'purchases') fetchPurchaseHistory();
  }, [activeTab, debouncedSearchQuery, mainSection]));

  const onRefresh = () => {
    setRefreshing(true); setPage(0);
    fetchTabCounts(); fetchInventory(0, true);
    if (mainSection === 'purchases') fetchPurchaseHistory();
  };

  const onLoadMore = () => {
    if (!hasMore || loadingMore || loading) return;
    const nextPage = page + 1; setPage(nextPage); setLoadingMore(true); fetchInventory(nextPage, false);
  };

  const handleEdit = useCallback((item: InventoryItem) => {
    setEditingItem(item); 
    setItemName(item.item_name); 
    setSku(item.products?.sku || '');
    setUnit(item.products?.unit || item.unit || 'Pcs');
    setHsnSac(item.products?.hsn_sac || '');
    setTaxMode((item.products?.tax_mode as any) || 'exclusive');
    setCgstRate(item.products?.cgst_rate?.toString() || '9');
    setSgstRate(item.products?.sgst_rate?.toString() || '9');
    setIgstRate(item.products?.igst_rate?.toString() || '18');

    setQuantity(item.quantity.toString());
    setCostPrice(item.cost_price?.toString() || '0'); 
    setSellingRate(item.selling_rate?.toString() || '0');
    setThreshold(item.low_stock_threshold?.toString() || '5');
    setMinStockLevel(item.minimum_stock_level?.toString() || '0');
    setLocation(item.location || '');
    
    setModalVisible(true);
  }, []);

  const handleSave = async () => {
    if (!isAdmin) { showToast({ title: 'Permission Error', message: 'Only administrators can add or edit inventory items.', type: 'error' }); return; }
    if (!itemName.trim()) { showToast({ title: 'Validation Error', message: 'Item name is required.', type: 'error' }); return; }
    
    const parsedQty = parseFloat(quantity) || 0;
    const parsedCost = parseFloat(costPrice) || 0;
    const parsedSelling = parseFloat(sellingRate) || 0;
    const parsedThreshold = parseFloat(threshold) || 5;
    const parsedMinStock = parseFloat(minStockLevel) || 0;
    
    const parsedCgst = parseFloat(cgstRate) || 0;
    const parsedSgst = parseFloat(sgstRate) || 0;
    const parsedIgst = parseFloat(igstRate) || 0;

    setSaving(true);
    try {
      if (editingItem) {
        const { error: prodErr } = await supabase.from('products').update({
          name: itemName.trim(),
          sku: sku.trim() || null,
          unit: unit.trim() || 'Pcs',
          hsn_sac: hsnSac.trim() || null,
          tax_mode: taxMode,
          cgst_rate: parsedCgst,
          sgst_rate: parsedSgst,
          igst_rate: parsedIgst,
        }).eq('id', editingItem.product_id);
        if (prodErr) throw prodErr;

        const { error: invErr } = await supabase.from('inventory').update({
          item_name: itemName.trim(),
          unit: unit.trim() || 'Pcs',
          purchase_rate: parsedCost,
          selling_rate: parsedSelling,
          low_stock_threshold: parsedThreshold,
          minimum_stock_level: parsedMinStock,
          location: location.trim() || null,
          last_updated: new Date().toISOString(),
        }).eq('id', editingItem.id);
        if (invErr) throw invErr;
        
        showToast({ title: 'Success', message: 'Item updated successfully', type: 'success' });
      }
      setModalVisible(false);
      setPage(0); fetchTabCounts(); fetchInventory(0, true);
    } catch (err: any) {
      showToast({ title: 'Error', message: err.message || 'Failed to save item', type: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = (id: string) => {
    if (!isAdmin) { showToast({ title: 'Permission Error', message: 'Only admins can delete inventory.', type: 'error' }); return; }
    const targetItem = items.find(i => i.id === id);
    showAlert(
      'Delete Item',
      `Are you sure you want to delete "${targetItem?.item_name || 'this item'}"?`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: () => handleDelete(id) },
      ]
    );
  };

  const handleDelete = async (id: string) => {
    try {
      const inv = items.find(i => i.id === id);
      if (inv?.product_id) {
        const { error: prodErr } = await supabase.from('products').delete().eq('id', inv.product_id);
        if (prodErr && prodErr.code === '23503') {
          const { error: softErr } = await supabase.from('products').update({ is_active: false }).eq('id', inv.product_id);
          if (softErr) throw softErr;
        } else if (prodErr) {
          throw prodErr;
        }
      }

      showToast({ title: 'Success', message: 'Item deleted', type: 'success' });
      setPage(0); fetchTabCounts(); fetchInventory(0, true);
    } catch (err: any) {
      showToast({ title: 'Error', message: 'Failed to delete item', type: 'error' });
    }
  };

  const renderInventoryItem = useCallback(({ item }: { item: InventoryItem }) => (
    <InventoryRow item={item} isAdmin={isAdmin} onOpenActions={setActionItem} />
  ), [isAdmin]);

  const renderPurchaseCard = useCallback(({ item }: { item: PurchaseWithDetails }) => {
    const thumb = purchaseThumbUrls[item.purchase_id] || (isGoogleDriveUrl(item.invoice_image_url) ? getImageThumbnailUrl(item.invoice_image_url, 150) : null);
    const rawRate = Number(item.purchase_rate);
    const qty = Number(item.quantity) || 0;
    const baseTotal = Number(item.subtotal) > 0 ? Number(item.subtotal) : Number(item.total_amount);
    const hasExplicitRate = Number.isFinite(rawRate) && rawRate > 0;
    const canDeriveRate = !hasExplicitRate && qty > 0 && Number.isFinite(baseTotal) && baseTotal > 0;
    const derivedRate = canDeriveRate ? baseTotal / qty : 0;

    return (
      <AppPressable
        style={styles.purchaseCard}
        onPress={() => setSelectedPurchase(item)}
        accessibilityRole="button"
        accessibilityLabel={`Purchase order ${item.purchase_code}, ${item.product_name}, total ${formatCurrency(item.total_amount)}`}
      >
        <View style={styles.purchaseCardHeader}>
          <View style={styles.poBadge}>
            <Text style={styles.poBadgeText}>{item.purchase_code}</Text>
          </View>
          <Text style={styles.purchaseDate}>{formatDate(item.purchase_date)}</Text>
        </View>

        <View style={styles.purchaseCardBody}>
          <View style={styles.purchaseMain}>
            <Text style={styles.purchaseProductName} numberOfLines={2}>
              {item.product_name}
            </Text>
            <View style={styles.purchaseSupplierRow}>
              <Building2 size={13} color={colors.textMuted} />
              <Text style={styles.purchaseSupplierName} numberOfLines={1}>
                {item.supplier_name}
              </Text>
            </View>
            <View style={styles.purchaseMetaRow}>
              <Text style={styles.purchaseQtyText}>
                Qty: <Text style={styles.boldText}>{formatQty(qty, item.product_unit)}</Text>
                {hasExplicitRate
                  ? ` @ ${formatCurrency(rawRate)}`
                  : canDeriveRate
                  ? ` • ${item.product_id ? '@' : 'Avg'} ${formatCurrency(derivedRate)}`
                  : ''}
              </Text>
              {!hasExplicitRate && !canDeriveRate ? (
                <View style={styles.rateMissingBadge}>
                  <AlertCircle size={11} color={colors.statusWaitingFg} />
                  <Text style={styles.rateMissingText}>Rate not recorded</Text>
                </View>
              ) : null}
            </View>
          </View>

          {item.invoice_image_url && thumb ? (
            <View style={styles.purchaseThumbWrapper}>
              <Image
                source={{ uri: thumb }}
                style={styles.purchaseThumb}
                resizeMode="cover"
              />
            </View>
          ) : null}
        </View>

        <View style={styles.purchaseCardFooter}>
          <Text style={styles.purchaseTotalLabel}>Total Amount</Text>
          <View style={styles.purchaseTotalRight}>
            <Text style={styles.purchaseTotalValue}>{formatCurrency(item.total_amount)}</Text>
            <ChevronRight size={16} color={colors.primary} />
          </View>
        </View>
      </AppPressable>
    );
  }, []);

  return (
    <View style={styles.container}>
      <AppHeader
        title="Inventory"
        showBack={false}
        rightLabel={isAdmin ? 'Log purchase' : undefined}
        rightIcon={isAdmin ? <Plus size={15} color={colors.textInverse} /> : undefined}
        onRightPress={isAdmin ? () => navigation.navigate('PurchaseIntake') : undefined}
        rightAccessibilityLabel="Log new purchase"
      />

      {/* Segmented Control (tintBlue track + brand blue active segment) */}
      <View style={styles.segmentedWrap}>
        <View style={styles.mainNav}>
          <AppPressable
            style={[styles.mainNavTab, mainSection === 'stock' && styles.mainNavTabActive]}
            onPress={() => setMainSection('stock')}
            accessibilityRole="button"
            accessibilityState={{ selected: mainSection === 'stock' }}
          >
            <Layers size={15} color={mainSection === 'stock' ? colors.textInverse : colors.textSecondary} />
            <Text style={[styles.mainNavText, mainSection === 'stock' && styles.mainNavTextActive]}>
              Stock ({counts.All || 0})
            </Text>
          </AppPressable>

          <AppPressable
            style={[styles.mainNavTab, mainSection === 'purchases' && styles.mainNavTabActive]}
            onPress={() => setMainSection('purchases')}
            accessibilityRole="button"
            accessibilityState={{ selected: mainSection === 'purchases' }}
          >
            <History size={15} color={mainSection === 'purchases' ? colors.textInverse : colors.textSecondary} />
            <Text style={[styles.mainNavText, mainSection === 'purchases' && styles.mainNavTextActive]}>
              Purchase History
            </Text>
          </AppPressable>
        </View>
      </View>

      {/* Search Header */}
      <View style={styles.headerArea}>
        <View style={[styles.searchContainer, isSearchFocused && styles.searchFocused]}>
          <Search size={16} color={isSearchFocused ? colors.primary : colors.textMuted} style={styles.searchIcon} />
          <TextInput
            style={styles.searchInput}
            placeholder={mainSection === 'stock' ? 'Search products or SKU...' : 'Search POs, suppliers, products...'}
            placeholderTextColor={colors.textMuted}
            value={searchQuery}
            onChangeText={(text) => {
              setPage(0);
              setSearchQuery(text);
            }}
            onFocus={() => setIsSearchFocused(true)}
            onBlur={() => setIsSearchFocused(false)}
            returnKeyType="search"
          />
          {searchQuery.length > 0 && (
            <AppPressable
              style={styles.clearSearchBtn}
              onPress={() => {
                setPage(0);
                setSearchQuery('');
              }}
              accessibilityRole="button"
              accessibilityLabel="Clear search"
            >
              <X size={16} color={colors.textMuted} />
            </AppPressable>
          )}
        </View>

        {mainSection === 'stock' && (
          <View style={styles.tabsContainer}>
            {(['All', 'Low Stock', 'Out of Stock'] as TabValue[]).map((tab) => (
              <AppPressable
                key={tab}
                style={[styles.tabPill, activeTab === tab && styles.tabPillActive]}
                onPress={() => {
                  setPage(0);
                  setActiveTab(tab);
                }}
                accessibilityRole="button"
                accessibilityState={{ selected: activeTab === tab }}
              >
                <Text style={[styles.tabText, activeTab === tab && styles.tabTextActive]}>
                  {tab} ({counts[tab] || 0})
                </Text>
              </AppPressable>
            ))}
          </View>
        )}
      </View>

      {/* Content Section */}
      {mainSection === 'stock' ? (
        loading ? <SkeletonList count={4} /> : (
          <FlatList
            data={items}
            keyExtractor={item => item.id}
            extraData={`${activeTab}|${debouncedSearchQuery}`}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={[styles.listContent, { paddingBottom: bottomPadding }]}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} colors={[colors.primary]} />}
            onEndReached={onLoadMore}
            onEndReachedThreshold={0.5}
            ListFooterComponent={loadingMore ? <ActivityIndicator size="small" color={colors.primary} style={{ margin: spacing.md }} /> : null}
            initialNumToRender={10}
            maxToRenderPerBatch={5}
            windowSize={11}
            ListEmptyComponent={
              <EmptyState
                icon={PackageOpen}
                message={searchQuery ? 'No items found' : 'No inventory items'}
                subMessage={searchQuery ? 'Try adjusting your search terms.' : 'Add items via Log purchase in the header.'}
                ctaLabel={isAdmin && !searchQuery ? 'Log purchase' : undefined}
                onCta={isAdmin && !searchQuery ? () => navigation.navigate('PurchaseIntake') : undefined}
              />
            }
            renderItem={renderInventoryItem}
          />
        )
      ) : (
        purchaseLoading ? <SkeletonList count={4} /> : (
          <FlatList
            data={purchases}
            keyExtractor={item => item.purchase_id}
            contentContainerStyle={[styles.listContent, { paddingBottom: bottomPadding }]}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} colors={[colors.primary]} />}
            initialNumToRender={10}
            maxToRenderPerBatch={5}
            windowSize={11}
            removeClippedSubviews={true}
            ListEmptyComponent={
              <EmptyState
                icon={History}
                message={searchQuery ? 'No purchase records found' : 'No purchase history'}
                subMessage={searchQuery ? 'Try adjusting your search terms.' : 'Log a purchase intake to record stock & supplier bills.'}
                ctaLabel={isAdmin && !searchQuery ? 'Log purchase' : undefined}
                onCta={isAdmin && !searchQuery ? () => navigation.navigate('PurchaseIntake') : undefined}
              />
            }
            renderItem={renderPurchaseCard}
          />
        )
      )}

      {/* Item Row Overflow Actions Sheet */}
      <BottomSheet visible={!!actionItem} onClose={() => setActionItem(null)}>
        {actionItem ? (
          <View>
            <Text style={styles.sheetTitle} numberOfLines={2}>{actionItem.item_name}</Text>
            <Text style={styles.sheetSub}>
              {actionItem.quantity <= 0
                ? 'Out of stock'
                : formatQty(actionItem.quantity, actionItem.unit, 'in stock')} • Cost {formatCurrency(actionItem.cost_price)}
            </Text>

            <AppPressable
              style={styles.sheetRow}
              onPress={() => {
                const target = actionItem;
                setActionItem(null);
                handleEdit(target);
              }}
              accessibilityRole="button"
              accessibilityLabel={`Edit ${actionItem.item_name}`}
            >
              <View style={[styles.sheetIconBox, { backgroundColor: colors.tintBlue }]}>
                <Edit2 size={18} color={colors.primary} />
              </View>
              <Text style={styles.sheetRowText}>Edit item details</Text>
            </AppPressable>

            <AppPressable
              style={styles.sheetRow}
              onPress={() => {
                setActionItem(null);
                navigation.navigate('PurchaseIntake');
              }}
              accessibilityRole="button"
              accessibilityLabel="Add stock via Log purchase"
            >
              <View style={[styles.sheetIconBox, { backgroundColor: colors.statusCompletedBg }]}>
                <PackagePlus size={18} color={colors.statusCompletedFg} />
              </View>
              <Text style={styles.sheetRowText}>Add stock (Log purchase)</Text>
            </AppPressable>

            <AppPressable
              style={[styles.sheetRow, styles.sheetRowLast]}
              onPress={() => {
                const targetId = actionItem.id;
                setActionItem(null);
                setTimeout(() => confirmDelete(targetId), 200);
              }}
              accessibilityRole="button"
              accessibilityLabel={`Delete ${actionItem.item_name}`}
            >
              <View style={[styles.sheetIconBox, { backgroundColor: colors.statusUrgentBg }]}>
                <Trash2 size={18} color={colors.statusUrgentFg} />
              </View>
              <Text style={[styles.sheetRowText, { color: colors.statusUrgentFg }]}>Delete item</Text>
            </AppPressable>
          </View>
        ) : null}
      </BottomSheet>

      {/* Purchase Detail Modal */}
      <PurchaseDetailModalMobile
        purchase={selectedPurchase}
        onClose={() => setSelectedPurchase(null)}
      />

      {/* Edit Catalog Item Sheet */}
      <InventoryFormSheet
        visible={modalVisible}
        isEditing={!!editingItem}
        saving={saving}
        
        itemName={itemName} sku={sku} unit={unit} hsnSac={hsnSac} taxMode={taxMode}
        cgstRate={cgstRate} sgstRate={sgstRate} igstRate={igstRate}
        costPrice={costPrice} sellingRate={sellingRate} quantity={quantity} 
        threshold={threshold} minStockLevel={minStockLevel} location={location}
        
        onChangeName={setItemName} onChangeSku={setSku} onChangeUnit={setUnit} 
        onChangeHsnSac={setHsnSac} onChangeTaxMode={setTaxMode} 
        onChangeCgst={setCgstRate} onChangeSgst={setSgstRate} onChangeIgst={setIgstRate}
        onChangeCost={setCostPrice} onChangeSelling={setSellingRate} onChangeQty={setQuantity} 
        onChangeThreshold={setThreshold} onChangeMinStock={setMinStockLevel} onChangeLocation={setLocation}
        
        onClose={() => setModalVisible(false)}
        onSave={handleSave}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  segmentedWrap: {
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: spacing.xs,
  },
  mainNav: {
    flexDirection: 'row',
    backgroundColor: colors.tintBlue,
    borderRadius: radius.md,
    padding: 4,
    gap: 4,
    borderWidth: 1,
    borderColor: colors.borderBlueTint,
  },
  mainNavTab: {
    flex: 1,
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.sm + 2,
    gap: 6,
  },
  mainNavTabActive: {
    backgroundColor: colors.primary,
  },
  mainNavText: {
    ...typography.caption,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  mainNavTextActive: {
    color: colors.textInverse,
    fontWeight: '700',
  },
  headerArea: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xs,
    paddingBottom: spacing.sm,
    borderBottomWidth: 1,
    borderColor: colors.borderSubtle,
    backgroundColor: colors.surface,
  },
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surfaceSubtle,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    height: 44,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    marginBottom: spacing.xs,
  },
  searchFocused: { borderColor: colors.primary, backgroundColor: colors.surface },
  searchIcon: { marginRight: spacing.sm },
  searchInput: { flex: 1, ...typography.body, color: colors.textPrimary, height: '100%' },
  clearSearchBtn: {
    minWidth: 44,
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: -spacing.xs,
  },
  tabsContainer: {
    flexDirection: 'row',
    gap: spacing.xs,
    marginTop: spacing.xs,
  },
  tabPill: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  tabPillActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  tabText: {
    ...typography.caption,
    color: colors.textSecondary,
    fontWeight: '600',
  },
  tabTextActive: {
    color: colors.textInverse,
    fontWeight: '700',
  },
  listContent: { padding: spacing.lg },
  purchaseCard: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    borderRadius: radius.card,
    padding: spacing.md,
    marginBottom: spacing.md,
    ...shadow.card,
  },
  purchaseCardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.sm,
  },
  poBadge: {
    backgroundColor: colors.tintBlue,
    borderWidth: 1,
    borderColor: colors.borderBlueTint,
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    borderRadius: radius.sm,
  },
  poBadgeText: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.primary,
    fontVariant: ['tabular-nums'],
  },
  purchaseDate: {
    ...typography.caption,
    color: colors.textMuted,
  },
  purchaseCardBody: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  purchaseMain: {
    flex: 1,
  },
  purchaseProductName: {
    ...typography.bodyBold,
    color: colors.textPrimary,
  },
  purchaseSupplierRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 4,
  },
  purchaseSupplierName: {
    ...typography.caption,
    color: colors.textSecondary,
    flex: 1,
  },
  purchaseMetaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: spacing.xs,
    marginTop: 4,
  },
  purchaseQtyText: {
    ...typography.caption,
    color: colors.textMuted,
    fontVariant: ['tabular-nums'],
  },
  boldText: {
    fontWeight: '700',
    color: colors.textPrimary,
  },
  rateMissingBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.statusWaitingBg,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: radius.sm,
  },
  rateMissingText: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.statusWaitingFg,
  },
  purchaseThumbWrapper: {
    width: 52,
    height: 52,
    borderRadius: radius.md,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    backgroundColor: colors.surfaceSubtle,
  },
  purchaseThumb: {
    width: '100%',
    height: '100%',
  },
  purchaseCardFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: colors.borderSubtle,
    paddingTop: spacing.sm,
    marginTop: spacing.sm,
  },
  purchaseTotalLabel: {
    ...typography.caption,
    fontWeight: '600',
    color: colors.textMuted,
  },
  purchaseTotalRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  purchaseTotalValue: {
    ...typography.bodyBold,
    fontSize: 15,
    fontVariant: ['tabular-nums'],
    color: colors.primary,
  },
  sheetTitle: {
    ...typography.h2,
    color: colors.textPrimary,
    marginBottom: 4,
  },
  sheetSub: {
    ...typography.caption,
    color: colors.textSecondary,
    fontVariant: ['tabular-nums'],
    marginBottom: spacing.md,
  },
  sheetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 52,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSubtle,
    gap: spacing.md,
  },
  sheetRowLast: {
    borderBottomWidth: 0,
  },
  sheetIconBox: {
    width: 38,
    height: 38,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetRowText: {
    ...typography.bodyBold,
    color: colors.textPrimary,
  },
});
