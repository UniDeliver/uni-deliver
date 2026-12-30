import React from 'react';
import { Stack, Redirect } from 'expo-router';
import { ActivityIndicator, View, StyleSheet } from 'react-native';
import { useAuth } from '@/features/auth';
import { RiderRealtimeProvider } from '@/features/rider/RiderRealtimeProvider';
import { Role } from '@unideliver/shared';
import { Brand } from '@/theme/brand';

export default function RiderLayout() {
  const { user, isLoading } = useAuth();

  if (isLoading) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator size="large" color={Brand.green} />
      </View>
    );
  }

  if (!user) {
    return <Redirect href="/(auth)/welcome" />;
  }

  // Real enforcement is on the server, guard is for UX routing
  if (user.role !== Role.RIDER) {
    return <Redirect href="/" />;
  }

  return (
    <RiderRealtimeProvider key={user.id}>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: Brand.cream } }}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      </Stack>
    </RiderRealtimeProvider>
  );
}

const styles = StyleSheet.create({
  loading: {
    flex: 1,
    backgroundColor: Brand.cream,
    justifyContent: 'center',
    alignItems: 'center',
  },
});
