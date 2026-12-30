import React from 'react';
import { Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Brand, Font } from '@/theme/brand';

export default function CustomerTabsLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarStyle: {
          backgroundColor: Brand.cream,
          borderTopColor: Brand.border,
          borderTopWidth: 1,
          height: 64,
          paddingTop: 6,
          paddingBottom: 10,
        },
        tabBarLabelStyle: {
          fontFamily: Font.semibold,
          fontSize: 11,
          marginTop: 2,
        },
        tabBarActiveTintColor: Brand.green,
        tabBarInactiveTintColor: Brand.inkMuted,
        sceneStyle: { backgroundColor: Brand.cream },
      }}
    >
      <Tabs.Screen
        name="home"
        options={{
          title: 'Home',
          tabBarIcon: ({ color, focused, size }) => (
            <Ionicons name={focused ? 'home' : 'home-outline'} size={size - 2} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="orders"
        options={{
          title: 'Orders',
          tabBarIcon: ({ color, focused, size }) => (
            <Ionicons name={focused ? 'bag-handle' : 'bag-handle-outline'} size={size - 2} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="feedback"
        options={{
          title: 'Feedback',
          tabBarIcon: ({ color, focused, size }) => (
            <Ionicons
              name={focused ? 'chatbubble-ellipses' : 'chatbubble-ellipses-outline'}
              size={size - 2}
              color={color}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: 'Profile',
          tabBarIcon: ({ color, focused, size }) => (
            <Ionicons name={focused ? 'person' : 'person-outline'} size={size - 2} color={color} />
          ),
        }}
      />
      {/* Sub-screens navigated via router.push, hidden from the bottom tab bar */}
      <Tabs.Screen name="cart" options={{ href: null }} />
      <Tabs.Screen name="restaurant/[id]" options={{ href: null }} />
      <Tabs.Screen name="order/[orderId]" options={{ href: null }} />
      <Tabs.Screen name="feedback/[orderId]" options={{ href: null }} />
    </Tabs>
  );
}
