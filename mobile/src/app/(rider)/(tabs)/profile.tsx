import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { PrimaryButton } from '@/components/auth/Buttons';
import { useAuth } from '@/features/auth';
import { RiderScreenHeading } from '@/features/rider/RiderPresentation';
import { Brand, Font, Radius } from '@/theme/brand';

export default function RiderProfileScreen() {
  const { user, signOut } = useAuth();
  const router = useRouter();
  const initials = (user?.name || 'R')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map(part => part[0]?.toUpperCase() ?? '')
    .join('');
  const isAvailable = user?.rider?.isAvailable === true;
  let availabilityLabel = 'Availability not provided';
  if (user?.rider) {
    availabilityLabel = isAvailable ? 'Available for requests' : 'Not available for requests';
  }

  const handleSignOut = async () => {
    await signOut();
    router.replace('/(auth)/welcome');
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        <RiderScreenHeading
          eyebrow="YOUR ACCOUNT"
          title="Rider profile"
          subtitle="Your registered rider details."
        />

        <View style={styles.profileCard}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{initials}</Text>
          </View>
          <Text style={styles.name}>{user?.name || 'Name not provided'}</Text>
          <View style={[styles.availabilityPill, !isAvailable && styles.unavailablePill]}>
            <View style={[styles.statusDot, !isAvailable && styles.unavailableDot]} />
            <Text style={[styles.availabilityText, !isAvailable && styles.unavailableText]}>
              {availabilityLabel}
            </Text>
          </View>
          <Text style={styles.availabilityNote}>
            Availability is managed by the delivery service. It cannot be changed in the app.
          </Text>
        </View>

        <View style={styles.detailsCard}>
          <Text style={styles.sectionTitle}>Rider details</Text>
          <ProfileRow
            icon="call-outline"
            label="Phone number"
            value={user?.phone || 'Not provided'}
          />
          <View style={styles.divider} />
          <ProfileRow
            icon="bicycle-outline"
            label="Vehicle number"
            value={user?.rider?.vehicleNo || 'Not registered'}
          />
        </View>

        <View style={styles.signOut}>
          <PrimaryButton
            label="Sign out"
            icon="arrow-right"
            onPress={() => { void handleSignOut(); }}
          />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function ProfileRow({
  icon,
  label,
  value,
}: {
  icon: 'call-outline' | 'bicycle-outline';
  label: string;
  value: string;
}) {
  return (
    <View style={styles.profileRow}>
      <View style={styles.rowIcon}>
        <Ionicons name={icon} size={19} color={Brand.green} />
      </View>
      <View style={styles.rowCopy}>
        <Text style={styles.rowLabel}>{label}</Text>
        <Text style={styles.rowValue}>{value}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: Brand.cream },
  content: {
    padding: 16,
    paddingBottom: 32,
  },
  profileCard: {
    alignItems: 'center',
    backgroundColor: Brand.green,
    borderRadius: Radius.card,
    marginBottom: 16,
    padding: 24,
  },
  avatar: {
    alignItems: 'center',
    backgroundColor: Brand.amberTint,
    borderRadius: 32,
    height: 64,
    justifyContent: 'center',
    width: 64,
  },
  avatarText: {
    color: Brand.greenDark,
    fontFamily: Font.bold,
    fontSize: 22,
  },
  name: {
    color: Brand.surface,
    fontFamily: Font.bold,
    fontSize: 20,
    marginTop: 12,
    textAlign: 'center',
  },
  availabilityPill: {
    alignItems: 'center',
    backgroundColor: Brand.greenMid,
    borderRadius: Radius.pill,
    flexDirection: 'row',
    gap: 8,
    marginTop: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  unavailablePill: {
    backgroundColor: Brand.creamDeep,
  },
  statusDot: {
    backgroundColor: Brand.amber,
    borderRadius: 4,
    height: 8,
    width: 8,
  },
  unavailableDot: {
    backgroundColor: Brand.inkMuted,
  },
  availabilityText: {
    color: Brand.surface,
    fontFamily: Font.semibold,
    fontSize: 12,
  },
  unavailableText: {
    color: Brand.inkSoft,
  },
  availabilityNote: {
    color: Brand.greenTint,
    fontFamily: Font.regular,
    fontSize: 12,
    lineHeight: 18,
    marginTop: 12,
    textAlign: 'center',
  },
  detailsCard: {
    backgroundColor: Brand.surface,
    borderColor: Brand.border,
    borderRadius: Radius.card,
    borderWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  sectionTitle: {
    color: Brand.ink,
    fontFamily: Font.bold,
    fontSize: 15,
    paddingVertical: 12,
  },
  profileRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 12,
    minHeight: 64,
  },
  rowIcon: {
    alignItems: 'center',
    backgroundColor: Brand.greenTint,
    borderRadius: 20,
    height: 40,
    justifyContent: 'center',
    width: 40,
  },
  rowCopy: {
    flex: 1,
  },
  rowLabel: {
    color: Brand.inkMuted,
    fontFamily: Font.medium,
    fontSize: 11,
  },
  rowValue: {
    color: Brand.ink,
    fontFamily: Font.semibold,
    fontSize: 14,
    marginTop: 3,
  },
  divider: {
    backgroundColor: Brand.border,
    height: 1,
    marginLeft: 52,
  },
  signOut: {
    marginTop: 20,
  },
});
