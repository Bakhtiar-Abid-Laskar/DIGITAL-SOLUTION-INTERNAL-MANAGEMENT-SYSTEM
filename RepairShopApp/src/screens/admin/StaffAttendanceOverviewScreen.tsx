import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  RefreshControl,
  Modal,
  ActivityIndicator,
  ScrollView,
} from 'react-native';
import { showAlert } from '../../context/ToastContext';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import {
  Users,
  UserCheck,
  Clock,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  X,
  MapPin,
  Maximize2,
  ShieldCheck,
  Wrench,
  Headphones,
  User,
  ChevronLeft,
  ChevronRight,
  CalendarDays,
} from 'lucide-react-native';

import { supabase } from '../../lib/supabase';
import { colors, radius, spacing, shadow, typography } from '../../tokens';
import { AppPressable } from '../../components/common/AppPressable';
import AppHeader from '../../components/common/AppHeader';
import EmptyState from '../../components/common/EmptyState';
import SkeletonCard from '../../components/common/SkeletonCard';
import {
  ApprovedLeaveInput,
  buildMonthlyAttendanceData,
  DailyAttendanceCell,
  formatDate,
  formatMonthLabel,
  formatTime,
  getAttendanceDateIST,
  getCurrentMonth,
  getFullImageUrl,
  getImageThumbnailUrl,
  HolidayInput,
  MonthlyAttendanceReport,
  MonthlyAttendanceRowInput,
  MonthlyStaffMember,
  parseMonthString,
  shiftMonthString,
  ShiftSettingsInput,
  StaffMonthlySummary,
} from '@repairshop/shared';

type RoleType = 'admin' | 'receptionist' | 'technician';

interface StaffUser {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  role: RoleType;
  is_active: boolean;
}

interface StaffAttendanceItem {
  user: StaffUser;
  attendanceId?: string;
  status: 'Present' | 'Late' | 'Absent' | 'Leave';
  checkInTime: string | null;
  checkOutTime: string | null;
  checkInSelfieId: string | null;
  checkInLat?: number | null;
  checkInLng?: number | null;
  atLocation?: boolean | null;
  reviewStatus?: 'approved' | 'pending' | 'rejected' | null;
  distanceMeters?: number | null;
}

type TabType = 'All' | 'Present' | 'Late' | 'Absent';
type ViewMode = 'today' | 'monthly';

const getDailyCellStatusStyle = (status: DailyAttendanceCell['status']) => {
  switch (status) {
    case 'Present':
      return { bg: colors.statusCompletedBg, fg: colors.statusCompletedFg };
    case 'Halfday':
      return { bg: colors.statusWaitingBg, fg: colors.statusWaitingFg };
    case 'Absent':
      return { bg: colors.statusUrgentBg, fg: colors.statusUrgentFg };
    case 'Leave':
      return { bg: colors.statusInProgressBg, fg: colors.statusInProgressFg };
    default:
      return { bg: colors.backgroundAlt, fg: colors.textSecondary };
  }
};

const getRoleIcon = (role: string) => {
  switch (role) {
    case 'admin':
      return <ShieldCheck size={16} color={colors.accentBlue} />;
    case 'technician':
      return <Wrench size={16} color={colors.accentGreen} />;
    case 'receptionist':
      return <Headphones size={16} color={colors.accentLightPurple} />;
    default:
      return <User size={16} color={colors.textSecondary} />;
  }
};

const getRoleBadgeStyle = (role: string) => {
  switch (role) {
    case 'admin':
      return { bg: colors.statusWaitingBg, fg: colors.accentBlue };
    case 'technician':
      return { bg: colors.statusCompletedBg, fg: colors.accentGreen };
    case 'receptionist':
      return { bg: colors.statusInProgressBg, fg: colors.accentLightPurple };
    default:
      return { bg: colors.backgroundAlt, fg: colors.textSecondary };
  }
};

const getStatusBadgeStyle = (status: 'Present' | 'Late' | 'Absent' | 'Leave') => {
  switch (status) {
    case 'Present':
      return {
        bg: colors.statusCompletedBg,
        fg: colors.statusCompletedFg,
        icon: <CheckCircle2 size={14} color={colors.statusCompletedFg} />,
      };
    case 'Late':
      return {
        bg: colors.statusWaitingBg,
        fg: colors.statusWaitingFg,
        icon: <Clock size={14} color={colors.statusWaitingFg} />,
      };
    case 'Absent':
      return {
        bg: colors.statusUrgentBg,
        fg: colors.statusUrgentFg,
        icon: <XCircle size={14} color={colors.statusUrgentFg} />,
      };
    case 'Leave':
      return {
        bg: colors.statusInProgressBg,
        fg: colors.statusInProgressFg,
        icon: <Clock size={14} color={colors.statusInProgressFg} />,
      };
  }
};

export default function StaffAttendanceOverviewScreen() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [viewMode, setViewMode] = useState<ViewMode>('today');
  const [activeTab, setActiveTab] = useState<TabType>('All');
  const [items, setItems] = useState<StaffAttendanceItem[]>([]);

  // Monthly view state
  const [selectedMonth, setSelectedMonth] = useState<string>(() => getCurrentMonth());
  const [selectedStaffId, setSelectedStaffId] = useState<string>('all');
  const [monthlyLoading, setMonthlyLoading] = useState(false);
  const [monthlyReport, setMonthlyReport] = useState<MonthlyAttendanceReport | null>(null);

  // Selfie preview modal
  const [modalVisible, setModalVisible] = useState(false);
  const [modalImage, setModalImage] = useState<{
    url: string;
    name: string;
    time: string;
    lat?: number | null;
    lng?: number | null;
  } | null>(null);
  const [modalImageLoaded, setModalImageLoaded] = useState(false);

  const todayStr = useMemo(() => getAttendanceDateIST(), []);

  const loadData = useCallback(async () => {
    try {
      const [usersRes, attRes] = await Promise.all([
        supabase
          .from('users')
          .select('id, name, email, phone, role, is_active')
          .neq('role', 'admin')
          .eq('is_active', true)
          .order('name'),
        supabase
          .from('attendance')
          .select('*')
          .eq('date', todayStr),
      ]);

      if (usersRes.error) throw usersRes.error;
      if (attRes.error) throw attRes.error;

      const users: StaffUser[] = usersRes.data || [];
      const attendanceList = attRes.data || [];
      const attMap = new Map<string, any>();
      attendanceList.forEach((att: any) => {
        attMap.set(att.user_id, att);
      });

      const combined: StaffAttendanceItem[] = users.map(u => {
        const att = attMap.get(u.id);
        if (!att || !att.check_in_time) {
          const isLeave = att?.status === 'Leave';
          return {
            user: u,
            attendanceId: att?.id,
            status: isLeave ? 'Leave' : 'Absent',
            checkInTime: null,
            checkOutTime: null,
            checkInSelfieId: null,
          };
        }

        let isLate = false;
        if (att.check_in_time) {
          const checkInDate = new Date(att.check_in_time);
          const checkInMins = checkInDate.getUTCHours() * 60 + checkInDate.getUTCMinutes();
          const checkInMinsIST = (checkInMins + 330) % (24 * 60);
          // Cut-off at 10:30 AM IST (630 minutes from midnight)
          if (checkInMinsIST > 630 || att.status === 'Halfday' || att.status === 'Late') {
            isLate = true;
          }
        }

        const status: 'Present' | 'Late' | 'Absent' | 'Leave' = isLate
          ? 'Late'
          : (att.status === 'Leave' ? 'Leave' : 'Present');

        return {
          user: u,
          attendanceId: att.id,
          status,
          checkInTime: att.check_in_time,
          checkOutTime: att.check_out_time,
          checkInSelfieId: att.check_in_drive_file_id || null,
          checkInLat: att.check_in_gps_lat ?? att.gps_lat ?? null,
          checkInLng: att.check_in_gps_lng ?? att.gps_lng ?? null,
          atLocation: att.at_location,
          reviewStatus: att.review_status,
          distanceMeters: att.distance_meters,
        };
      });

      setItems(combined);
    } catch (err) {
      console.error('Error loading staff attendance overview:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [todayStr]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const loadMonthlyData = useCallback(async () => {
    setMonthlyLoading(true);
    try {
      const { month, daysInMonth } = parseMonthString(selectedMonth);
      const startDate = `${month}-01`;
      const endDate = `${month}-${String(daysInMonth).padStart(2, '0')}`;
      const BATCH_SIZE = 1000;

      const attendanceRows: MonthlyAttendanceRowInput[] = [];
      let offset = 0;
      while (true) {
        const { data, error } = await supabase
          .from('attendance')
          .select('*')
          .gte('date', startDate)
          .lte('date', endDate)
          .order('date', { ascending: true })
          .order('id', { ascending: true })
          .range(offset, offset + BATCH_SIZE - 1);
        if (error) throw error;
        const batch = (data || []) as MonthlyAttendanceRowInput[];
        attendanceRows.push(...batch);
        if (batch.length < BATCH_SIZE) break;
        offset += BATCH_SIZE;
      }

      const [usersRes, holidaysRes, leavesRes, shiftRes] = await Promise.all([
        supabase
          .from('users')
          .select('id, name, role, is_active, hire_date, termination_date')
          .neq('role', 'admin')
          .order('name'),
        supabase.from('holidays').select('date, name, is_recurring').order('date'),
        supabase
          .from('employee_leave')
          .select('user_id, leave_date, reason, status')
          .eq('status', 'approved')
          .gte('leave_date', startDate)
          .lte('leave_date', endDate),
        supabase
          .from('shift_settings')
          .select('shift_start_time, shift_end_time, grace_minutes, half_day_hours')
          .eq('is_active', true)
          .limit(1)
          .maybeSingle(),
      ]);

      if (usersRes.error) throw usersRes.error;

      const rowsUserIds = new Set(attendanceRows.map(r => r.user_id));
      const leaves = leavesRes.error ? [] : ((leavesRes.data || []) as ApprovedLeaveInput[]);
      const leaveUserIds = new Set(leaves.map(l => l.user_id));
      const staff = ((usersRes.data || []) as MonthlyStaffMember[]).filter(
        u => u.is_active !== false || rowsUserIds.has(u.id) || leaveUserIds.has(u.id)
      );

      const report = buildMonthlyAttendanceData({
        month,
        staff,
        attendanceRows,
        holidays: holidaysRes.error ? [] : ((holidaysRes.data || []) as HolidayInput[]),
        approvedLeaves: leaves,
        shiftSettings: shiftRes.error ? null : ((shiftRes.data || null) as ShiftSettingsInput | null),
      });

      setMonthlyReport(report);
    } catch (err) {
      console.error('Error loading monthly attendance:', err);
    } finally {
      setMonthlyLoading(false);
      setRefreshing(false);
    }
  }, [selectedMonth]);

  useEffect(() => {
    if (viewMode === 'monthly') {
      loadMonthlyData();
    }
  }, [viewMode, loadMonthlyData]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    if (viewMode === 'monthly') {
      loadMonthlyData();
    } else {
      loadData();
    }
  }, [viewMode, loadData, loadMonthlyData]);

  // Counts
  const counts = useMemo(() => {
    let total = items.length;
    let present = 0;
    let late = 0;
    let absent = 0;

    items.forEach(item => {
      if (item.status === 'Present') present++;
      else if (item.status === 'Late') late++;
      else absent++;
    });

    return { total, present, late, absent };
  }, [items]);

  // Filtered Items
  const filteredItems = useMemo(() => {
    if (activeTab === 'All') return items;
    if (activeTab === 'Present') return items.filter(i => i.status === 'Present');
    if (activeTab === 'Late') return items.filter(i => i.status === 'Late');
    if (activeTab === 'Absent') return items.filter(i => i.status === 'Absent' || i.status === 'Leave');
    return items;
  }, [items, activeTab]);

  const openSelfieModal = (item: StaffAttendanceItem) => {
    if (!item.checkInSelfieId) return;
    const url = getFullImageUrl(item.checkInSelfieId);
    if (!url) return;
    setModalImageLoaded(false);
    setModalImage({
      url,
      name: item.user.name,
      time: item.checkInTime ? formatTime(item.checkInTime) : 'N/A',
      lat: item.checkInLat,
      lng: item.checkInLng,
    });
    setModalVisible(true);
  };

  const handleReviewAttendance = async (attendanceId: string, decision: 'approved' | 'rejected') => {
    try {
      const { data: { user: currentUser } } = await supabase.auth.getUser();
      const { error } = await supabase
        .from('attendance')
        .update({
          review_status: decision,
          approved_by: currentUser?.id,
          approved_at: new Date().toISOString(),
        })
        .eq('id', attendanceId);

      if (error) throw error;
      showAlert('Attendance Updated', `Attendance has been marked as ${decision}.`);
      await loadData();
      if (viewMode === 'monthly') {
        await loadMonthlyData();
      }
    } catch (err: any) {
      showAlert('Review Error', err.message);
    }
  };

  const renderStaffRow = ({ item }: { item: StaffAttendanceItem }) => {
    const roleStyle = getRoleBadgeStyle(item.user.role);
    const statusStyle = getStatusBadgeStyle(item.status);
    const hasSelfie = Boolean(item.checkInSelfieId);
    const thumbnailUri = hasSelfie ? getImageThumbnailUrl(item.checkInSelfieId!, 200) : null;

    return (
      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <View style={styles.nameRow}>
            {getRoleIcon(item.user.role)}
            <Text style={styles.staffName} numberOfLines={1}>{item.user.name}</Text>
          </View>
          <View style={[styles.badge, { backgroundColor: statusStyle.bg }]}>
            {statusStyle.icon}
            <Text style={[styles.badgeText, { color: statusStyle.fg, marginLeft: 4 }]}>
              {item.status.toUpperCase()}
            </Text>
          </View>
        </View>

        <View style={styles.cardBody}>
          <View style={styles.detailsCol}>
            <View style={styles.metaRow}>
              <View style={[styles.roleChip, { backgroundColor: roleStyle.bg }]}>
                <Text style={[styles.roleChipText, { color: roleStyle.fg }]}>
                  {item.user.role.toUpperCase()}
                </Text>
              </View>
              {item.user.phone ? (
                <Text style={styles.phoneText}>{item.user.phone}</Text>
              ) : null}
            </View>

            <View style={styles.timeBlock}>
              <View style={styles.timeRow}>
                <Text style={styles.timeLabel}>Check-in:</Text>
                <Text style={[styles.timeValue, !item.checkInTime && styles.timeValueDim]}>
                  {item.checkInTime ? formatTime(item.checkInTime) : 'Not Checked In'}
                </Text>
              </View>
              {item.checkInTime && (
                <View style={styles.timeRow}>
                  <Text style={styles.timeLabel}>Check-out:</Text>
                  <Text style={[styles.timeValue, !item.checkOutTime && styles.timeValueDim]}>
                    {item.checkOutTime ? formatTime(item.checkOutTime) : 'Active / On Duty'}
                  </Text>
                </View>
              )}
              {item.checkInTime && (
                <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 4, gap: 4 }}>
                  <MapPin size={12} color={item.atLocation ? colors.success : colors.accentOrange} />
                  <Text style={{ fontSize: 11, fontWeight: '600', color: item.atLocation ? colors.success : colors.accentOrange }}>
                    {item.atLocation ? 'At Location (< 40m)' : `Not At Location (${item.distanceMeters ? Math.round(item.distanceMeters) + 'm' : 'Outside Geofence'})`}
                  </Text>
                </View>
              )}
              {item.reviewStatus === 'pending' && item.attendanceId && (
                <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 8, gap: 6 }}>
                  <Text style={{ fontSize: 11, color: colors.accentOrange, fontWeight: 'bold' }}>Needs Review:</Text>
                  <AppPressable
                    onPress={() => handleReviewAttendance(item.attendanceId!, 'approved')}
                    style={{ backgroundColor: colors.success + '20', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6, borderWidth: 1, borderColor: colors.success + '40' }}
                  >
                    <Text style={{ fontSize: 11, color: colors.success, fontWeight: 'bold' }}>Allow</Text>
                  </AppPressable>
                  <AppPressable
                    onPress={() => handleReviewAttendance(item.attendanceId!, 'rejected')}
                    style={{ backgroundColor: colors.error + '20', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6, borderWidth: 1, borderColor: colors.error + '40' }}
                  >
                    <Text style={{ fontSize: 11, color: colors.error, fontWeight: 'bold' }}>Deny</Text>
                  </AppPressable>
                </View>
              )}
            </View>
          </View>

          {hasSelfie && thumbnailUri ? (
            <AppPressable
              style={styles.selfieContainer}
              onPress={() => openSelfieModal(item)}
            >
              <Image
                source={{ uri: thumbnailUri }}
                style={styles.selfieThumb}
                contentFit="cover"
                cachePolicy="disk"
              />
              <View style={styles.selfieOverlay}>
                <Maximize2 size={12} color={colors.textInverse} />
              </View>
            </AppPressable>
          ) : null}
        </View>
      </View>
    );
  };

  const currentISTMonth = useMemo(() => getCurrentMonth(), []);
  const selectedStaffSummary = useMemo<StaffMonthlySummary | null>(() => {
    if (!monthlyReport || selectedStaffId === 'all') return null;
    return monthlyReport.staffSummaries.find(s => s.staff.id === selectedStaffId) || null;
  }, [monthlyReport, selectedStaffId]);

  const activeMonthTotals = useMemo(() => {
    if (selectedStaffSummary) {
      return {
        workingDays: selectedStaffSummary.workingDays,
        present: selectedStaffSummary.present,
        absent: selectedStaffSummary.absent,
        halfOrLeave: selectedStaffSummary.halfDays + selectedStaffSummary.leaveDays,
        totalHours: selectedStaffSummary.totalHours,
        avgHours: selectedStaffSummary.averageHoursPerDay,
        notAtLocationCount: selectedStaffSummary.notAtLocationCount,
      };
    }
    const t = monthlyReport?.totals;
    return {
      workingDays: t?.workingDays ?? 0,
      present: t?.present ?? 0,
      absent: t?.absent ?? 0,
      halfOrLeave: (t?.halfDays ?? 0) + (t?.leaveDays ?? 0),
      totalHours: t?.totalHours ?? 0,
      avgHours: t?.averageHoursPerDay ?? 0,
      notAtLocationCount: t?.notAtLocationCount ?? 0,
    };
  }, [monthlyReport, selectedStaffSummary]);

  const renderMonthlyStaffCard = ({ item }: { item: StaffMonthlySummary }) => (
    <AppPressable
      style={styles.card}
      onPress={() => setSelectedStaffId(item.staff.id)}
    >
      <View style={styles.cardHeader}>
        <View style={styles.nameRow}>
          {getRoleIcon(item.staff.role)}
          <Text style={styles.staffName} numberOfLines={1}>{item.staff.name}</Text>
        </View>
        <Text style={styles.monthPctText}>{item.attendancePercentage.toFixed(0)}%</Text>
      </View>
      <View style={styles.monthMetricsRow}>
        <Text style={styles.monthMetricChip}>Work: {item.workingDays}</Text>
        <Text style={[styles.monthMetricChip, { color: colors.statusCompletedFg }]}>P: {item.present}</Text>
        <Text style={[styles.monthMetricChip, { color: colors.statusUrgentFg }]}>A: {item.absent}</Text>
        <Text style={[styles.monthMetricChip, { color: colors.statusWaitingFg }]}>H: {item.halfDays}</Text>
        <Text style={[styles.monthMetricChip, { color: colors.statusInProgressFg }]}>L: {item.leaveDays}</Text>
        <Text style={styles.monthMetricChip}>{item.totalHours.toFixed(1)}h</Text>
      </View>
      {item.notAtLocationCount > 0 ? (
        <Text style={styles.monthWarningNote}>
          {item.notAtLocationCount} out-of-location ({item.notAtLocationPending} pending) · Tap to inspect days
        </Text>
      ) : (
        <Text style={styles.monthTapHint}>Tap to view daily calendar</Text>
      )}
    </AppPressable>
  );

  const renderMonthlyDayCard = ({ item }: { item: DailyAttendanceCell }) => {
    const statusStyle = getDailyCellStatusStyle(item.status);
    return (
      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <View style={styles.nameRow}>
            <CalendarDays size={15} color={colors.textSecondary} />
            <Text style={styles.staffName} numberOfLines={1}>
              {item.weekday}, {item.dateLabel}
            </Text>
          </View>
          <View style={[styles.badge, { backgroundColor: statusStyle.bg }]}>
            <Text style={[styles.badgeText, { color: statusStyle.fg }]}>
              {item.status === 'Halfday' ? 'HALF DAY' : item.status.toUpperCase()}
            </Text>
          </View>
        </View>

        <View style={styles.cardBody}>
          <View style={styles.detailsCol}>
            {item.holidayName ? (
              <Text style={styles.phoneText}>{item.holidayName}</Text>
            ) : null}
            {(item.checkInTime || item.locationResult !== 'none') ? (
              <View style={styles.timeBlock}>
                <Text style={styles.timeValue}>
                  IN {item.checkInTimeIST} → OUT {item.checkOutTimeIST}
                  {item.hoursWorked !== null ? ` (${item.hoursWorked.toFixed(2)}h)` : ''}
                </Text>
                {(item.lateMinutes > 0 || item.earlyOutMinutes > 0 || item.missingCheckOut) ? (
                  <Text style={styles.monthWarningNote}>
                    {[
                      item.lateMinutes > 0 ? `Late ${item.lateMinutes}m` : '',
                      item.earlyOutMinutes > 0 ? `Early ${item.earlyOutMinutes}m` : '',
                      item.missingCheckOut ? 'Missing Check-Out' : '',
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </Text>
                ) : null}
                {item.locationResult !== 'none' ? (
                  <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 3, gap: 4 }}>
                    <MapPin size={12} color={item.locationResult === 'at_location' ? colors.success : colors.accentOrange} />
                    <Text style={{ fontSize: 11, fontWeight: '600', color: item.locationResult === 'at_location' ? colors.success : colors.accentOrange }}>
                      {item.locationResult === 'at_location' ? 'At Location' : 'Not At Location'}
                    </Text>
                  </View>
                ) : null}
                {item.recordId && item.adminDecision === 'pending' ? (
                  <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 8, gap: 6 }}>
                    <AppPressable
                      onPress={() => handleReviewAttendance(item.recordId!, 'approved')}
                      style={{ backgroundColor: colors.statusCompletedBg, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 6 }}
                    >
                      <Text style={{ fontSize: 11, color: colors.statusCompletedFg, fontWeight: 'bold' }}>Allow</Text>
                    </AppPressable>
                    <AppPressable
                      onPress={() => handleReviewAttendance(item.recordId!, 'rejected')}
                      style={{ backgroundColor: colors.statusUrgentBg, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 6 }}
                    >
                      <Text style={{ fontSize: 11, color: colors.statusUrgentFg, fontWeight: 'bold' }}>Deny</Text>
                    </AppPressable>
                  </View>
                ) : null}
              </View>
            ) : (
              <Text style={styles.timeValueDim}>{item.dayType === 'weekend' ? 'Weekly Off' : 'No check-in recorded'}</Text>
            )}
          </View>

          {item.checkInThumbUrl ? (
            <AppPressable
              style={styles.selfieContainer}
              onPress={() => {
                setModalImageLoaded(false);
                setModalImage({
                  url: item.checkInFullUrl || item.checkInThumbUrl!,
                  name: `${item.staffName} (${item.dateLabel})`,
                  time: item.checkInTimeIST,
                  lat: item.gpsLat,
                  lng: item.gpsLng,
                });
                setModalVisible(true);
              }}
            >
              <Image
                source={{ uri: item.checkInThumbUrl }}
                style={styles.selfieThumb}
                contentFit="cover"
                cachePolicy="disk"
              />
              <View style={styles.selfieOverlay}>
                <Maximize2 size={12} color={colors.textInverse} />
              </View>
            </AppPressable>
          ) : null}
        </View>
      </View>
    );
  };

  return (
    <View style={[styles.container, { paddingBottom: insets.bottom }]}>
      <AppHeader title="Staff Attendance" showBack={true} />

      {/* Top View Mode Toggle: Today vs Monthly */}
      <View style={styles.modeToggleBar}>
        <AppPressable
          style={[styles.modeToggleBtn, viewMode === 'today' && styles.modeToggleBtnActive]}
          onPress={() => setViewMode('today')}
        >
          <Text style={[styles.modeToggleText, viewMode === 'today' && styles.modeToggleTextActive]}>
            Today Snapshot
          </Text>
        </AppPressable>
        <AppPressable
          style={[styles.modeToggleBtn, viewMode === 'monthly' && styles.modeToggleBtnActive]}
          onPress={() => setViewMode('monthly')}
        >
          <Text style={[styles.modeToggleText, viewMode === 'monthly' && styles.modeToggleTextActive]}>
            Monthly View
          </Text>
        </AppPressable>
      </View>

      {viewMode === 'today' ? (
        <>
          {/* Date banner */}
          <View style={styles.dateBanner}>
            <Text style={styles.dateBannerText}>
              {formatDate(new Date().toISOString())}
            </Text>
          </View>

          {/* Summary KPI Cards */}
          <View style={styles.kpiRow}>
            <View style={[styles.kpiCard, { borderColor: colors.primary + '30' }]}>
              <Text style={styles.kpiLabel}>Total Staff</Text>
              <Text style={[styles.kpiValue, { color: colors.primary }]}>{counts.total}</Text>
            </View>
            <View style={[styles.kpiCard, { borderColor: colors.success + '30' }]}>
              <Text style={styles.kpiLabel}>Present</Text>
              <Text style={[styles.kpiValue, { color: colors.success }]}>{counts.present}</Text>
            </View>
            <View style={[styles.kpiCard, { borderColor: colors.accentOrange + '30' }]}>
              <Text style={styles.kpiLabel}>Late</Text>
              <Text style={[styles.kpiValue, { color: colors.accentOrange }]}>{counts.late}</Text>
            </View>
            <View style={[styles.kpiCard, { borderColor: colors.error + '30' }]}>
              <Text style={styles.kpiLabel}>Absent</Text>
              <Text style={[styles.kpiValue, { color: colors.error }]}>{counts.absent}</Text>
            </View>
          </View>

          {/* Filter Tabs */}
          <View style={styles.tabsContainer}>
            {(['All', 'Present', 'Late', 'Absent'] as TabType[]).map(tab => {
              const isActive = activeTab === tab;
              let count = 0;
              if (tab === 'All') count = counts.total;
              else if (tab === 'Present') count = counts.present;
              else if (tab === 'Late') count = counts.late;
              else if (tab === 'Absent') count = counts.absent;

              return (
                <AppPressable
                  key={tab}
                  style={[styles.tabButton, isActive && styles.tabButtonActive]}
                  onPress={() => setActiveTab(tab)}
                >
                  <Text style={[styles.tabText, isActive && styles.tabTextActive]}>
                    {tab}
                  </Text>
                  <View style={[styles.tabBadge, isActive && styles.tabBadgeActive]}>
                    <Text style={[styles.tabBadgeText, isActive && styles.tabBadgeTextActive]}>
                      {count}
                    </Text>
                  </View>
                </AppPressable>
              );
            })}
          </View>

          {/* Staff List */}
          {loading ? (
            <View style={styles.loadingContainer}>
              <SkeletonCard />
              <SkeletonCard />
              <SkeletonCard />
            </View>
          ) : (
            <FlatList
              data={filteredItems}
              keyExtractor={item => item.user.id}
              renderItem={renderStaffRow}
              contentContainerStyle={styles.listContent}
              refreshControl={
                <RefreshControl
                  refreshing={refreshing}
                  onRefresh={onRefresh}
                  colors={[colors.primary]}
                  tintColor={colors.primary}
                />
              }
              ListEmptyComponent={
                <EmptyState
                  icon={Users}
                  message={`No staff ${activeTab.toLowerCase()} today`}
                  subMessage="Attendance updates will appear here automatically."
                />
              }
            />
          )}
        </>
      ) : (
        <>
          {/* Month Navigator */}
          <View style={styles.monthNavRow}>
            <AppPressable
              style={styles.monthNavBtn}
              onPress={() => setSelectedMonth(prev => shiftMonthString(prev, -1))}
            >
              <ChevronLeft size={18} color={colors.textPrimary} />
            </AppPressable>
            <Text style={styles.monthNavLabel}>{formatMonthLabel(selectedMonth)}</Text>
            <AppPressable
              style={[styles.monthNavBtn, selectedMonth >= currentISTMonth && styles.monthNavBtnDisabled]}
              disabled={selectedMonth >= currentISTMonth}
              onPress={() => setSelectedMonth(prev => shiftMonthString(prev, 1))}
            >
              <ChevronRight size={18} color={colors.textPrimary} />
            </AppPressable>
          </View>

          {/* Staff Filter Chips */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.staffChipScroll}
          >
            <AppPressable
              style={[styles.staffChip, selectedStaffId === 'all' && styles.staffChipActive]}
              onPress={() => setSelectedStaffId('all')}
            >
              <Text style={[styles.staffChipText, selectedStaffId === 'all' && styles.staffChipTextActive]}>
                All Staff
              </Text>
            </AppPressable>
            {(monthlyReport?.staffSummaries || []).map(s => (
              <AppPressable
                key={s.staff.id}
                style={[styles.staffChip, selectedStaffId === s.staff.id && styles.staffChipActive]}
                onPress={() => setSelectedStaffId(s.staff.id)}
              >
                <Text style={[styles.staffChipText, selectedStaffId === s.staff.id && styles.staffChipTextActive]}>
                  {s.staff.name}
                </Text>
              </AppPressable>
            ))}
          </ScrollView>

          {/* Monthly KPI Header */}
          <View style={styles.kpiRow}>
            <View style={[styles.kpiCard, { borderColor: colors.primary + '30' }]}>
              <Text style={styles.kpiLabel}>Work Days</Text>
              <Text style={[styles.kpiValue, { color: colors.primary }]}>{activeMonthTotals.workingDays}</Text>
            </View>
            <View style={[styles.kpiCard, { borderColor: colors.success + '30' }]}>
              <Text style={styles.kpiLabel}>Present</Text>
              <Text style={[styles.kpiValue, { color: colors.success }]}>{activeMonthTotals.present}</Text>
            </View>
            <View style={[styles.kpiCard, { borderColor: colors.error + '30' }]}>
              <Text style={styles.kpiLabel}>Absent</Text>
              <Text style={[styles.kpiValue, { color: colors.error }]}>{activeMonthTotals.absent}</Text>
            </View>
            <View style={[styles.kpiCard, { borderColor: colors.accentOrange + '30' }]}>
              <Text style={styles.kpiLabel}>Hours</Text>
              <Text style={[styles.kpiValue, { color: colors.accentOrange }]}>{activeMonthTotals.totalHours.toFixed(0)}h</Text>
            </View>
          </View>

          {monthlyLoading ? (
            <View style={styles.loadingContainer}>
              <SkeletonCard />
              <SkeletonCard />
              <SkeletonCard />
            </View>
          ) : selectedStaffSummary ? (
            <FlatList
              data={selectedStaffSummary.days}
              keyExtractor={day => day.key}
              renderItem={renderMonthlyDayCard}
              contentContainerStyle={styles.listContent}
              refreshControl={
                <RefreshControl
                  refreshing={refreshing}
                  onRefresh={onRefresh}
                  colors={[colors.primary]}
                  tintColor={colors.primary}
                />
              }
            />
          ) : (
            <FlatList
              data={monthlyReport?.staffSummaries || []}
              keyExtractor={item => item.staff.id}
              renderItem={renderMonthlyStaffCard}
              contentContainerStyle={styles.listContent}
              refreshControl={
                <RefreshControl
                  refreshing={refreshing}
                  onRefresh={onRefresh}
                  colors={[colors.primary]}
                  tintColor={colors.primary}
                />
              }
              ListEmptyComponent={
                <EmptyState
                  icon={Users}
                  message="No staff found for this month"
                  subMessage="Select another month or check active staff list."
                />
              }
            />
          )}
        </>
      )}

      {/* Selfie Preview Modal */}
      <Modal
        visible={modalVisible}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setModalVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <View>
                <Text style={styles.modalTitle}>{modalImage?.name}</Text>
                <Text style={styles.modalSubtitle}>Check-in at {modalImage?.time}</Text>
              </View>
              <AppPressable
                style={styles.modalCloseBtn}
                onPress={() => setModalVisible(false)}
              >
                <X size={22} color={colors.textPrimary} />
              </AppPressable>
            </View>

            <View style={styles.modalImageWrapper}>
              {!modalImageLoaded && (
                <ActivityIndicator size="large" color={colors.primary} style={styles.modalLoader} />
              )}
              {modalImage?.url ? (
                <Image
                  source={{ uri: modalImage.url }}
                  style={styles.modalImage}
                  contentFit="contain"
                  cachePolicy="disk"
                  onLoad={() => setModalImageLoaded(true)}
                />
              ) : null}
            </View>

            {modalImage?.lat && modalImage?.lng ? (
              <View style={styles.modalFooter}>
                <MapPin size={16} color={colors.textSecondary} style={{ marginRight: 6 }} />
                <Text style={styles.modalGpsText}>
                  GPS: {modalImage.lat.toFixed(6)}, {modalImage.lng.toFixed(6)}
                </Text>
              </View>
            ) : null}
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  dateBanner: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.xs,
  },
  dateBannerText: {
    ...typography.caption,
    color: colors.textSecondary,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  kpiRow: {
    flexDirection: 'row',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    gap: spacing.sm,
  },
  kpiCard: {
    flex: 1,
    backgroundColor: colors.surface,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.xs,
    borderRadius: radius.md,
    borderWidth: 1,
    alignItems: 'center',
    ...shadow.card,
  },
  kpiLabel: {
    ...typography.caption,
    color: colors.textSecondary,
    fontSize: 11,
    fontWeight: '600',
  },
  kpiValue: {
    ...typography.h2,
    marginTop: 2,
  },
  tabsContainer: {
    flexDirection: 'row',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    gap: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  tabButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.xs,
    borderRadius: radius.sm,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  tabButtonActive: {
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
  },
  tabBadge: {
    marginLeft: 4,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: radius.pill,
    backgroundColor: colors.backgroundAlt,
  },
  tabBadgeActive: {
    backgroundColor: 'rgba(255, 255, 255, 0.25)',
  },
  tabBadgeText: {
    ...typography.caption,
    fontSize: 10,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  tabBadgeTextActive: {
    color: colors.textInverse,
  },
  loadingContainer: {
    padding: spacing.lg,
    gap: spacing.md,
  },
  listContent: {
    padding: spacing.lg,
    gap: spacing.md,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    ...shadow.card,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.sm,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    flex: 1,
    marginRight: spacing.sm,
  },
  staffName: {
    ...typography.bodyBold,
    color: colors.textPrimary,
    flexShrink: 1,
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    borderRadius: radius.pill,
  },
  badgeText: {
    ...typography.caption,
    fontSize: 11,
    fontWeight: '700',
  },
  cardBody: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  detailsCol: {
    flex: 1,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginBottom: spacing.xs,
  },
  roleChip: {
    paddingHorizontal: spacing.xs,
    paddingVertical: 2,
    borderRadius: radius.sm,
  },
  roleChipText: {
    ...typography.caption,
    fontSize: 10,
    fontWeight: '700',
  },
  phoneText: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  timeBlock: {
    gap: 2,
  },
  timeRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  timeLabel: {
    ...typography.caption,
    color: colors.textSecondary,
    width: 68,
  },
  timeValue: {
    ...typography.caption,
    color: colors.textPrimary,
    fontWeight: '600',
  },
  timeValueDim: {
    color: colors.textMuted,
    fontStyle: 'italic',
    fontWeight: '400',
  },
  selfieContainer: {
    width: 60,
    height: 60,
    borderRadius: radius.md,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.border,
    position: 'relative',
    marginLeft: spacing.md,
  },
  selfieThumb: {
    width: '100%',
    height: '100%',
  },
  selfieOverlay: {
    position: 'absolute',
    bottom: 2,
    right: 2,
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    borderRadius: radius.sm,
    padding: 2,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.75)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.lg,
  },
  modalContent: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    overflow: 'hidden',
    ...shadow.medium,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  modalTitle: {
    ...typography.h3,
    color: colors.textPrimary,
  },
  modalSubtitle: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  modalCloseBtn: {
    padding: spacing.xs,
  },
  modalImageWrapper: {
    width: '100%',
    height: 360,
    backgroundColor: colors.backgroundAlt,
    justifyContent: 'center',
    alignItems: 'center',
    position: 'relative',
  },
  modalLoader: {
    position: 'absolute',
  },
  modalImage: {
    width: '100%',
    height: '100%',
  },
  modalFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  modalGpsText: {
    ...typography.caption,
    color: colors.textSecondary,
    fontWeight: '500',
  },
  modeToggleBar: {
    flexDirection: 'row',
    marginHorizontal: spacing.lg,
    marginTop: spacing.sm,
    marginBottom: spacing.xs,
    backgroundColor: colors.backgroundAlt,
    borderRadius: radius.md,
    padding: 4,
    gap: 4,
  },
  modeToggleBtn: {
    flex: 1,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.sm,
  },
  modeToggleBtnActive: {
    backgroundColor: colors.primary,
  },
  modeToggleText: {
    ...typography.caption,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  modeToggleTextActive: {
    color: colors.textInverse,
  },
  monthNavRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.xs,
  },
  monthNavBtn: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  monthNavBtnDisabled: {
    opacity: 0.4,
  },
  monthNavLabel: {
    ...typography.bodyBold,
    color: colors.textPrimary,
  },
  staffChipScroll: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.xs,
    gap: spacing.xs,
  },
  staffChip: {
    minHeight: 44,
    paddingHorizontal: spacing.md,
    justifyContent: 'center',
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  staffChipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  staffChipText: {
    ...typography.caption,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  staffChipTextActive: {
    color: colors.textInverse,
  },
  monthPctText: {
    ...typography.bodyBold,
    color: colors.primary,
  },
  monthMetricsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  monthMetricChip: {
    ...typography.caption,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  monthWarningNote: {
    ...typography.caption,
    color: colors.accentOrange,
    fontWeight: '600',
    marginTop: 4,
  },
  monthTapHint: {
    ...typography.caption,
    color: colors.textMuted,
    marginTop: 4,
  },
});
