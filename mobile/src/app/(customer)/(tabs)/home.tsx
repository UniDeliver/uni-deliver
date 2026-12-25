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
import React, { useMemo, useState } from 'react';
import {
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { DROP_OFF_POINTS, type DropOffPointId } from '@unideliver/shared';
import { authApi } from '@/api/auth.api';
import { useAuth } from '@/features/auth';
import {
  HOME_CATEGORIES,
  POPULAR_OUTLETS_FIXTURE,
  type CategoryId,
  type OutletPreview,
} from '@/features/catalogue/fixtures';
import { Brand, Font } from '@/theme/brand';

const AVATAR_IMG = require('../../../../assets/images/home/avatar.jpg');
const PROMO_BOWL_IMG = require('../../../../assets/images/home/promo-bowl.jpg');

export default function CustomerHomeScreen() {
  const { user, refreshUser } = useAuth();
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

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<CategoryId | null>(null);
  const [showAllOutlets, setShowAllOutlets] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [savingLocation, setSavingLocation] = useState(false);
  const [selectedOutlet, setSelectedOutlet] = useState<OutletPreview | null>(null);

  const activeDropOffLabel = useMemo(() => {
    const match = DROP_OFF_POINTS.find(p => p.id === user?.dropOffPoint);
    return match?.label ?? 'Campus entrance';
  }, [user?.dropOffPoint]);

  const filteredOutlets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = POPULAR_OUTLETS_FIXTURE.filter(outlet => {
      if (selectedCategory && !outlet.categories.includes(selectedCategory)) {
        return false;
      }
      if (!q) return true;
      return (
        outlet.name.toLowerCase().includes(q) ||
        outlet.tags.toLowerCase().includes(q)
      );
    });
    if (!showAllOutlets && !q && !selectedCategory) {
      return list.slice(0, 2);
    }
    return list;
  }, [searchQuery, selectedCategory, showAllOutlets]);

  const handleSelectDropOff = async (pointId: DropOffPointId) => {
    setSavingLocation(true);
    try {
      await authApi.updateMe({
        name: user?.name || 'Campus Customer',
        dropOffPoint: pointId,
      });
      await refreshUser();
      setPickerOpen(false);
    } catch {
      setPickerOpen(false);
    } finally {
      setSavingLocation(false);
    }
  };

  const toggleCategory = (id: CategoryId) => {
    setSelectedCategory(prev => (prev === id ? null : id));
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
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* Top Location & Profile Header */}
        <View style={styles.headerRow}>
          <TouchableOpacity
            style={styles.locationBtn}
            activeOpacity={0.75}
            onPress={() => setPickerOpen(true)}
          >
            <View style={styles.pinCircle}>
              <Ionicons name="location" size={18} color={Brand.amber} />
            </View>
            <View>
              <Text style={styles.deliverToLabel}>Deliver to</Text>
              <View style={styles.locationValueRow}>
                <Text style={styles.locationValue} numberOfLines={1}>
                  {activeDropOffLabel}
                </Text>
                <Ionicons name="chevron-down" size={14} color={Brand.ink} />
              </View>
            </View>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.avatarRing}
            activeOpacity={0.8}
            onPress={() => router.push('/(customer)/(tabs)/profile')}
            accessibilityLabel="Open profile"
          >
            <Image source={AVATAR_IMG} style={styles.avatarImg} />
          </TouchableOpacity>
        </View>

        {/* Greeting Headline */}
        <Text style={styles.headline}>What are you craving?</Text>

        {/* Search Bar */}
        <View style={styles.searchWrap}>
          <Ionicons name="search" size={17} color={Brand.inkMuted} style={styles.searchIcon} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search food and essentials"
            placeholderTextColor={Brand.inkMuted}
            value={searchQuery}
            onChangeText={setSearchQuery}
            returnKeyType="search"
            clearButtonMode="while-editing"
          />
          {searchQuery.length > 0 && (
            <TouchableOpacity onPress={() => setSearchQuery('')} hitSlop={8}>
              <Ionicons name="close-circle" size={17} color={Brand.inkMuted} />
            </TouchableOpacity>
          )}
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
        {/* Promotional Banner */}
        <TouchableOpacity
          style={styles.promoCard}
          activeOpacity={0.9}
          onPress={() => setShowAllOutlets(true)}
        >
          <View style={styles.promoCopy}>
            <Text style={styles.promoTitle}>{'Your next\nstudy break'}</Text>
            <View style={styles.promoCtaRow}>
              <Text style={styles.promoCtaText}>Find your favourites</Text>
              <Text style={styles.promoCtaArrow}>→</Text>
            </View>
          </View>
          <View style={styles.promoImageWrap}>
            <View style={styles.promoCircleBorder}>
              <Image source={PROMO_BOWL_IMG} style={styles.promoImage} />
            </View>
          </View>
        </TouchableOpacity>

        {/* 4 Category Tiles */}
        <View style={styles.categoriesGrid}>
          {HOME_CATEGORIES.map(cat => {
            const active = selectedCategory === cat.id;
            return (
              <TouchableOpacity
                key={cat.id}
                style={styles.categoryItem}
                activeOpacity={0.78}
                onPress={() => toggleCategory(cat.id)}
              >
                <View style={[styles.categoryTile, active && styles.categoryTileActive]}>
                  <MaterialCommunityIcons
                    name={cat.icon}
                    size={30}
                    color={active ? Brand.green : cat.iconColor}
                  />
                </View>
                <Text style={[styles.categoryLabel, active && styles.categoryLabelActive]}>
                  {cat.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Popular Nearby Section */}
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>
            {selectedCategory
              ? `${HOME_CATEGORIES.find(c => c.id === selectedCategory)?.label ?? 'Popular'} nearby`
              : 'Popular nearby'}
          </Text>
          <TouchableOpacity
            style={styles.seeAllBtn}
            onPress={() => {
              setSelectedCategory(null);
              setSearchQuery('');
              setShowAllOutlets(v => !v);
            }}
          >
            <Text style={styles.seeAllText}>{showAllOutlets ? 'Show less' : 'See all'}</Text>
            <Ionicons name="chevron-forward" size={13} color={Brand.inkSoft} />
          </TouchableOpacity>
        </View>

        {filteredOutlets.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyTitle}>No matching outlets</Text>
            <Text style={styles.emptySub}>Try clearing your search or choosing another category.</Text>
            <TouchableOpacity
              style={styles.resetPill}
              onPress={() => {
                setSearchQuery('');
                setSelectedCategory(null);
              }}
            >
              <Text style={styles.resetPillText}>Reset filters</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={styles.outletsGrid}>
            {filteredOutlets.map(outlet => (
              <TouchableOpacity
                key={outlet.id}
                style={styles.outletCard}
                activeOpacity={0.85}
                onPress={() => setSelectedOutlet(outlet)}
              >
                <View style={styles.outletImageWrap}>
                  <Image source={outlet.image} style={styles.outletImage} />
                </View>
                <View style={styles.outletBody}>
                  <View>
                    <Text style={styles.outletName} numberOfLines={1}>
                      {outlet.name}
                    </Text>
                    <Text style={styles.outletTags} numberOfLines={1}>
                      {outlet.tags}
                    </Text>
                  </View>
                  <View style={styles.outletFooter}>
                    <View style={styles.etaRow}>
                      <Ionicons name="time-outline" size={13} color={Brand.inkSoft} />
                      <Text style={styles.etaText}>{outlet.eta}</Text>
                    </View>
                    <Ionicons name="chevron-forward" size={13} color={Brand.inkMuted} />
                  </View>
                </View>
              </TouchableOpacity>
            ))}
          </View>
        )}
      </ScrollView>

      {/* Drop-off Point Picker Modal */}
      <Modal visible={pickerOpen} transparent animationType="fade" onRequestClose={() => setPickerOpen(false)}>
        <Pressable style={styles.modalBackdrop} onPress={() => setPickerOpen(false)}>
          <Pressable style={styles.modalSheet} onPress={e => e.stopPropagation()}>
            <Text style={styles.modalTitle}>Choose campus drop-off point</Text>
            <Text style={styles.modalSub}>Your orders will be delivered here by default.</Text>
            <View style={styles.dropOffList}>
              {DROP_OFF_POINTS.map(point => {
                const isSelected = user?.dropOffPoint === point.id;
                return (
                  <TouchableOpacity
                    key={point.id}
                    style={[styles.dropOffOption, isSelected && styles.dropOffOptionActive]}
                    disabled={savingLocation}
                    onPress={() => handleSelectDropOff(point.id)}
                  >
                    <Ionicons
                      name={isSelected ? 'radio-button-on' : 'radio-button-off'}
                      size={18}
                      color={isSelected ? Brand.green : Brand.inkMuted}
                    />
                    <Text style={[styles.dropOffOptionText, isSelected && styles.dropOffOptionTextActive]}>
                      {point.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Outlet Preview Modal (until live Restaurant Menu screen & catalogue API land) */}
      <Modal
        visible={Boolean(selectedOutlet)}
        transparent
        animationType="fade"
        onRequestClose={() => setSelectedOutlet(null)}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setSelectedOutlet(null)}>
          <Pressable style={styles.modalSheet} onPress={e => e.stopPropagation()}>
            {selectedOutlet && (
              <>
                <Image source={selectedOutlet.image} style={styles.modalHeroImg} />
                <Text style={styles.modalTitle}>{selectedOutlet.name}</Text>
                <Text style={styles.modalSub}>{selectedOutlet.tags}</Text>
                <View style={styles.modalMetaRow}>
                  <Text style={styles.modalMetaPill}>⏱ {selectedOutlet.eta}</Text>
                  <Text style={styles.modalMetaPill}>🛵 LKR {selectedOutlet.deliveryFeeLkr} delivery</Text>
                </View>
                <Text style={styles.fixtureNote}>
                  Preview data — live menu items will appear here once the catalogue API is connected.
                </Text>
                <TouchableOpacity style={styles.modalCloseBtn} onPress={() => setSelectedOutlet(null)}>
                  <Text style={styles.modalCloseText}>Close</Text>
                </TouchableOpacity>
              </>
            )}
          </Pressable>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: Brand.cream,
  },
  scroll: {
    flex: 1,
  },
  content: {
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 28,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  locationBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
    marginRight: 12,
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
  locationValueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  locationValue: {
    fontFamily: Font.bold,
    fontSize: 14,
    color: Brand.ink,
    letterSpacing: -0.2,
    maxWidth: 210,
  },
  avatarRing: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 2,
    borderColor: Brand.surface,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  avatarImg: {
    width: '100%',
    height: '100%',
    resizeMode: 'cover',
  },
  headline: {
    fontFamily: Font.extrabold,
    fontSize: 26,
    color: Brand.green,
    letterSpacing: -0.6,
    lineHeight: 32,
    marginBottom: 16,
  },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F2EFE9',
    borderRadius: 14,
    paddingHorizontal: 14,
    height: 46,
    marginBottom: 18,
  },
  searchIcon: {
    marginRight: 10,
  },
  searchInput: {
    flex: 1,
    fontFamily: Font.regular,
    fontSize: 14,
    color: Brand.ink,
    paddingVertical: 0,
  },
  promoCard: {
    height: 130,
    backgroundColor: Brand.green,
    borderRadius: 22,
    overflow: 'hidden',
    paddingLeft: 18,
    paddingRight: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 20,
    shadowColor: Brand.greenDark,
    shadowOpacity: 0.14,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
  promoCopy: {
    flex: 1,
    paddingRight: 8,
    gap: 8,
  },
  promoTitle: {
    fontFamily: Font.extrabold,
    fontSize: 19,
    color: Brand.surface,
    lineHeight: 24,
    letterSpacing: -0.3,
  },
  promoCtaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  promoCtaText: {
    fontFamily: Font.semibold,
    fontSize: 12.5,
    color: Brand.greenTint,
  },
  promoCtaArrow: {
    fontFamily: Font.bold,
    fontSize: 14,
    color: Brand.greenTint,
  },
  promoImageWrap: {
    width: 128,
    height: 128,
    marginRight: -16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  promoCircleBorder: {
    width: 124,
    height: 124,
    borderRadius: 62,
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: 'rgba(255, 255, 255, 0.25)',
  },
  promoImage: {
    width: '100%',
    height: '100%',
    resizeMode: 'cover',
  },
  categoriesGrid: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 24,
  },
  categoryItem: {
    flex: 1,
    alignItems: 'center',
  },
  categoryTile: {
    width: 68,
    height: 68,
    borderRadius: 18,
    backgroundColor: '#F2EFE9',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: 'transparent',
  },
  categoryTileActive: {
    backgroundColor: '#E5F4EA',
    borderColor: Brand.green,
  },
  categoryLabel: {
    fontFamily: Font.semibold,
    fontSize: 12,
    color: Brand.ink,
    marginTop: 8,
    letterSpacing: -0.2,
  },
  categoryLabelActive: {
    color: Brand.green,
    fontFamily: Font.bold,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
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
    fontFamily: Font.extrabold,
    fontSize: 17,
    color: Brand.ink,
    letterSpacing: -0.3,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  restaurantList: {
    gap: 12,
  },
  seeAllText: {
    fontFamily: Font.semibold,
    fontSize: 12.5,
    color: Brand.inkSoft,
  },
  outletsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 12,
  },
  outletCard: {
    width: '48.2%',
    backgroundColor: Brand.surface,
    borderRadius: 18,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#EFECE6',
    shadowColor: '#000',
    shadowOpacity: 0.04,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  outletImageWrap: {
    width: '100%',
    height: 104,
    backgroundColor: Brand.creamDeep,
  },
  outletImage: {
    width: '100%',
    height: '100%',
    resizeMode: 'cover',
  },
  outletBody: {
    padding: 10,
    gap: 10,
  },
  outletName: {
    fontFamily: Font.extrabold,
    fontSize: 13.5,
    color: Brand.ink,
    letterSpacing: -0.2,
  },
  outletTags: {
    fontFamily: Font.medium,
    fontSize: 10.5,
    color: Brand.inkMuted,
    marginTop: 2,
  },
  outletFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: '#F5F3EE',
  },
  etaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  etaText: {
    fontFamily: Font.semibold,
    fontSize: 10.5,
    color: Brand.inkSoft,
  },
  emptyCard: {
    backgroundColor: Brand.surface,
    borderRadius: 18,
    padding: 24,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: Brand.border,
    gap: 6,
  },
  emptyTitle: {
    fontFamily: Font.bold,
    fontSize: 15,
    color: Brand.ink,
  },
  emptySub: {
    fontFamily: Font.regular,
    fontSize: 13,
    color: Brand.inkSoft,
    textAlign: 'center',
  },
  resetPill: {
    marginTop: 8,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: Brand.green,
  },
  resetPillText: {
    fontFamily: Font.semibold,
    fontSize: 12.5,
    color: Brand.surface,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    justifyContent: 'center',
    padding: 20,
  },
  modalSheet: {
    backgroundColor: Brand.surface,
    borderRadius: 22,
    padding: 20,
    gap: 10,
  },
  modalHeroImg: {
    width: '100%',
    height: 140,
    borderRadius: 14,
    marginBottom: 4,
  },
  modalTitle: {
    fontFamily: Font.extrabold,
    fontSize: 18,
    color: Brand.ink,
  },
  modalSub: {
    fontFamily: Font.regular,
    fontSize: 13,
    color: Brand.inkSoft,
  },
  dropOffList: {
    marginTop: 6,
    gap: 8,
  },
  dropOffOption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 11,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: Brand.cream,
    borderWidth: 1,
    borderColor: Brand.border,
  },
  dropOffOptionActive: {
    backgroundColor: '#E8F4EC',
    borderColor: Brand.green,
  },
  dropOffOptionText: {
    fontFamily: Font.medium,
    fontSize: 14,
    color: Brand.ink,
  },
  dropOffOptionTextActive: {
    fontFamily: Font.bold,
    color: Brand.green,
  },
  modalMetaRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 2,
  },
  modalMetaPill: {
    fontFamily: Font.semibold,
    fontSize: 12,
    color: Brand.green,
    backgroundColor: '#E8F4EC',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  fixtureNote: {
    fontFamily: Font.regular,
    fontSize: 12,
    color: Brand.inkMuted,
    marginTop: 4,
    lineHeight: 17,
  },
  modalCloseBtn: {
    marginTop: 6,
    backgroundColor: Brand.green,
    paddingVertical: 12,
    borderRadius: 999,
    alignItems: 'center',
  },
  modalCloseText: {
    fontFamily: Font.bold,
    fontSize: 14,
    color: Brand.surface,
  },
});
