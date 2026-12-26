import React from 'react';
import {
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useCart } from '@/features/cart/CartContext';
import { useAuth } from '@/features/auth';
import { ApiError } from '@/api/client';
import { ordersApi } from '@/api/orders.api';
import { Brand, Font, Radius } from '@/theme/brand';
import { DROP_OFF_POINTS } from '@unideliver/shared';
import type { CreateOrderInput } from '@unideliver/shared';
import { formatLkr } from '@/lib/currency';

const FIXTURE_MENU_ITEMS = [
  {
    menuItemId: '65f1a2b3c4d5e6f7a8b9c0d2',
    restaurantId: '65f1a2b3c4d5e6f7a8b9c0d1',
    restaurantName: 'Main Cafeteria',
    name: 'Chicken Rice Bowl',
    unitPrice: 85000, // LKR 850.00
  },
  {
    menuItemId: '65f1a2b3c4d5e6f7a8b9c0d3',
    restaurantId: '65f1a2b3c4d5e6f7a8b9c0d1',
    restaurantName: 'Main Cafeteria',
    name: 'Fresh Lime Juice',
    unitPrice: 25000, // LKR 250.00
  },
];

export default function CartScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const {
    items,
    restaurantName,
    itemCount,
    itemsSubtotal,
    estimatedDeliveryFee,
    estimatedTotal,
    addItem,
    replaceCartWithItem,
    updateQuantity,
    removeItem,
    clearCart,
  } = useCart();
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [checkoutError, setCheckoutError] = React.useState<string | null>(null);
  const idempotencyRef = React.useRef<{ payload: string; key: string } | null>(null);

  const defaultAddress = user?.addresses?.find(address => address.isDefault) ?? user?.addresses?.[0];
  const deliveryAddressId = defaultAddress?.id ?? defaultAddress?._id;
  const profileDropOff = DROP_OFF_POINTS.find(point => point.id === user?.dropOffPoint);
  const deliveryAddressLabel = defaultAddress?.label ?? profileDropOff?.label ?? 'Campus drop-off point';

  const handleAddFixture = (item: (typeof FIXTURE_MENU_ITEMS)[number]) => {
    const res = addItem(item, 1);
    if (!res.ok && res.conflict) {
      Alert.alert(
        'Start a new basket?',
        `Your basket currently has items from ${restaurantName}. Replace them with items from ${item.restaurantName}?`,
        [
          { text: 'Keep current', style: 'cancel' },
          {
            text: 'Replace',
            style: 'destructive',
            onPress: () => replaceCartWithItem(item, 1),
          },
        ],
      );
    }
  };

  const handlePlaceOrder = async () => {
    if (items.length === 0 || isSubmitting) return;

    const input: CreateOrderInput = {
      items: items.map(item => ({ menuItemId: item.menuItemId, quantity: item.quantity })),
      ...(deliveryAddressId ? { deliveryAddressId } : {}),
    };
    const payload = JSON.stringify({
      ...input,
      items: [...input.items].sort((a, b) => a.menuItemId.localeCompare(b.menuItemId)),
    });
    let idempotency = idempotencyRef.current;
    if (!idempotency || idempotency.payload !== payload) {
      idempotency = {
        payload,
        key: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`,
      };
      idempotencyRef.current = idempotency;
    }

    setCheckoutError(null);
    setIsSubmitting(true);
    try {
      const order = await ordersApi.create(input, idempotency.key);
      clearCart();
      idempotencyRef.current = null;
      router.replace({
        pathname: '/(customer)/(tabs)/order/[orderId]',
        params: { orderId: order.id },
      });
    } catch (error) {
      setCheckoutError(
        error instanceof ApiError
          ? error.message
          : "Couldn't confirm your order. Your basket is still saved here—retry safely.",
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.iconCircle}
          onPress={() => router.back()}
          accessibilityLabel="Go back"
        >
          <Text style={styles.backArrow}>←</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Cart & Checkout</Text>
        {items.length > 0 ? (
          <TouchableOpacity onPress={clearCart}>
            <Text style={styles.clearText}>Clear</Text>
          </TouchableOpacity>
        ) : (
          <View style={styles.headerSpacer} />
        )}
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Drop-off card (placeholder until SAR-3 saved addresses) */}
        <View style={styles.card}>
          <View style={styles.dropOffRow}>
            <View style={styles.pinBadge}>
              <Text style={styles.pinIcon}>📍</Text>
            </View>
            <View style={styles.dropOffInfo}>
              <Text style={styles.microLabel}>CAMPUS DROP-OFF</Text>
              <Text style={styles.dropOffTitle}>{deliveryAddressLabel}</Text>
            </View>
            <TouchableOpacity
              style={styles.changeBtn}
              onPress={() =>
                Alert.alert('Saved Addresses', 'Address selection arrives in SAR-3.')
              }
            >
              <Text style={styles.changeBtnText}>Change</Text>
            </TouchableOpacity>
          </View>
          <View style={styles.addressNoteBox}>
            <Text style={styles.addressNoteText}>
              Main Lobby • 3rd Floor Lab 2
            </Text>
            <Text style={styles.addressHint}>
              “Call upon arrival at the security post”
            </Text>
          </View>
        </View>

        {/* Basket Section */}
        <View style={styles.sectionHeader}>
          <View style={styles.sectionTitleRow}>
            <Text style={styles.sectionTitle}>Your Basket</Text>
            <View style={styles.countBadge}>
              <Text style={styles.countBadgeText}>
                {itemCount} {itemCount === 1 ? 'item' : 'items'}
              </Text>
            </View>
          </View>
          {restaurantName ? (
            <Text style={styles.restaurantLabel}>{restaurantName}</Text>
          ) : null}
        </View>

        {items.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyTitle}>Your basket is empty</Text>
            <Text style={styles.emptySubtitle}>
              Add sample menu items below to test cart validation, quantity controls, and LKR totals. (Contract fixtures until DIL-2 live menu.)
            </Text>
            <View style={styles.fixtureList}>
              {FIXTURE_MENU_ITEMS.map((fixture) => (
                <TouchableOpacity
                  key={fixture.menuItemId}
                  style={styles.fixtureBtn}
                  onPress={() => handleAddFixture(fixture)}
                >
                  <View>
                    <Text style={styles.fixtureName}>{fixture.name}</Text>
                    <Text style={styles.fixturePrice}>
                      {formatLkr(fixture.unitPrice)}
                    </Text>
                  </View>
                  <Text style={styles.fixtureAddText}>+ Add</Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
        ) : (
          <View style={styles.itemsList}>
            {items.map((item) => (
              <View key={item.menuItemId} style={styles.itemCard}>
                <View style={styles.itemThumb}>
                  <Text style={styles.itemEmoji}>🍽️</Text>
                </View>

                <View style={styles.itemBody}>
                  <View style={styles.itemTopRow}>
                    <Text style={styles.itemName} numberOfLines={1}>
                      {item.name}
                    </Text>
                    <TouchableOpacity
                      onPress={() => removeItem(item.menuItemId)}
                      hitSlop={8}
                    >
                      <Text style={styles.removeIcon}>✕</Text>
                    </TouchableOpacity>
                  </View>
                  <Text style={styles.itemMeta}>
                    {formatLkr(item.unitPrice)} each
                  </Text>

                  <View style={styles.itemBottomRow}>
                    <Text style={styles.itemSubtotal}>
                      {formatLkr(item.unitPrice * item.quantity)}
                    </Text>

                    <View style={styles.qtyControl}>
                      <TouchableOpacity
                        style={styles.qtyBtn}
                        onPress={() => updateQuantity(item.menuItemId, item.quantity - 1)}
                      >
                        <Text style={styles.qtyBtnText}>−</Text>
                      </TouchableOpacity>
                      <Text style={styles.qtyValue}>{item.quantity}</Text>
                      <TouchableOpacity
                        style={[styles.qtyBtn, styles.qtyBtnAdd]}
                        onPress={() => updateQuantity(item.menuItemId, item.quantity + 1)}
                      >
                        <Text style={styles.qtyBtnAddText}>+</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                </View>
              </View>
            ))}

            {/* Quick add sample item button */}
            <TouchableOpacity
              style={styles.addMoreBtn}
              onPress={() => handleAddFixture(FIXTURE_MENU_ITEMS[1])}
            >
              <Text style={styles.addMoreText}>+ Add Sample Drink (Fixture)</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Payment Method (COD Only) */}
        <Text style={[styles.sectionTitle, styles.sectionSpacing]}>
          Payment Method
        </Text>
        <View style={styles.codCard}>
          <View style={styles.codIconBox}>
            <Text style={styles.codEmoji}>💵</Text>
          </View>
          <View style={styles.codInfo}>
            <View style={styles.codTitleRow}>
              <Text style={styles.codTitle}>Cash on Delivery (COD)</Text>
              <View style={styles.popularPill}>
                <Text style={styles.popularPillText}>Campus</Text>
              </View>
            </View>
            <Text style={styles.codSubtitle}>
              Pay in cash when food arrives at your drop-off point
            </Text>
          </View>
          <View style={styles.checkCircle}>
            <Text style={styles.checkText}>✓</Text>
          </View>
        </View>

        {/* Order Summary */}
        <View style={[styles.card, styles.summaryCard]}>
          <Text style={styles.summaryHeading}>Order Summary</Text>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Items Subtotal</Text>
            <Text style={styles.summaryValue}>{formatLkr(itemsSubtotal)}</Text>
          </View>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>
              Campus Delivery Fee (Est.)
            </Text>
            <Text style={styles.summaryValue}>
              {formatLkr(estimatedDeliveryFee)}
            </Text>
          </View>
          <View style={styles.divider} />
          <View style={styles.summaryRow}>
            <View>
              <Text style={styles.totalLabel}>Total Amount</Text>
              <Text style={styles.totalNote}>
                Final total recalculated on server at checkout
              </Text>
            </View>
            <Text style={styles.totalValue}>{formatLkr(estimatedTotal)}</Text>
          </View>
        </View>
      </ScrollView>

      {/* Bottom Sticky CTA */}
      <View style={styles.bottomBar}>
        <View style={styles.bottomMetaRow}>
          <Text style={styles.etaText}>🕒 Estimated arrival: 20–30 mins</Text>
          <Text style={styles.codReadyText}>COD Ready</Text>
        </View>
        {checkoutError ? <Text style={styles.checkoutError}>{checkoutError}</Text> : null}
        <TouchableOpacity
          style={[
            styles.placeOrderBtn,
            (items.length === 0 || isSubmitting) && styles.placeOrderBtnDisabled,
          ]}
          disabled={items.length === 0 || isSubmitting}
          onPress={handlePlaceOrder}
        >
          <Text style={styles.placeOrderText}>
            {isSubmitting ? 'Placing order…' : checkoutError ? 'Retry order' : 'Place COD order'}
          </Text>
          <Text style={styles.placeOrderTotal}>
            {formatLkr(estimatedTotal)}  ›
          </Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: Brand.cream,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: Brand.border,
    backgroundColor: Brand.cream,
  },
  iconCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: Brand.surface,
    borderWidth: 1,
    borderColor: Brand.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backArrow: {
    fontSize: 18,
    color: Brand.ink,
    fontWeight: '700',
  },
  headerTitle: {
    fontSize: 18,
    color: Brand.ink,
    fontFamily: Font.bold,
    fontWeight: '700',
  },
  clearText: {
    fontSize: 14,
    color: Brand.danger,
    fontWeight: '600',
  },
  headerSpacer: {
    width: 38,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 32,
  },
  card: {
    backgroundColor: Brand.surface,
    borderRadius: Radius.card,
    padding: 14,
    borderWidth: 1,
    borderColor: Brand.border,
    marginBottom: 16,
  },
  dropOffRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  pinBadge: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: Brand.amberTint,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  pinIcon: {
    fontSize: 16,
  },
  dropOffInfo: {
    flex: 1,
  },
  microLabel: {
    fontSize: 10,
    letterSpacing: 0.6,
    color: Brand.inkMuted,
    fontWeight: '700',
  },
  dropOffTitle: {
    fontSize: 14,
    color: Brand.ink,
    fontWeight: '700',
    marginTop: 1,
  },
  changeBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: Radius.pill,
    backgroundColor: Brand.creamDeep,
  },
  changeBtnText: {
    fontSize: 12,
    color: Brand.green,
    fontWeight: '600',
  },
  addressNoteBox: {
    marginTop: 10,
    padding: 10,
    borderRadius: 12,
    backgroundColor: Brand.cream,
  },
  addressNoteText: {
    fontSize: 13,
    color: Brand.ink,
    fontWeight: '600',
  },
  addressHint: {
    fontSize: 12,
    color: Brand.inkSoft,
    fontStyle: 'italic',
    marginTop: 2,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  sectionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  sectionTitle: {
    fontSize: 16,
    color: Brand.ink,
    fontWeight: '700',
  },
  sectionSpacing: {
    marginTop: 8,
    marginBottom: 10,
  },
  countBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Radius.pill,
    backgroundColor: Brand.greenTint,
  },
  countBadgeText: {
    fontSize: 11,
    color: Brand.green,
    fontWeight: '700',
  },
  restaurantLabel: {
    fontSize: 12,
    color: Brand.inkSoft,
    fontWeight: '500',
  },
  emptyCard: {
    backgroundColor: Brand.surface,
    borderRadius: Radius.card,
    padding: 16,
    borderWidth: 1,
    borderColor: Brand.border,
    marginBottom: 12,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: Brand.ink,
  },
  emptySubtitle: {
    fontSize: 13,
    color: Brand.inkSoft,
    marginTop: 4,
    lineHeight: 18,
  },
  fixtureList: {
    marginTop: 12,
    gap: 8,
  },
  fixtureBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 12,
    borderRadius: 14,
    backgroundColor: Brand.cream,
    borderWidth: 1,
    borderColor: Brand.border,
  },
  fixtureName: {
    fontSize: 14,
    fontWeight: '600',
    color: Brand.ink,
  },
  fixturePrice: {
    fontSize: 12,
    color: Brand.inkSoft,
    marginTop: 2,
  },
  fixtureAddText: {
    fontSize: 13,
    fontWeight: '700',
    color: Brand.green,
  },
  itemsList: {
    gap: 10,
    marginBottom: 12,
  },
  itemCard: {
    flexDirection: 'row',
    backgroundColor: Brand.surface,
    borderRadius: Radius.card,
    padding: 12,
    borderWidth: 1,
    borderColor: Brand.border,
  },
  itemThumb: {
    width: 68,
    height: 68,
    borderRadius: 14,
    backgroundColor: Brand.creamDeep,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  itemEmoji: {
    fontSize: 28,
  },
  itemBody: {
    flex: 1,
    justifyContent: 'space-between',
  },
  itemTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  itemName: {
    fontSize: 15,
    fontWeight: '700',
    color: Brand.ink,
    flex: 1,
    marginRight: 8,
  },
  removeIcon: {
    fontSize: 14,
    color: Brand.inkMuted,
    fontWeight: '700',
  },
  itemMeta: {
    fontSize: 12,
    color: Brand.inkSoft,
    marginTop: 2,
  },
  itemBottomRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 8,
  },
  itemSubtotal: {
    fontSize: 15,
    fontWeight: '800',
    color: Brand.ink,
  },
  qtyControl: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: Brand.cream,
    borderRadius: Radius.pill,
    paddingHorizontal: 6,
    paddingVertical: 4,
    borderWidth: 1,
    borderColor: Brand.border,
  },
  qtyBtn: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: Brand.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  qtyBtnAdd: {
    backgroundColor: Brand.amber,
  },
  qtyBtnText: {
    fontSize: 16,
    color: Brand.ink,
    fontWeight: '700',
    lineHeight: 18,
  },
  qtyBtnAddText: {
    fontSize: 16,
    color: Brand.ink,
    fontWeight: '700',
    lineHeight: 18,
  },
  qtyValue: {
    fontSize: 14,
    fontWeight: '700',
    color: Brand.ink,
    minWidth: 16,
    textAlign: 'center',
  },
  addMoreBtn: {
    paddingVertical: 10,
    alignItems: 'center',
    borderRadius: Radius.pill,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: Brand.green,
  },
  addMoreText: {
    fontSize: 13,
    fontWeight: '700',
    color: Brand.green,
  },
  codCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Brand.amberTint,
    borderRadius: Radius.card,
    padding: 14,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#F6CFA0',
  },
  codIconBox: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: '#FAD49B',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  codEmoji: {
    fontSize: 20,
  },
  codInfo: {
    flex: 1,
  },
  codTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  codTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: Brand.ink,
  },
  popularPill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: Radius.pill,
    backgroundColor: '#F6CFA0',
  },
  popularPillText: {
    fontSize: 10,
    fontWeight: '700',
    color: Brand.ink,
  },
  codSubtitle: {
    fontSize: 12,
    color: Brand.inkSoft,
    marginTop: 2,
  },
  checkCircle: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: Brand.green,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 8,
  },
  checkText: {
    color: Brand.surface,
    fontSize: 13,
    fontWeight: '700',
  },
  summaryCard: {
    marginBottom: 8,
  },
  summaryHeading: {
    fontSize: 15,
    fontWeight: '700',
    color: Brand.ink,
    marginBottom: 10,
  },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  summaryLabel: {
    fontSize: 13,
    color: Brand.inkSoft,
  },
  summaryValue: {
    fontSize: 13,
    fontWeight: '600',
    color: Brand.ink,
  },
  divider: {
    height: 1,
    backgroundColor: Brand.border,
    marginVertical: 8,
  },
  totalLabel: {
    fontSize: 16,
    fontWeight: '800',
    color: Brand.ink,
  },
  totalNote: {
    fontSize: 11,
    color: Brand.green,
    marginTop: 1,
  },
  totalValue: {
    fontSize: 20,
    fontWeight: '800',
    color: Brand.ink,
  },
  bottomBar: {
    backgroundColor: Brand.surface,
    borderTopWidth: 1,
    borderTopColor: Brand.border,
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 18,
  },
  bottomMetaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  etaText: {
    fontSize: 12,
    color: Brand.inkSoft,
    fontWeight: '500',
  },
  codReadyText: {
    fontSize: 12,
    color: Brand.amberDeep,
    fontWeight: '700',
  },
  checkoutError: {
    color: Brand.danger,
    fontSize: 12,
    lineHeight: 18,
    marginBottom: 8,
  },
  placeOrderBtn: {
    backgroundColor: Brand.green,
    borderRadius: Radius.pill,
    paddingVertical: 15,
    paddingHorizontal: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  placeOrderBtnDisabled: {
    opacity: 0.45,
  },
  placeOrderText: {
    color: Brand.surface,
    fontSize: 15,
    fontWeight: '700',
  },
  placeOrderTotal: {
    color: Brand.surface,
    fontSize: 15,
    fontWeight: '800',
  },
});