import React, { useCallback, useMemo, useState } from 'react';
import {
  Image,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Feather, Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useFocusEffect, useRouter, type Href } from 'expo-router';
import {
  DROP_OFF_POINTS,
  OrderStatus,
  type CustomerOrderListItemDto,
  type DropOffPointId,
} from '@unideliver/shared';
import { authApi } from '@/api/auth.api';
import { catalogueApi, type CatalogueRestaurantDto } from '@/api/catalogue.api';
import { ApiError } from '@/api/client';
import { ordersApi } from '@/api/orders.api';
import { useAuth } from '@/features/auth';
import { useCart } from '@/features/cart/CartContext';
import {
  HOME_CATEGORIES,
  POPULAR_OUTLETS_FIXTURE,
  type CategoryId,
  type OutletPreview,
} from '@/features/catalogue/fixtures';
import { useOrderRefresh } from '@/features/orders/use-order-refresh';
import { Brand, Font } from '@/theme/brand';

const AVATAR_IMG = require('../../../../assets/images/home/avatar.jpg');
const PROMO_BOWL_IMG = require('../../../../assets/images/home/promo-bowl.jpg');

function isActiveOrder(order: CustomerOrderListItemDto): boolean {
  return order.status !== OrderStatus.DELIVERED && order.status !== OrderStatus.CANCELLED;
}

function statusLabel(status: OrderStatus): string {
  return status.replace(/_/g, ' ');
}

export default function CustomerHomeScreen() {
  const { user, refreshUser } = useAuth();
  const { itemCount } = useCart();
  const router = useRouter();

  const [activeOrder, setActiveOrder] = useState<CustomerOrderListItemDto | null>(null);
  const [ordersRefreshing, setOrdersRefreshing] = useState(false);
  const [ordersError, setOrdersError] = useState<string | null>(null);
  const [liveRestaurants, setLiveRestaurants] = useState<CatalogueRestaurantDto[] | null>(null);
  const [catalogueLoading, setCatalogueLoading] = useState(true);
  const [catalogueError, setCatalogueError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<CategoryId | null>(null);
  const [showAllOutlets, setShowAllOutlets] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [savingLocation, setSavingLocation] = useState(false);

  const refreshData = useCallback(async () => {
    setOrdersRefreshing(true);
    try {
      const [ordersRes, restRes] = await Promise.allSettled([
        ordersApi.listMine({ page: 1, limit: 100 }),
        catalogueApi.listRestaurants({ limit: 30 }),
      ]);
      if (ordersRes.status === 'fulfilled') {
        setActiveOrder(ordersRes.value.items.find(isActiveOrder) ?? null);
        setOrdersError(null);
      } else {
        const err = ordersRes.reason;
        setOrdersError(
          err instanceof ApiError
            ? err.message
            : "Couldn't refresh your active order. Pull down to retry.",
        );
      }
      if (restRes.status === 'fulfilled' && Array.isArray(restRes.value)) {
        setLiveRestaurants(restRes.value);
        setCatalogueError(null);
      } else {
        const err = restRes.status === 'rejected' ? restRes.reason : null;
        setCatalogueError(
          err instanceof ApiError
            ? err.message
            : "Couldn't load campus outlets. Check your connection and retry.",
        );
      }
    } finally {
      setOrdersRefreshing(false);
      setCatalogueLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void refreshData();
    }, [refreshData]),
  );
  useOrderRefresh(refreshData);

  const activeDropOffLabel = useMemo(() => {
    const defaultSaved =
      user?.addresses?.find(a => a.isDefault) ?? user?.addresses?.[0];
    if (defaultSaved?.label) return defaultSaved.label;
    const match = DROP_OFF_POINTS.find(p => p.id === user?.dropOffPoint);
    return match?.label ?? 'Campus entrance';
  }, [user?.addresses, user?.dropOffPoint]);

  const catalogOutlets = useMemo<OutletPreview[]>(() => {
    if (!liveRestaurants || liveRestaurants.length === 0) {
      return [];
    }
    return liveRestaurants.map((r, i) => {
      const fallback = POPULAR_OUTLETS_FIXTURE[i % POPULAR_OUTLETS_FIXTURE.length];
      const normalizedCats = r.categories
        .map(c => c.toLowerCase())
        .filter((c): c is CategoryId => c === 'meals' || c === 'snacks' || c === 'drinks' || c === 'essentials');
      return {
        id: r._id,
        name: r.name,
        tags: r.categories.length > 0 ? r.categories.join(' • ') : r.area,
        categories: normalizedCats.length > 0 ? normalizedCats : ['meals'],
        eta: '20 - 30 min',
        deliveryFeeLkr: 100,
        isOpen: r.isOpen,
        image: r.imageUrl ? { uri: r.imageUrl } : fallback.image,
      };
    });
  }, [liveRestaurants]);

  const filteredOutlets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = catalogOutlets.filter(outlet => {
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
  }, [catalogOutlets, searchQuery, selectedCategory, showAllOutlets]);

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
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={ordersRefreshing}
            onRefresh={() => {
              void refreshData();
            }}
            tintColor={Brand.green}
            colors={[Brand.green]}
          />
        }
      >
        {/* Top Location, Cart & Profile Header */}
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

          <View style={styles.headerRight}>
            <TouchableOpacity
              style={styles.cartBtn}
              activeOpacity={0.8}
              onPress={() => router.push('/(customer)/(tabs)/cart')}
              accessibilityRole="button"
              accessibilityLabel={
                itemCount > 0
                  ? `Open cart, ${itemCount} ${itemCount === 1 ? 'item' : 'items'}`
                  : 'Open cart'
              }
            >
              <Feather name="shopping-cart" size={17} color={Brand.green} />
              {itemCount > 0 ? (
                <View style={styles.cartBadge}>
                  <Text style={styles.cartBadgeText}>{itemCount > 99 ? '99+' : itemCount}</Text>
                </View>
              ) : null}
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

        {/* Active Order Tracking Banner (when an order is in progress) */}
        {activeOrder ? (
          <TouchableOpacity
            style={styles.activeOrderCard}
            activeOpacity={0.88}
            onPress={() => router.push(`/(customer)/(tabs)/order/${activeOrder.id}`)}
          >
            <View style={styles.activeOrderLeft}>
              <View style={styles.activeOrderDot} />
              <View style={{ flex: 1 }}>
                <Text style={styles.activeOrderEyebrow}>Active order • {activeOrder.orderNo}</Text>
                <Text style={styles.activeOrderTitle} numberOfLines={1}>
                  {statusLabel(activeOrder.status)}
                </Text>
              </View>
            </View>
            <View style={styles.activeOrderCta}>
              <Text style={styles.activeOrderCtaText}>Track</Text>
              <Ionicons name="chevron-forward" size={14} color={Brand.green} />
            </View>
          </TouchableOpacity>
        ) : ordersError ? (
          <Text style={styles.ordersErrorText}>{ordersError}</Text>
        ) : null}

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

        {catalogueLoading && catalogOutlets.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyTitle}>Loading campus outlets…</Text>
            <Text style={styles.emptySub}>Fetching the latest restaurants and menus.</Text>
          </View>
        ) : catalogueError && catalogOutlets.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyTitle}>Couldn&apos;t reach outlets</Text>
            <Text style={styles.emptySub}>{catalogueError}</Text>
            <TouchableOpacity
              style={styles.resetPill}
              onPress={() => void refreshData()}
            >
              <Text style={styles.resetPillText}>Retry</Text>
            </TouchableOpacity>
          </View>
        ) : catalogOutlets.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyTitle}>No outlets available yet</Text>
            <Text style={styles.emptySub}>Pull down to refresh once campus outlets open.</Text>
            <TouchableOpacity
              style={styles.resetPill}
              onPress={() => void refreshData()}
            >
              <Text style={styles.resetPillText}>Refresh</Text>
            </TouchableOpacity>
          </View>
        ) : filteredOutlets.length === 0 ? (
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
                onPress={() => router.push(`/(customer)/(tabs)/restaurant/${outlet.id}` as Href)}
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
    marginRight: 10,
  },
  pinCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#FEF3C7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  deliverToLabel: {
    fontFamily: Font.medium,
    fontSize: 11,
    color: Brand.inkMuted,
    lineHeight: 14,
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
    maxWidth: 185,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  cartBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#F2EFE9',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  cartBadge: {
    position: 'absolute',
    top: -3,
    right: -3,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: Brand.amber,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  cartBadgeText: {
    fontFamily: Font.bold,
    fontSize: 10,
    color: Brand.ink,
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
    marginBottom: 16,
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
  activeOrderCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#E8F4EC',
    borderWidth: 1,
    borderColor: '#C8E6D2',
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 16,
    gap: 10,
  },
  activeOrderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  activeOrderDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: Brand.green,
  },
  activeOrderEyebrow: {
    fontFamily: Font.semibold,
    fontSize: 11,
    color: Brand.greenMid,
  },
  activeOrderTitle: {
    fontFamily: Font.bold,
    fontSize: 13.5,
    color: Brand.ink,
    textTransform: 'capitalize',
  },
  activeOrderCta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  activeOrderCtaText: {
    fontFamily: Font.bold,
    fontSize: 12.5,
    color: Brand.green,
  },
  ordersErrorText: {
    fontFamily: Font.medium,
    fontSize: 12,
    color: Brand.danger,
    marginBottom: 12,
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
  sectionTitle: {
    fontFamily: Font.extrabold,
    fontSize: 17,
    color: Brand.ink,
    letterSpacing: -0.3,
  },
  seeAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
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
  modalSecondaryBtn: {
    paddingVertical: 10,
    borderRadius: 999,
    alignItems: 'center',
  },
  modalSecondaryText: {
    fontFamily: Font.semibold,
    fontSize: 13,
    color: Brand.inkSoft,
  },
});
