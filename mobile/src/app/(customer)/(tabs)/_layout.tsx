import React from 'react';
import { Stack } from 'expo-router';

export default function CustomerTabsLayout() {
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: '#0B0F19' } }}>
      <Stack.Screen name="home" />
      <Stack.Screen name="cart" />
      <Stack.Screen name="orders" />
      <Stack.Screen name="order/[orderId]" />
      <Stack.Screen name="feedback/[orderId]" />
    </Stack>
  );
}