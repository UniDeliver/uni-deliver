import React, { useCallback, useMemo, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import type {
  ReconciliationState,
  RiderPaymentHistoryItemDto,
  RiderPaymentHistoryResponseDto,
} from '@unideliver/shared';
import { riderApi } from '@/api/rider.api';
import { RiderDataState, RiderScreenHeading } from '@/features/rider/RiderPresentation';
import { formatLkr } from '@/lib/currency';
import { Brand, Font, Radius } from '@/theme/brand';

type RangePreset = 'all' | 'today' | '7d' | '30d';

const RANGE_OPTIONS: readonly { key: RangePreset; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'today', label: 'Today' },
  { key: '7d', label: '7 days' },
  { key: '30d', label: '30 days' },
];

function formatColomboDate(date: Date): string {
  const colomboMs = date.getTime() + 330 * 60 * 1000;
  return new Date(colomboMs).toISOString().slice(0, 10);
}

function rangeDates(preset: RangePreset): { from?: string; to?: string } {
  if (preset === 'all') return {};
  const now = new Date();
  const to = formatColomboDate(now);
  if (preset === 'today') return { from: to, to };
  const daysBack = preset === '7d' ? 6 : 29;
  const fromDate = new Date(now.getTime() - daysBack * 24 * 60 * 60 * 1000);
  return { from: formatColomboDate(fromDate), to };
}

function stateBadgeStyle(state: ReconciliationState) {
  switch (state) {
    case 'ok':
      return { bg: Brand.successTint, text: Brand.success, label: 'OK' };
    case 'corrected':
      return { bg: Brand.greenTint, text: Brand.green, label: 'Corrected' };
    case 'mismatch':
      return { bg: Brand.dangerTint, text: Brand.danger, label: 'Mismatch' };
    case 'unpaid':
    default:
      return { bg: Brand.amberTint, text: Brand.amberDeep, label: 'Unpaid' };
  }
}

function formatShortTimestamp(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-LK', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function HistoryRowCard({ item }: { item: RiderPaymentHistoryItemDto }) {
  const badge = stateBadgeStyle(item.reconciliationState);
  return (
    <View style={styles.rowCard}>
      <View style={styles.rowHeader}>
        <View style={styles.rowTitleBlock}>
          <Text style={styles.orderNo}>{item.orderNo}</Text>
          <Text style={styles.restaurant}>
            {item.restaurantName || 'Campus Outlet'}
            {item.zoneName ? ` · ${item.zoneName}` : ''}
          </Text>
        </View>
        <View style={[styles.statePill, { backgroundColor: badge.bg }]}>
          <Text style={[styles.statePillText, { color: badge.text }]}>{badge.label}</Text>
        </View>
      </View>

      <Text style={styles.timestamp}>
        Collected {formatShortTimestamp(item.collectedAt)}
      </Text>

      <View style={styles.metricsRow}>
        <View style={styles.metricCell}>
          <Text style={styles.metricLabel}>Your earning</Text>
          <Text style={styles.metricEarning}>{formatLkr(item.riderEarning)}</Text>
        </View>
        <View style={styles.metricCell}>
          <Text style={styles.metricLabel}>Food cash</Text>
          <Text style={styles.metricSub}>{formatLkr(item.itemsSubtotal)}</Text>
        </View>
        <View style={[styles.metricCell, styles.metricEnd]}>
          <Text style={styles.metricLabel}>Gross COD</Text>
          <Text style={styles.metricCash}>{formatLkr(item.netCollected)}</Text>
        </View>
      </View>
    </View>
  );
}

export default function RiderEarningsScreen() {
  const [preset, setPreset] = useState<RangePreset>('all');
  const [data, setData] = useState<RiderPaymentHistoryResponseDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const queryRange = useMemo(() => rangeDates(preset), [preset]);

  const load = useCallback(
    async (refresh = false) => {
      if (refresh) setRefreshing(true);
      else setLoading(true);
      setError(null);
      try {
        const result = await riderApi.getPaymentHistory({
          ...queryRange,
          page: 1,
          limit: 50,
        });
        setData(result);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not load earnings history.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [queryRange],
  );

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const summary = data?.summary;

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => void load(true)} />
        }
      >
        <RiderScreenHeading
          eyebrow="EARNINGS & COD"
          title="Earnings history"
          subtitle="Delivery-fee earnings are tracked separately from gross COD cash held for settlement."
        />

        <View style={styles.filterRow}>
          {RANGE_OPTIONS.map(option => {
            const active = preset === option.key;
            return (
              <TouchableOpacity
                key={option.key}
                style={[styles.filterChip, active && styles.filterChipActive]}
                onPress={() => setPreset(option.key)}
              >
                <Text style={[styles.filterChipText, active && styles.filterChipTextActive]}>
                  {option.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {loading ? (
          <RiderDataState kind="loading" />
        ) : error ? (
          <RiderDataState
            kind="error"
            title="Could not load earnings"
            message={error}
            onRetry={() => void load()}
          />
        ) : (
          <>
            <View style={styles.summaryGrid}>
              <View style={[styles.summaryCard, styles.earningsCard]}>
                <View style={styles.summaryHeader}>
                  <Ionicons name="wallet-outline" size={18} color={Brand.green} />
                  <Text style={styles.earningsLabel}>YOUR DELIVERY EARNINGS</Text>
                </View>
                <Text style={styles.earningsAmount}>
                  {formatLkr(summary?.riderEarningsTotal ?? 0)}
                </Text>
                <Text style={styles.summaryCaption}>
                  Delivery fee share only · {summary?.deliveriesCount ?? 0}{' '}
                  {summary?.deliveriesCount === 1 ? 'delivery' : 'deliveries'}
                </Text>
              </View>

              <View style={styles.summaryCard}>
                <View style={styles.summaryHeader}>
                  <Ionicons name="cash-outline" size={18} color={Brand.amberDeep} />
                  <Text style={styles.cashLabel}>GROSS COD CASH COLLECTED</Text>
                </View>
                <Text style={styles.cashAmount}>
                  {formatLkr(summary?.grossCashCollected ?? 0)}
                </Text>
                <Text style={styles.summaryCaption}>
                  Food cash {formatLkr(summary?.foodCashSubtotal ?? 0)} (not rider income) + fees{' '}
                  {formatLkr(summary?.deliveryFeeTotal ?? 0)}
                </Text>
              </View>
            </View>

            {!data || data.items.length === 0 ? (
              <RiderDataState
                kind="empty"
                title="No COD records yet"
                message="Completed COD collections in this date range will appear here."
              />
            ) : (
              data.items.map(item => <HistoryRowCard key={item.orderId} item={item} />)
            )}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: Brand.cream },
  content: {
    padding: 16,
    paddingBottom: 28,
  },
  filterRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 16,
  },
  filterChip: {
    backgroundColor: Brand.surface,
    borderColor: Brand.border,
    borderRadius: Radius.pill,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  filterChipActive: {
    backgroundColor: Brand.green,
    borderColor: Brand.green,
  },
  filterChipText: {
    color: Brand.inkSoft,
    fontFamily: Font.semibold,
    fontSize: 12,
  },
  filterChipTextActive: {
    color: Brand.surface,
  },
  summaryGrid: {
    gap: 10,
    marginBottom: 16,
  },
  summaryCard: {
    backgroundColor: Brand.surface,
    borderColor: Brand.border,
    borderRadius: Radius.card,
    borderWidth: 1,
    padding: 16,
  },
  earningsCard: {
    backgroundColor: Brand.greenTint,
    borderColor: Brand.green,
  },
  summaryHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 6,
  },
  earningsLabel: {
    color: Brand.green,
    fontFamily: Font.bold,
    fontSize: 11,
    letterSpacing: 0.6,
  },
  cashLabel: {
    color: Brand.amberDeep,
    fontFamily: Font.bold,
    fontSize: 11,
    letterSpacing: 0.6,
  },
  earningsAmount: {
    color: Brand.greenDark,
    fontFamily: Font.extrabold,
    fontSize: 26,
    marginTop: 6,
  },
  cashAmount: {
    color: Brand.ink,
    fontFamily: Font.bold,
    fontSize: 22,
    marginTop: 6,
  },
  summaryCaption: {
    color: Brand.inkSoft,
    fontFamily: Font.regular,
    fontSize: 12,
    lineHeight: 17,
    marginTop: 4,
  },
  rowCard: {
    backgroundColor: Brand.surface,
    borderColor: Brand.border,
    borderRadius: Radius.card,
    borderWidth: 1,
    marginBottom: 10,
    padding: 14,
  },
  rowHeader: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8,
  },
  rowTitleBlock: {
    flex: 1,
  },
  orderNo: {
    color: Brand.ink,
    fontFamily: Font.bold,
    fontSize: 14,
  },
  restaurant: {
    color: Brand.inkSoft,
    fontFamily: Font.regular,
    fontSize: 12,
    marginTop: 2,
  },
  statePill: {
    borderRadius: Radius.pill,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  statePillText: {
    fontFamily: Font.bold,
    fontSize: 10,
    textTransform: 'uppercase',
  },
  timestamp: {
    color: Brand.inkMuted,
    fontFamily: Font.regular,
    fontSize: 11,
    marginTop: 6,
  },
  metricsRow: {
    borderTopColor: Brand.border,
    borderTopWidth: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 10,
    paddingTop: 10,
  },
  metricCell: {
    flex: 1,
  },
  metricEnd: {
    alignItems: 'flex-end',
  },
  metricLabel: {
    color: Brand.inkMuted,
    fontFamily: Font.medium,
    fontSize: 11,
  },
  metricEarning: {
    color: Brand.green,
    fontFamily: Font.bold,
    fontSize: 14,
    marginTop: 2,
  },
  metricSub: {
    color: Brand.inkSoft,
    fontFamily: Font.semibold,
    fontSize: 13,
    marginTop: 2,
  },
  metricCash: {
    color: Brand.ink,
    fontFamily: Font.bold,
    fontSize: 14,
    marginTop: 2,
  },
});
