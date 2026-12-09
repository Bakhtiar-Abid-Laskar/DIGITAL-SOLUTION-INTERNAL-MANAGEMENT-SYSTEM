import React from 'react';
import { View, Text, StyleSheet, Pressable } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { Job } from '../../types/job';
import { formatFieldOrFallback, isJobLockedForRole, resolveJobCustomerDetails } from '@repairshop/shared';
import { ANIM, colors, radius, spacing, shadow, typography, getStatusCard } from '../../tokens';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import StatusBadge from './StatusBadge';
import PriorityBadge from './PriorityBadge';
import { CheckCircle2, Clock, Lock, MapPin, Phone } from 'lucide-react-native';

interface JobCardProps {
  job: Job & { technician_name?: string };
  onPress: (jobId: string) => void;
  index?: number;
  isTechnicianView?: boolean;
  suppressEnter?: boolean;
  canMarkDelivered?: boolean;
  onMarkDelivered?: (job: Job) => void;
  delivering?: boolean;
}

const getTimeAgo = (dateStr: string) => {
  const diff = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
};

const JobCard = React.memo(function JobCard({
  job,
  onPress,
  index = 0,
  isTechnicianView = false,
  suppressEnter = false,
  canMarkDelivered = false,
  onMarkDelivered,
  delivering = false,
}: JobCardProps) {
  const reducedMotion = useReducedMotion();
  const { ink } = getStatusCard(job.status);

  const isUrgent = job.priority === 'Urgent';
  const showPriorityBadge = job.priority === 'Urgent' || job.priority === 'High';
  const isTechLocked = isTechnicianView && isJobLockedForRole('technician', job.status);
  const customerDetails = isTechnicianView ? resolveJobCustomerDetails(job) : null;
  const cardBorderColor = isUrgent ? colors.statusUrgentBorder : colors.borderSubtle;
  const techInitial = job.technician_name ? job.technician_name.trim().charAt(0).toUpperCase() : '';

  const card = (
    <Pressable
      style={({ pressed }) => [
        styles.card,
        {
          borderColor: cardBorderColor,
          borderLeftColor: ink,
        },
        pressed && { backgroundColor: colors.tintBlue },
      ]}
      onPress={() => onPress(job.id)}
      accessible={true}
      accessibilityRole="button"
      accessibilityLabel={`Job ${job.job_code}. Priority: ${job.priority}. Status: ${job.status}.`}
    >
      {/* Job code + priority + workflow status */}
      <View style={styles.headerRow}>
        <View style={styles.codeRow}>
          {isUrgent ? <View style={styles.urgentDot} /> : null}
          <Text style={[styles.jobCode, { color: colors.textPrimary }]} numberOfLines={1}>
            {job.job_code}
          </Text>
        </View>
        <View style={styles.badgesGroup}>
          {showPriorityBadge ? <PriorityBadge priority={job.priority} /> : null}
          <StatusBadge status={job.status} />
          {isTechLocked ? (
            <View style={styles.lockedBadge} accessibilityLabel="Read-only locked job">
              <Lock size={10} color={colors.textSecondary} />
              <Text style={styles.lockedBadgeText}>Locked</Text>
            </View>
          ) : null}
        </View>
      </View>

      {/* Customer + device */}
      <Text style={[styles.customerName, { color: colors.textPrimary }]} numberOfLines={1}>
        {isTechnicianView && customerDetails
          ? formatFieldOrFallback(customerDetails.name)
          : job.customer_name}
      </Text>
      {isTechnicianView && customerDetails ? (
        <View style={styles.customerMetaBlock}>
          <View style={styles.customerMetaRow}>
            <Phone size={12} color={customerDetails.phone ? colors.textSecondary : colors.textMuted} />
            <Text
              style={[
                styles.customerMetaText,
                !customerDetails.phone && styles.customerMetaMuted,
              ]}
              numberOfLines={1}
            >
              {formatFieldOrFallback(customerDetails.phone)}
            </Text>
          </View>
          <View style={styles.customerMetaRow}>
            <MapPin size={12} color={customerDetails.address ? colors.textSecondary : colors.textMuted} />
            <Text
              style={[
                styles.customerMetaText,
                !customerDetails.address && styles.customerMetaMuted,
              ]}
              numberOfLines={1}
            >
              {formatFieldOrFallback(customerDetails.address)}
            </Text>
          </View>
        </View>
      ) : null}
      <Text style={[styles.deviceLine, { color: colors.textSecondary }]} numberOfLines={1}>
        {job.device_type_id}
        {job.reported_issue ? `  ·  ${job.reported_issue}` : ''}
      </Text>

      {/* Footer: Technician tinted avatar initial + relative timestamp */}
      <View style={styles.footerRow}>
        {!isTechnicianView && job.technician_name ? (
          <View style={styles.techPill}>
            <View style={styles.techAvatar}>
              <Text style={styles.techAvatarText}>{techInitial || 'T'}</Text>
            </View>
            <Text style={styles.techName} numberOfLines={1}>
              {job.technician_name}
            </Text>
          </View>
        ) : (
          <View style={styles.techPill} />
        )}
        <View style={styles.timeRow}>
          <Clock size={12} color={colors.textMuted} />
          <Text style={[styles.footerTime, { color: colors.textMuted }]}>
            {getTimeAgo(job.created_at)}
          </Text>
        </View>
      </View>

      {canMarkDelivered && !isTechnicianView && job.status === 'Completed' && onMarkDelivered && (
        <Pressable
          style={({ pressed }) => [
            styles.deliverBtn,
            pressed && { opacity: 0.85 },
            delivering && { opacity: 0.6 },
          ]}
          disabled={delivering}
          onPress={(e: any) => {
            e?.stopPropagation?.();
            onMarkDelivered(job);
          }}
          accessibilityRole="button"
          accessibilityLabel={`Mark ${job.job_code} as Delivered`}
        >
          <CheckCircle2 size={16} color={colors.textInverse} />
          <Text style={styles.deliverBtnText}>
            {delivering ? 'Marking Delivered...' : 'Mark as Delivered'}
          </Text>
        </Pressable>
      )}
    </Pressable>
  );

  if (suppressEnter || reducedMotion) return card;

  return (
    <Animated.View entering={FadeInDown.delay(Math.min(index, 6) * 35).duration(ANIM.duration_standard)}>
      {card}
    </Animated.View>
  );
});

export default JobCard;

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.card,
    padding: spacing.lg,
    marginBottom: spacing.md,
    borderLeftWidth: 4,
    borderWidth: 1,
    ...shadow.card,
  },
  headerRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.xs,
    marginBottom: spacing.sm,
  },
  codeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  urgentDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.statusUrgentFg,
  },
  jobCode: {
    ...typography.bodyBold,
    fontVariant: ['tabular-nums'],
    letterSpacing: 0.4,
  },
  badgesGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
  },
  lockedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: spacing.xs,
    paddingVertical: 3,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.border,
  },
  lockedBadgeText: {
    ...typography.micro,
    color: colors.textSecondary,
    fontWeight: '600',
  },
  customerName: {
    ...typography.h3,
    marginBottom: spacing.xxs,
  },
  customerMetaBlock: {
    gap: 3,
    marginBottom: spacing.xs,
  },
  customerMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  customerMetaText: {
    ...typography.caption,
    color: colors.textSecondary,
    flex: 1,
  },
  customerMetaMuted: {
    color: colors.textMuted,
  },
  deviceLine: {
    ...typography.caption,
    marginBottom: spacing.md,
  },
  footerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: spacing.xs,
    borderTopWidth: 1,
    borderTopColor: colors.borderSubtle,
  },
  techPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    flex: 1,
    marginRight: spacing.sm,
  },
  techAvatar: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: colors.tintBlue,
    alignItems: 'center',
    justifyContent: 'center',
  },
  techAvatarText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.primary,
  },
  techName: {
    ...typography.caption,
    fontWeight: '600',
    color: colors.textSecondary,
    flex: 1,
  },
  timeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  footerTime: {
    ...typography.caption,
    fontVariant: ['tabular-nums'],
  },
  deliverBtn: {
    marginTop: spacing.md,
    backgroundColor: colors.success,
    borderRadius: radius.md,
    minHeight: 44,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  deliverBtnText: {
    ...typography.bodyBold,
    fontSize: 13,
    color: colors.textInverse,
  },
});

