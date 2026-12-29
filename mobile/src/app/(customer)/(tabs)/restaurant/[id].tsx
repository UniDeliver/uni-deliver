import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  type ImageSourcePropType,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  catalogueApi,
  type CatalogueMenuGroupDto,
  type CatalogueMenuItemDto,
  type CatalogueRestaurantDto,
} from '@/api/catalogue.api';
import { useCart } from '@/features/cart/CartContext';
import { POPULAR_OUTLETS_FIXTURE } from '@/features/catalogue/fixtures';
import { formatLkr } from '@/lib/currency';
import { Brand, Font } from '@/theme/brand';

const FALLBACK_HERO = require('../../../../../assets/images/home/campus-kitchen.jpg');
const FALLBACK_BOWL = require('../../../../../assets/images/home/promo-bowl.jpg');
const FALLBACK_BURGER = require('../../../../../assets/images/home/town-bites.jpg');

interface FixtureMenuItem {
  _id: string;
  name: string;
  description: string;
  category: string;
  price: number;
  image: ImageSourcePropType;
}

const FIXTURE_MENU: FixtureMenuItem[] = [
  {
    _id: 'fixture-chicken-bowl',
    name: 'Chicken rice bowl',
    description: 'Grilled chicken, seasoned rice, fresh vegetables and our signature house sauce.',
    category: 'Meals',
    price: 65000,
    image: FALLBACK_BOWL,
  },
  {
    _id: 'fixture-classic-burger',
    name: 'Classic burger',
    description: 'Juicy beef patty, melted cheese, crisp lettuce, tomato and house sauce.',
    category: 'Meals',
    price: 78000,
    image: FALLBACK_BURGER,
  },
  {
    _id: 'fixture-iced-milo',
    name: 'Chilled Campus Milo',
    description: 'Rich iced malt chocolate drink made fresh for study breaks.',
    category: 'Drinks',
    price: 25000,
    image: FALLBACK_HERO,
  },
];

const isObjectId = (val: string) => /^[a-f0-9]{24}$/i.test(val);

export default function RestaurantMenuScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { items: cartItems, itemCount, addItem, replaceCartWithItem } = useCart();

  const [restaurant, setRestaurant] = useState<CatalogueRestaurantDto | null>(null);
  const [menuGroups, setMenuGroups] = useState<CatalogueMenuGroupDto[]>([]);
  const [isFixtureMode, setIsFixtureMode] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<string>('Popular');
  const [favorite, setFavorite] = useState(false);
  const [detailItem, setDetailItem] = useState<(CatalogueMenuItemDto & { localImage?: ImageSourcePropType }) | null>(null);
  const [detailQty, setDetailQty] = useState(1);

  const loadData = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError(null);

    if (!isObjectId(id)) {
      const fixtureOutlet = POPULAR_OUTLETS_FIXTURE.find(o => o.id === id) ?? POPULAR_OUTLETS_FIXTURE[0];
      setRestaurant({
        _id: fixtureOutlet.id,
        name: fixtureOutlet.name,
        phone: '+94770000000',
        address: 'Belihuloya Campus',
        area: 'Sabra Campus',
        categories: ['Meals', 'Drinks'],
        isActive: true,
        isOpen: fixtureOutlet.isOpen,
        sortOrder: 0,
      });
      setMenuGroups([
        {
          category: 'Meals',
          items: FIXTURE_MENU.filter(i => i.category === 'Meals').map(i => ({
            _id: i._id,
            restaurantId: fixtureOutlet.id,
            name: i.name,
            description: i.description,
            category: i.category,
            price: i.price,
            isAvailable: true,
          })),
        },
        {
          category: 'Drinks',
          items: FIXTURE_MENU.filter(i => i.category === 'Drinks').map(i => ({
            _id: i._id,
            restaurantId: fixtureOutlet.id,
            name: i.name,
            description: i.description,
            category: i.category,
            price: i.price,
            isAvailable: true,
          })),
        },
      ]);
      setIsFixtureMode(true);
      setLoading(false);
      return;
    }

    try {
      const [rest, menu] = await Promise.all([
        catalogueApi.getRestaurantById(id),
        catalogueApi.getRestaurantMenu(id),
      ]);
      setRestaurant(rest);
      setMenuGroups(menu);
      setIsFixtureMode(false);
    } catch (err: any) {
      setError(err?.message ?? 'Could not load restaurant menu.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const tabs = useMemo(() => {
    const cats = menuGroups.map(g => g.category);
    return ['Popular', ...cats];
  }, [menuGroups]);

  const visibleItems = useMemo(() => {
    if (activeTab === 'Popular') {
      return menuGroups.flatMap(g => g.items);
    }
    return menuGroups.find(g => g.category === activeTab)?.items ?? [];
  }, [activeTab, menuGroups]);

  const getCartQty = (menuItemId: string) =>
    cartItems.find(i => i.menuItemId === menuItemId)?.quantity ?? 0;

  const handleAddToCart = (item: CatalogueMenuItemDto, qty = 1) => {
    if (!restaurant) return;
    const payload = {
      menuItemId: item._id,
      restaurantId: restaurant._id,
      restaurantName: restaurant.name,
      name: item.name,
      unitPrice: item.price,
    };
    const res = addItem(payload, qty);
    if (!res.ok && res.conflict) {
      Alert.alert(
        'Start a new basket?',
        'Your basket currently has items from another restaurant. Replace them with this item?',
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Replace basket',
            style: 'destructive',
            onPress: () => replaceCartWithItem(payload, qty),
          },
        ],
      );
    }
  };

  const heroSource: ImageSourcePropType = restaurant?.imageUrl
    ? { uri: restaurant.imageUrl }
    : (POPULAR_OUTLETS_FIXTURE.find(o => o.id === id)?.image ?? FALLBACK_HERO);

  if (loading) {
    return (
      <SafeAreaView style={styles.loadingWrap}>
        <ActivityIndicator size="large" color={Brand.green} />
        <Text style={styles.loadingText}>Loading menu…</Text>
      </SafeAreaView>
    );
  }

  if (error || !restaurant) {
    return (
      <SafeAreaView style={styles.loadingWrap}>
        <Ionicons name="alert-circle-outline" size={36} color={Brand.danger} />
        <Text style={styles.errorTitle}>Couldn&apos;t load menu</Text>
        <Text style={styles.loadingText}>{error ?? 'Restaurant not found.'}</Text>
        <TouchableOpacity style={styles.retryBtn} onPress={() => void loadData()}>
          <Text style={styles.retryBtnText}>Retry</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.backTextBtn} onPress={() => router.back()}>
          <Text style={styles.backTextBtnLabel}>Go back</Text>
        </TouchableOpacity>
      </SafeAreaView>
    );
  }

  return (
    <View style={styles.root}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Full-bleed Hero Image */}
        <View style={styles.heroWrap}>
          <Image source={heroSource} style={styles.heroImage} />
          <SafeAreaView edges={['top']} style={styles.heroOverlay}>
            <TouchableOpacity style={styles.circleBtn} onPress={() => router.back()} accessibilityLabel="Go back">
              <Ionicons name="chevron-back" size={22} color={Brand.ink} />
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.circleBtn}
              onPress={() => setFavorite(v => !v)}
              accessibilityLabel="Toggle favourite"
            >
              <Ionicons
                name={favorite ? 'heart' : 'heart-outline'}
                size={21}
                color={favorite ? Brand.danger : Brand.ink}
              />
            </TouchableOpacity>
          </SafeAreaView>
        </View>

        {/* Rounded Sheet overlapping Hero (Stitch Restaurant Menu) */}
        <View style={styles.sheet}>
          <View style={styles.titleRow}>
            <Text style={styles.restaurantName}>{restaurant.name}</Text>
            {!restaurant.isOpen && (
              <View style={styles.closedBadge}>
                <Text style={styles.closedBadgeText}>Closed</Text>
              </View>
            )}
          </View>

          <Text style={styles.tagsText}>
            {restaurant.categories.length > 0 ? restaurant.categories.join(' • ') : restaurant.area}
          </Text>

          <View style={styles.etaRow}>
            <Ionicons name="time-outline" size={16} color={Brand.inkSoft} />
            <Text style={styles.etaText}>20 – 30 min</Text>
          </View>

          {isFixtureMode && (
            <View style={styles.fixtureBanner}>
              <Text style={styles.fixtureBannerText}>
                Sample menu preview — seed the catalogue or add restaurants in Admin for live menus.
              </Text>
            </View>
          )}

          {/* Category Underline Tabs */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.tabsRow}
            style={styles.tabsScroll}
          >
            {tabs.map(tab => {
              const active = activeTab === tab;
              return (
                <TouchableOpacity
                  key={tab}
                  style={[styles.tabItem, active && styles.tabItemActive]}
                  onPress={() => setActiveTab(tab)}
                >
                  <Text style={[styles.tabText, active && styles.tabTextActive]}>{tab}</Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          {/* Menu Item Rows */}
          {visibleItems.length === 0 ? (
            <View style={styles.emptyWrap}>
              <Text style={styles.emptyText}>No available items in this category right now.</Text>
            </View>
          ) : (
            <View style={styles.itemsList}>
              {visibleItems.map((item, idx) => {
                const fixtureImg = FIXTURE_MENU.find(f => f._id === item._id)?.image;
                const thumbSource: ImageSourcePropType = item.imageUrl
                  ? { uri: item.imageUrl }
                  : (fixtureImg ?? (idx % 2 === 0 ? FALLBACK_BOWL : FALLBACK_BURGER));
                const qtyInCart = getCartQty(item._id);

                return (
                  <TouchableOpacity
                    key={item._id}
                    style={styles.itemRow}
                    activeOpacity={0.8}
                    onPress={() => {
                      setDetailItem({ ...item, localImage: thumbSource });
                      setDetailQty(1);
                    }}
                  >
                    <Image source={thumbSource} style={styles.itemThumb} />
                    <View style={styles.itemBody}>
                      <Text style={styles.itemName} numberOfLines={1}>
                        {item.name}
                      </Text>
                      {item.description ? (
                        <Text style={styles.itemDesc} numberOfLines={2}>
                          {item.description}
                        </Text>
                      ) : null}
                      <Text style={styles.itemPrice}>{formatLkr(item.price)}</Text>
                    </View>
                    <TouchableOpacity
                      style={[styles.addCircle, !restaurant.isOpen && styles.addCircleDisabled]}
                      activeOpacity={0.8}
                      disabled={!restaurant.isOpen}
                      onPress={() => handleAddToCart(item, 1)}
                      accessibilityLabel={`Add ${item.name} to basket`}
                    >
                      {qtyInCart > 0 ? (
                        <Text style={styles.addCircleCount}>{qtyInCart}</Text>
                      ) : (
                        <Ionicons name="add" size={22} color={Brand.surface} />
                      )}
                    </TouchableOpacity>
                  </TouchableOpacity>
                );
              })}
            </View>
          )}
        </View>
      </ScrollView>

      {/* Floating Bottom "View basket" Pill CTA (Stitch Exact Match) */}
      <SafeAreaView edges={['bottom']} style={styles.bottomBar}>
        <TouchableOpacity
          style={styles.basketBtn}
          activeOpacity={0.9}
          onPress={() => router.push('/(customer)/(tabs)/cart')}
        >
          <View style={styles.basketSpacer} />
          <Text style={styles.basketText}>
            {itemCount > 0 ? `View basket (${itemCount})` : 'View basket'}
          </Text>
          <Ionicons name="chevron-forward" size={18} color={Brand.surface} />
        </TouchableOpacity>
      </SafeAreaView>

      {/* Item Detail Modal */}
      <Modal
        visible={Boolean(detailItem)}
        transparent
        animationType="fade"
        onRequestClose={() => setDetailItem(null)}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setDetailItem(null)}>
          <Pressable style={styles.modalSheet} onPress={e => e.stopPropagation()}>
            {detailItem && (
              <>
                <Image
                  source={detailItem.imageUrl ? { uri: detailItem.imageUrl } : (detailItem.localImage ?? FALLBACK_BOWL)}
                  style={styles.modalHero}
                />
                <Text style={styles.modalTitle}>{detailItem.name}</Text>
                <Text style={styles.modalPrice}>{formatLkr(detailItem.price)}</Text>
                {detailItem.description ? (
                  <Text style={styles.modalDesc}>{detailItem.description}</Text>
                ) : null}

                <View style={styles.qtyRow}>
                  <TouchableOpacity
                    style={styles.qtyBtn}
                    onPress={() => setDetailQty(q => Math.max(1, q - 1))}
                  >
                    <Ionicons name="remove" size={18} color={Brand.ink} />
                  </TouchableOpacity>
                  <Text style={styles.qtyText}>{detailQty}</Text>
                  <TouchableOpacity
                    style={styles.qtyBtn}
                    onPress={() => setDetailQty(q => Math.min(20, q + 1))}
                  >
                    <Ionicons name="add" size={18} color={Brand.ink} />
                  </TouchableOpacity>
                </View>

                <TouchableOpacity
                  style={[styles.modalAddBtn, !restaurant.isOpen && styles.addCircleDisabled]}
                  disabled={!restaurant.isOpen}
                  onPress={() => {
                    handleAddToCart(detailItem, detailQty);
                    setDetailItem(null);
                  }}
                >
                  <Text style={styles.modalAddText}>
                    Add to basket • {formatLkr(detailItem.price * detailQty)}
                  </Text>
                </TouchableOpacity>
              </>
            )}
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: Brand.surface,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingBottom: 110,
  },
  loadingWrap: {
    flex: 1,
    backgroundColor: Brand.cream,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 10,
  },
  loadingText: {
    fontFamily: Font.medium,
    fontSize: 14,
    color: Brand.inkSoft,
    textAlign: 'center',
  },
  errorTitle: {
    fontFamily: Font.extrabold,
    fontSize: 18,
    color: Brand.ink,
  },
  retryBtn: {
    marginTop: 6,
    backgroundColor: Brand.green,
    paddingHorizontal: 20,
    paddingVertical: 11,
    borderRadius: 999,
  },
  retryBtnText: {
    fontFamily: Font.bold,
    fontSize: 14,
    color: Brand.surface,
  },
  backTextBtn: {
    paddingVertical: 8,
  },
  backTextBtnLabel: {
    fontFamily: Font.semibold,
    fontSize: 13.5,
    color: Brand.inkSoft,
  },
  heroWrap: {
    width: '100%',
    height: 270,
    backgroundColor: Brand.creamDeep,
    position: 'relative',
  },
  heroImage: {
    width: '100%',
    height: '100%',
    resizeMode: 'cover',
  },
  heroOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingTop: 10,
  },
  circleBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: 'rgba(255, 255, 255, 0.94)',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.12,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  sheet: {
    marginTop: -28,
    backgroundColor: Brand.surface,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 22,
    paddingTop: 22,
    minHeight: 500,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  restaurantName: {
    fontFamily: Font.extrabold,
    fontSize: 27,
    color: Brand.ink,
    letterSpacing: -0.6,
    flex: 1,
  },
  closedBadge: {
    backgroundColor: Brand.dangerTint,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  closedBadgeText: {
    fontFamily: Font.bold,
    fontSize: 11.5,
    color: Brand.danger,
  },
  tagsText: {
    fontFamily: Font.medium,
    fontSize: 14,
    color: Brand.inkSoft,
    marginTop: 4,
  },
  etaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 8,
  },
  etaText: {
    fontFamily: Font.medium,
    fontSize: 14,
    color: Brand.ink,
  },
  fixtureBanner: {
    marginTop: 14,
    backgroundColor: '#FEF3C7',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  fixtureBannerText: {
    fontFamily: Font.medium,
    fontSize: 12,
    color: '#92400E',
  },
  tabsScroll: {
    marginTop: 18,
    borderBottomWidth: 1,
    borderBottomColor: '#EFECE6',
  },
  tabsRow: {
    gap: 24,
    paddingRight: 16,
  },
  tabItem: {
    paddingBottom: 11,
    borderBottomWidth: 2.5,
    borderBottomColor: 'transparent',
  },
  tabItemActive: {
    borderBottomColor: Brand.green,
  },
  tabText: {
    fontFamily: Font.semibold,
    fontSize: 15,
    color: Brand.inkMuted,
  },
  tabTextActive: {
    fontFamily: Font.bold,
    color: Brand.green,
  },
  itemsList: {
    marginTop: 16,
    gap: 20,
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  itemThumb: {
    width: 82,
    height: 76,
    borderRadius: 16,
    backgroundColor: Brand.creamDeep,
    resizeMode: 'cover',
  },
  itemBody: {
    flex: 1,
    gap: 3,
  },
  itemName: {
    fontFamily: Font.extrabold,
    fontSize: 16,
    color: Brand.ink,
    letterSpacing: -0.2,
  },
  itemDesc: {
    fontFamily: Font.regular,
    fontSize: 12.5,
    color: Brand.inkSoft,
    lineHeight: 17,
  },
  itemPrice: {
    fontFamily: Font.bold,
    fontSize: 13.5,
    color: Brand.green,
    marginTop: 2,
  },
  addCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: Brand.amber,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: Brand.amberDeep,
    shadowOpacity: 0.25,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  addCircleDisabled: {
    opacity: 0.4,
  },
  addCircleCount: {
    fontFamily: Font.extrabold,
    fontSize: 14,
    color: Brand.surface,
  },
  emptyWrap: {
    paddingVertical: 32,
    alignItems: 'center',
  },
  emptyText: {
    fontFamily: Font.medium,
    fontSize: 14,
    color: Brand.inkSoft,
  },
  bottomBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 22,
    paddingTop: 10,
    paddingBottom: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.96)',
  },
  basketBtn: {
    backgroundColor: Brand.green,
    borderRadius: 999,
    height: 54,
    paddingHorizontal: 22,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    shadowColor: Brand.greenDark,
    shadowOpacity: 0.22,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
  basketSpacer: {
    width: 18,
  },
  basketText: {
    fontFamily: Font.bold,
    fontSize: 16,
    color: Brand.surface,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    justifyContent: 'center',
    padding: 22,
  },
  modalSheet: {
    backgroundColor: Brand.surface,
    borderRadius: 24,
    padding: 20,
    gap: 10,
  },
  modalHero: {
    width: '100%',
    height: 170,
    borderRadius: 16,
    marginBottom: 4,
    resizeMode: 'cover',
  },
  modalTitle: {
    fontFamily: Font.extrabold,
    fontSize: 20,
    color: Brand.ink,
  },
  modalPrice: {
    fontFamily: Font.bold,
    fontSize: 16,
    color: Brand.green,
  },
  modalDesc: {
    fontFamily: Font.regular,
    fontSize: 13.5,
    color: Brand.inkSoft,
    lineHeight: 20,
  },
  qtyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 20,
    marginVertical: 8,
  },
  qtyBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: Brand.creamDeep,
    alignItems: 'center',
    justifyContent: 'center',
  },
  qtyText: {
    fontFamily: Font.extrabold,
    fontSize: 18,
    color: Brand.ink,
    minWidth: 28,
    textAlign: 'center',
  },
  modalAddBtn: {
    backgroundColor: Brand.green,
    borderRadius: 999,
    paddingVertical: 14,
    alignItems: 'center',
  },
  modalAddText: {
    fontFamily: Font.bold,
    fontSize: 15,
    color: Brand.surface,
  },
});
