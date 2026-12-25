import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { RiderDataState, RiderScreenHeading } from '@/features/rider/RiderPresentation';
import { Brand, Font } from '@/theme/brand';

export default function RiderAvailableScreen() {
  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        <RiderScreenHeading
          eyebrow="RIDER PORTAL"
          title="Available requests"
          subtitle="Review delivery opportunities before choosing one."
        />
        <View style={styles.privacyNote}>
          <View style={styles.privacyIcon}>
            <Ionicons name="eye-off-outline" size={20} color={Brand.green} />
          </View>
          <View style={styles.privacyCopy}>
            <Text style={styles.privacyTitle}>Customer details stay private</Text>
            <Text style={styles.privacyMessage}>
              Request cards are designed for safe order summaries only. Customer names, contact details and delivery addresses are not shown here.
            </Text>
          </View>
        </View>
        <RiderDataState
          kind="pending"
          title="Live requests aren't connected yet"
          message="The rider available-orders API is not implemented on the backend. No sample orders are shown as live data."
        />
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
  privacyNote: {
    alignItems: 'center',
    backgroundColor: Brand.greenTint,
    borderRadius: 16,
    flexDirection: 'row',
    gap: 12,
    marginBottom: 16,
    padding: 16,
  },
  privacyIcon: {
    alignItems: 'center',
    backgroundColor: Brand.surface,
    borderRadius: 20,
    height: 40,
    justifyContent: 'center',
    width: 40,
  },
  privacyCopy: {
    flex: 1,
  },
  privacyTitle: {
    color: Brand.ink,
    fontFamily: Font.semibold,
    fontSize: 14,
  },
  privacyMessage: {
    color: Brand.inkSoft,
    fontFamily: Font.regular,
    fontSize: 12,
    lineHeight: 18,
    marginTop: 4,
  },
});
