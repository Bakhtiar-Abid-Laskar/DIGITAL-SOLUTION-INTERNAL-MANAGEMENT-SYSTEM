import React, { useState, useCallback, useMemo, useRef } from 'react';
import { View, Text, StyleSheet, ScrollView } from 'react-native';
import { AppPressable } from '../../components/common/AppPressable';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { ChevronDown, Trophy, TrendingUp } from 'lucide-react-native';
import { supabase } from '../../lib/supabase';
import AppHeader from '../../components/common/AppHeader';
import BottomSheet from '../../components/common/BottomSheet';
import { SkeletonList } from '../../components/common/SkeletonCard';
import { colors, radius, spacing, shadow, typography } from '../../tokens';
import { useBottomInsetPadding } from '../../hooks/useBottomInsetPadding';
import {
  formatCurrency,
  formatMonthLabel,
  getCurrentMonth,
  getISTMonthRangeUTC,
  isInvoiceExcludedFromTotals,
  MIN_RANKING_REVIEWS,
  POSTGREST_NON_COLLECTIBLE_INVOICE_STATUS_LIST,
  selectTopTechnician,
  TechnicianPerformanceRow,
  TechnicianPerformanceSummary,
} from '@repairshop/shared';

type TechStats = {
  id: string;
  name: string;
  completedJobs: number;
  revenue: number;
};

function generateMonthOptions(): string[] {
  const months: string[] = [];
  const [curY, curM] = getCurrentMonth().split('-').map(Number);
  for (let i = 0; i < 12; i++) {
    const d = new Date(Date.UTC(curY, curM - 1 - i, 1));
    months.push(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`);
  }
  return months;
}

export default function ReportsScreen() {
  const navigation = useNavigation<any>();
  const bottomPadding = useBottomInsetPadding('nav');
  const [loading, setLoading] = useState(true);

  const [month, setMonth] = useState(() => getCurrentMonth());
  const [monthPicker, setMonthPicker] = useState(false);
  const monthOptions = useMemo(() => generateMonthOptions(), []);
  const requestSeqRef = useRef(0);

  // Chart stats
  const [received, setReceived] = useState(0);
  const [inProgress, setInProgress] = useState(0);
  const [completed, setCompleted] = useState(0);
  const [totalRevenue, setTotalRevenue] = useState(0);
  const [totalCollected, setTotalCollected] = useState(0);

  // Leaderboard
  const [techStats, setTechStats] = useState<TechStats[]>([]);
  const [perfSummary, setPerfSummary] = useState<TechnicianPerformanceSummary | null>(null);
  const [perfRows, setPerfRows] = useState<TechnicianPerformanceRow[]>([]);

  const fetchReportData = useCallback(async () => {
    const reqId = ++requestSeqRef.current;
    try {
      setLoading(true);

      const range = getISTMonthRangeUTC(month);
      if (!range.isValid || !range.startUtcIso || !range.endExclusiveUtcIso) {
        setLoading(false);
        return;
      }
      const start = range.startUtcIso;
      const nextMonth = range.endExclusiveUtcIso;

      // 1. Fetch jobs in the selected month
      const { data: allJobs } = await supabase
        .from('jobs')
        .select('id, status, technician_id, job_technicians(technician_id, removed_at)')
        .gte('created_at', start)
        .lt('created_at', nextMonth);

      if (reqId !== requestSeqRef.current) return;

      let rec = 0, inp = 0, comp = 0;
      allJobs?.forEach((j: any) => {
        if (j.status === 'Received') rec++;
        else if (
          j.status === 'In Progress' ||
          j.status === 'Waiting for Materials' ||
          j.status === 'Delay for Customer Response' ||
          j.status === 'Other'
        ) inp++;
        else if (j.status === 'Completed' || j.status === 'Delivered') comp++;
      });
      setReceived(rec);
      setInProgress(inp);
      setCompleted(comp);

      // 2. Billed & Collected revenue for the month (Invoices + Invoice Payments + Counter Sales)
      const [invoicesRes, paymentsRes, salesRes] = await Promise.all([
        supabase
          .from('invoices')
          .select('grand_total, job_id')
          .not('status', 'in', POSTGREST_NON_COLLECTIBLE_INVOICE_STATUS_LIST)
          .gte('created_at', start)
          .lt('created_at', nextMonth),
        supabase
          .from('invoice_payments')
          .select('amount, invoice:invoice_id(status)')
          .gte('created_at', start)
          .lt('created_at', nextMonth),
        supabase
          .from('sales')
          .select('grand_total, payment_status')
          .not('payment_status', 'in', '("cancelled","Cancelled")')
          .gte('created_at', start)
          .lt('created_at', nextMonth),
      ]);

      if (reqId !== requestSeqRef.current) return;

      const invoiceBills = invoicesRes.data || [];
      const counterSales = salesRes.data || [];
      const invoiceTotal = invoiceBills.reduce((sum, b: any) => sum + (Number(b.grand_total) || 0), 0);
      const salesTotal = counterSales.reduce((sum, s: any) => sum + (Number(s.grand_total) || 0), 0);
      const rev = invoiceTotal + salesTotal;

      const invoiceCollected = (paymentsRes.data || [])
        .filter((p: any) => !isInvoiceExcludedFromTotals(p.invoice?.status, { excludeDraft: true }))
        .reduce((sum: number, p: any) => sum + (Number(p.amount) || 0), 0);
      const paidSalesTotal = counterSales
        .filter((s: any) => String(s.payment_status || '').toLowerCase() === 'paid')
        .reduce((sum: number, s: any) => sum + (Number(s.grand_total) || 0), 0);

      setTotalRevenue(rev);
      setTotalCollected(invoiceCollected + paidSalesTotal);

      // 3. Technician leaderboard & cumulative feedback performance
      const [techsRes, perfRes] = await Promise.all([
        supabase.from('users').select('id, name').eq('role', 'technician'),
        supabase.rpc('get_technician_performance_stats', {
          p_technician_id: null,
          p_min_reviews: MIN_RANKING_REVIEWS,
        }),
      ]);

      if (reqId !== requestSeqRef.current) return;

      const techs = techsRes.data;
      if (techs && allJobs) {
        const stats: TechStats[] = techs.map(t => {
          const techJobs = allJobs.filter((j: any) => {
            if (j.status !== 'Completed' && j.status !== 'Delivered') return false;
            const activeCo = (j.job_technicians || []).filter((jt: any) => !jt.removed_at);
            return j.technician_id === t.id || activeCo.some((jt: any) => jt.technician_id === t.id);
          });
          let techRev = 0;
          techJobs.forEach((tj: any) => {
            const invoice = invoiceBills.find((b: any) => b.job_id === tj.id);
            if (invoice && invoice.grand_total) techRev += Number(invoice.grand_total) || 0;
          });
          return { id: t.id, name: t.name, completedJobs: techJobs.length, revenue: techRev };
        });

        stats.sort((a, b) => b.completedJobs - a.completedJobs);
        setTechStats(stats);
      }

      if (!perfRes.error && perfRes.data) {
        const parsed = perfRes.data as {
          summary?: TechnicianPerformanceSummary;
          technicians?: TechnicianPerformanceRow[];
        };
        setPerfSummary(parsed.summary || null);
        setPerfRows(Array.isArray(parsed.technicians) ? parsed.technicians : []);
      }
    } catch (err) {
      if (reqId === requestSeqRef.current) {
        console.error('Error fetching report data', err);
      }
    } finally {
      if (reqId === requestSeqRef.current) {
        setLoading(false);
      }
    }
  }, [month]);

  useFocusEffect(
    useCallback(() => {
      fetchReportData();
    }, [fetchReportData])
  );

  const maxBarVal = Math.max(received, inProgress, completed, 1);
  const getBarHeight = (val: number) => (val / maxBarVal) * 150;

  return (
    <View style={styles.container}>
      <AppHeader title="Reports" showBack={false} />

      <ScrollView contentContainerStyle={[styles.scrollContent, { paddingBottom: bottomPadding }]}>

        {/* MONTH PICKER */}
        <View style={styles.monthRow}>
          <Text style={styles.monthLabel}>Period</Text>
          <AppPressable style={styles.monthPill} onPress={() => setMonthPicker(true)}>
            <Text style={styles.monthPillText}>{formatMonthLabel(month)}</Text>
            <ChevronDown size={16} color={colors.textSecondary} style={{ marginLeft: spacing.sm }} />
          </AppPressable>
        </View>

        {loading ? (
          <SkeletonList count={3} />
        ) : (
          <>
            {/* REVENUE KPI */}
            <View style={styles.revenueCard}>
              <TrendingUp size={20} color={colors.accentGreen} />
              <View style={{ flex: 1, marginLeft: spacing.md }}>
                <Text style={styles.revenueLabel}>Billed vs Collected — {formatMonthLabel(month)}</Text>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: spacing.md }}>
                  <View>
                    <Text style={{ fontSize: 11, color: colors.textMuted, fontWeight: '600' }}>BILLED</Text>
                    <Text style={styles.revenueValue}>{formatCurrency(totalRevenue)}</Text>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={{ fontSize: 11, color: colors.textMuted, fontWeight: '600' }}>COLLECTED</Text>
                    <Text style={[styles.revenueValue, { color: colors.accentGreen }]}>{formatCurrency(totalCollected)}</Text>
                  </View>
                </View>
              </View>
            </View>

            {/* JOBS OVERVIEW CHART */}
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Jobs Overview</Text>

              <View style={styles.chartContainer}>
                <View style={styles.chartArea}>
                  <AppPressable style={styles.barGroup} onPress={() => navigation.navigate('Jobs', { filter: 'Received' })}>
                    <View style={styles.barValueWrapper}>
                      <Text style={styles.barValue}>{received}</Text>
                    </View>
                    <View style={[styles.bar, { height: Math.max(getBarHeight(received), 4), backgroundColor: colors.accentBlue }]} />
                    <Text style={styles.barLabel}>Received</Text>
                  </AppPressable>

                  <AppPressable style={styles.barGroup} onPress={() => navigation.navigate('Jobs', { filter: 'In Progress' })}>
                    <View style={styles.barValueWrapper}>
                      <Text style={styles.barValue}>{inProgress}</Text>
                    </View>
                    <View style={[styles.bar, { height: Math.max(getBarHeight(inProgress), 4), backgroundColor: colors.accentOrange }]} />
                    <Text style={styles.barLabel}>In Progress</Text>
                  </AppPressable>

                  <AppPressable style={styles.barGroup} onPress={() => navigation.navigate('Jobs', { filter: 'Completed' })}>
                    <View style={styles.barValueWrapper}>
                      <Text style={styles.barValue}>{completed}</Text>
                    </View>
                    <View style={[styles.bar, { height: Math.max(getBarHeight(completed), 4), backgroundColor: colors.success }]} />
                    <Text style={styles.barLabel}>Completed</Text>
                  </AppPressable>
                </View>
              </View>

              <View style={styles.legendRow}>
                <View style={styles.legendItem}>
                  <View style={[styles.legendDot, { backgroundColor: colors.accentBlue }]} />
                  <Text style={styles.legendText}>Received</Text>
                </View>
                <View style={styles.legendItem}>
                  <View style={[styles.legendDot, { backgroundColor: colors.accentOrange }]} />
                  <Text style={styles.legendText}>In Progress</Text>
                </View>
                <View style={styles.legendItem}>
                  <View style={[styles.legendDot, { backgroundColor: colors.success }]} />
                  <Text style={styles.legendText}>Completed</Text>
                </View>
              </View>
            </View>

            {/* CUSTOMER FEEDBACK & RATINGS SUMMARY */}
            {perfSummary && (
              <View style={styles.card}>
                <Text style={styles.cardTitle}>Customer Feedback & Technician Scores</Text>
                <View style={{ flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.md }}>
                  <View style={{ flex: 1, backgroundColor: colors.backgroundAlt, padding: spacing.md, borderRadius: radius.md }}>
                    <Text style={{ ...typography.caption, color: colors.textSecondary }}>Avg Rating</Text>
                    <Text style={{ ...typography.h3, color: colors.textPrimary }}>{perfSummary.avg_technician_rating.toFixed(2)} ★</Text>
                    <Text style={{ ...typography.caption, color: colors.textMuted }}>{perfSummary.total_reviews} reviews</Text>
                  </View>
                  <View style={{ flex: 1, backgroundColor: colors.backgroundAlt, padding: spacing.md, borderRadius: radius.md }}>
                    <Text style={{ ...typography.caption, color: colors.textSecondary }}>Completion</Text>
                    <Text style={{ ...typography.h3, color: colors.textPrimary }}>{perfSummary.completion_rate.toFixed(0)}%</Text>
                    <Text style={{ ...typography.caption, color: colors.textMuted }}>{perfSummary.requests_submitted}/{perfSummary.requests_sent} sent</Text>
                  </View>
                  <View style={{ flex: 1, backgroundColor: colors.backgroundAlt, padding: spacing.md, borderRadius: radius.md }}>
                    <Text style={{ ...typography.caption, color: colors.textSecondary }}>Low (1-2★)</Text>
                    <Text style={{ ...typography.h3, color: perfSummary.low_ratings_count > 0 ? colors.accentRed : colors.textPrimary }}>{perfSummary.low_ratings_count}</Text>
                    <Text style={{ ...typography.caption, color: colors.textMuted }}>Alerts</Text>
                  </View>
                </View>

                {(() => {
                  const topTech = selectTopTechnician(perfRows, perfSummary.min_reviews_threshold);
                  return (
                    <Text style={{ ...typography.caption, color: colors.textSecondary, marginBottom: spacing.md }}>
                      Top Technician (min {perfSummary.min_reviews_threshold} reviews): {topTech ? `${topTech.name} — ${topTech.avg_technician_rating.toFixed(2)} ★ (${topTech.performance_score.toFixed(1)}%)` : 'Pending threshold'}
                    </Text>
                  );
                })()}

                {perfRows.map((row) => (
                  <View key={row.technician_id} style={styles.leaderboardRow}>
                    <Text style={styles.techName} numberOfLines={1}>{row.name}</Text>
                    <View style={styles.techStats}>
                      <Text style={styles.techJobs}>
                        {row.feedback_count > 0
                          ? `${row.avg_technician_rating.toFixed(1)} ★ · ${row.performance_score.toFixed(0)}%`
                          : 'No ratings'}
                      </Text>
                      <Text style={styles.techRev}>
                        {row.feedback_count} review{row.feedback_count === 1 ? '' : 's'} · {row.completed_jobs} jobs
                      </Text>
                    </View>
                  </View>
                ))}
              </View>
            )}

            {/* TOP TECHNICIANS */}
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Top Technicians</Text>

              {techStats.length === 0 ? (
                <Text style={{ ...typography.body, color: colors.textMuted, padding: spacing.md }}>
                  No technicians registered.
                </Text>
              ) : (
                techStats.slice(0, 5).map((tech, index) => {
                  let badgeBg = colors.backgroundAlt;
                  if (index === 0) badgeBg = colors.primary;
                  else if (index === 1) badgeBg = colors.textSecondary;
                  else if (index === 2) badgeBg = colors.textMuted;

                  return (
                    <AppPressable key={tech.id} style={styles.leaderboardRow} onPress={() => navigation.navigate('Jobs', { filter: 'All' })}>
                      <View style={[styles.rankBadge, { backgroundColor: badgeBg }]}>
                        {index < 3
                          ? <Trophy size={14} color={colors.textInverse} />
                          : <Text style={styles.rankText}>{index + 1}</Text>
                        }
                      </View>

                      <Text style={styles.techName} numberOfLines={1}>{tech.name}</Text>

                      <View style={styles.techStats}>
                        <Text style={styles.techJobs}>{tech.completedJobs} jobs</Text>
                        <Text style={styles.techRev}>{formatCurrency(tech.revenue)}</Text>
                      </View>
                    </AppPressable>
                  );
                })
              )}
            </View>
          </>
        )}
      </ScrollView>

      {/* Month Picker Sheet */}
      <BottomSheet visible={monthPicker} onClose={() => setMonthPicker(false)}>
        <Text style={{ ...typography.h2, marginBottom: spacing.lg }}>Select Month</Text>
        {monthOptions.map(m => (
          <AppPressable
            key={m}
            style={[styles.monthOption, month === m && styles.monthOptionSelected]}
            onPress={() => { setMonth(m); setMonthPicker(false); }}
          >
            <Text style={[styles.monthOptionText, month === m && { color: colors.primary, fontWeight: '700' }]}>
              {formatMonthLabel(m)}
            </Text>
          </AppPressable>
        ))}
      </BottomSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  scrollContent: {
    padding: spacing.lg,
  },
  monthRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.lg,
  },
  monthLabel: {
    ...typography.label,
    color: colors.textSecondary,
  },
  monthPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.pill,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.lg,
    ...shadow.card,
  },
  monthPillText: {
    ...typography.bodyBold,
    color: colors.textPrimary,
  },
  revenueCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.statusCompletedBg,
    borderRadius: radius.md,
    padding: spacing.lg,
    marginBottom: spacing.lg,
  },
  revenueLabel: {
    ...typography.caption,
    color: colors.accentGreen,
    marginBottom: 2,
  },
  revenueValue: {
    ...typography.h2,
    color: colors.accentGreen,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: spacing.lg,
    marginBottom: spacing.xl,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadow.card,
  },
  cardTitle: {
    ...typography.h3,
    color: colors.textPrimary,
    marginBottom: spacing.lg,
  },
  chartContainer: {
    height: 200,
    marginBottom: spacing.lg,
    borderBottomWidth: 1,
    borderColor: colors.border,
    flexDirection: 'row',
  },
  chartArea: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'flex-end',
    paddingHorizontal: spacing.md,
  },
  barGroup: {
    alignItems: 'center',
  },
  barValueWrapper: {
    marginBottom: 4,
  },
  barValue: {
    ...typography.caption,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  bar: {
    width: 40,
    borderTopLeftRadius: 4,
    borderTopRightRadius: 4,
  },
  barLabel: {
    ...typography.caption,
    color: colors.textMuted,
    marginTop: spacing.sm,
    textAlign: 'center',
    maxWidth: 60,
  },
  legendRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: spacing.lg,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  legendDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    marginRight: spacing.xs,
  },
  legendText: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  leaderboardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderColor: colors.border,
  },
  rankBadge: {
    width: 24,
    height: 24,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: spacing.md,
  },
  rankText: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  techName: {
    ...typography.bodyBold,
    color: colors.textPrimary,
    flex: 1,
  },
  techStats: {
    alignItems: 'flex-end',
  },
  techJobs: {
    ...typography.caption,
    color: colors.textSecondary,
    fontWeight: '600',
  },
  techRev: {
    ...typography.caption,
    color: colors.textMuted,
    fontSize: 10,
  },
  monthOption: {
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.md,
    marginBottom: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
  },
  monthOptionSelected: {
    backgroundColor: colors.statusInProgressBg,
    borderColor: colors.primary,
  },
  monthOptionText: {
    ...typography.body,
    color: colors.textPrimary,
  },
});
