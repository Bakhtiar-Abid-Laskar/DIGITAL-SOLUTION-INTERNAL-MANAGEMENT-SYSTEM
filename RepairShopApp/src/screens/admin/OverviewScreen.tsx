import React, { useState, useCallback } from 'react';
import { View, StyleSheet, Text, ScrollView } from 'react-native';
import { AppPressable } from '../../components/common/AppPressable';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import {
  BarChart3,
  AlertTriangle,
  AlertCircle,
  Info,
  ClipboardList,
  Users,
  Package,
  CheckCircle2,
  Activity,
  Menu,
  Bell,
  User,
  LogOut,
  Banknote,
  TrendingDown,
  MessageCircle,
  Mail,
  CreditCard,
  PlusSquare,
  Receipt,
  UserCheck,
} from 'lucide-react-native';

import { useAuth } from '../../context/AuthContext';
import { supabase } from '../../lib/supabase';
import {
  formatCurrency,
  getTodayDateString,
  getStartOfTodayIST,
  MIN_RANKING_REVIEWS,
  selectTopTechnician,
  TechnicianPerformanceRow,
  TechnicianPerformanceSummary,
  parseInventorySummary,
} from '@repairshop/shared';
import { colors, radius, spacing, typography, shadow, QUICK_ACTION_COLORS } from '../../tokens';
import RoleDashboard, { StatCard, QuickAction, KpiCard } from '../../components/shared/RoleDashboard';
import BottomSheet from '../../components/common/BottomSheet';
import Button from '../../components/common/Button';
import EmptyState from '../../components/common/EmptyState';

const formatTime = (isoString: string) => {
  const date = new Date(isoString);
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
};

export default function OverviewScreen() {
  const { user, signOut, displayName, avatarUrl } = useAuth();
  const navigation = useNavigation<any>();

  const [activeJobs, setActiveJobs] = useState<number>(0);
  const [revenue, setRevenue] = useState<number>(0);
  const [staffPresent, setStaffPresent] = useState<number>(0);
  const [lowStockCount, setLowStockCount] = useState<number>(0);
  const [urgentJobsCount, setUrgentJobsCount] = useState<number>(0);
  const [perfSummary, setPerfSummary] = useState<TechnicianPerformanceSummary | null>(null);
  const [topTechName, setTopTechName] = useState<string>('Pending');

  const [logoutVisible, setLogoutVisible] = useState(false);
  const [menuVisible, setMenuVisible] = useState(false);
  const [notificationsVisible, setNotificationsVisible] = useState(false);
  const [notificationsData, setNotificationsData] = useState<any[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);

  const fetchNotifications = async () => {
    if (!user) return;
    try {
      const { data, error } = await supabase
        .from('notifications')
        .select('*')
        .eq('recipient_user_id', user.id)
        .order('sent_at', { ascending: false })
        .limit(5);
      if (!error && data) setNotificationsData(data);
    } catch (err) {
      console.error(err);
    }
  };

  const fetchData = async () => {
    try {
      const today = getTodayDateString();
      const startOfToday = getStartOfTodayIST();

      const [jobsRes, billsRes, salesRes, staffRes, stockRes, urgentRes, unreadRes, perfRes] = await Promise.all([
        supabase
          .from('jobs')
          .select('*', { count: 'exact', head: true })
          .not('status', 'in', '("Completed","Delivered","Cancelled")'),
        supabase
          .from('invoices')
          .select('grand_total')
          .eq('status', 'paid')
          .gte('paid_at', startOfToday),
        supabase
          .from('sales')
          .select('grand_total')
          .eq('payment_status', 'paid')
          .gte('created_at', startOfToday),
        supabase
          .from('attendance')
          .select('*', { count: 'exact', head: true })
          .eq('date', today)
          .not('check_in_time', 'is', null),
        supabase
          .rpc('get_inventory_summary', { p_search: null }),
        supabase
          .from('jobs')
          .select('*', { count: 'exact', head: true })
          .eq('priority', 'Urgent')
          .not('status', 'in', '("Completed","Delivered","Cancelled")'),
        supabase
          .from('notifications')
          .select('id', { count: 'exact', head: true })
          .eq('recipient_user_id', user?.id),
        supabase.rpc('get_technician_performance_stats', {
          p_technician_id: null,
          p_min_reviews: MIN_RANKING_REVIEWS,
        }),
      ]);

      const invoiceRev = (billsRes.data || []).reduce((sum, b: any) => sum + (Number(b.grand_total) || 0), 0);
      const salesRev = (salesRes.data || []).reduce((sum, s: any) => sum + (Number(s.grand_total) || 0), 0);
      const rev = invoiceRev + salesRev;
      const lowStock = parseInventorySummary(stockRes.data).attention_count;

      setActiveJobs(jobsRes.count || 0);
      setRevenue(rev);
      setStaffPresent(staffRes.count || 0);
      setLowStockCount(lowStock);
      setUrgentJobsCount(urgentRes.count || 0);
      setUnreadCount(unreadRes.count || 0);

      if (!perfRes.error && perfRes.data) {
        const parsedPerf = perfRes.data as {
          summary?: TechnicianPerformanceSummary;
          technicians?: TechnicianPerformanceRow[];
        };
        setPerfSummary(parsedPerf.summary || null);
        const top = selectTopTechnician(
          Array.isArray(parsedPerf.technicians) ? parsedPerf.technicians : [],
          parsedPerf.summary?.min_reviews_threshold || MIN_RANKING_REVIEWS
        );
        setTopTechName(top ? `${top.name} (${top.avg_technician_rating.toFixed(1)}★)` : `Min ${MIN_RANKING_REVIEWS} reviews`);
      }
    } catch (err) {
      console.log('Error fetching admin stats:', err);
    }
  };

  useFocusEffect(
    useCallback(() => {
      fetchData();
      fetchNotifications();
    }, [user])
  );

  const confirmLogout = async () => {
    setLogoutVisible(false);
    if (typeof signOut === 'function') {
      await signOut();
    } else {
      await supabase.auth.signOut();
    }
  };

  const stats: StatCard[] = [
    { id: 'jobs', label: 'Active Jobs', value: activeJobs, type: 'total', icon: ClipboardList, onPress: () => navigation.navigate('Jobs') },
    { id: 'staff', label: 'Staff Present', value: staffPresent, type: 'progress', icon: Users, onPress: () => navigation.navigate('StaffAttendanceOverview') },
    { id: 'stock', label: 'Low Stock', value: lowStockCount, type: 'urgent', icon: AlertTriangle, onPress: () => navigation.navigate('Inventory') },
    { id: 'rev', label: "Today's Revenue", value: formatCurrency(revenue), type: 'completed', icon: CheckCircle2, onPress: () => navigation.navigate('SalesList') },
  ];

  const quickActions: QuickAction[] = [
    { id: 'new_job', label: 'New Job', icon: PlusSquare, bgColor: QUICK_ACTION_COLORS.blueTile.bg, iconColor: QUICK_ACTION_COLORS.blueTile.fg, onPress: () => navigation.navigate('CustomerIntake') },
    { id: 'new_sale', label: 'New Sale', icon: Receipt, bgColor: QUICK_ACTION_COLORS.greenTile.bg, iconColor: QUICK_ACTION_COLORS.greenTile.fg, onPress: () => navigation.navigate('NewSaleScreen') },
    { id: 'pending_payments', label: 'Pending Payments', icon: CreditCard, bgColor: QUICK_ACTION_COLORS.orangeTile.bg, iconColor: QUICK_ACTION_COLORS.orangeTile.fg, onPress: () => navigation.navigate('PendingPayments') },
    { id: 'customers', label: 'Customers', icon: Users, bgColor: QUICK_ACTION_COLORS.purpleTile.bg, iconColor: QUICK_ACTION_COLORS.purpleTile.fg, onPress: () => navigation.navigate('Customers') },
    { id: 'allotted_materials', label: 'Allotted Materials', icon: Package, bgColor: QUICK_ACTION_COLORS.orangeTile.bg, iconColor: QUICK_ACTION_COLORS.orangeTile.fg, onPress: () => navigation.navigate('AllottedMaterialsScreen', { mode: 'all' }) },
    { id: 'attendance', label: 'Attendance', icon: UserCheck, bgColor: QUICK_ACTION_COLORS.tealTile.bg, iconColor: QUICK_ACTION_COLORS.tealTile.fg, onPress: () => navigation.navigate('StaffAttendanceOverview') },
    { id: 'salary', label: 'Payroll', icon: Banknote, bgColor: QUICK_ACTION_COLORS.blueTile.bg, iconColor: QUICK_ACTION_COLORS.blueTile.fg, onPress: () => navigation.navigate('Salary') },
    { id: 'users', label: 'Staff', icon: Users, bgColor: QUICK_ACTION_COLORS.tealTile.bg, iconColor: QUICK_ACTION_COLORS.tealTile.fg, onPress: () => navigation.navigate('Users') },
    { id: 'inventory', label: 'Inventory', icon: Package, bgColor: QUICK_ACTION_COLORS.orangeTile.bg, iconColor: QUICK_ACTION_COLORS.orangeTile.fg, onPress: () => navigation.navigate('Inventory') },
    { id: 'reports', label: 'Reports', icon: BarChart3, bgColor: QUICK_ACTION_COLORS.purpleTile.bg, iconColor: QUICK_ACTION_COLORS.purpleTile.fg, onPress: () => navigation.navigate('Reports') },
    { id: 'expenditure', label: 'Expenditure', icon: TrendingDown, bgColor: QUICK_ACTION_COLORS.redTile.bg, iconColor: QUICK_ACTION_COLORS.redTile.fg, onPress: () => navigation.navigate('Expenditure') },
  ];

  return (
    <View style={styles.container}>
      <RoleDashboard
        roleTitle="Admin Dashboard"
        userName={displayName || 'Admin'}
        workloadText={urgentJobsCount > 0 ? `${urgentJobsCount} urgent jobs need attention` : 'All systems normal'}
        bannerColor={colors.accentBlue}
        avatarUrl={avatarUrl}
        avatarElement={<BarChart3 size={24} color={colors.textInverse} />}
        quickActions={quickActions}
        headerLeftIcon={<Bell size={22} color={colors.textSecondary} />}
        onHeaderLeftPress={() => setNotificationsVisible(true)}
        headerRightIcon={<Menu size={22} color={colors.textSecondary} />}
        onHeaderRightPress={() => setMenuVisible(true)}
        unreadCount={unreadCount}
      >
        {/* BIG TOP STATS */}
        <View style={{ flexDirection: 'row', gap: spacing.md, marginBottom: spacing.md }}>
          <AppPressable style={{ flex: 1, backgroundColor: colors.surface, padding: spacing.lg, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, minHeight: 44 }} onPress={() => navigation.navigate('SalesList')}>
            <Text style={{ ...typography.caption, fontWeight: '600', color: colors.textSecondary }}>Today&apos;s Revenue</Text>
            <Text style={{ ...typography.h1, fontVariant: ['tabular-nums'], color: colors.textPrimary, marginTop: spacing.xs }}>{formatCurrency(revenue)}</Text>
          </AppPressable>
          <AppPressable style={{ flex: 1, backgroundColor: colors.surface, padding: spacing.lg, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, minHeight: 44 }} onPress={() => navigation.navigate('Jobs')}>
            <Text style={{ ...typography.caption, fontWeight: '600', color: colors.textSecondary }}>Active Jobs</Text>
            <Text style={{ ...typography.h1, fontVariant: ['tabular-nums'], color: colors.textPrimary, marginTop: spacing.xs }}>{activeJobs}</Text>
          </AppPressable>
        </View>
        {/* SMALL BOTTOM STATS */}
        <View style={{ flexDirection: 'row', gap: spacing.md, marginBottom: spacing.xl }}>
          <AppPressable style={{ flex: 1, backgroundColor: colors.surface, padding: spacing.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, minHeight: 44 }} onPress={() => navigation.navigate('Inventory')}>
            <Text style={{ ...typography.caption, color: colors.textSecondary }}>Low Stock</Text>
            <Text style={{ ...typography.h2, fontVariant: ['tabular-nums'], color: lowStockCount > 0 ? colors.warning : colors.textPrimary, marginTop: spacing.xs }}>{lowStockCount}</Text>
          </AppPressable>
          <AppPressable style={{ flex: 1, backgroundColor: colors.surface, padding: spacing.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, minHeight: 44 }} onPress={() => navigation.navigate('StaffAttendanceOverview')}>
            <Text style={{ ...typography.caption, color: colors.textSecondary }}>Staff Present</Text>
            <Text style={{ ...typography.h2, fontVariant: ['tabular-nums'], color: colors.textPrimary, marginTop: spacing.xs }}>{staffPresent}</Text>
          </AppPressable>
        </View>
        {perfSummary && (
          <AppPressable
            style={{
              backgroundColor: colors.surface,
              padding: spacing.md,
              borderRadius: radius.md,
              borderWidth: 1,
              borderColor: colors.border,
              marginBottom: spacing.xl,
            }}
            onPress={() => navigation.navigate('Reports')}
          >
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: spacing.sm }}>
              <Text style={{ ...typography.bodyBold, color: colors.textPrimary }}>Technician Feedback</Text>
              <Text style={{ ...typography.caption, color: colors.primary }}>View Reports →</Text>
            </View>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: spacing.sm }}>
              <View style={{ flex: 1 }}>
                <Text style={{ ...typography.caption, color: colors.textSecondary }}>Avg Rating</Text>
                <Text style={{ ...typography.bodyBold, color: colors.textPrimary }}>{perfSummary.avg_technician_rating.toFixed(1)} ★ ({perfSummary.total_reviews})</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ ...typography.caption, color: colors.textSecondary }}>Response Rate</Text>
                <Text style={{ ...typography.bodyBold, color: colors.textPrimary }}>{perfSummary.completion_rate.toFixed(0)}%</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ ...typography.caption, color: colors.textSecondary }}>Low (1-2★)</Text>
                <Text style={{ ...typography.bodyBold, color: perfSummary.low_ratings_count > 0 ? colors.accentRed : colors.textPrimary }}>{perfSummary.low_ratings_count}</Text>
              </View>
            </View>
            <Text style={{ ...typography.caption, color: colors.textMuted, marginTop: spacing.xs }}>Top Tech: {topTechName}</Text>
          </AppPressable>
        )}
        {/* ALERTS SECTION */}
        <View style={styles.alertsSection}>
          <Text style={styles.sectionTitle}>Alerts</Text>
          <View style={styles.alertsContainer}>
            {urgentJobsCount > 0 && (
              <AppPressable style={styles.alertCard} onPress={() => navigation.navigate('Jobs')}>
                <View style={[styles.alertIconBox, { backgroundColor: colors.statusUrgentBg }]}>
                  <AlertTriangle size={20} color={colors.statusUrgentFg} />
                </View>
                <Text style={styles.alertText}>{urgentJobsCount} urgent jobs waiting to be assigned.</Text>
              </AppPressable>
            )}
            {lowStockCount > 0 && (
              <AppPressable style={styles.alertCard} onPress={() => navigation.navigate('Inventory')}>
                <View style={[styles.alertIconBox, { backgroundColor: colors.statusWaitingBg }]}>
                  <AlertCircle size={20} color={colors.statusWaitingFg} />
                </View>
                <Text style={styles.alertText}>{lowStockCount} inventory items are below threshold.</Text>
              </AppPressable>
            )}
            {urgentJobsCount === 0 && lowStockCount === 0 && (
              <View style={styles.alertCard}>
                <View style={[styles.alertIconBox, { backgroundColor: colors.statusCompletedBg }]}>
                  <Info size={20} color={colors.statusCompletedFg} />
                </View>
                <Text style={styles.alertText}>All systems normal. No pending alerts.</Text>
              </View>
            )}
          </View>
        </View>
      </RoleDashboard>

      {/* Notifications Bottom Sheet */}
      <BottomSheet visible={notificationsVisible} onClose={() => setNotificationsVisible(false)}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: spacing.md, paddingHorizontal: spacing.md }}>
          <Text style={typography.h2}>Notifications</Text>
          <AppPressable
            onPress={() => {
              setNotificationsVisible(false);
              navigation.navigate('Notifications');
            }}
          >
            <Text style={{ ...typography.bodyBold, color: colors.primary }}>See All</Text>
          </AppPressable>
        </View>
        <ScrollView style={{ maxHeight: 400, paddingBottom: spacing.xl, paddingHorizontal: spacing.md }}>
          {notificationsData.length === 0 ? (
            <EmptyState
              icon={Bell}
              message="No new notifications"
              subMessage="You're all caught up!"
              compact={true}
            />
          ) : (
            notificationsData.map(notif => (
              <AppPressable
                key={notif.id}
                style={styles.notificationCard}
                onPress={() => {
                  setNotificationsVisible(false);
                  const msg = (notif.message || '').toLowerCase();
                  const type = (notif.type || '').toLowerCase();
                  if (type.includes('material_return') || msg.includes('return material') || msg.includes('material return')) {
                    navigation.navigate('AllottedMaterialsScreen', { mode: 'all', jobId: notif.job_id });
                  } else if (notif.job_id) {
                    navigation.navigate('AdminJobDetail', { jobId: notif.job_id });
                  } else if (type.includes('salary') || type.includes('payroll') || type.includes('leave') || msg.includes('salary') || msg.includes('leave')) {
                    navigation.navigate('Salary');
                  } else if (type.includes('attendance') || type.includes('late') || msg.includes('attendance') || msg.includes('late') || msg.includes('check-in')) {
                    navigation.navigate('StaffAttendanceOverview');
                  } else if (type.includes('sale') || msg.includes('sale')) {
                    navigation.navigate('SalesList');
                  } else if (type.includes('inventory') || type.includes('stock') || msg.includes('stock')) {
                    navigation.navigate('Inventory');
                  } else {
                    navigation.navigate('Notifications');
                  }
                }}
              >
                <View style={styles.notificationIcon}>
                  {notif.channel === 'whatsapp' ? (
                    <MessageCircle size={20} color={colors.accentGreen} />
                  ) : notif.channel === 'email' ? (
                    <Mail size={20} color={colors.accentBlue} />
                  ) : (
                    <Bell size={20} color={colors.primary} />
                  )}
                </View>
                <View style={styles.notificationContent}>
                  <Text style={styles.notificationMessage} numberOfLines={2}>{notif.message}</Text>
                  <Text style={styles.notificationTime}>{formatTime(notif.sent_at)}</Text>
                </View>
              </AppPressable>
            ))
          )}
        </ScrollView>
      </BottomSheet>

      {/* Menu Bottom Sheet */}
      <BottomSheet visible={menuVisible} onClose={() => setMenuVisible(false)}>
        <Text style={{ ...typography.h2, marginBottom: spacing.md }}>Menu</Text>
        <AppPressable
          style={styles.menuItem}
          onPress={() => {
            setMenuVisible(false);
            navigation.navigate('ProfileScreen');
          }}
        >
          <User size={20} color={colors.textPrimary} style={{ marginRight: spacing.md }} />
          <Text style={styles.menuItemText}>Profile</Text>
        </AppPressable>
        <AppPressable
          style={styles.menuItem}
          onPress={() => {
            setMenuVisible(false);
            setTimeout(() => setLogoutVisible(true), 300);
          }}
        >
          <LogOut size={20} color={colors.accentRed} style={{ marginRight: spacing.md }} />
          <Text style={[styles.menuItemText, { color: colors.accentRed }]}>Log Out</Text>
        </AppPressable>
      </BottomSheet>

      {/* Logout Confirmation */}
      <BottomSheet visible={logoutVisible} onClose={() => setLogoutVisible(false)}>
        <Text style={{ ...typography.h2, marginBottom: spacing.sm }}>Log Out</Text>
        <Text style={{ ...typography.body, color: colors.textSecondary, marginBottom: spacing.xl }}>
          Are you sure you want to sign out of your admin session?
        </Text>
        <View style={{ flexDirection: 'row', gap: spacing.md }}>
          <Button label="Cancel" variant="secondary" onPress={() => setLogoutVisible(false)} style={{ flex: 1 }} />
          <Button label="Sign Out" onPress={confirmLogout} style={{ flex: 1, backgroundColor: colors.accentRed }} />
        </View>
      </BottomSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  alertsSection: {
    marginTop: spacing.xl,
  },
  sectionTitle: {
    ...typography.h3,
    color: colors.textPrimary,
    marginBottom: spacing.lg,
  },
  alertsContainer: {
    gap: spacing.md,
  },
  alertCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    padding: spacing.lg,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadow.card,
  },
  alertIconBox: {
    width: 40,
    height: 40,
    borderRadius: radius.sm,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: spacing.md,
  },
  alertText: {
    ...typography.bodyBold,
    color: colors.textPrimary,
    flex: 1,
  },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  menuItemText: {
    ...typography.body,
    fontWeight: '500',
    color: colors.textPrimary,
  },
  notificationCard: {
    flexDirection: 'row',
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    alignItems: 'flex-start',
  },
  notificationIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.backgroundAlt,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.md,
  },
  notificationContent: {
    flex: 1,
  },
  notificationMessage: {
    ...typography.body,
    color: colors.textPrimary,
    marginBottom: 4,
  },
  notificationTime: {
    ...typography.caption,
    color: colors.textSecondary,
  },
});
