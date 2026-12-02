import React from 'react';
import { View, Text, StyleSheet, ScrollView, StyleProp, ViewStyle } from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useNavigation } from '@react-navigation/native';
import { AppPressable } from '../common/AppPressable';
import { LucideIcon, ChevronRight } from 'lucide-react-native';
import { colors, radius, spacing, shadow, typography, kpiAccents } from '../../tokens';
import { useBottomInsetPadding } from '../../hooks/useBottomInsetPadding';
import AppHeader from '../common/AppHeader';

export interface QuickAction {
  id: string;
  label: string;
  icon: LucideIcon;
  bgColor: string;
  iconColor: string;
  onPress: () => void;
}

export interface StatCard {
  id: string;
  label: string;
  value: number | string;
  type: keyof typeof kpiAccents;
  icon: LucideIcon;
  onPress?: () => void;
}

interface RoleDashboardProps {
  roleTitle: string;
  userName: string;
  workloadText?: string;
  isAlertWorkload?: boolean;
  onWorkloadPress?: () => void;
  bannerColor: string;
  avatarUrl?: string | null;
  avatarElement?: React.ReactNode;
  onPressAvatar?: () => void;
  quickActionsTitle?: string;
  statsTitle?: string;
  quickActions?: QuickAction[];
  stats?: StatCard[];
  headerLeftIcon?: React.ReactNode;
  onHeaderLeftPress?: () => void;
  headerRightIcon?: React.ReactNode;
  onHeaderRightPress?: () => void;
  onNotificationPress?: () => void;
  contentContainerStyle?: StyleProp<ViewStyle>;
  children?: React.ReactNode;
  unreadCount?: number;
}

function QuickActionTile({ action, isFullWidth }: { action: QuickAction; isFullWidth?: boolean }) {
  const Icon = action.icon;
  return (
    <AppPressable
      style={[styles.actionTile, isFullWidth && styles.actionTileFull]}
      onPress={action.onPress}
      accessibilityRole="button"
      accessibilityLabel={action.label}
    >
      <View style={[styles.tileIconBox, { backgroundColor: action.bgColor || colors.tintBlue }]}>
        <Icon size={20} color={action.iconColor || colors.primary} strokeWidth={2} />
      </View>
      <Text style={styles.actionLabel} numberOfLines={2}>{action.label}</Text>
      {isFullWidth ? <ChevronRight size={18} color={colors.textMuted} /> : null}
    </AppPressable>
  );
}

export function KpiCard({ stat }: { stat: StatCard }) {
  const Icon = stat.icon;
  const accent = kpiAccents[stat.type] ?? kpiAccents.total;
  const isUrgentActive = stat.type === 'urgent' && Number(stat.value) > 0;

  const content = (
    <View style={styles.statCard}>
      <View style={[styles.statTopStripe, { backgroundColor: accent.stripe }]} />
      <View style={styles.statHeaderRow}>
        <Text style={styles.statLabel} numberOfLines={2}>{stat.label}</Text>
        <View style={[styles.statIconBadge, { backgroundColor: accent.fill }]}>
          <Icon size={16} color={accent.ink} strokeWidth={2.2} />
        </View>
      </View>
      <View style={styles.statFooterRow}>
        <Text
          style={[
            styles.statValue,
            isUrgentActive && { color: colors.error },
          ]}
          numberOfLines={1}
          adjustsFontSizeToFit
        >
          {stat.value}
        </Text>
        {stat.onPress && <ChevronRight size={16} color={colors.textMuted} />}
      </View>
    </View>
  );

  if (!stat.onPress) {
    return <View style={styles.statWrapper}>{content}</View>;
  }

  return (
    <AppPressable
      style={styles.statWrapper}
      onPress={stat.onPress}
      accessibilityRole="button"
      accessibilityLabel={`${stat.label}: ${stat.value}`}
    >
      {content}
    </AppPressable>
  );
}

export default function RoleDashboard({
  userName,
  workloadText,
  isAlertWorkload = false,
  onWorkloadPress,
  bannerColor,
  avatarUrl,
  avatarElement,
  onPressAvatar,
  quickActionsTitle = "Quick Actions",
  quickActions = [],
  stats = [],
  headerLeftIcon,
  onHeaderLeftPress,
  headerRightIcon,
  onHeaderRightPress,
  onNotificationPress,
  contentContainerStyle,
  children,
  unreadCount = 0,
}: RoleDashboardProps) {
  const navigation = useNavigation<any>();
  const bottomPadding = useBottomInsetPadding('nav');

  const hour = new Date().getHours();
  const greetingTime = hour < 12 ? 'Good Morning' : hour < 18 ? 'Good Afternoon' : 'Good Evening';
  const dateStr = new Date().toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });

  const handleAvatarPress = () => {
    if (onPressAvatar) {
      onPressAvatar();
    } else {
      navigation.navigate('ProfileScreen');
    }
  };

  const renderedLeftIcon = headerLeftIcon ? (
    <View>
      {React.isValidElement(headerLeftIcon)
        ? React.cloneElement(headerLeftIcon as React.ReactElement<{ color?: string }>, { color: colors.textInverse })
        : headerLeftIcon}
      {unreadCount > 0 ? (
        <View style={styles.headerLeftBadge}>
          {unreadCount > 1 ? (
            <Text style={styles.headerLeftBadgeText}>{unreadCount > 9 ? '9+' : unreadCount}</Text>
          ) : null}
        </View>
      ) : null}
    </View>
  ) : undefined;

  const hasStats = Boolean(stats && stats.length > 0);
  const isOddQuickActions = quickActions.length % 2 === 1;

  return (
    <View style={styles.container}>
      <AppHeader
        title=""
        isDashboard={true}
        leftIcon={renderedLeftIcon}
        onLeftPress={onHeaderLeftPress}
        leftAccessibilityLabel="Notifications"
        rightIcon={headerRightIcon}
        onRightPress={onHeaderRightPress ?? onNotificationPress}
        rightAccessibilityLabel="Open menu"
        unreadCount={unreadCount}
      />

      <ScrollView
        contentContainerStyle={[styles.scrollContent, { paddingBottom: bottomPadding }, contentContainerStyle]}
        showsVerticalScrollIndicator={false}
      >
        {/* Brand Navy-to-Blue Hero Panel */}
        <LinearGradient
          colors={[colors.brand.navyDark, colors.brand.blue]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[styles.heroPanel, hasStats && styles.heroPanelWithOverlap]}
        >
          <View style={styles.heroRow}>
            <View style={styles.headerTextContainer}>
              <Text style={styles.dateText}>{dateStr.toUpperCase()}</Text>
              <Text style={styles.greetingText} numberOfLines={2}>
                {greetingTime}, {userName || 'Team'}
              </Text>
              {workloadText ? (
                onWorkloadPress ? (
                  <AppPressable
                    onPress={onWorkloadPress}
                    accessibilityRole="button"
                    accessibilityLabel={workloadText}
                    style={[
                      styles.workloadPillTouchable,
                      isAlertWorkload ? styles.workloadBadgeUrgent : styles.workloadBadgeCalm,
                    ]}
                  >
                    <View
                      style={[
                        styles.workloadDot,
                        { backgroundColor: isAlertWorkload ? colors.statusUrgentFg : colors.brand.sky },
                      ]}
                    />
                    <Text
                      style={[
                        styles.workloadText,
                        isAlertWorkload ? styles.workloadTextUrgent : styles.workloadTextCalm,
                      ]}
                      numberOfLines={1}
                    >
                      {workloadText}
                    </Text>
                    <ChevronRight
                      size={14}
                      color={isAlertWorkload ? colors.statusUrgentFg : colors.textInverse}
                    />
                  </AppPressable>
                ) : (
                  <View
                    style={[
                      styles.workloadBadgeStatic,
                      isAlertWorkload ? styles.workloadBadgeUrgent : styles.workloadBadgeCalm,
                    ]}
                  >
                    <View
                      style={[
                        styles.workloadDot,
                        { backgroundColor: isAlertWorkload ? colors.statusUrgentFg : colors.brand.sky },
                      ]}
                    />
                    <Text
                      style={[
                        styles.workloadText,
                        isAlertWorkload ? styles.workloadTextUrgent : styles.workloadTextCalm,
                      ]}
                      numberOfLines={1}
                    >
                      {workloadText}
                    </Text>
                  </View>
                )
              ) : null}
            </View>

            <AppPressable
              style={styles.avatarContainer}
              onPress={handleAvatarPress}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel="View profile"
            >
              {avatarUrl ? (
                <Image
                  source={{ uri: avatarUrl }}
                  style={styles.avatarImage}
                  contentFit="cover"
                  transition={200}
                  cachePolicy="memory-disk"
                />
              ) : (
                <View style={[styles.fallbackAvatar, { backgroundColor: bannerColor || colors.brand.blueDark }]}>
                  {avatarElement ? (
                    avatarElement
                  ) : (
                    <Text style={styles.initialsText}>
                      {(userName || 'U').charAt(0).toUpperCase()}
                    </Text>
                  )}
                </View>
              )}
            </AppPressable>
          </View>
        </LinearGradient>

        {/* KPI Cards First (Overlapping hero bottom edge by 16dp) */}
        {hasStats && (
          <View style={styles.statsOverlapSection}>
            <View style={styles.statsGrid}>
              {stats.map((stat) => (
                <KpiCard key={stat.id} stat={stat} />
              ))}
            </View>
          </View>
        )}

        {/* Quick Actions Second (Category-colored 44dp icon chips) */}
        {quickActions && quickActions.length > 0 && (
          <View style={[styles.section, !hasStats && { marginTop: spacing.lg }]}>
            <Text style={styles.sectionTitle}>{quickActionsTitle}</Text>
            <View style={styles.quickActionsGrid}>
              {quickActions.map((action, idx) => (
                <QuickActionTile
                  key={action.id}
                  action={action}
                  isFullWidth={isOddQuickActions && idx === quickActions.length - 1}
                />
              ))}
            </View>
          </View>
        )}

        <View style={styles.childrenWrapper}>{children}</View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  scrollContent: {
    flexGrow: 1,
  },
  heroPanel: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
    paddingBottom: spacing.xl,
  },
  heroPanelWithOverlap: {
    paddingBottom: spacing.xxxl + 4,
  },
  heroRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
  },
  headerTextContainer: {
    flex: 1,
    paddingRight: spacing.md,
  },
  dateText: {
    ...typography.label,
    color: colors.statusInProgressBg,
    marginBottom: spacing.xs,
  },
  greetingText: {
    ...typography.h1,
    color: colors.textInverse,
    letterSpacing: -0.4,
    marginBottom: spacing.md,
  },
  workloadPillTouchable: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    minHeight: 44,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radius.pill,
    gap: spacing.xs,
  },
  workloadBadgeStatic: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs + 2,
    borderRadius: radius.pill,
    gap: spacing.xs,
  },
  workloadBadgeUrgent: {
    backgroundColor: colors.statusUrgentBg,
    borderWidth: 1,
    borderColor: colors.statusUrgentBorder,
  },
  workloadBadgeCalm: {
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.24)',
  },
  workloadDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  workloadText: {
    ...typography.caption,
    fontWeight: '600',
  },
  workloadTextUrgent: {
    color: colors.statusUrgentFg,
  },
  workloadTextCalm: {
    color: colors.textInverse,
  },
  avatarContainer: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: colors.brand.blueDark,
    borderWidth: 2,
    borderColor: 'rgba(255, 255, 255, 0.35)',
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
  avatarImage: {
    width: '100%',
    height: '100%',
  },
  fallbackAvatar: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  initialsText: {
    ...typography.h2,
    color: colors.textInverse,
    fontWeight: '800',
    fontSize: 22,
  },
  headerLeftBadge: {
    position: 'absolute',
    top: -5,
    right: -6,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: colors.error,
    borderWidth: 1.5,
    borderColor: colors.brand.navyDark,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 3,
  },
  headerLeftBadgeText: {
    fontSize: 10,
    lineHeight: 12,
    color: colors.textInverse,
    fontWeight: '700',
  },
  statsOverlapSection: {
    marginTop: -20,
    paddingHorizontal: spacing.lg,
    marginBottom: spacing.xl,
  },
  statsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.md,
  },
  statWrapper: {
    width: '48%',
  },
  statCard: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    padding: spacing.md,
    paddingTop: spacing.md + 2,
    borderRadius: radius.card,
    flex: 1,
    overflow: 'hidden',
    ...shadow.card,
  },
  statTopStripe: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 3,
  },
  statHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.sm,
  },
  statLabel: {
    ...typography.caption,
    fontWeight: '600',
    color: colors.textSecondary,
    flex: 1,
    paddingRight: spacing.xs,
  },
  statIconBadge: {
    width: 30,
    height: 30,
    borderRadius: radius.sm,
    justifyContent: 'center',
    alignItems: 'center',
  },
  statFooterRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  statValue: {
    ...typography.stat,
    fontSize: 22,
    lineHeight: 28,
    color: colors.textPrimary,
    letterSpacing: -0.4,
    flex: 1,
  },
  section: {
    paddingHorizontal: spacing.lg,
    marginBottom: spacing.xl,
  },
  sectionTitle: {
    ...typography.h3,
    color: colors.textPrimary,
    marginBottom: spacing.md,
  },
  quickActionsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.md,
  },
  actionTile: {
    width: '48%',
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    borderRadius: radius.card,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    ...shadow.card,
  },
  actionTileFull: {
    width: '100%',
  },
  tileIconBox: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: spacing.md,
  },
  actionLabel: {
    ...typography.bodyBold,
    color: colors.textPrimary,
    flex: 1,
  },
  childrenWrapper: {
    paddingHorizontal: spacing.lg,
  },
});
