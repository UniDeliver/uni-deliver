import React from 'react';
import { ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { RiderDataState, RiderScreenHeading } from '@/features/rider/RiderPresentation';
import { Brand } from '@/theme/brand';

export default function RiderActiveScreen() {
  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        <RiderScreenHeading
          eyebrow="YOUR ROUTE"
          title="Active deliveries"
          subtitle="Keep track of orders assigned to you."
        />
        <RiderDataState
          kind="pending"
          title="Active deliveries aren't connected yet"
          message="The rider active-orders and assigned-order detail APIs are not implemented. No deliveries or customer details are fabricated."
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
});
