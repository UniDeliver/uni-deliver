import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { OrderStatus, CustomerOrderListItemDto } from '@unideliver/shared';
import { ApiError } from '@/api/client';
import { ordersApi } from '@/api/orders.api';
import { useOrderRefresh } from '@/features/orders/use-order-refresh';
import { formatLkr } from '@/lib/currency';
import { Brand, Font, Radius } from '@/theme/brand';

const PAGE_SIZE = 10;

function statusLabel(status: OrderStatus): string {
  return status.replaceAll('_', ' ');
}

export default function OrdersScreen() {
  const router = useRouter();
  const [orders, setOrders] = useState<CustomerOrderListItemDto[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [nextPage, setNextPage] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [cancellingId, setCancellingId] = useState<string | null>(null);

  const loadPage = useCallback(async (page = 1, replace = true) => {
    if (replace) setRefreshing(true);
    else setLoadingMore(true);
    try {
      const result = await ordersApi.listMine({ page, limit: PAGE_SIZE });
      setOrders(current => replace ? result.items : [...current, ...result.items]);
      setNextPage(result.meta.page + 1);
      setHasMore(result.meta.page * result.meta.limit < result.meta.total);
      setError(null);
    } catch (requestError) {
      setError(
        requestError instanceof ApiError
          ? requestError.message
          : "Couldn't load your orders. Check your connection and retry.",
      );
    } finally {
      setRefreshing(false);
      setLoadingMore(false);
    }
  }, []);

  const refresh = useCallback(() => {
    void loadPage(1, true);
  }, [loadPage]);

  useFocusEffect(
    useCallback(() => {
      refresh();
    }, [refresh]),
  );
  useOrderRefresh(refresh);

  const cancelOrder = async (id: string) => {
    setCancellingId(id);
    try {
      const cancelled = await ordersApi.cancel(id, { reason: 'Cancelled by customer' });
      setOrders(current => current.map(order => (
        order.id === id
          ? { ...order, status: cancelled.status, payment: cancelled.payment }
          : order
      )));
      setError(null);
      void loadPage(1, true);
    } catch (requestError) {
      const cancellationError =
        requestError instanceof ApiError
          ? requestError.message
          : "Couldn't cancel the order. Refresh its status and try again.";
      setError(cancellationError);
      Alert.alert('Could not cancel order', cancellationError);
      void loadPage(1, true);
    } finally {
      setCancellingId(null);
    }
  };

  const confirmCancel = (order: CustomerOrderListItemDto) => {
    Alert.alert(
      'Cancel this order?',
      'You can cancel only while the order is pending.',
      [
        { text: 'Keep order', style: 'cancel' },
        {
          text: 'Cancel order',
          style: 'destructive',
          onPress: () => { void cancelOrder(order.id); },
        },
      ],
    );
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <FlatList
        data={orders}
        keyExtractor={order => order.id}
        contentContainerStyle={styles.listContent}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={refresh}
            tintColor={Brand.green}
            colors={[Brand.green]}
          />
        }
        ListHeaderComponent={
          <View style={styles.heading}>
            <Text style={styles.eyebrow}>YOUR ACCOUNT</Text>
            <Text style={styles.title}>My orders</Text>
            <Text style={styles.subtitle}>Order updates and receipts, all in one place.</Text>
            {error ? <Text style={styles.error}>{error}</Text> : null}
          </View>
        }
        ListEmptyComponent={
          refreshing
            ? <ActivityIndicator color={Brand.green} style={styles.emptyState} />
            : (
              <View style={styles.emptyCard}>
                <Text style={styles.emptyTitle}>No orders yet</Text>
                <Text style={styles.emptyText}>Your placed orders will appear here.</Text>
              </View>
            )
        }
        ListFooterComponent={
          hasMore ? (
            <TouchableOpacity
              style={styles.loadMoreButton}
              onPress={() => { void loadPage(nextPage, false); }}
              disabled={loadingMore}
              accessibilityRole="button"
            >
              {loadingMore
                ? <ActivityIndicator color={Brand.green} />
                : <Text style={styles.loadMoreText}>Load more orders</Text>}
            </TouchableOpacity>
          ) : <View style={styles.footerSpace} />
        }
        renderItem={({ item }) => (
          <View style={styles.orderCard}>
            <TouchableOpacity
              style={styles.orderMain}
              onPress={() => router.push({
                pathname: '/(customer)/(tabs)/order/[orderId]',
                params: { orderId: item.id },
              })}
              accessibilityRole="button"
              accessibilityLabel={`View order ${item.orderNo}`}
            >
              <View style={styles.orderHeading}>
                <Text style={styles.orderNo}>{item.orderNo}</Text>
                <View style={styles.statusPill}>
                  <Text style={styles.statusText}>{statusLabel(item.status)}</Text>
                </View>
              </View>
              <Text style={styles.restaurant}>{item.restaurantName}</Text>
              <Text style={styles.itemSummary} numberOfLines={1}>
                {item.items.map(line => `${line.quantity} × ${line.name}`).join(' · ')}
              </Text>
              <View style={styles.receiptRow}>
                <Text style={styles.paymentText}>
                  COD · {item.payment.status === 'collected' ? 'Collected' : 'Due on delivery'}
                </Text>
                <Text style={styles.total}>{formatLkr(item.pricing.total)}</Text>
              </View>
            </TouchableOpacity>
            {item.status === OrderStatus.PENDING ? (
              <TouchableOpacity
                style={styles.cancelButton}
                onPress={() => confirmCancel(item)}
                disabled={cancellingId === item.id}
                accessibilityRole="button"
              >
                {cancellingId === item.id
                  ? <ActivityIndicator color={Brand.danger} size="small" />
                  : <Text style={styles.cancelText}>Cancel order</Text>}
              </TouchableOpacity>
            ) : null}
          </View>
        )}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: Brand.cream,
  },
  listContent: {
    padding: 16,
    paddingBottom: 24,
  },
  heading: {
    marginBottom: 18,
  },
  eyebrow: {
    color: Brand.inkMuted,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.8,
  },
  title: {
    color: Brand.ink,
    fontFamily: Font.bold,
    fontSize: 24,
    marginTop: 4,
  },
  subtitle: {
    color: Brand.inkSoft,
    fontSize: 13,
    marginTop: 4,
  },
  error: {
    color: Brand.danger,
    fontSize: 13,
    marginTop: 12,
  },
  emptyState: {
    paddingVertical: 36,
  },
  emptyCard: {
    backgroundColor: Brand.surface,
    borderColor: Brand.border,
    borderRadius: Radius.card,
    borderWidth: 1,
    padding: 20,
  },
  emptyTitle: {
    color: Brand.ink,
    fontFamily: Font.bold,
    fontSize: 16,
  },
  emptyText: {
    color: Brand.inkSoft,
    fontSize: 13,
    marginTop: 6,
  },
  orderCard: {
    backgroundColor: Brand.surface,
    borderColor: Brand.border,
    borderRadius: Radius.card,
    borderWidth: 1,
    marginBottom: 12,
    overflow: 'hidden',
  },
  orderMain: {
    padding: 16,
  },
  orderHeading: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  orderNo: {
    color: Brand.ink,
    fontFamily: Font.bold,
    fontSize: 14,
  },
  statusPill: {
    backgroundColor: Brand.greenTint,
    borderRadius: Radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  statusText: {
    color: Brand.green,
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'capitalize',
  },
  restaurant: {
    color: Brand.ink,
    fontSize: 14,
    fontWeight: '700',
    marginTop: 12,
  },
  itemSummary: {
    color: Brand.inkSoft,
    fontSize: 12,
    marginTop: 4,
  },
  receiptRow: {
    alignItems: 'center',
    borderTopColor: Brand.border,
    borderTopWidth: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 14,
    paddingTop: 12,
  },
  paymentText: {
    color: Brand.inkSoft,
    fontSize: 12,
  },
  total: {
    color: Brand.ink,
    fontFamily: Font.bold,
    fontSize: 16,
  },
  cancelButton: {
    alignItems: 'center',
    borderTopColor: Brand.border,
    borderTopWidth: 1,
    justifyContent: 'center',
    minHeight: 44,
  },
  cancelText: {
    color: Brand.danger,
    fontSize: 13,
    fontWeight: '700',
  },
  loadMoreButton: {
    alignItems: 'center',
    backgroundColor: Brand.greenTint,
    borderRadius: Radius.pill,
    justifyContent: 'center',
    marginTop: 4,
    minHeight: 44,
  },
  loadMoreText: {
    color: Brand.green,
    fontSize: 13,
    fontWeight: '700',
  },
  footerSpace: {
    height: 12,
  },
});
