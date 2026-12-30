import React from 'react';
import { Stack, Redirect } from 'expo-router';
import { ActivityIndicator, View, StyleSheet } from 'react-native';
import { useAuth } from '@/features/auth';
import { CartProvider } from '@/features/cart/CartContext';
import { Role } from '@unideliver/shared';
import { Brand } from '@/theme/brand';

export default function CustomerLayout() {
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

  if (user.role !== Role.CUSTOMER) {
    return <Redirect href="/" />;
  }

  return (
    <CartProvider>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: Brand.cream } }}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      </Stack>
    </CartProvider>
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