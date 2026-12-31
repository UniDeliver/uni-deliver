import React, { useCallback, useMemo, useRef, useState } from 'react';
import { Alert, RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { OrderStatus, type RiderActiveOrderDto } from '@unideliver/shared';
import { riderApi } from '@/api/rider.api';
import { RiderDataState, RiderScreenHeading } from '@/features/rider/RiderPresentation';
import { useRiderRealtimeRefresh } from '@/features/rider/RiderRealtimeProvider';
import { createRiderRefreshCoordinator } from '@/features/rider/rider-realtime.events';
import { formatLkr } from '@/lib/currency';
import { Brand, Font, Radius } from '@/theme/brand';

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

  const nextStatus = (status: OrderStatus): OrderStatus | null => {
    if (status === OrderStatus.ACCEPTED) return OrderStatus.PREPARING;
    if (status === OrderStatus.PREPARING) return OrderStatus.PICKED_UP;
    if (status === OrderStatus.PICKED_UP) return OrderStatus.OUT_FOR_DELIVERY;
    return null;
  };

  const advance = async (order: RiderActiveOrderDto) => {
    const status = nextStatus(order.status);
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
          subtitle="Keep track of orders assigned to you."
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
            const status = nextStatus(order.status);
            const itemCount = order.items.reduce((sum, item) => sum + item.quantity, 0);
            return (
              <View key={order.id} style={styles.orderCard}>
                <View style={styles.orderHeader}>
                  <View>
                    <Text style={styles.orderNumber}>{order.orderNo}</Text>
                    <Text style={styles.restaurant}>{order.restaurantName}</Text>
                  </View>
                  <View style={styles.statusPill}>
                    <Text style={styles.statusText}>{order.status.replaceAll('_', ' ')}</Text>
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
                <View style={styles.moneyRow}>
                  <Text style={styles.moneyLabel}>COD</Text>
                  <Text style={styles.moneyValue}>{formatLkr(order.payment.expected)}</Text>
                </View>
                {status ? (
                  <TouchableOpacity
                    style={styles.advanceButton}
                    disabled={busyId === order.id}
                    onPress={() => void advance(order)}
                  >
                    <Text style={styles.advanceText}>
                      Mark {status.replaceAll('_', ' ')}
                    </Text>
                  </TouchableOpacity>
                ) : (
                  <Text style={styles.codNote}>COD collection is required before delivery completion.</Text>
                )}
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
  moneyRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 12,
  },
  moneyLabel: {
    color: Brand.inkMuted,
    fontFamily: Font.semibold,
    fontSize: 12,
  },
  moneyValue: {
    color: Brand.ink,
    fontFamily: Font.bold,
    fontSize: 16,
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
  codNote: {
    color: Brand.inkMuted,
    fontFamily: Font.regular,
    fontSize: 12,
    marginTop: 12,
  },
});
