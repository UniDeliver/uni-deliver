import React, { useCallback, useMemo, useRef, useState } from 'react';
import { Alert, RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import type { RiderAvailableOrderDto } from '@unideliver/shared';
import { riderApi } from '@/api/rider.api';
import { RiderAvailableOrderCard, RiderDataState, RiderScreenHeading } from '@/features/rider/RiderPresentation';
import { useRiderRealtimeRefresh } from '@/features/rider/RiderRealtimeProvider';
import { createRiderRefreshCoordinator } from '@/features/rider/rider-realtime.events';
import { Brand, Font, Radius } from '@/theme/brand';

export default function RiderAvailableScreen() {
  const [orders, setOrders] = useState<RiderAvailableOrderDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const isFocused = useRef(false);

  const refreshCoordinator = useMemo(() => createRiderRefreshCoordinator({
    load: riderApi.listAvailable,
    onData: page => {
      setOrders(page.items);
      setError(null);
    },
    onError: err => {
      setError(err instanceof Error ? err.message : 'Could not load available requests.');
    },
  }), []);

  const load = useCallback(async (refresh = false) => {
    if (refresh) setRefreshing(true);
    else setLoading(true);
    setError(null);
    await refreshCoordinator.request();
    if (isFocused.current) {
      setLoading(false);
      setRefreshing(false);
    }
  }, [refreshCoordinator]);

  useFocusEffect(
    useCallback(() => {
      isFocused.current = true;
      void load();
      return () => {
        isFocused.current = false;
        refreshCoordinator.cancel();
      };
    }, [load, refreshCoordinator]),
  );

  useRiderRealtimeRefresh(() => {
    if (isFocused.current) void load(true);
  });

  const acceptOrder = async (order: RiderAvailableOrderDto) => {
    setBusyId(order.id);
    try {
      await riderApi.accept(order.id);
      await load(true);
    } catch (err) {
      Alert.alert('Could not accept request', err instanceof Error ? err.message : 'Please try again.');
      await load(true);
    } finally {
      setBusyId(null);
    }
  };

  const rejectOrder = async (order: RiderAvailableOrderDto) => {
    setBusyId(order.id);
    try {
      await riderApi.reject(order.id);
      setOrders(current => current.filter(item => item.id !== order.id));
    } catch (err) {
      Alert.alert('Could not reject request', err instanceof Error ? err.message : 'Please try again.');
      await load(true);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => void load(true)} />
        }
      >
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
        {loading ? (
          <RiderDataState kind="loading" />
        ) : error ? (
          <RiderDataState
            kind="error"
            title="Could not refresh requests"
            message={error}
            onRetry={() => void load()}
          />
        ) : orders.length === 0 ? (
          <RiderDataState
            kind="empty"
            title="No requests right now"
            message="Pull down to check again for newly available orders."
          />
        ) : (
          orders.map(order => (
            <View key={order.id}>
              <RiderAvailableOrderCard order={order} />
              <View style={styles.actions}>
                <TouchableOpacity
                  style={[styles.actionButton, styles.rejectButton]}
                  disabled={busyId === order.id}
                  onPress={() => void rejectOrder(order)}
                >
                  <Text style={styles.rejectText}>Reject</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.actionButton, styles.acceptButton]}
                  disabled={busyId === order.id}
                  onPress={() => void acceptOrder(order)}
                >
                  <Text style={styles.acceptText}>Accept</Text>
                </TouchableOpacity>
              </View>
            </View>
          ))
        )}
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
  actions: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 12,
  },
  actionButton: {
    alignItems: 'center',
    borderRadius: Radius.pill,
    flex: 1,
    paddingVertical: 12,
  },
  rejectButton: {
    backgroundColor: Brand.surface,
    borderColor: Brand.border,
    borderWidth: 1,
  },
  acceptButton: {
    backgroundColor: Brand.green,
  },
  rejectText: {
    color: Brand.inkSoft,
    fontFamily: Font.bold,
  },
  acceptText: {
    color: Brand.surface,
    fontFamily: Font.bold,
  },
});
