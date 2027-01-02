import React, { useCallback, useMemo, useRef, useState } from 'react';
import { Alert, RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import React, { useCallback, useRef, useState } from 'react';
import {
  Alert,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { OrderStatus, PaymentStatus, type RiderActiveOrderDto } from '@unideliver/shared';
import { riderApi } from '@/api/rider.api';
import { RiderDataState, RiderScreenHeading } from '@/features/rider/RiderPresentation';
import { useRiderRealtimeRefresh } from '@/features/rider/RiderRealtimeProvider';
import { createRiderRefreshCoordinator } from '@/features/rider/rider-realtime.events';
import { formatLkr } from '@/lib/currency';
import { Brand, Font, Radius } from '@/theme/brand';

function buildCollectionId(orderId: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `cod-${orderId.slice(-8)}-${Date.now().toString(36)}-${rand}`;
}

export default function RiderActiveScreen() {
  const [orders, setOrders] = useState<RiderActiveOrderDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const isFocused = useRef(false);

  const refreshCoordinator = useMemo(() => createRiderRefreshCoordinator({
    load: riderApi.listActive,
    onData: page => {
      setOrders(page.items);
      setError(null);
    },
    onError: err => {
      setError(err instanceof Error ? err.message : 'Could not load active deliveries.');
    },
  }), []);
  const [codNotes, setCodNotes] = useState<Record<string, string>>({});
  const collectionIdsRef = useRef<Record<string, string>>({});

  const load = useCallback(async (refresh = false) => {
    if (refresh) setRefreshing(true);
    else setLoading(true);
    setError(null);
    await refreshCoordinator.request();
    if (isFocused.current) {
      setLoading(false);
      setRefreshing(false);
    }
  }, [refreshCoordinator]);

  useFocusEffect(
    useCallback(() => {
      isFocused.current = true;
      void load();
      return () => {
        isFocused.current = false;
        refreshCoordinator.cancel();
      };
    }, [load, refreshCoordinator]),
  );

  useRiderRealtimeRefresh(() => {
    if (isFocused.current) void load(true);
  });

  const nextStatus = (order: RiderActiveOrderDto): OrderStatus | null => {
    if (order.status === OrderStatus.ACCEPTED) return OrderStatus.PREPARING;
    if (order.status === OrderStatus.PREPARING) return OrderStatus.PICKED_UP;
    if (order.status === OrderStatus.PICKED_UP) return OrderStatus.OUT_FOR_DELIVERY;
    if (
      order.status === OrderStatus.OUT_FOR_DELIVERY
      && order.payment.status === PaymentStatus.COLLECTED
    ) {
      return OrderStatus.DELIVERED;
    }
    return null;
  };

  const advance = async (order: RiderActiveOrderDto) => {
    const status = nextStatus(order);
    if (!status) return;
    setBusyId(order.id);
    try {
      await riderApi.updateStatus(order.id, {
        status,
        expectedStatus: order.status,
      });
      await load(true);
    } catch (err) {
      Alert.alert('Could not update delivery', err instanceof Error ? err.message : 'Please try again.');
      await load(true);
    } finally {
      setBusyId(null);
    }
  };

  const collectCod = async (order: RiderActiveOrderDto) => {
    if (!collectionIdsRef.current[order.id]) {
      collectionIdsRef.current[order.id] = buildCollectionId(order.id);
    }
    const collectionId = collectionIdsRef.current[order.id];
    const trimmedNote = codNotes[order.id]?.trim();

    setBusyId(order.id);
    try {
      const record = await riderApi.collectPayment(order.id, {
        amountCollected: order.payment.expected,
        collectionId,
        ...(trimmedNote ? { note: trimmedNote } : {}),
      });
      delete collectionIdsRef.current[order.id];
      setCodNotes(prev => {
        const next = { ...prev };
        delete next[order.id];
        return next;
      });
      Alert.alert(
        'COD payment recorded',
        `Collected ${formatLkr(record.amountCollected)} for ${record.orderNo}. You can now mark the order delivered.`,
      );
      await load(true);
    } catch (err) {
      Alert.alert(
        'Could not record COD payment',
        err instanceof Error ? err.message : 'Please try again.',
      );
      await load(true);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => void load(true)} />
        }
      >
        <RiderScreenHeading
          eyebrow="YOUR ROUTE"
          title="Active deliveries"
          subtitle="Keep track of orders assigned to you and record COD cash before completing delivery."
        />
        {loading ? (
          <RiderDataState kind="loading" />
        ) : error ? (
          <RiderDataState
            kind="error"
            title="Could not refresh deliveries"
            message={error}
            onRetry={() => void load()}
          />
        ) : orders.length === 0 ? (
          <RiderDataState
            kind="empty"
            title="No active deliveries"
            message="Accepted and assigned orders will appear here."
          />
        ) : (
          orders.map(order => {
            const status = nextStatus(order);
            const itemCount = order.items.reduce((sum, item) => sum + item.quantity, 0);
            const isCodCollected = order.payment.status === PaymentStatus.COLLECTED;
            const awaitingCod =
              order.status === OrderStatus.OUT_FOR_DELIVERY && !isCodCollected;

            return (
              <View key={order.id} style={styles.orderCard}>
                <View style={styles.orderHeader}>
                  <View style={styles.orderHeaderText}>
                    <Text style={styles.orderNumber}>{order.orderNo}</Text>
                    <Text style={styles.restaurant}>{order.restaurantName}</Text>
                  </View>
                  <View style={styles.badgesCol}>
                    <View style={styles.statusPill}>
                      <Text style={styles.statusText}>{order.status.replaceAll('_', ' ')}</Text>
                    </View>
                    <View style={[styles.paymentPill, isCodCollected ? styles.paymentCollectedPill : styles.paymentUnpaidPill]}>
                      <Text style={[styles.paymentPillText, isCodCollected ? styles.paymentCollectedText : styles.paymentUnpaidText]}>
                        {isCodCollected ? 'COD collected' : 'COD unpaid'}
                      </Text>
                    </View>
                  </View>
                </View>

                <View style={styles.detailRow}>
                  <Ionicons name="location-outline" size={16} color={Brand.inkMuted} />
                  <Text style={styles.detailText}>{order.deliveryAddress.addressLine1}</Text>
                </View>
                <View style={styles.detailRow}>
                  <Ionicons name="fast-food-outline" size={16} color={Brand.inkMuted} />
                  <Text style={styles.detailText}>{itemCount} {itemCount === 1 ? 'item' : 'items'}</Text>
                </View>

                <View style={styles.pricingBox}>
                  <View style={styles.pricingRow}>
                    <Text style={styles.pricingLabel}>Food cash (to remit)</Text>
                    <Text style={styles.pricingSubValue}>{formatLkr(order.pricing.itemsSubtotal)}</Text>
                  </View>
                  <View style={styles.pricingRow}>
                    <Text style={styles.pricingLabel}>Delivery fee</Text>
                    <Text style={styles.pricingSubValue}>{formatLkr(order.pricing.deliveryFee)}</Text>
                  </View>
                  <View style={[styles.pricingRow, styles.totalRow]}>
                    <Text style={styles.moneyLabel}>Exact COD total</Text>
                    <Text style={styles.moneyValue}>{formatLkr(order.payment.expected)}</Text>
                  </View>
                </View>

                {awaitingCod ? (
                  <View style={styles.codPanel}>
                    <Text style={styles.codPanelTitle}>Step 1 · Confirm COD cash received</Text>
                    <Text style={styles.codPanelHint}>
                      Collect the exact frozen total ({formatLkr(order.payment.expected)}) before marking delivered.
                    </Text>
                    <TextInput
                      style={styles.noteInput}
                      placeholder="Optional note (e.g. exact cash at hostel gate)"
                      placeholderTextColor={Brand.inkMuted}
                      maxLength={240}
                      value={codNotes[order.id] ?? ''}
                      onChangeText={text =>
                        setCodNotes(prev => ({ ...prev, [order.id]: text }))
                      }
                      editable={busyId !== order.id}
                    />
                    <TouchableOpacity
                      style={[styles.codButton, busyId === order.id && styles.buttonDisabled]}
                      disabled={busyId === order.id}
                      onPress={() => void collectCod(order)}
                    >
                      <Ionicons name="cash-outline" size={18} color={Brand.ink} />
                      <Text style={styles.codButtonText}>
                        {busyId === order.id
                          ? 'Recording COD...'
                          : `Confirm ${formatLkr(order.payment.expected)} collected`}
                      </Text>
                    </TouchableOpacity>
                  </View>
                ) : null}

                {status ? (
                  <TouchableOpacity
                    style={[styles.advanceButton, busyId === order.id && styles.buttonDisabled]}
                    disabled={busyId === order.id}
                    onPress={() => void advance(order)}
                  >
                    <Text style={styles.advanceText}>
                      {status === OrderStatus.DELIVERED
                        ? 'Mark delivered'
                        : `Mark ${status.replaceAll('_', ' ')}`}
                    </Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            );
          })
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
  orderCard: {
    backgroundColor: Brand.surface,
    borderColor: Brand.border,
    borderRadius: Radius.card,
    borderWidth: 1,
    marginBottom: 12,
    padding: 16,
  },
  orderHeader: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8,
  },
  orderHeaderText: {
    flex: 1,
  },
  orderNumber: {
    color: Brand.ink,
    fontFamily: Font.bold,
    fontSize: 14,
  },
  restaurant: {
    color: Brand.inkSoft,
    fontFamily: Font.regular,
    fontSize: 13,
    marginTop: 3,
  },
  badgesCol: {
    alignItems: 'flex-end',
    gap: 6,
  },
  statusPill: {
    backgroundColor: Brand.greenTint,
    borderRadius: Radius.pill,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  statusText: {
    color: Brand.green,
    fontFamily: Font.bold,
    fontSize: 10,
    textTransform: 'uppercase',
  },
  paymentPill: {
    borderRadius: Radius.pill,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  paymentCollectedPill: {
    backgroundColor: Brand.successTint,
  },
  paymentUnpaidPill: {
    backgroundColor: Brand.amberTint,
  },
  paymentPillText: {
    fontFamily: Font.bold,
    fontSize: 10,
    textTransform: 'uppercase',
  },
  paymentCollectedText: {
    color: Brand.success,
  },
  paymentUnpaidText: {
    color: Brand.amberDeep,
  },
  detailRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
    marginTop: 10,
  },
  detailText: {
    color: Brand.inkSoft,
    flex: 1,
    fontFamily: Font.regular,
    fontSize: 12,
  },
  pricingBox: {
    backgroundColor: Brand.cream,
    borderRadius: 14,
    gap: 6,
    marginTop: 12,
    padding: 12,
  },
  pricingRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  pricingLabel: {
    color: Brand.inkSoft,
    fontFamily: Font.regular,
    fontSize: 12,
  },
  pricingSubValue: {
    color: Brand.ink,
    fontFamily: Font.semibold,
    fontSize: 12,
  },
  totalRow: {
    borderTopColor: Brand.border,
    borderTopWidth: 1,
    marginTop: 4,
    paddingTop: 8,
  },
  moneyLabel: {
    color: Brand.ink,
    fontFamily: Font.bold,
    fontSize: 12,
  },
  moneyValue: {
    color: Brand.green,
    fontFamily: Font.bold,
    fontSize: 16,
  },
  codPanel: {
    backgroundColor: Brand.amberTint,
    borderColor: Brand.amber,
    borderRadius: 14,
    borderWidth: 1,
    marginTop: 14,
    padding: 12,
  },
  codPanelTitle: {
    color: Brand.ink,
    fontFamily: Font.bold,
    fontSize: 13,
  },
  codPanelHint: {
    color: Brand.inkSoft,
    fontFamily: Font.regular,
    fontSize: 12,
    lineHeight: 17,
    marginTop: 4,
  },
  noteInput: {
    backgroundColor: Brand.surface,
    borderColor: Brand.border,
    borderRadius: 12,
    borderWidth: 1,
    color: Brand.ink,
    fontFamily: Font.regular,
    fontSize: 12,
    marginTop: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  codButton: {
    alignItems: 'center',
    backgroundColor: Brand.amber,
    borderRadius: Radius.pill,
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'center',
    marginTop: 10,
    paddingVertical: 12,
  },
  codButtonText: {
    color: Brand.ink,
    fontFamily: Font.bold,
    fontSize: 13,
  },
  advanceButton: {
    alignItems: 'center',
    backgroundColor: Brand.green,
    borderRadius: Radius.pill,
    marginTop: 14,
    paddingVertical: 12,
  },
  advanceText: {
    color: Brand.surface,
    fontFamily: Font.bold,
    textTransform: 'capitalize',
  },
  buttonDisabled: {
    opacity: 0.6,
  },
});
