import { AppPressable } from '../../components/common/AppPressable';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import { View, Text, StyleSheet, FlatList, RefreshControl, ActivityIndicator, Platform } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { Bell, Mail, MessageCircle, BellDot } from 'lucide-react-native';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../context/AuthContext';
import AppHeader from '../../components/common/AppHeader';
import EmptyState from '../../components/common/EmptyState';
import SkeletonCard from '../../components/common/SkeletonCard';
import { colors, radius, spacing, shadow, typography } from '../../tokens';
import { useBottomInsetPadding } from '../../hooks/useBottomInsetPadding';

type Notification = {
  id: string;
  job_id: string | null;
  channel: 'push' | 'whatsapp' | 'email';
  message: string;
  sent_at: string;
  status: 'pending' | 'sent' | 'failed';
  is_read: boolean;
  type?: string;
};

type TabValue = 'All' | 'Unread' | 'Important';

const PAGE_SIZE = 20;

const getIconData = (channel: string) => {
  switch (channel) {
    case 'whatsapp':
      return { icon: <MessageCircle size={24} color={colors.accentGreen} />, bg: colors.statusCompletedBg };
    case 'email':
      return { icon: <Mail size={24} color={colors.accentBlue} />, bg: colors.statusWaitingBg };
    case 'push':
    default:
      return { icon: <Bell size={24} color={colors.accentLightPurple} />, bg: colors.statusInProgressBg };
  }
};

const formatRelativeTime = (dateStr: string) => {
  if (!dateStr) return '';
  const date = new Date(dateStr);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffMins = Math.round(diffMs / 60000);
  const diffHours = Math.round(diffMins / 60);
  const diffDays = Math.round(diffHours / 24);

  if (diffMins < 60) return `${diffMins}m ago`;
  if (diffHours < 24) return `${diffHours}h ago`;
  return `${diffDays}d ago`;
};

const NotificationRow = React.memo(({ item, onPress }: { item: Notification, onPress: (item: Notification) => void }) => {
  const { icon, bg } = getIconData(item.channel);
  const isRead = item.is_read;
  
  return (
    <AppPressable
      style={[styles.rowCard, isRead && styles.rowCardRead]}
      onPress={() => onPress(item)}
      activeOpacity={0.7}
    >
      <View style={[styles.rowIconBox, { backgroundColor: bg }]}>
        {icon}
      </View>
      
      <View style={styles.rowDetails}>
        <Text style={[styles.message, isRead && styles.messageRead]} numberOfLines={2}>
          {item.message}
        </Text>
      </View>

      <View style={styles.rowTrailing}>
        <Text style={styles.timeText}>{formatRelativeTime(item.sent_at)}</Text>
        {!isRead && <View style={styles.unreadDot} />}
      </View>
    </AppPressable>
  );
});

export default function NotificationsScreen() {
  const { user, role } = useAuth();
  const navigation = useNavigation<any>();
  const bottomPadding = useBottomInsetPadding('nav');

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [activeTab, setActiveTab] = useState<TabValue>('All');
  
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(true);
  const requestSeqRef = useRef(0);
  const fetchingMoreRef = useRef(false);

  const [counts, setCounts] = useState<Record<string, number>>({
    All: 0,
    Unread: 0,
    Important: 0});

  const fetchTabCounts = useCallback(async () => {
    if (!user) return;
    try {
      const [allRes, unreadRes, impRes] = await Promise.all([
        supabase.from('notifications').select('id', { count: 'exact', head: true }).eq('recipient_user_id', user.id),
        supabase.from('notifications').select('id', { count: 'exact', head: true }).eq('recipient_user_id', user.id).eq('is_read', false),
        supabase.from('notifications').select('id', { count: 'exact', head: true }).eq('recipient_user_id', user.id).or('status.eq.failed,type.eq.urgent'),
      ]);

      setCounts({
        All: allRes.count ?? 0,
        Unread: unreadRes.count ?? 0,
        Important: impRes.count ?? 0,
      });
    } catch (err) {
      console.error('Error fetching notification tab counts:', err);
    }
  }, [user]);

  const fetchNotifications = useCallback(async (pageNum: number, replace: boolean) => {
    if (!user) return;
    if (!replace && fetchingMoreRef.current) return;
    if (!replace) fetchingMoreRef.current = true;
    const reqId = replace ? ++requestSeqRef.current : requestSeqRef.current;

    try {
      let query = supabase
        .from('notifications')
        .select('*')
        .eq('recipient_user_id', user.id)
        .order('sent_at', { ascending: false });

      if (activeTab === 'Unread') {
        query = query.eq('is_read', false);
      } else if (activeTab === 'Important') {
        query = query.or('status.eq.failed,type.eq.urgent');
      }

      const from = pageNum * PAGE_SIZE;
      const to = from + PAGE_SIZE - 1;
      query = query.range(from, to);

      const { data, error } = await query;
      if (error) throw error;
      if (reqId !== requestSeqRef.current) return;

      if (replace) {
        setNotifications(data || []);
      } else {
        setNotifications(prev => {
          const seen = new Set(prev.map(n => n.id));
          const newItems = (data || []).filter((n: any) => !seen.has(n.id));
          return [...prev, ...newItems];
        });
      }
      
      setHasMore((data || []).length === PAGE_SIZE);
    } catch (err) {
      if (reqId === requestSeqRef.current) {
        console.error('Error fetching notifications:', err);
      }
    } finally {
      if (!replace) fetchingMoreRef.current = false;
      if (reqId === requestSeqRef.current) {
        setLoading(false);
        setRefreshing(false);
        setLoadingMore(false);
      }
    }
  }, [user, activeTab]);

  useFocusEffect(
    useCallback(() => {
      setPage(0);
      setLoading(true);
      fetchTabCounts();
      fetchNotifications(0, true);
      
      const channel = supabase
        .channel(`notifications_screen_${user?.id || 'anon'}`)
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'notifications', filter: `recipient_user_id=eq.${user?.id}` },
          () => {
            fetchTabCounts();
            fetchNotifications(0, true);
          }
        )
        .subscribe();

      return () => {
        supabase.removeChannel(channel);
      };
    }, [user?.id, activeTab])
  );

  const onRefresh = () => {
    setRefreshing(true);
    setPage(0);
    fetchTabCounts();
    fetchNotifications(0, true);
  };

  const onLoadMore = () => {
    if (!hasMore || loadingMore || loading) return;
    const nextPage = page + 1;
    setPage(nextPage);
    setLoadingMore(true);
    fetchNotifications(nextPage, false);
  };

  const markAllRead = async () => {
    if (!user) return;
    setNotifications(prev => prev.map(n => ({ ...n, is_read: true })));
    await supabase
      .from('notifications')
      .update({ is_read: true })
      .eq('recipient_user_id', user.id)
      .eq('is_read', false);
    fetchTabCounts();
  };

  const handleNotificationPress = useCallback(async (item: Notification) => {
    if (!item.is_read) {
      setNotifications(prev => prev.map(n => n.id === item.id ? { ...n, is_read: true } : n));
      await supabase
        .from('notifications')
        .update({ is_read: true })
        .eq('id', item.id);
      fetchTabCounts();
    }

    const msg = (item.message || '').toLowerCase();
    const type = (item.type || '').toLowerCase();

    // 1. Material return reminder (prioritized over generic job_id)
    if (type.includes('material_return') || msg.includes('return material') || msg.includes('material return')) {
      if (role === 'technician') {
        navigation.navigate('TechnicianRoot', { screen: 'AllottedMaterialsScreen', params: { mode: 'scoped', jobId: item.job_id } });
      } else if (role === 'admin') {
        navigation.navigate('AdminRoot', { screen: 'AllottedMaterialsScreen', params: { mode: 'all', jobId: item.job_id } });
      } else if (role === 'receptionist') {
        navigation.navigate('ReceptionistRoot', { screen: 'AllottedMaterialsScreen', params: { mode: 'all', jobId: item.job_id } });
      }
      return;
    }

    if (item.job_id) {
      if (role === 'admin') {
        navigation.navigate('AdminRoot', { screen: 'AdminJobDetail', params: { jobId: item.job_id } });
      } else if (role === 'receptionist') {
        navigation.navigate('ReceptionistRoot', { screen: 'JobDetail', params: { jobId: item.job_id } });
      } else if (role === 'technician') {
        navigation.navigate('TechnicianRoot', { screen: 'UpdateWork', params: { jobId: item.job_id } });
      }
    } else {

      if (
        type.includes('salary') ||
        type.includes('payroll') ||
        type.includes('leave') ||
        msg.includes('salary') ||
        msg.includes('payroll') ||
        msg.includes('payslip') ||
        msg.includes('leave')
      ) {
        if (role === 'admin') {
          navigation.navigate('AdminRoot', { screen: 'Salary' });
        } else if (role === 'receptionist') {
          navigation.navigate('ReceptionistRoot', { screen: 'ReceptionistTabs', params: { screen: 'Salary' } });
        } else if (role === 'technician') {
          navigation.navigate('TechnicianRoot', { screen: 'TechnicianTabs', params: { screen: 'Salary' } });
        }
      } else if (
        type.includes('attendance') ||
        type.includes('checkin') ||
        type.includes('late') ||
        msg.includes('attendance') ||
        msg.includes('check-in') ||
        msg.includes('check in') ||
        msg.includes('late')
      ) {
        if (role === 'admin') {
          navigation.navigate('AdminRoot', { screen: 'StaffAttendanceOverview' });
        } else if (role === 'receptionist') {
          navigation.navigate('ReceptionistRoot', { screen: 'ReceptionistTabs', params: { screen: 'Attendance' } });
        } else if (role === 'technician') {
          navigation.navigate('TechnicianRoot', { screen: 'TechnicianTabs', params: { screen: 'Attendance' } });
        }
      } else if (
        type.includes('inventory') ||
        type.includes('stock') ||
        msg.includes('inventory') ||
        msg.includes('stock') ||
        msg.includes('threshold')
      ) {
        if (role === 'admin') {
          navigation.navigate('AdminRoot', { screen: 'Inventory' });
        } else if (role === 'receptionist') {
          navigation.navigate('ReceptionistRoot', { screen: 'InventoryScreen' });
        }
      } else if (type.includes('sale') || msg.includes('sale') || msg.includes('counter sale')) {
        if (role === 'admin') {
          navigation.navigate('AdminRoot', { screen: 'SalesList' });
        } else if (role === 'receptionist') {
          navigation.navigate('ReceptionistRoot', { screen: 'SalesList' });
        }
      } else if (type.includes('material') || msg.includes('material') || msg.includes('allotted')) {
        if (role === 'admin') {
          navigation.navigate('AdminRoot', { screen: 'AllottedMaterialsScreen', params: { mode: 'all' } });
        } else if (role === 'receptionist') {
          navigation.navigate('ReceptionistRoot', { screen: 'AllottedMaterialsScreen', params: { mode: 'all' } });
        } else if (role === 'technician') {
          navigation.navigate('TechnicianRoot', { screen: 'AllottedMaterialsScreen', params: { mode: 'scoped' } });
        }
      }
    }
  }, [fetchTabCounts, role, navigation]);

  const handleTabChange = (tab: TabValue) => {
    setActiveTab(tab);
  };

  const renderNotificationItem = useCallback(({ item }: { item: Notification }) => (
    <NotificationRow item={item} onPress={handleNotificationPress} />
  ), [handleNotificationPress]);

  return (
    <View style={styles.container}>
      <AppHeader title="Notifications" showBack={true} />

      <View style={styles.headerArea}>
        <View style={styles.tabsContainer}>
          {(['All', 'Unread', 'Important'] as TabValue[]).map((tab) => {
            const isActive = activeTab === tab;
            return (
              <AppPressable
                key={tab}
                style={[styles.tab, isActive && styles.tabActive]}
                onPress={() => handleTabChange(tab)}
              >
                <Text style={[styles.tabText, isActive && styles.tabTextActive]}>
                  {tab} ({counts[tab] || 0})
                </Text>
              </AppPressable>
            );
          })}
        </View>

        {counts.Unread > 0 && activeTab !== 'Important' && (
          <AppPressable style={styles.markReadBtn} onPress={markAllRead}>
            <BellDot size={16} color={colors.primary} />
            <Text style={styles.markReadText}>Mark all as read</Text>
          </AppPressable>
        )}
      </View>

      {Platform.OS === 'web' && (
        <View style={styles.webNotice}>
          <Text style={styles.webNoticeText}>
            Real-time in-app notifications sync automatically while this tab is open.
          </Text>
        </View>
      )}

      {loading ? (
        <View style={styles.listContent}>
          {[1, 2, 3, 4, 5].map(i => <SkeletonCard key={i} />)}
        </View>
      ) : (
        <FlatList
          data={notifications}
          keyExtractor={item => item.id}
          contentContainerStyle={[styles.listContent, { paddingBottom: bottomPadding + spacing.xl }]}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />
          }
          onEndReached={onLoadMore}
          onEndReachedThreshold={0.5}
          ListFooterComponent={loadingMore ? <ActivityIndicator size="small" color={colors.primary} style={{ margin: spacing.md }} /> : null}
          ListEmptyComponent={
            <EmptyState
              icon={Bell}
              heading={activeTab === 'All' ? 'No notifications yet' : `No ${activeTab.toLowerCase()} notifications`}
              subtext="You're all caught up!"
            />
          }
          renderItem={renderNotificationItem}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background},
  headerArea: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderColor: colors.borderSubtle},
  tabsContainer: {
    flexDirection: 'row',
    gap: spacing.sm},
  tab: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.borderSubtle},
  tabActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary},
  tabText: {
    ...typography.caption,
    color: colors.textSecondary,
    fontWeight: '600'},
  tabTextActive: {
    color: colors.textInverse},
  markReadBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 44,
    gap: spacing.xs,
    paddingHorizontal: spacing.xs},
  markReadText: {
    ...typography.caption,
    color: colors.primary,
    fontWeight: '600'},
  listContent: {
    padding: spacing.lg},
  rowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: radius.card,
    padding: spacing.md,
    marginBottom: spacing.sm,
    borderWidth: 1,
    borderColor: colors.borderSubtle},
  rowCardRead: {
    backgroundColor: colors.surfaceSubtle,
    opacity: 0.85},
  rowIconBox: {
    width: 48,
    height: 48,
    borderRadius: radius.sm,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: spacing.md},
  rowDetails: {
    flex: 1,
    marginRight: spacing.sm},
  message: {
    ...typography.bodyBold,
    color: colors.textPrimary},
  messageRead: {
    ...typography.body,
    color: colors.textSecondary},
  rowTrailing: {
    alignItems: 'flex-end',
    justifyContent: 'center',
    gap: spacing.xs,
    width: 50},
  timeText: {
    ...typography.caption,
    color: colors.textMuted,
    fontSize: 10},
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.accentRed,
  },
  webNotice: {
    marginHorizontal: spacing.md,
    marginTop: spacing.xs,
    marginBottom: spacing.xs,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    backgroundColor: colors.surfaceHover,
    borderRadius: radius.sm,
  },
  webNoticeText: {
    fontSize: 11,
    color: colors.textSecondary,
    textAlign: 'center',
  },
});
