import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AuthTokenResponse,
  ForgotPasswordResponse,
  LoginInput,
  RegisterInput,
  ResetPasswordInput,
  UserDto,
} from '@unideliver/shared';
import { authApi } from '@/api/auth.api';
import { ApiError, setAuthTokenProvider, setOnUnauthorized } from '@/api/client';
import { registerDevicePushToken, unregisterDevicePushToken } from '@/lib/push-notifications';
import { tokenStorage } from '@/lib/token-storage';

interface AuthContextType {
  /** Authoritative user from the server. Routing uses `user.role` (architecture.md 5.3). */
  user: UserDto | null;
  /** True only while the saved session is restored on app start. */
  isLoading: boolean;
  /** Set when session restoration failed due to a transient network outage (token preserved). */
  sessionError: string | null;
  retrySession: () => Promise<void>;
  signIn: (input: LoginInput) => Promise<UserDto>;
  register: (input: RegisterInput) => Promise<UserDto>;
  requestPasswordReset: (identifier: string) => Promise<ForgotPasswordResponse>;
  resetPassword: (input: ResetPasswordInput) => Promise<UserDto>;
  completeProfile: (name: string, dropOffPoint?: string) => Promise<UserDto>;
  refreshUser: () => Promise<UserDto | null>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<UserDto | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [sessionError, setSessionError] = useState<string | null>(null);
  const tokenRef = useRef<string | null>(null);

  const signOut = useCallback(async () => {
    // Unregister push token while auth header is still valid (best-effort)
    if (tokenRef.current) {
      await unregisterDevicePushToken();
    }
    tokenRef.current = null;
    setUser(null);
    setSessionError(null);
    await tokenStorage.clear();
  }, []);

  useEffect(() => {
    setAuthTokenProvider(async () => tokenRef.current);
    setOnUnauthorized(() => {
      console.warn('[AuthProvider] Session expired, signing out');
      // Token is already rejected by server; clear locally without retrying DELETE /push-token
      tokenRef.current = null;
      setUser(null);
      setSessionError(null);
      void tokenStorage.clear();
    });
  }, []);

  const restoreSession = useCallback(async () => {
    try {
      const saved = await tokenStorage.get();
      if (!saved) {
        setSessionError(null);
        return;
      }
      tokenRef.current = saved;
      const { user: me } = await authApi.getMe();
      setUser(me);
      setSessionError(null);
      void registerDevicePushToken();
    } catch (err: any) {
      console.warn('[AuthProvider] Could not restore session:', err?.message ?? err);
      const isNetworkError = err instanceof ApiError && err.status === 0;
      if (isNetworkError) {
        setSessionError('Could not verify your session while offline. Tap Retry when back online.');
      } else {
        tokenRef.current = null;
        setUser(null);
        setSessionError(null);
        await tokenStorage.clear();
      }
    } finally {
      setIsLoading(false);
    }
  }, []);

  // Restore session: saved token → GET /auth/me → role from the server (never from cache)
  useEffect(() => {
    void restoreSession();
  }, [restoreSession]);

  /** Stores the session; persists the token only when `remember` is true. */
  const startSession = useCallback(async (res: AuthTokenResponse, remember: boolean) => {
    tokenRef.current = res.token;
    if (remember) await tokenStorage.set(res.token);
    else await tokenStorage.clear();
    setUser(res.user);
    setSessionError(null);
    void registerDevicePushToken();
    return res.user;
  }, []);

  const signIn = useCallback(
    async (input: LoginInput) => startSession(await authApi.login(input), Boolean(input.rememberMe)),
    [startSession]
  );

  const register = useCallback(
    async (input: RegisterInput) => startSession(await authApi.register(input), true),
    [startSession]
  );

  const requestPasswordReset = useCallback(
    (identifier: string) => authApi.forgotPassword({ identifier }),
    []
  );

  const resetPassword = useCallback(
    async (input: ResetPasswordInput) => startSession(await authApi.resetPassword(input), true),
    [startSession]
  );

  const completeProfile = useCallback(async (name: string, dropOffPoint?: string) => {
    const { user: updated } = await authApi.updateMe({ name, dropOffPoint: dropOffPoint as any });
    setUser(updated);
    return updated;
  }, []);

  const refreshUser = useCallback(async () => {
    try {
      const { user: me } = await authApi.getMe();
      setUser(me);
      return me;
    } catch {
      return null;
    }
  }, []);

  const value = useMemo(
    () => ({
      user,
      isLoading,
      sessionError,
      retrySession: restoreSession,
      signIn,
      register,
      requestPasswordReset,
      resetPassword,
      completeProfile,
      refreshUser,
      signOut,
    }),
    [user, isLoading, sessionError, restoreSession, signIn, register, requestPasswordReset, resetPassword, completeProfile, refreshUser, signOut]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = (): AuthContextType => {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within an AuthProvider');
  return context;
};
