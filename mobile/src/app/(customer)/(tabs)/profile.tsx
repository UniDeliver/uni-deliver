import React, { useCallback, useMemo, useState } from 'react';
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
  type ImageSourcePropType,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { DROP_OFF_POINTS, type DropOffPointId } from '@unideliver/shared';
import { authApi } from '@/api/auth.api';
import { ordersApi } from '@/api/orders.api';
import { useAuth } from '@/features/auth';
import { Brand, Font } from '@/theme/brand';

type AvatarChoice =
  | { id: 'student-1'; label: string; image: ImageSourcePropType }
  | { id: 'student-2'; label: string; image: ImageSourcePropType }
  | { id: 'initials'; label: string; image: null };

const AVATAR_CHOICES: AvatarChoice[] = [
  {
    id: 'student-1',
    label: 'Campus Portrait',
    image: require('../../../../assets/images/home/profile-avatar.jpg'),
  },
  {
    id: 'student-2',
    label: 'Casual Portrait',
    image: require('../../../../assets/images/home/avatar.jpg'),
  },
  {
    id: 'initials',
    label: 'Initials',
    image: null,
  },
];

export default function CustomerProfileScreen() {
  const { user, refreshUser, signOut } = useAuth();
  const router = useRouter();

  const [orderCount, setOrderCount] = useState<number | null>(null);
  const [avatarId, setAvatarId] = useState<AvatarChoice['id']>('student-1');

  // Modals
  const [editOpen, setEditOpen] = useState(false);
  const [photoOpen, setPhotoOpen] = useState(false);
  const [spotsOpen, setSpotsOpen] = useState(false);

  // Add saved address form state
  const [addrLabel, setAddrLabel] = useState('');
  const [addrLine1, setAddrLine1] = useState('');
  const [addrInstructions, setAddrInstructions] = useState('');
  const [addrError, setAddrError] = useState<string | null>(null);

  // Edit profile form state
  const [name, setName] = useState(user?.name ?? '');
  const [email, setEmail] = useState(user?.email ?? '');
  const [dropOffPoint, setDropOffPoint] = useState<DropOffPointId | undefined>(
    (user?.dropOffPoint as DropOffPointId | undefined) ?? undefined,
  );
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      (async () => {
        try {
          const res = await ordersApi.listMine({ page: 1, limit: 1 });
          if (active) setOrderCount(res.meta.total);
        } catch {
          // Leave null if offline
        }
      })();
      return () => {
        active = false;
      };
    }, []),
  );

  const activeAvatar = useMemo(
    () => AVATAR_CHOICES.find(a => a.id === avatarId) ?? AVATAR_CHOICES[0],
    [avatarId],
  );

  const activeDropOffLabel = useMemo(() => {
    const match = DROP_OFF_POINTS.find(p => p.id === user?.dropOffPoint);
    return match?.label ?? 'Campus Hub';
  }, [user?.dropOffPoint]);

  const initials = useMemo(() => {
    const raw = (user?.name || 'U').trim();
    return raw
      .split(/\s+/)
      .slice(0, 2)
      .map(p => p[0]?.toUpperCase() ?? '')
      .join('');
  }, [user?.name]);

  const openEditModal = () => {
    setName(user?.name ?? '');
    setEmail(user?.email ?? '');
    setDropOffPoint((user?.dropOffPoint as DropOffPointId | undefined) ?? undefined);
    setErrorMsg(null);
    setStatusMsg(null);
    setEditOpen(true);
  };

  const handleSaveProfile = async () => {
    setStatusMsg(null);
    setErrorMsg(null);
    if (name.trim().length < 2) {
      setErrorMsg('Name must be at least 2 characters.');
      return;
    }
    setSaving(true);
    try {
      await authApi.updateMe({
        name: name.trim(),
        email: email.trim(),
        ...(dropOffPoint ? { dropOffPoint } : {}),
      });
      await refreshUser();
      setStatusMsg('Profile updated.');
      setEditOpen(false);
    } catch (err: any) {
      setErrorMsg(err?.message ?? 'Could not save profile.');
    } finally {
      setSaving(false);
    }
  };

  const handleQuickSelectSpot = async (pointId: DropOffPointId) => {
    setSaving(true);
    try {
      await authApi.updateMe({
        name: user?.name || 'Campus Customer',
        dropOffPoint: pointId,
      });
      await refreshUser();
      setSpotsOpen(false);
    } catch {
      setSpotsOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const handleAddSavedAddress = async () => {
    setAddrError(null);
    if (addrLabel.trim().length < 2 || addrLine1.trim().length < 3) {
      setAddrError('Enter a label (e.g. Hostel B) and room/building details.');
      return;
    }
    setSaving(true);
    try {
      await authApi.addAddress({
        label: addrLabel.trim(),
        addressLine1: addrLine1.trim(),
        instructions: addrInstructions.trim() || undefined,
        isDefault: (user?.addresses?.length ?? 0) === 0,
      });
      await refreshUser();
      setAddrLabel('');
      setAddrLine1('');
      setAddrInstructions('');
      setStatusMsg('Saved campus address added.');
    } catch (err: any) {
      setAddrError(err?.message ?? 'Could not save address.');
    } finally {
      setSaving(false);
    }
  };

  const handleSetDefaultAddress = async (addressId: string) => {
    setSaving(true);
    try {
      await authApi.updateAddress(addressId, { isDefault: true });
      await refreshUser();
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteAddress = async (addressId: string) => {
    setSaving(true);
    try {
      await authApi.deleteAddress(addressId);
      await refreshUser();
    } finally {
      setSaving(false);
    }
  };

  const handleLogout = async () => {
    await signOut();
    router.replace('/(auth)/welcome');
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        {/* Stitch Account Hub Header */}
        <View style={styles.titleRow}>
          <View>
            <Text style={styles.eyebrow}>ACCOUNT HUB</Text>
            <Text style={styles.pageTitle}>Profile &amp; Settings</Text>
          </View>
          <TouchableOpacity
            style={styles.tuneBtn}
            activeOpacity={0.75}
            onPress={openEditModal}
            accessibilityLabel="Edit profile"
          >
            <Ionicons name="create-outline" size={20} color={Brand.greenDark} />
          </TouchableOpacity>
        </View>

        {statusMsg ? (
          <View style={styles.toastSuccess}>
            <Ionicons name="checkmark-circle" size={16} color={Brand.success} />
            <Text style={styles.toastSuccessText}>{statusMsg}</Text>
          </View>
        ) : null}

        {/* Deep Forest Green Identity Card (Stitch Design) */}
        <View style={styles.heroCard}>
          <View style={styles.heroTop}>
            <TouchableOpacity
              style={styles.heroAvatarWrap}
              activeOpacity={0.85}
              onPress={() => setPhotoOpen(true)}
              accessibilityLabel="Change profile photo"
            >
              {activeAvatar.image ? (
                <Image source={activeAvatar.image} style={styles.heroAvatar} />
              ) : (
                <View style={styles.heroInitials}>
                  <Text style={styles.heroInitialsText}>{initials}</Text>
                </View>
              )}
              <View style={styles.cameraBadge}>
                <Ionicons name="camera" size={12} color="#1F6C3A" />
              </View>
            </TouchableOpacity>

            <View style={styles.heroIdentity}>
              <Text style={styles.heroName} numberOfLines={1}>
                {user?.name || 'Campus Student'}
              </Text>
              <Text style={styles.heroPhone} numberOfLines={1}>
                {user?.phone || '+94 7X XXX XXXX'}
              </Text>
            </View>
          </View>

          <TouchableOpacity style={styles.emailPill} activeOpacity={0.8} onPress={openEditModal}>
            <Ionicons name="mail-open-outline" size={14} color={Brand.greenTint} />
            <Text style={styles.emailPillText} numberOfLines={1}>
              {user?.email || 'Add your university email'}
            </Text>
          </TouchableOpacity>

          <View style={styles.statsRow}>
            <TouchableOpacity
              style={styles.statTile}
              activeOpacity={0.8}
              onPress={() => router.push('/(customer)/(tabs)/orders')}
            >
              <Text style={styles.statLabel}>Orders</Text>
              <Text style={styles.statValue}>{orderCount !== null ? orderCount : '–'}</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.statTile}
              activeOpacity={0.8}
              onPress={() => setSpotsOpen(true)}
            >
              <Text style={[styles.statLabel, { color: '#FFB95F' }]}>Drop-off</Text>
              <Text style={styles.statValueSmall} numberOfLines={1}>
                {activeDropOffLabel.split(' ')[0]}
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Account & Profile Section */}
        <View style={styles.sectionBlock}>
          <Text style={styles.sectionLabel}>ACCOUNT</Text>
          <View style={styles.menuCard}>
            <TouchableOpacity style={styles.menuRow} activeOpacity={0.75} onPress={openEditModal}>
              <View style={styles.menuIconBox}>
                <Ionicons name="person-outline" size={20} color={Brand.greenDark} />
              </View>
              <View style={styles.menuCopy}>
                <Text style={styles.menuTitle}>Edit Profile</Text>
                <Text style={styles.menuSub} numberOfLines={1}>
                  Update name, email &amp; default drop-off
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={17} color={Brand.inkMuted} />
            </TouchableOpacity>

            <View style={styles.divider} />

            <TouchableOpacity style={styles.menuRow} activeOpacity={0.75} onPress={() => setPhotoOpen(true)}>
              <View style={styles.menuIconBox}>
                <Ionicons name="camera-outline" size={20} color={Brand.greenDark} />
              </View>
              <View style={styles.menuCopy}>
                <Text style={styles.menuTitle}>Profile Photo</Text>
                <Text style={styles.menuSub} numberOfLines={1}>
                  {activeAvatar.label}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={17} color={Brand.inkMuted} />
            </TouchableOpacity>

            <View style={styles.divider} />

            <TouchableOpacity style={styles.menuRow} activeOpacity={0.75} onPress={() => setSpotsOpen(true)}>
              <View style={styles.menuIconBox}>
                <Ionicons name="location-outline" size={20} color="#1F6C3A" />
              </View>
              <View style={styles.menuCopy}>
                <Text style={styles.menuTitle}>Saved Campus Spots</Text>
                <Text style={styles.menuSub} numberOfLines={1}>
                  {activeDropOffLabel}
                  {(user?.addresses?.length ?? 0) > 0 ? ` • ${user?.addresses?.length} saved` : ''}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={17} color={Brand.inkMuted} />
            </TouchableOpacity>
          </View>
        </View>

        {/* Support Section */}
        <View style={styles.sectionBlock}>
          <Text style={styles.sectionLabel}>SUPPORT</Text>
          <View style={styles.menuCard}>
            <TouchableOpacity
              style={styles.menuRow}
              activeOpacity={0.75}
              onPress={() => router.push('/(customer)/(tabs)/feedback')}
            >
              <View style={styles.menuIconBox}>
                <Ionicons name="headset-outline" size={20} color={Brand.inkSoft} />
              </View>
              <View style={styles.menuCopy}>
                <Text style={styles.menuTitle}>Help Center &amp; Feedback</Text>
                <Text style={styles.menuSub} numberOfLines={1}>
                  Submit issues &amp; view support replies
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={17} color={Brand.inkMuted} />
            </TouchableOpacity>
          </View>
        </View>

        {/* Log Out */}
        <TouchableOpacity style={styles.logoutBtn} activeOpacity={0.85} onPress={handleLogout}>
          <Ionicons name="log-out-outline" size={20} color="#93000A" />
          <Text style={styles.logoutText}>Log Out of Uni Deliver</Text>
        </TouchableOpacity>
      </ScrollView>

      {/* Edit Profile Modal */}
      <Modal visible={editOpen} transparent animationType="fade" onRequestClose={() => setEditOpen(false)}>
        <Pressable style={styles.modalBackdrop} onPress={() => setEditOpen(false)}>
          <Pressable style={styles.modalSheet} onPress={e => e.stopPropagation()}>
            <Text style={styles.modalTitle}>Edit Profile</Text>
            <Text style={styles.modalSub}>Update your name, email, and campus drop-off point.</Text>

            {errorMsg ? <Text style={styles.errorText}>{errorMsg}</Text> : null}

            <Text style={styles.fieldLabel}>Full Name</Text>
            <TextInput
              style={styles.input}
              value={name}
              onChangeText={setName}
              placeholder="Your full name"
              placeholderTextColor={Brand.inkMuted}
            />

            <Text style={styles.fieldLabel}>Email</Text>
            <TextInput
              style={styles.input}
              value={email}
              onChangeText={setEmail}
              placeholder="you@std.sab.ac.lk"
              placeholderTextColor={Brand.inkMuted}
              autoCapitalize="none"
              keyboardType="email-address"
            />

            <Text style={styles.fieldLabel}>Default Campus Drop-off</Text>
            <View style={styles.chipWrap}>
              {DROP_OFF_POINTS.map(point => {
                const active = dropOffPoint === point.id;
                return (
                  <TouchableOpacity
                    key={point.id}
                    style={[styles.chip, active && styles.chipActive]}
                    onPress={() => setDropOffPoint(point.id)}
                  >
                    <Text style={[styles.chipText, active && styles.chipTextActive]}>{point.label}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <View style={styles.modalActions}>
              <TouchableOpacity style={styles.cancelBtn} onPress={() => setEditOpen(false)}>
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.saveBtn, saving && styles.btnDisabled]}
                disabled={saving}
                onPress={handleSaveProfile}
              >
                <Text style={styles.saveBtnText}>{saving ? 'Saving…' : 'Save Changes'}</Text>
              </TouchableOpacity>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Change Photo Modal */}
      <Modal visible={photoOpen} transparent animationType="fade" onRequestClose={() => setPhotoOpen(false)}>
        <Pressable style={styles.modalBackdrop} onPress={() => setPhotoOpen(false)}>
          <Pressable style={styles.modalSheet} onPress={e => e.stopPropagation()}>
            <Text style={styles.modalTitle}>Change Profile Photo</Text>
            <View style={styles.photoGrid}>
              {AVATAR_CHOICES.map(choice => {
                const selected = choice.id === avatarId;
                return (
                  <TouchableOpacity
                    key={choice.id}
                    style={[styles.photoOption, selected && styles.photoOptionActive]}
                    onPress={() => {
                      setAvatarId(choice.id);
                      setPhotoOpen(false);
                    }}
                  >
                    {choice.image ? (
                      <Image source={choice.image} style={styles.photoThumb} />
                    ) : (
                      <View style={styles.photoThumbInitials}>
                        <Text style={styles.photoThumbInitialsText}>{initials}</Text>
                      </View>
                    )}
                    <Text style={[styles.photoOptionLabel, selected && styles.photoOptionLabelActive]}>
                      {choice.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            <TouchableOpacity style={styles.cancelBtnFull} onPress={() => setPhotoOpen(false)}>
              <Text style={styles.cancelBtnText}>Cancel</Text>
            </TouchableOpacity>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Saved Campus Spots & Addresses Modal */}
      <Modal visible={spotsOpen} transparent animationType="fade" onRequestClose={() => setSpotsOpen(false)}>
        <Pressable style={styles.modalBackdrop} onPress={() => setSpotsOpen(false)}>
          <Pressable style={styles.modalSheet} onPress={e => e.stopPropagation()}>
            <ScrollView style={{ maxHeight: 520 }} showsVerticalScrollIndicator={false}>
              <View style={{ gap: 12 }}>
                <Text style={styles.modalTitle}>Saved Campus Spots</Text>
                <Text style={styles.modalSub}>
                  Save hostel, building, and room delivery instructions or pick your default campus hub.
                </Text>

                {(user?.addresses?.length ?? 0) > 0 && (
                  <View style={styles.spotList}>
                    <Text style={styles.fieldLabel}>YOUR SAVED ADDRESSES</Text>
                    {user!.addresses!.map(addr => {
                      const addrId = addr._id ?? addr.id ?? addr.label;
                      return (
                        <View
                          key={addrId}
                          style={[styles.savedAddrCard, addr.isDefault && styles.spotRowActive]}
                        >
                          <View style={{ flex: 1, gap: 2 }}>
                            <Text style={styles.spotRowTextActive}>
                              {addr.label} {addr.isDefault ? '• Default' : ''}
                            </Text>
                            <Text style={styles.modalSub}>{addr.addressLine1}</Text>
                            {addr.instructions ? (
                              <Text style={styles.addrInstrText}>“{addr.instructions}”</Text>
                            ) : null}
                          </View>
                          <View style={styles.savedAddrActions}>
                            {!addr.isDefault && (
                              <TouchableOpacity
                                disabled={saving}
                                onPress={() => void handleSetDefaultAddress(addrId)}
                              >
                                <Ionicons name="star-outline" size={18} color={Brand.green} />
                              </TouchableOpacity>
                            )}
                            <TouchableOpacity
                              disabled={saving}
                              onPress={() => void handleDeleteAddress(addrId)}
                            >
                              <Ionicons name="trash-outline" size={18} color={Brand.danger} />
                            </TouchableOpacity>
                          </View>
                        </View>
                      );
                    })}
                  </View>
                )}

                <View style={styles.addAddrBox}>
                  <Text style={styles.fieldLabel}>ADD NEW HOSTEL / ROOM SPOT</Text>
                  {addrError ? <Text style={styles.errorText}>{addrError}</Text> : null}
                  <TextInput
                    style={styles.input}
                    value={addrLabel}
                    onChangeText={setAddrLabel}
                    placeholder="Label (e.g. Hostel B, IT Lab)"
                    placeholderTextColor={Brand.inkMuted}
                  />
                  <TextInput
                    style={styles.input}
                    value={addrLine1}
                    onChangeText={setAddrLine1}
                    placeholder="Hostel / Building / Room (e.g. Hostel B, Room 204)"
                    placeholderTextColor={Brand.inkMuted}
                  />
                  <TextInput
                    style={styles.input}
                    value={addrInstructions}
                    onChangeText={setAddrInstructions}
                    placeholder="Delivery instructions (e.g. Call at main gate)"
                    placeholderTextColor={Brand.inkMuted}
                  />
                  <TouchableOpacity
                    style={[styles.saveBtn, { alignItems: 'center' }, saving && styles.btnDisabled]}
                    disabled={saving}
                    onPress={() => void handleAddSavedAddress()}
                  >
                    <Text style={styles.saveBtnText}>{saving ? 'Saving…' : '+ Save Address'}</Text>
                  </TouchableOpacity>
                </View>

                <Text style={styles.fieldLabel}>PRIMARY CAMPUS DROP-OFF POINT</Text>
                <View style={styles.spotList}>
                  {DROP_OFF_POINTS.map(point => {
                    const isSelected = user?.dropOffPoint === point.id;
                    return (
                      <TouchableOpacity
                        key={point.id}
                        style={[styles.spotRow, isSelected && styles.spotRowActive]}
                        disabled={saving}
                        onPress={() => handleQuickSelectSpot(point.id)}
                      >
                        <Ionicons
                          name={isSelected ? 'radio-button-on' : 'radio-button-off'}
                          size={18}
                          color={isSelected ? Brand.green : Brand.inkMuted}
                        />
                        <Text style={[styles.spotRowText, isSelected && styles.spotRowTextActive]}>
                          {point.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                <TouchableOpacity style={styles.cancelBtnFull} onPress={() => setSpotsOpen(false)}>
                  <Text style={styles.cancelBtnText}>Close</Text>
                </TouchableOpacity>
              </View>
            </ScrollView>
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
    paddingHorizontal: 22,
    paddingTop: 18,
    paddingBottom: 42,
    gap: 26,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  eyebrow: {
    fontFamily: Font.bold,
    fontSize: 11,
    color: Brand.amberDeep,
    letterSpacing: 1,
  },
  pageTitle: {
    fontFamily: Font.extrabold,
    fontSize: 25,
    color: Brand.greenDark,
    letterSpacing: -0.5,
    marginTop: 3,
  },
  tuneBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: Brand.creamDeep,
    alignItems: 'center',
    justifyContent: 'center',
  },
  toastSuccess: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 16,
    backgroundColor: Brand.successTint,
  },
  toastSuccessText: {
    fontFamily: Font.semibold,
    fontSize: 13.5,
    color: Brand.success,
  },
  heroCard: {
    backgroundColor: Brand.greenDark,
    borderRadius: 26,
    padding: 22,
    gap: 18,
    shadowColor: Brand.greenDark,
    shadowOpacity: 0.16,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 4,
  },
  heroTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
  },
  heroAvatarWrap: {
    position: 'relative',
  },
  heroAvatar: {
    width: 68,
    height: 68,
    borderRadius: 20,
    resizeMode: 'cover',
  },
  heroInitials: {
    width: 68,
    height: 68,
    borderRadius: 20,
    backgroundColor: Brand.green,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroInitialsText: {
    fontFamily: Font.extrabold,
    fontSize: 24,
    color: Brand.surface,
  },
  cameraBadge: {
    position: 'absolute',
    bottom: -4,
    right: -4,
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: '#A4F1B2',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2.5,
    borderColor: Brand.greenDark,
  },
  heroIdentity: {
    flex: 1,
    gap: 4,
  },
  heroName: {
    fontFamily: Font.extrabold,
    fontSize: 21,
    color: Brand.surface,
    letterSpacing: -0.3,
  },
  heroPhone: {
    fontFamily: Font.semibold,
    fontSize: 13.5,
    color: '#B6EFD3',
  },
  emailPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    maxWidth: '100%',
  },
  emailPillText: {
    fontFamily: Font.semibold,
    fontSize: 12.5,
    color: '#E6F5EC',
  },
  statsRow: {
    flexDirection: 'row',
    gap: 12,
  },
  statTile: {
    flex: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderRadius: 18,
    paddingVertical: 13,
    paddingHorizontal: 12,
    alignItems: 'center',
    gap: 4,
  },
  statLabel: {
    fontFamily: Font.semibold,
    fontSize: 11.5,
    color: '#9BD2B7',
  },
  statValue: {
    fontFamily: Font.extrabold,
    fontSize: 19,
    color: Brand.surface,
  },
  statValueSmall: {
    fontFamily: Font.bold,
    fontSize: 14.5,
    color: Brand.surface,
  },
  sectionBlock: {
    gap: 10,
  },
  sectionLabel: {
    fontFamily: Font.bold,
    fontSize: 11,
    color: Brand.inkSoft,
    letterSpacing: 0.9,
    paddingHorizontal: 4,
  },
  menuCard: {
    backgroundColor: Brand.surface,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: '#E8E5DF',
    overflow: 'hidden',
    shadowColor: Brand.green,
    shadowOpacity: 0.04,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 1,
  },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 18,
    paddingVertical: 17,
  },
  menuIconBox: {
    width: 42,
    height: 42,
    borderRadius: 13,
    backgroundColor: Brand.creamDeep,
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuCopy: {
    flex: 1,
    gap: 3,
  },
  menuTitle: {
    fontFamily: Font.bold,
    fontSize: 15.5,
    color: Brand.ink,
  },
  menuSub: {
    fontFamily: Font.regular,
    fontSize: 12.5,
    color: Brand.inkSoft,
  },
  divider: {
    height: 1,
    backgroundColor: Brand.creamDeep,
    marginHorizontal: 18,
  },
  logoutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#FFDAD6',
    borderRadius: 20,
    paddingVertical: 16,
    marginTop: 4,
  },
  logoutText: {
    fontFamily: Font.bold,
    fontSize: 15,
    color: '#93000A',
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
    padding: 22,
    gap: 12,
  },
  modalTitle: {
    fontFamily: Font.extrabold,
    fontSize: 18,
    color: Brand.greenDark,
  },
  modalSub: {
    fontFamily: Font.regular,
    fontSize: 13,
    color: Brand.inkSoft,
  },
  errorText: {
    fontFamily: Font.semibold,
    fontSize: 12.5,
    color: Brand.danger,
  },
  fieldLabel: {
    fontFamily: Font.semibold,
    fontSize: 12,
    color: Brand.inkSoft,
    marginTop: 4,
  },
  input: {
    backgroundColor: Brand.cream,
    borderWidth: 1,
    borderColor: Brand.border,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontFamily: Font.regular,
    fontSize: 14.5,
    color: Brand.ink,
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: Brand.cream,
    borderWidth: 1,
    borderColor: Brand.border,
  },
  chipActive: {
    backgroundColor: '#E5F4EA',
    borderColor: Brand.green,
  },
  chipText: {
    fontFamily: Font.medium,
    fontSize: 12,
    color: Brand.inkSoft,
  },
  chipTextActive: {
    fontFamily: Font.bold,
    color: Brand.green,
  },
  modalActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
    marginTop: 10,
  },
  cancelBtn: {
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderRadius: 999,
    backgroundColor: Brand.creamDeep,
  },
  cancelBtnFull: {
    marginTop: 6,
    paddingVertical: 12,
    borderRadius: 999,
    backgroundColor: Brand.creamDeep,
    alignItems: 'center',
  },
  cancelBtnText: {
    fontFamily: Font.semibold,
    fontSize: 13.5,
    color: Brand.inkSoft,
  },
  saveBtn: {
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: 999,
    backgroundColor: Brand.green,
  },
  saveBtnText: {
    fontFamily: Font.bold,
    fontSize: 13.5,
    color: Brand.surface,
  },
  btnDisabled: {
    opacity: 0.5,
  },
  photoGrid: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 10,
    marginTop: 4,
  },
  photoOption: {
    flex: 1,
    alignItems: 'center',
    padding: 12,
    borderRadius: 16,
    backgroundColor: Brand.cream,
    borderWidth: 1.5,
    borderColor: 'transparent',
    gap: 8,
  },
  photoOptionActive: {
    backgroundColor: '#E5F4EA',
    borderColor: Brand.green,
  },
  photoThumb: {
    width: 56,
    height: 56,
    borderRadius: 28,
    resizeMode: 'cover',
  },
  photoThumbInitials: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: Brand.greenDark,
    alignItems: 'center',
    justifyContent: 'center',
  },
  photoThumbInitialsText: {
    fontFamily: Font.bold,
    fontSize: 18,
    color: Brand.surface,
  },
  photoOptionLabel: {
    fontFamily: Font.medium,
    fontSize: 11.5,
    color: Brand.inkSoft,
    textAlign: 'center',
  },
  photoOptionLabelActive: {
    fontFamily: Font.bold,
    color: Brand.green,
  },
  spotList: {
    marginTop: 4,
    gap: 10,
  },
  spotRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 14,
    backgroundColor: Brand.cream,
    borderWidth: 1,
    borderColor: Brand.border,
  },
  spotRowActive: {
    backgroundColor: '#E5F4EA',
    borderColor: Brand.green,
  },
  spotRowText: {
    fontFamily: Font.medium,
    fontSize: 14.5,
    color: Brand.ink,
  },
  spotRowTextActive: {
    fontFamily: Font.bold,
    color: Brand.green,
  },
  savedAddrCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: 14,
    backgroundColor: Brand.cream,
    borderWidth: 1,
    borderColor: Brand.border,
  },
  savedAddrActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  addrInstrText: {
    fontFamily: Font.regular,
    fontSize: 12,
    color: Brand.inkMuted,
    fontStyle: 'italic',
  },
  addAddrBox: {
    gap: 8,
    paddingTop: 4,
  },
});
