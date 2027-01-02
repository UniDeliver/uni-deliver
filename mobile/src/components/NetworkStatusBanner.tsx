import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import * as Network from 'expo-network';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '@/features/auth';
import { Brand } from '@/theme/brand';

/**
 * Displays a compact connectivity / session-recovery banner when the device is offline
 * or when session restoration failed due to a transient network error.
 */
export function NetworkStatusBanner() {
  const insets = useSafeAreaInsets();
  const { sessionError, retrySession } = useAuth();
  const [isOffline, setIsOffline] = useState(false);

  useEffect(() => {
    let mounted = true;
    Network.getNetworkStateAsync()
      .then(state => {
        if (mounted) {
          setIsOffline(state.isConnected === false || state.isInternetReachable === false);
        }
      })
      .catch(() => {});

    const sub = Network.addNetworkStateListener(state => {
      const offline = state.isConnected === false || state.isInternetReachable === false;
      setIsOffline(offline);
      if (!offline && sessionError) {
        void retrySession();
      }
    });

    return () => {
      mounted = false;
      sub.remove();
    };
  }, [sessionError, retrySession]);

  if (!isOffline && !sessionError) return null;

  return (
    <View style={[styles.banner, { paddingTop: Math.max(insets.top, 8) }]}>
      <Text style={styles.text} numberOfLines={2}>
        {isOffline
          ? 'No internet connection. Waiting to reconnect…'
          : sessionError}
      </Text>
      {sessionError ? (
        <TouchableOpacity style={styles.retryBtn} onPress={() => void retrySession()}>
          <Text style={styles.retryText}>Retry</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    backgroundColor: Brand.ink,
    paddingHorizontal: 16,
    paddingBottom: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  text: {
    flex: 1,
    color: Brand.surface,
    fontSize: 12,
    fontWeight: '600',
  },
  retryBtn: {
    backgroundColor: Brand.amber,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
  },
  retryText: {
    color: Brand.ink,
    fontSize: 12,
    fontWeight: '700',
  },
});
