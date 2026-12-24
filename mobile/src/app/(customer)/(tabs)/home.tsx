import React, { useCallback, useState } from 'react';
import {
  RefreshControl,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '@/features/auth';
import { useFocusEffect, useRouter } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { useCart } from '@/features/cart/CartContext';
import { OrderStatus } from '@unideliver/shared';
import type { CustomerOrderListItemDto } from '@unideliver/shared';
import { ApiError } from '@/api/client';
import { ordersApi } from '@/api/orders.api';
import { useOrderRefresh } from '@/features/orders/use-order-refresh';

function isActiveOrder(order: CustomerOrderListItemDto): boolean {
  return order.status !== OrderStatus.DELIVERED && order.status !== OrderStatus.CANCELLED;
}

function statusLabel(status: OrderStatus): string {
  return status.replaceAll('_', ' ');
}

export default function CustomerHomeScreen() {
  const { user, signOut } = useAuth();
  const { itemCount } = useCart();
  const router = useRouter();
  const [activeOrder, setActiveOrder] = useState<CustomerOrderListItemDto | null>(null);
  const [ordersRefreshing, setOrdersRefreshing] = useState(false);
  const [ordersError, setOrdersError] = useState<string | null>(null);

  const refreshOrders = useCallback(async () => {
    setOrdersRefreshing(true);
    try {
      const result = await ordersApi.listMine({ page: 1, limit: 100 });
      setActiveOrder(result.items.find(isActiveOrder) ?? null);
      setOrdersError(null);
    } catch (requestError) {
      setOrdersError(
        requestError instanceof ApiError
          ? requestError.message
          : "Couldn't refresh your active order. Pull down to retry.",
      );
    } finally {
      setOrdersRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void refreshOrders();
    }, [refreshOrders]),
  );
  useOrderRefresh(refreshOrders);

  const handleLogout = async () => {
    await signOut();
    router.replace('/(auth)/welcome');
  };

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={ordersRefreshing}
            onRefresh={() => { void refreshOrders(); }}
            tintColor="#FF7A1A"
            colors={['#FF7A1A']}
          />
        }
      >
        {/* Header */}
        <View style={styles.header}>
          <View>
            <Text style={styles.greeting}>Deliver to Sabra Campus</Text>
            <Text style={styles.userName}>Hello, {user?.name || 'Customer'} 👋</Text>
          </View>
          <View style={styles.headerActions}>
            <TouchableOpacity
              style={styles.cartButton}
              onPress={() => router.push('/(customer)/(tabs)/cart')}
              accessibilityRole="button"
              accessibilityLabel={
                itemCount > 0
                  ? `Open cart, ${itemCount} ${itemCount === 1 ? 'item' : 'items'}`
                  : 'Open cart'
              }
            >
              <Feather name="shopping-cart" size={18} color="#FFFFFF" />
              {itemCount > 0 ? (
                <View style={styles.cartBadge}>
                  <Text style={styles.cartBadgeText}>{itemCount > 99 ? '99+' : itemCount}</Text>
                </View>
              ) : null}
            </TouchableOpacity>
            <TouchableOpacity style={styles.logoutButton} onPress={handleLogout}>
              <Text style={styles.logoutText}>Sign out</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* User Card */}
        <View style={styles.userCard}>
          <View style={styles.roleTag}>
            <Text style={styles.roleText}>CUSTOMER ACCOUNT</Text>
          </View>
          <Text style={styles.phoneText}>📞 {user?.phone}</Text>
          {user?.email ? <Text style={styles.emailText}>✉️ {user.email}</Text> : null}
          <Text style={styles.statusText}>Status: <Text style={styles.activeStatus}>{user?.status}</Text></Text>
        </View>

        {/* Banner */}
        <View style={styles.banner}>
          <Text style={styles.bannerTitle}>Fast Campus Delivery 🚀</Text>
          <Text style={styles.bannerDesc}>All food orders are Cash on Delivery directly to your hostel entrance.</Text>
        </View>

        {activeOrder ? (
          <TouchableOpacity
            style={styles.activeOrderCard}
            onPress={() => router.push({
              pathname: '/(customer)/(tabs)/order/[orderId]',
              params: { orderId: activeOrder.id },
            })}
            accessibilityRole="button"
            accessibilityLabel={`Track active order ${activeOrder.orderNo}, ${statusLabel(activeOrder.status)}`}
          >
            <View style={styles.activeOrderTop}>
              <View>
                <Text style={styles.activeOrderEyebrow}>ACTIVE ORDER</Text>
                <Text style={styles.activeOrderNumber}>{activeOrder.orderNo}</Text>
              </View>
              <View style={styles.activeOrderStatus}>
                <Text style={styles.activeOrderStatusText}>{statusLabel(activeOrder.status)}</Text>
              </View>
            </View>
            <View style={styles.activeOrderBottom}>
              <Text style={styles.activeOrderRestaurant}>{activeOrder.restaurantName}</Text>
              <View style={styles.trackAction}>
                <Text style={styles.trackActionText}>Track order</Text>
                <Feather name="arrow-right" size={15} color="#FF7A1A" />
              </View>
            </View>
          </TouchableOpacity>
        ) : null}
        {ordersError ? <Text style={styles.ordersError}>{ordersError}</Text> : null}
        <TouchableOpacity
          style={styles.myOrdersButton}
          onPress={() => router.push('/(customer)/(tabs)/orders')}
          accessibilityRole="button"
        >
          <Feather name="list" size={18} color="#FF7A1A" />
          <Text style={styles.myOrdersButtonText}>My orders & history</Text>
          <Feather name="chevron-right" size={18} color="#FF7A1A" />
        </TouchableOpacity>

        {/* Quick Menu Preview */}
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Featured Restaurants</Text>
        </View>
        <View style={styles.restaurantList}>
          {['Main Cafeteria', 'Campus Bakehouse', 'Pambahinna Food Court', 'Belihuloya Spice Inn'].map((outlet, i) => (
            <View key={i} style={styles.restaurantCard}>
              <View style={styles.restaurantIcon}>
                <Text style={{ fontSize: 24 }}>🍛</Text>
              </View>
              <View style={styles.restaurantInfo}>
                <Text style={styles.restaurantName}>{outlet}</Text>
                <Text style={styles.restaurantMeta}>Open now • Avg 25 mins • LKR 100 delivery fee</Text>
              </View>
            </View>
          ))}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0B0F19',
  },
  content: {
    padding: 20,
    gap: 20,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  greeting: {
    fontSize: 12,
    color: '#94A3B8',
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  userName: {
    fontSize: 22,
    fontWeight: '800',
    color: '#FFFFFF',
    marginTop: 2,
  },
  cartButton: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cartBadge: {
    position: 'absolute',
    top: -5,
    right: -5,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 4,
    borderRadius: 9,
    backgroundColor: '#FF6B00',
    borderWidth: 2,
    borderColor: '#0B0F19',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cartBadgeText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '800',
    lineHeight: 12,
  },
  logoutButton: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: 'rgba(239, 68, 68, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.2)',
  },
  logoutText: {
    color: '#EF4444',
    fontSize: 12,
    fontWeight: '700',
  },
  userCard: {
    backgroundColor: 'rgba(255, 255, 255, 0.03)',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
    padding: 16,
    gap: 8,
  },
  roleTag: {
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(59, 130, 246, 0.15)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  roleText: {
    color: '#60A5FA',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  phoneText: {
    color: '#E2E8F0',
    fontSize: 14,
  },
  emailText: {
    color: '#94A3B8',
    fontSize: 13,
  },
  statusText: {
    color: '#94A3B8',
    fontSize: 13,
  },
  activeStatus: {
    color: '#10B981',
    fontWeight: '700',
    textTransform: 'capitalize',
  },
  banner: {
    backgroundColor: 'rgba(255, 107, 0, 0.12)',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(255, 107, 0, 0.25)',
    padding: 16,
  },
  bannerTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#FF7A1A',
  },
  bannerDesc: {
    fontSize: 13,
    color: '#CBD5E1',
    marginTop: 4,
    lineHeight: 18,
  },
  activeOrderCard: {
    backgroundColor: 'rgba(255, 107, 0, 0.08)',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(255, 107, 0, 0.3)',
    padding: 16,
    gap: 14,
  },
  activeOrderTop: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
  },
  activeOrderEyebrow: {
    color: '#FF7A1A',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  activeOrderNumber: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
    marginTop: 4,
  },
  activeOrderStatus: {
    backgroundColor: 'rgba(255, 107, 0, 0.15)',
    borderRadius: 99,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  activeOrderStatusText: {
    color: '#FF9A52',
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'capitalize',
  },
  activeOrderBottom: {
    alignItems: 'center',
    borderTopColor: 'rgba(255, 107, 0, 0.18)',
    borderTopWidth: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingTop: 12,
  },
  activeOrderRestaurant: {
    color: '#CBD5E1',
    flex: 1,
    fontSize: 13,
  },
  trackAction: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 6,
  },
  trackActionText: {
    color: '#FF7A1A',
    fontSize: 12,
    fontWeight: '800',
  },
  ordersError: {
    color: '#FCA5A5',
    fontSize: 12,
  },
  myOrdersButton: {
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
    borderColor: 'rgba(255, 255, 255, 0.12)',
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 12,
    minHeight: 48,
    paddingHorizontal: 14,
  },
  myOrdersButtonText: {
    color: '#FFFFFF',
    flex: 1,
    fontSize: 13,
    fontWeight: '700',
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#F8FAFC',
    marginTop: 4,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  restaurantList: {
    gap: 12,
  },
  restaurantCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.03)',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.06)',
    gap: 14,
  },
  restaurantIcon: {
    width: 48,
    height: 48,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  restaurantInfo: {
    flex: 1,
  },
  restaurantName: {
    fontSize: 15,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  restaurantMeta: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
  },
});
