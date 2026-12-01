import React from 'react';
import { View, Text, StyleSheet, Pressable } from 'react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSpring,
  FadeInDown,
} from 'react-native-reanimated';
import { Job } from '../../types/job';
import { colors, radius, shadow, spacing, typography, SPRING, getStatusCard, getPriorityCard } from '../../tokens';
import StatusBadge from './StatusBadge';
import { CheckCircle2 } from 'lucide-react-native';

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

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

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
  const { fill, ink } = getStatusCard(job.status);
  const { ink: priorityColor, fill: priorityBg } = getPriorityCard(job.priority);
  const scale = useSharedValue(1);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
    borderLeftColor: ink, // Left border is always the status color
  }), [scale, ink]);

  const handlePressIn = () => {
    scale.value = withSpring(0.97, SPRING);
  };

  const handlePressOut = () => {
    scale.value = withSpring(1, SPRING);
  };



  const isUrgent = job.priority === 'Urgent';
  const cardBorderColor = isUrgent ? colors.statusUrgentFg : colors.border;
  const cardBorderWidth = isUrgent ? 1.5 : 1;

  const card = (
    <AnimatedPressable
      style={[
        styles.card, 
        animatedStyle, 
        { borderColor: cardBorderColor, borderWidth: cardBorderWidth }
      ]}
      onPress={() => onPress(job.id)}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      accessible={true}
      accessibilityRole="button"
      accessibilityLabel={`Job ${job.job_code}. Priority: ${job.priority}. Status: ${job.status}.`}
    >
      {/* Job code + status label row */}
      <View style={styles.headerRow}>
        <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1, gap: 8 }}>
          <Text style={[styles.jobCode, { color: colors.textPrimary }]} numberOfLines={1}>
            {job.job_code}
          </Text>
          {isUrgent && (
            <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colors.statusUrgentFg }} />
          )}
        </View>
        <StatusBadge status={job.status} isUrgent={isUrgent && job.status !== 'Completed'} />
      </View>

      {/* Customer + device */}
      <Text style={[styles.customerName, { color: colors.textPrimary }]} numberOfLines={1}>
        {job.customer_name}
      </Text>
      <Text style={[styles.deviceLine, { color: colors.textSecondary }]} numberOfLines={1}>
        {job.device_type_id}
        {job.reported_issue ? `  ·  ${job.reported_issue}` : ''}
      </Text>

      {/* Footer */}
      <View style={styles.footerRow}>
        <Text style={[styles.footerLeft, { color: colors.textMuted }]} numberOfLines={1}>
          {!isTechnicianView && job.technician_name
            ? `Tech: ${job.technician_name}`
            : getTimeAgo(job.created_at)}
        </Text>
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
          <CheckCircle2 size={14} color="#FFFFFF" />
          <Text style={styles.deliverBtnText}>
            {delivering ? 'Marking Delivered...' : 'Mark as Delivered'}
          </Text>
        </Pressable>
      )}
    </AnimatedPressable>
  );

  if (suppressEnter) return card;

  return (
    <Animated.View entering={FadeInDown.delay(index * 50).duration(250)}>
      {card}
    </Animated.View>
  );
});

export default JobCard;

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: spacing.lg,
    marginBottom: spacing.md,
    borderLeftWidth: 3,
    borderWidth: 1,
    borderColor: colors.border,
    // Removed shadow for flat B2B aesthetic
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: spacing.xs,
  },
  jobCode: {
    ...typography.bodyBold,
    letterSpacing: 0.5,
    flex: 1,
    marginRight: spacing.sm,
  },
  statusChip: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: radius.sm,
  },
  statusChipText: {
    ...typography.micro,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.3,
  },
  customerName: {
    ...typography.h3,
    marginBottom: spacing.xxs,
  },
  deviceLine: {
    ...typography.caption,
    marginBottom: spacing.md,
  },
  footerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  footerLeft: {
    ...typography.caption,
    flex: 1,
  },
  priorityChip: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: radius.sm,
  },
  priorityChipText: {
    ...typography.micro,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.3,
  },
  deliverBtn: {
    marginTop: spacing.md,
    backgroundColor: colors.success,
    borderRadius: radius.sm,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  deliverBtnText: {
    ...typography.caption,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});

