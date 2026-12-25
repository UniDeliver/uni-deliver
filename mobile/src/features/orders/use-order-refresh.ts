import { useEffect, useRef } from 'react';
import * as Network from 'expo-network';

export function useOrderRefresh(refresh: () => void): void {
  const refreshRef = useRef(refresh);
  refreshRef.current = refresh;

  useEffect(() => {
    const subscription = Network.addNetworkStateListener(state => {
      if (state.isConnected && state.isInternetReachable !== false) {
        refreshRef.current();
      }
    });
    return () => subscription.remove();
  }, []);
}
