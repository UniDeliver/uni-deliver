import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { OrderStatus, PaymentStatus } from '@unideliver/shared';
import type { CustomerOrderDto } from '@unideliver/shared';
import { ApiError } from '@/api/client';
import { ordersApi } from '@/api/orders.api';
import { useOrderRefresh } from '@/features/orders/use-order-refresh';
import { formatLkr } from '@/lib/currency';
import { Brand, Font, Radius } from '@/theme/brand';

const ORDER_STEPS: { status: OrderStatus; title: string; detail: string }[] = [
  { status: OrderStatus.PENDING, title: 'Order placed', detail: 'We received your order.' },
  { status: OrderStatus.ACCEPTED, title: 'Accepted', detail: 'The restaurant accepted your order.' },
  { status: OrderStatus.PREPARING, title: 'Preparing', detail: 'Your food is being prepared.' },
  { status: OrderStatus.PICKED_UP, title: 'Picked up', detail: 'The rider has collected your order.' },
  { status: OrderStatus.OUT_FOR_DELIVERY, title: 'On the way', detail: 'Your order is on its way to campus.' },
  { status: OrderStatus.DELIVERED, title: 'Delivered', detail: 'Your order has been delivered.' },
];

export default function OrderDetailScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ orderId: string }>();
  const orderId = Array.isArray(params.orderId) ? params.orderId[0] : params.orderId;
  const [order, setOrder] = useState<CustomerOrderDto | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [confirmingCancellation, setConfirmingCancellation] = useState(false);
  const [cancellationMessage, setCancellationMessage] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!orderId) return;
    setRefreshing(true);
    try {
      setOrder(await ordersApi.getById(orderId));
      setError(null);
    } catch (requestError) {
      setError(
        requestError instanceof ApiError
          ? requestError.message
          : "Couldn't refresh order status. Pull down to retry.",
      );
    } finally {
      setRefreshing(false);
    }
  }, [orderId]);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );
  useOrderRefresh(() => { void refresh(); });

  const cancelOrder = async () => {
    if (!order) return;
    setCancelling(true);
    try {
      setOrder(await ordersApi.cancel(order.id, { reason: 'Cancelled by customer' }));
      setError(null);
      setConfirmingCancellation(false);
      setCancellationMessage('Order cancelled successfully.');
    } catch (requestError) {
      setConfirmingCancellation(false);
      const cancellationError =
        requestError instanceof ApiError
          ? requestError.message
          : "Couldn't cancel the order.";
      try {
        const latestOrder = await ordersApi.getById(order.id);
        setOrder(latestOrder);
        setCancellationMessage(
          `${cancellationError} Latest status: ${latestOrder.status.replaceAll('_', ' ')}.`,
        );
      } catch {
        setCancellationMessage(`${cancellationError} Couldn't refresh the latest status. Pull down to retry.`);
      }
    } finally {
      setCancelling(false);
    }
  };

  const confirmCancel = () => {
    setCancellationMessage(null);
    setConfirmingCancellation(true);
  };

  if (!order && refreshing) {
    return (
      <SafeAreaView style={styles.centered} edges={['top']}>
        <ActivityIndicator size="large" color={Brand.green} />
      </SafeAreaView>
    );
  }

  if (!order) {
    return (
      <SafeAreaView style={styles.centered} edges={['top']}>
        <Text style={styles.error}>{error ?? 'Order not found.'}</Text>
        <TouchableOpacity style={styles.retryButton} onPress={() => { void refresh(); }}>
          <Text style={styles.retryText}>Try again</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={() => router.replace('/(customer)/(tabs)/orders')}>
          <Text style={styles.backLink}>Back to orders</Text>
        </TouchableOpacity>
      </SafeAreaView>
    );
  }

  const eventFor = (status: OrderStatus) => order.statusHistory.find(entry => entry.status === status);

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => { void refresh(); }}
            tintColor={Brand.green}
            colors={[Brand.green]}
          />
        }
      >
        <View style={styles.header}>
          <TouchableOpacity
            style={styles.backButton}
            onPress={() => router.canGoBack() ? router.back() : router.replace('/(customer)/(tabs)/orders')}
            accessibilityRole="button"
            accessibilityLabel="Back to orders"
          >
            <Text style={styles.backArrow}>←</Text>
          </TouchableOpacity>
          <View style={styles.headerCopy}>
            <Text style={styles.eyebrow}>ORDER TRACKING</Text>
            <Text style={styles.title}>{order.orderNo}</Text>
          </View>
        </View>
        {error ? <Text style={styles.error}>{error}</Text> : null}

        <View style={styles.statusCard}>
          <Text style={styles.statusEyebrow}>CURRENT STATUS</Text>
          <Text style={styles.statusTitle}>
            {order.status === OrderStatus.CANCELLED
              ? 'Order cancelled'
              : ORDER_STEPS.find(step => step.status === order.status)?.title ?? order.status}
          </Text>
          <Text style={styles.statusDetail}>{order.restaurantName}</Text>
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Order progress</Text>
          {ORDER_STEPS.map((step, index) => {
            const event = eventFor(step.status);
            return (
              <View key={step.status} style={styles.timelineRow}>
                <View style={styles.timelineRail}>
                  <View style={[styles.timelineDot, event ? styles.timelineDotDone : null]} />
                  {index < ORDER_STEPS.length - 1 || order.status === OrderStatus.CANCELLED ? (
                    <View style={[styles.timelineLine, event ? styles.timelineLineDone : null]} />
                  ) : null}
                </View>
                <View style={styles.timelineCopy}>
                  <Text style={[styles.timelineTitle, event ? styles.timelineTitleDone : null]}>
                    {step.title}
                  </Text>
                  <Text style={styles.timelineDetail}>{step.detail}</Text>
                  {event ? (
                    <Text style={styles.timelineTime}>{new Date(event.at).toLocaleString()}</Text>
                  ) : null}
                </View>
              </View>
            );
          })}
          {order.status === OrderStatus.CANCELLED ? (
            <View style={styles.timelineRow}>
              <View style={styles.timelineRail}>
                <View style={[styles.timelineDot, styles.timelineDotCancelled]} />
              </View>
              <View style={styles.timelineCopy}>
                <Text style={[styles.timelineTitle, styles.cancelledText]}>Cancelled</Text>
                {eventFor(OrderStatus.CANCELLED) ? (
                  <Text style={styles.timelineTime}>
                    {new Date(eventFor(OrderStatus.CANCELLED)!.at).toLocaleString()}
                  </Text>
                ) : null}
              </View>
            </View>
          ) : null}
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Cash on delivery</Text>
          <Text style={styles.paymentStatus}>
            {order.payment.status === PaymentStatus.COLLECTED
              ? `Cash collected · ${formatLkr(order.payment.amountCollected ?? order.payment.expected)}`
              : `Cash due on delivery · ${formatLkr(order.payment.expected)}`}
          </Text>
          <Text style={styles.paymentNote}>
            Payment collection is recorded separately from delivery status.
          </Text>
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Bill details</Text>
          {order.items.map(item => (
            <View key={item.menuItemId} style={styles.billRow}>
              <Text style={styles.billItem} numberOfLines={1}>
                {item.quantity} × {item.name}
              </Text>
              <Text style={styles.billAmount}>{formatLkr(item.subtotal)}</Text>
            </View>
          ))}
          <View style={styles.billDivider} />
          <View style={styles.billRow}>
            <Text style={styles.billLabel}>Items subtotal</Text>
            <Text style={styles.billAmount}>{formatLkr(order.pricing.itemsSubtotal)}</Text>
          </View>
          <View style={styles.billRow}>
            <Text style={styles.billLabel}>Delivery fee</Text>
            <Text style={styles.billAmount}>{formatLkr(order.pricing.deliveryFee)}</Text>
          </View>
          <View style={[styles.billRow, styles.totalRow]}>
            <Text style={styles.totalLabel}>Total</Text>
            <Text style={styles.totalAmount}>{formatLkr(order.pricing.total)}</Text>
          </View>
          <Text style={styles.addressText}>
            {order.deliveryAddress.label} · {order.deliveryAddress.addressLine1}
          </Text>
        </View>

        {cancellationMessage ? (
          <Text
            style={[
              styles.cancellationMessage,
              order.status === OrderStatus.CANCELLED
                ? styles.cancellationSuccess
                : styles.cancellationError,
            ]}
            accessibilityLiveRegion="polite"
          >
            {cancellationMessage}
          </Text>
        ) : null}
        {order.status === OrderStatus.PENDING ? (
          confirmingCancellation ? (
            <View style={styles.cancelConfirmCard}>
              <Text style={styles.cancelConfirmTitle}>Cancel this pending order?</Text>
              <Text style={styles.cancelConfirmDetail}>This action cannot be undone.</Text>
              <View style={styles.cancelConfirmActions}>
                <TouchableOpacity
                  style={styles.keepOrderButton}
                  onPress={() => setConfirmingCancellation(false)}
                  disabled={cancelling}
                  accessibilityRole="button"
                >
                  <Text style={styles.keepOrderText}>Keep order</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.confirmCancelButton}
                  onPress={() => { void cancelOrder(); }}
                  disabled={cancelling}
                  accessibilityRole="button"
                >
                  {cancelling
                    ? <ActivityIndicator color={Brand.surface} />
                    : <Text style={styles.confirmCancelText}>Confirm cancellation</Text>}
                </TouchableOpacity>
              </View>
            </View>
          ) : (
            <TouchableOpacity
              style={styles.cancelButton}
              onPress={confirmCancel}
              accessibilityRole="button"
            >
              <Text style={styles.cancelButtonText}>Cancel order</Text>
            </TouchableOpacity>
          )
        ) : null}
        <TouchableOpacity
          style={styles.feedbackButton}
          onPress={() => router.push({
            pathname: '/(customer)/(tabs)/feedback/[orderId]',
            params: { orderId: order.id },
          })}
          accessibilityRole="button"
        >
          <Text style={styles.feedbackButtonText}>Report an issue or send feedback</Text>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: Brand.cream,
  },
  centered: {
    alignItems: 'center',
    backgroundColor: Brand.cream,
    flex: 1,
    justifyContent: 'center',
    padding: 24,
  },
  content: {
    padding: 16,
    paddingBottom: 32,
    gap: 14,
  },
  header: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 12,
    marginBottom: 2,
  },
  backButton: {
    alignItems: 'center',
    backgroundColor: Brand.surface,
    borderColor: Brand.border,
    borderRadius: 22,
    borderWidth: 1,
    height: 44,
    justifyContent: 'center',
    width: 44,
  },
  backArrow: {
    color: Brand.ink,
    fontSize: 22,
    fontWeight: '700',
  },
  headerCopy: {
    flex: 1,
  },
  eyebrow: {
    color: Brand.inkMuted,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.8,
  },
  title: {
    color: Brand.ink,
    fontFamily: Font.bold,
    fontSize: 18,
    marginTop: 2,
  },
  statusCard: {
    backgroundColor: Brand.green,
    borderRadius: Radius.card,
    padding: 18,
  },
  statusEyebrow: {
    color: 'rgba(255,255,255,0.72)',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.8,
  },
  statusTitle: {
    color: Brand.surface,
    fontFamily: Font.bold,
    fontSize: 20,
    marginTop: 6,
    textTransform: 'capitalize',
  },
  statusDetail: {
    color: 'rgba(255,255,255,0.82)',
    fontSize: 13,
    marginTop: 4,
  },
  card: {
    backgroundColor: Brand.surface,
    borderColor: Brand.border,
    borderRadius: Radius.card,
    borderWidth: 1,
    padding: 16,
  },
  cardTitle: {
    color: Brand.ink,
    fontFamily: Font.bold,
    fontSize: 15,
    marginBottom: 12,
  },
  timelineRow: {
    flexDirection: 'row',
    minHeight: 64,
  },
  timelineRail: {
    alignItems: 'center',
    marginRight: 12,
    width: 16,
  },
  timelineDot: {
    backgroundColor: Brand.creamDeep,
    borderColor: Brand.border,
    borderRadius: 7,
    borderWidth: 2,
    height: 14,
    width: 14,
    zIndex: 1,
  },
  timelineDotDone: {
    backgroundColor: Brand.green,
    borderColor: Brand.green,
  },
  timelineDotCancelled: {
    backgroundColor: Brand.danger,
    borderColor: Brand.danger,
  },
  timelineLine: {
    backgroundColor: Brand.border,
    flex: 1,
    marginVertical: 2,
    width: 2,
  },
  timelineLineDone: {
    backgroundColor: Brand.green,
  },
  timelineCopy: {
    flex: 1,
    paddingBottom: 14,
  },
  timelineTitle: {
    color: Brand.inkMuted,
    fontSize: 13,
    fontWeight: '700',
    textTransform: 'capitalize',
  },
  timelineTitleDone: {
    color: Brand.ink,
  },
  timelineDetail: {
    color: Brand.inkSoft,
    fontSize: 12,
    marginTop: 2,
  },
  timelineTime: {
    color: Brand.inkMuted,
    fontSize: 11,
    marginTop: 4,
  },
  cancelledText: {
    color: Brand.danger,
  },
  paymentStatus: {
    color: Brand.green,
    fontFamily: Font.bold,
    fontSize: 14,
  },
  paymentNote: {
    color: Brand.inkSoft,
    fontSize: 12,
    lineHeight: 18,
    marginTop: 5,
  },
  billRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  billItem: {
    color: Brand.ink,
    flex: 1,
    fontSize: 13,
    marginRight: 12,
  },
  billAmount: {
    color: Brand.ink,
    fontSize: 13,
    fontWeight: '600',
  },
  billDivider: {
    backgroundColor: Brand.border,
    height: 1,
    marginBottom: 12,
    marginTop: 2,
  },
  billLabel: {
    color: Brand.inkSoft,
    fontSize: 13,
  },
  totalRow: {
    borderTopColor: Brand.border,
    borderTopWidth: 1,
    marginBottom: 0,
    marginTop: 2,
    paddingTop: 12,
  },
  totalLabel: {
    color: Brand.ink,
    fontFamily: Font.bold,
    fontSize: 15,
  },
  totalAmount: {
    color: Brand.green,
    fontFamily: Font.bold,
    fontSize: 17,
  },
  addressText: {
    color: Brand.inkSoft,
    fontSize: 12,
    marginTop: 12,
  },
  cancelButton: {
    alignItems: 'center',
    borderColor: Brand.danger,
    borderRadius: Radius.pill,
    borderWidth: 1,
    justifyContent: 'center',
    minHeight: 48,
  },
  cancelButtonText: {
    color: Brand.danger,
    fontSize: 14,
    fontWeight: '700',
  },
  cancelConfirmCard: {
    backgroundColor: Brand.surface,
    borderColor: Brand.border,
    borderRadius: Radius.card,
    borderWidth: 1,
    gap: 8,
    padding: 16,
  },
  cancelConfirmTitle: {
    color: Brand.ink,
    fontFamily: Font.bold,
    fontSize: 15,
  },
  cancelConfirmDetail: {
    color: Brand.inkSoft,
    fontSize: 12,
  },
  cancelConfirmActions: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 4,
  },
  keepOrderButton: {
    alignItems: 'center',
    borderColor: Brand.border,
    borderRadius: Radius.pill,
    borderWidth: 1,
    flex: 1,
    justifyContent: 'center',
    minHeight: 44,
  },
  keepOrderText: {
    color: Brand.ink,
    fontSize: 12,
    fontWeight: '700',
  },
  confirmCancelButton: {
    alignItems: 'center',
    backgroundColor: Brand.danger,
    borderRadius: Radius.pill,
    flex: 1,
    justifyContent: 'center',
    minHeight: 44,
    paddingHorizontal: 8,
  },
  confirmCancelText: {
    color: Brand.surface,
    fontSize: 12,
    fontWeight: '700',
  },
  cancellationMessage: {
    borderRadius: 12,
    fontSize: 13,
    lineHeight: 18,
    padding: 12,
  },
  cancellationSuccess: {
    backgroundColor: Brand.greenTint,
    color: Brand.green,
  },
  cancellationError: {
    backgroundColor: Brand.dangerTint,
    color: Brand.danger,
  },
  feedbackButton: {
    alignItems: 'center',
    backgroundColor: Brand.greenTint,
    borderRadius: Radius.pill,
    justifyContent: 'center',
    minHeight: 48,
  },
  feedbackButtonText: {
    color: Brand.green,
    fontSize: 13,
    fontWeight: '700',
  },
  error: {
    color: Brand.danger,
    fontSize: 13,
    marginBottom: 12,
    textAlign: 'center',
  },
  retryButton: {
    alignItems: 'center',
    backgroundColor: Brand.green,
    borderRadius: Radius.pill,
    justifyContent: 'center',
    minHeight: 44,
    paddingHorizontal: 24,
  },
  retryText: {
    color: Brand.surface,
    fontWeight: '700',
  },
  backLink: {
    color: Brand.green,
    fontSize: 13,
    fontWeight: '700',
    marginTop: 16,
  },
});
