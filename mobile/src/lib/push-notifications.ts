import { Platform } from 'react-native';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as SecureStore from 'expo-secure-store';
import { authApi } from '@/api/auth.api';

const PUSH_TOKEN_KEY = 'unideliver_push_token';

async function getStoredPushToken(): Promise<string | null> {
  try {
    if (Platform.OS === 'web') return globalThis.localStorage?.getItem(PUSH_TOKEN_KEY) ?? null;
    return await SecureStore.getItemAsync(PUSH_TOKEN_KEY);
  } catch {
    return null;
  }
}

async function setStoredPushToken(token: string): Promise<void> {
  try {
    if (Platform.OS === 'web') globalThis.localStorage?.setItem(PUSH_TOKEN_KEY, token);
    else await SecureStore.setItemAsync(PUSH_TOKEN_KEY, token);
  } catch {
    // Non-fatal: token still registered on backend
  }
}

async function clearStoredPushToken(): Promise<void> {
  try {
    if (Platform.OS === 'web') globalThis.localStorage?.removeItem(PUSH_TOKEN_KEY);
    else await SecureStore.deleteItemAsync(PUSH_TOKEN_KEY);
  } catch {
    // Nothing to clear
  }
}

/**
 * Resolves a device push token when running on a physical device with expo-notifications
 * configured (KIR-4 / SAR-6), or via EXPO_PUBLIC_DEV_PUSH_TOKEN in local dev tests.
 */
async function resolveDevicePushToken(): Promise<string | null> {
  if (process.env.EXPO_PUBLIC_DEV_PUSH_TOKEN) {
    return process.env.EXPO_PUBLIC_DEV_PUSH_TOKEN;
  }
  if (!Device.isDevice || Platform.OS === 'web') {
    return null;
  }

  try {
    // Optional runtime lookup so the app builds cleanly before expo-notifications / FCM is added
    const moduleName = 'expo-notifications';
    const Notifications: any = await import(/* @vite-ignore */ moduleName);
    if (!Notifications?.getPermissionsAsync || !Notifications?.getExpoPushTokenAsync) {
      return null;
    }

    const { status: existingStatus } = await Notifications.getPermissionsAsync();
    let finalStatus = existingStatus;
    if (existingStatus !== 'granted' && Notifications.requestPermissionsAsync) {
      const { status } = await Notifications.requestPermissionsAsync();
      finalStatus = status;
    }
    if (finalStatus !== 'granted') {
      return null;
    }

    const projectId =
      Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
    const tokenRes = await Notifications.getExpoPushTokenAsync(
      projectId ? { projectId } : undefined,
    );
    return typeof tokenRes?.data === 'string' ? tokenRes.data : null;
  } catch {
    return null;
  }
}

/** Registers the current device push token with POST /api/v1/users/me/push-token. */
export async function registerDevicePushToken(): Promise<void> {
  try {
    const token = await resolveDevicePushToken();
    if (!token) return;
    await authApi.registerPushToken(token);
    await setStoredPushToken(token);
  } catch (err) {
    console.warn('[push] Could not register push token:', err);
  }
}

/** Removes the registered push token with DELETE /api/v1/users/me/push-token before sign-out. */
export async function unregisterDevicePushToken(): Promise<void> {
  const token = await getStoredPushToken();
  if (!token) return;
  try {
    await authApi.removePushToken(token);
  } catch (err) {
    console.warn('[push] Could not remove push token:', err);
  } finally {
    await clearStoredPushToken();
  }
}
