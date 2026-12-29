import React from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { RiderAvailableOrderDto } from '@unideliver/shared';
import { PrimaryButton } from '@/components/auth/Buttons';
import { formatLkr } from '@/lib/currency';
import { Brand, Font, Radius } from '@/theme/brand';

type RiderDataStateProps =
  | { kind: 'loading' }
  | { kind: 'empty'; title: string; message: string }
  | { kind: 'error'; title: string; message: string; onRetry: () => void }
  | { kind: 'pending'; title: string; message: string };

export function RiderScreenHeading({
  eyebrow,
  title,
  subtitle,
}: {
  eyebrow: string;
  title: string;
  subtitle: string;
}) {
  return (
    <View style={styles.heading}>
      <Text style={styles.eyebrow}>{eyebrow}</Text>
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.subtitle}>{subtitle}</Text>
    </View>
  );
}

export function RiderDataState(props: RiderDataStateProps) {
  if (props.kind === 'loading') {
    return (
      <View style={styles.stateCard} accessibilityLiveRegion="polite">
        <ActivityIndicator color={Brand.green} />
        <Text style={styles.stateTitle}>Loading</Text>
        <Text style={styles.stateMessage}>Please wait while we check for updates.</Text>
      </View>
    );
  }

  const isError = props.kind === 'error';
  const icon = isError
    ? 'alert-circle-outline'
    : props.kind === 'empty'
      ? 'file-tray-outline'
      : 'time-outline';
  const tone = isError ? Brand.danger : Brand.green;

  return (
    <View style={styles.stateCard} accessibilityLiveRegion={isError ? 'assertive' : 'polite'}>
      <View style={[styles.stateIcon, isError && styles.errorIcon]}>
        <Ionicons name={icon} size={24} color={tone} />
      </View>
      <Text style={styles.stateTitle}>{props.title}</Text>
      <Text style={styles.stateMessage}>{props.message}</Text>
      {props.kind === 'error' ? (
        <PrimaryButton label="Try again" onPress={props.onRetry} icon="arrow-right" />
      ) : null}
    </View>
  );
}

export function RiderAvailableOrderCard({ order }: { order: RiderAvailableOrderDto }) {
  return (
    <View style={styles.orderCard}>
      <View style={styles.orderTitleRow}>
        <Text style={styles.orderNumber}>{order.orderNo}</Text>
        <View style={styles.availablePill}>
          <Text style={styles.availablePillText}>Available</Text>
        </View>
      </View>
      <Text style={styles.restaurantName}>{order.restaurantName}</Text>
      <View style={styles.detailRow}>
        <Ionicons name="location-outline" size={16} color={Brand.inkMuted} />
        <Text style={styles.detailText}>{order.zoneName}</Text>
      </View>
      <View style={styles.detailRow}>
        <Ionicons name="fast-food-outline" size={16} color={Brand.inkMuted} />
        <Text style={styles.detailText}>
          {order.itemCount} {order.itemCount === 1 ? 'item' : 'items'}
        </Text>
      </View>
      <View style={styles.receiptRow}>
        <View>
          <Text style={styles.moneyLabel}>Delivery fee</Text>
          <Text style={styles.deliveryFee}>{formatLkr(order.deliveryFee)}</Text>
        </View>
        <View style={styles.totalGroup}>
          <Text style={styles.moneyLabel}>Order total</Text>
          <Text style={styles.total}>{formatLkr(order.total)}</Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  heading: {
    marginBottom: 20,
  },
  eyebrow: {
    color: Brand.inkMuted,
    fontFamily: Font.bold,
    fontSize: 11,
    letterSpacing: 0.8,
  },
  title: {
    color: Brand.ink,
    fontFamily: Font.bold,
    fontSize: 24,
    marginTop: 4,
  },
  subtitle: {
    color: Brand.inkSoft,
    fontFamily: Font.regular,
    fontSize: 13,
    lineHeight: 19,
    marginTop: 4,
  },
  stateCard: {
    alignItems: 'center',
    backgroundColor: Brand.surface,
    borderColor: Brand.border,
    borderRadius: Radius.card,
    borderWidth: 1,
    gap: 10,
    padding: 24,
  },
  stateIcon: {
    alignItems: 'center',
    backgroundColor: Brand.greenTint,
    borderRadius: 28,
    height: 56,
    justifyContent: 'center',
    width: 56,
  },
  errorIcon: {
    backgroundColor: Brand.dangerTint,
  },
  stateTitle: {
    color: Brand.ink,
    fontFamily: Font.bold,
    fontSize: 16,
    textAlign: 'center',
  },
  stateMessage: {
    color: Brand.inkSoft,
    fontFamily: Font.regular,
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
  },
  orderCard: {
    backgroundColor: Brand.surface,
    borderColor: Brand.border,
    borderRadius: Radius.card,
    borderWidth: 1,
    marginBottom: 12,
    padding: 16,
  },
  orderTitleRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  orderNumber: {
    color: Brand.ink,
    fontFamily: Font.bold,
    fontSize: 14,
  },
  availablePill: {
    backgroundColor: Brand.greenTint,
    borderRadius: Radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  availablePillText: {
    color: Brand.green,
    fontFamily: Font.semibold,
    fontSize: 11,
  },
  restaurantName: {
    color: Brand.ink,
    fontFamily: Font.semibold,
    fontSize: 15,
    marginTop: 8,
  },
  detailRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
    marginTop: 10,
  },
  detailText: {
    color: Brand.inkSoft,
    flexShrink: 1,
    fontFamily: Font.regular,
    fontSize: 13,
    lineHeight: 19,
  },
  receiptRow: {
    borderTopColor: Brand.border,
    borderTopWidth: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 16,
    paddingTop: 12,
  },
  moneyLabel: {
    color: Brand.inkMuted,
    fontFamily: Font.medium,
    fontSize: 11,
  },
  deliveryFee: {
    color: Brand.ink,
    fontFamily: Font.semibold,
    fontSize: 14,
    marginTop: 3,
  },
  totalGroup: {
    alignItems: 'flex-end',
  },
  total: {
    color: Brand.green,
    fontFamily: Font.bold,
    fontSize: 16,
    marginTop: 3,
  },
});
