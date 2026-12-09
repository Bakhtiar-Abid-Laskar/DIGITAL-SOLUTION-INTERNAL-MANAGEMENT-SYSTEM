import React, { useState, useCallback } from 'react';
import { View, Text, StyleSheet, FlatList, RefreshControl, Modal, TextInput } from 'react-native';
import { AppPressable } from '../../components/common/AppPressable';
import { useNavigation, useFocusEffect, useRoute } from '@react-navigation/native';
import { Package, ArrowRight, Info, AlertCircle, CheckCircle, Lock } from 'lucide-react-native';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../context/AuthContext';
import { colors, radius, spacing, typography } from '../../tokens';
import { useBottomInsetPadding } from '../../hooks/useBottomInsetPadding';
import Header from '../../components/common/AppHeader';
import Button from '../../components/common/Button';
import ModalShell from '../../components/common/ModalShell';
import ErrorState from '../../components/common/ErrorState';
import { SkeletonList } from '../../components/common/SkeletonCard';
import EmptyState from '../../components/common/EmptyState';
import { mapErrorToUserMessage } from '../../utils/errorMessages';
import { formatCurrency, isJobLockedForRole, getTechnicianJobLockMessage } from '@repairshop/shared';
import { assertJobUnlockedForActor, isJobLockedError } from '../../utils/jobLockGuard';

interface Allotment {
  id: string;
  inventory_id: string;
  item_name: string;
  unit: string;
  quantity: number;
  status: string;
  allotted_at: string;
}

export default function AllottedMaterialsScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const jobId = route.params?.jobId;
  const bottomPadding = useBottomInsetPadding('nav');
  
  const { user, role } = useAuth();
  
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [allotments, setAllotments] = useState<Allotment[]>([]);
  const [jobStatus, setJobStatus] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedAllotment, setSelectedAllotment] = useState<Allotment | null>(null);
  const [useQty, setUseQty] = useState('');
  const [isUsing, setIsUsing] = useState(false);

  const fetchAllotments = async (isRefresh = false) => {
    if (!user) return;
    try {
      if (!isRefresh) setLoading(true);
      setError(null);

      // Filter by job_id when viewing a specific job's allotments.
      // material_allotments columns: id, job_id, inventory_id, allotted_by, quantity, status, allotted_at, returned_at
      // Join inventory to get item_name and unit (no direct products FK on material_allotments)
      let query = supabase
        .from('material_allotments')
        .select(`
          id,
          inventory_id,
          technician_id,
          quantity,
          status,
          allotted_at,
          inventory ( item_name, unit )
        `)
        .eq('status', 'allotted')
        .order('allotted_at', { ascending: false });

      if (jobId) {
        query = query.eq('job_id', jobId);
      } else if (user?.id) {
        query = query.eq('technician_id', user.id);
      }

      const { data, error: fetchError } = await query;
      if (fetchError) throw fetchError;

      if (jobId) {
        const { data: jobRow } = await supabase
          .from('jobs')
          .select('status')
          .eq('id', jobId)
          .maybeSingle();
        setJobStatus(jobRow?.status ?? null);
      } else {
        setJobStatus(null);
      }

      setAllotments((data || []).map((item: any) => ({
        id: item.id,
        inventory_id: item.inventory_id,
        item_name: item.inventory?.item_name ?? 'Unknown Material',
        unit: item.inventory?.unit ?? '',
        quantity: Number(item.quantity ?? 0),
        status: item.status,
        allotted_at: item.allotted_at,
      })));
    } catch (err: any) {
      setError(mapErrorToUserMessage(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useFocusEffect(
    useCallback(() => {
      fetchAllotments();
    }, [user])
  );

  const handleUseOnJob = async () => {
    if (!selectedAllotment || !jobId) return;
    const qtyToUse = parseFloat(useQty);
    if (isNaN(qtyToUse) || qtyToUse <= 0 || qtyToUse > selectedAllotment.quantity) {
      alert('Invalid quantity');
      return;
    }

    try {
      setIsUsing(true);
      await assertJobUnlockedForActor(jobId, role);
      const { error } = await supabase.rpc('use_material_allotment', {
        p_allotment_id: selectedAllotment.id,
        p_job_id: jobId,
        p_quantity: qtyToUse  // correct param: p_quantity not p_qty
      });
      if (error) throw error;
      
      setSelectedAllotment(null);
      setUseQty('');
      navigation.goBack(); // Return to job details
    } catch (err: any) {
      alert(mapErrorToUserMessage(err));
      if (isJobLockedError(err)) {
        setSelectedAllotment(null);
        await fetchAllotments(true);
      }
    } finally {
      setIsUsing(false);
    }
  };

  const isTargetJobLocked = Boolean(jobId && isJobLockedForRole(role, jobStatus));

  const renderItem = ({ item }: { item: Allotment }) => (
    <View style={styles.card}>
      <View style={styles.cardHeader}>
        <View style={styles.iconBox}>
          <Package size={20} color={colors.primary} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.materialName}>{item.item_name}</Text>
          <Text style={styles.metaText}>
            Allotted: {new Date(item.allotted_at).toLocaleDateString()}
          </Text>
        </View>
        <View style={styles.qtyBadge}>
          <Text style={styles.qtyText}>{item.quantity} {item.unit}</Text>
        </View>
      </View>
      {jobId && !isTargetJobLocked && (
        <AppPressable 
          style={styles.useBtn} 
          onPress={() => {
            setSelectedAllotment(item);
            setUseQty(String(item.quantity));
          }}
        >
          <CheckCircle size={16} color={colors.textInverse} style={{ marginRight: spacing.sm }} />
          <Text style={styles.useBtnText}>Use on Job</Text>
        </AppPressable>
      )}
    </View>
  );

  return (
    <View style={styles.container}>
      <Header title="My Allotted Materials" showBack />
      
      <View style={styles.infoBanner}>
        {isTargetJobLocked ? (
          <Lock size={18} color={colors.textSecondary} style={{ marginTop: 2 }} />
        ) : (
          <Info size={18} color={colors.primary} style={{ marginTop: 2 }} />
        )}
        <Text style={styles.infoText}>
          {isTargetJobLocked
            ? getTechnicianJobLockMessage(jobStatus)
            : "These are materials you have checked out but haven't consumed on jobs. You can use these directly when logging materials on future jobs."}
        </Text>
      </View>

      {loading && !refreshing ? (
        <SkeletonList count={4} />
      ) : error ? (
        <ErrorState message={error} onRetry={() => fetchAllotments()} />
      ) : (
        <FlatList
          data={allotments}
          keyExtractor={(item) => item.id}
          renderItem={renderItem}
          contentContainerStyle={[styles.listContent, { paddingBottom: bottomPadding }]}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); fetchAllotments(true); }} tintColor={colors.primary} colors={[colors.primary]} />
          }
          ListEmptyComponent={
            <EmptyState
              icon={Package}
              heading="No Allotted Materials"
              message="You don't have any leftover materials."
            />
          }
        />
      )}

      {selectedAllotment && (
        <ModalShell visible={!!selectedAllotment} onClose={() => setSelectedAllotment(null)}>
          <View style={{ padding: spacing.md }}>
            <Text style={{ ...typography.h2, marginBottom: spacing.lg }}>Use Allotment</Text>
            <Text style={{ ...typography.body, marginBottom: spacing.md }}>
              How much of <Text style={{ fontWeight: 'bold' }}>{selectedAllotment.item_name}</Text> do you want to use? (Max: {selectedAllotment.quantity})
            </Text>
            
            <TextInput 
              style={styles.input} 
              keyboardType="numeric" 
              value={useQty} 
              onChangeText={setUseQty} 
              placeholder="Quantity"
              placeholderTextColor={colors.textMuted}
            />

            <View style={{ flexDirection: 'row', gap: spacing.md, marginTop: spacing.xl }}>
              <Button label="Cancel" variant="secondary" onPress={() => setSelectedAllotment(null)} style={{ flex: 1 }} />
              <Button label="Confirm" onPress={handleUseOnJob} loading={isUsing} style={{ flex: 1 }} />
            </View>
          </View>
        </ModalShell>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  infoBanner: {
    flexDirection: 'row',
    backgroundColor: colors.tintBlue,
    padding: spacing.md,
    marginHorizontal: spacing.md,
    marginTop: spacing.md,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.borderBlueTint,
    gap: spacing.sm,
  },
  infoText: {
    flex: 1,
    ...typography.caption,
    color: colors.textSecondary,
    lineHeight: 18,
  },
  listContent: {
    padding: spacing.md,
  },
  card: {
    backgroundColor: colors.surface,
    padding: spacing.md,
    borderRadius: radius.card,
    marginBottom: spacing.md,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  iconBox: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    backgroundColor: colors.tintBlue,
    alignItems: 'center',
    justifyContent: 'center',
  },
  materialName: {
    ...typography.bodyBold,
    color: colors.textPrimary,
    marginBottom: 2,
  },
  metaText: {
    ...typography.caption,
    color: colors.textMuted,
  },
  qtyBadge: {
    backgroundColor: colors.statusCompletedBg,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.statusCompletedBorder,
  },
  qtyText: {
    ...typography.caption,
    color: colors.success,
    fontWeight: '700',
  },
  useBtn: {
    marginTop: spacing.md,
    backgroundColor: colors.primary,
    padding: spacing.sm,
    borderRadius: radius.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  useBtnText: {
    color: colors.textInverse,
    ...typography.bodyBold,
  },
  input: {
    backgroundColor: colors.backgroundAlt,
    color: colors.textPrimary,
    ...typography.body,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
  }
});
