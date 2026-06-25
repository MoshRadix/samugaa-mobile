// src/store/authStore.ts
import { create } from "zustand";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { authApi, ApiUser, STORAGE_KEYS } from "../services/apiService";
import { getDeviceId, getDeviceName, getPlatform } from "../services/deviceService";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

interface AuthStore {
  user: ApiUser | null;
  token: string | null;
  loading: boolean;
  error: string | null;
  pendingVerificationEmail: string | null;
  verificationMessage: string | null;
  // Actions
  loadSession: () => Promise<void>;
  login: (email: string, password: string) => Promise<boolean>;
  register: (email: string, password: string, name?: string) => Promise<boolean>;
  resendVerification: (email?: string) => Promise<boolean>;
  requestPasswordReset: (email: string) => Promise<boolean>;
  logout: () => Promise<void>;
  clearError: () => void;
}

export const useAuthStore = create<AuthStore>((set, get) => ({
  user: null,
  token: null,
  loading: false,
  error: null,
  pendingVerificationEmail: null,
  verificationMessage: null,

  loadSession: async () => {
    try {
      const [tokenRaw, userRaw] = await Promise.all([
        AsyncStorage.getItem(STORAGE_KEYS.AUTH_TOKEN),
        AsyncStorage.getItem(STORAGE_KEYS.USER),
      ]);
      if (tokenRaw && userRaw) {
        set({ token: tokenRaw, user: JSON.parse(userRaw) });
      }
    } catch {
      // ignore
    }
  },

  login: async (email, password) => {
    const normalizedEmail = email.trim().toLowerCase();
    if (!EMAIL_PATTERN.test(normalizedEmail)) {
      set({ error: "Enter a valid email address." });
      return false;
    }

    if (!password) {
      set({ error: "Enter your password." });
      return false;
    }

    set({ loading: true, error: null });
    try {
      const deviceId = await getDeviceId();
      const res = await authApi.login({
        email: normalizedEmail,
        password,
        deviceId,
        deviceName: getDeviceName(),
        platform: getPlatform(),
      });
      await AsyncStorage.multiSet([
        [STORAGE_KEYS.AUTH_TOKEN, res.token],
        [STORAGE_KEYS.USER, JSON.stringify(res.user)],
        [STORAGE_KEYS.DEVICE_ID, res.deviceId ?? deviceId],
      ]);
      set({
        user: res.user,
        token: res.token,
        loading: false,
        pendingVerificationEmail: null,
        verificationMessage: null,
      });
      return true;
    } catch (err) {
      const body = (err as { body?: unknown }).body;
      const requiresVerification =
        !!body &&
        typeof body === "object" &&
        "requiresVerification" in body &&
        Boolean((body as { requiresVerification?: unknown }).requiresVerification);

      set({
        error: (err as Error).message,
        loading: false,
        ...(requiresVerification
          ? {
              pendingVerificationEmail: normalizedEmail,
              verificationMessage: (err as Error).message,
            }
          : {}),
      });
      return false;
    }
  },

  register: async (email, password, name) => {
    const normalizedEmail = email.trim().toLowerCase();
    if (!EMAIL_PATTERN.test(normalizedEmail)) {
      set({ error: "Enter a valid email address." });
      return false;
    }

    if (password.length < 8) {
      set({ error: "Password must be at least 8 characters." });
      return false;
    }

    set({ loading: true, error: null });
    try {
      const normalizedName = name?.trim();
      const res = await authApi.register({
        email: normalizedEmail,
        password,
        ...(normalizedName ? { name: normalizedName } : {}),
        deviceName: getDeviceName(),
        platform: getPlatform(),
      });

      if (!("token" in res)) {
        if (res.deviceId) {
          await AsyncStorage.setItem(STORAGE_KEYS.DEVICE_ID, res.deviceId);
        }
        set({
          loading: false,
          pendingVerificationEmail: normalizedEmail,
          verificationMessage: res.message,
        });
        return true;
      }

      await AsyncStorage.multiSet([
        [STORAGE_KEYS.AUTH_TOKEN, res.token],
        [STORAGE_KEYS.USER, JSON.stringify(res.user)],
        [STORAGE_KEYS.DEVICE_ID, res.deviceId],
      ]);
      set({
        user: res.user,
        token: res.token,
        loading: false,
        pendingVerificationEmail: null,
        verificationMessage: null,
      });
      return true;
    } catch (err) {
      set({ error: (err as Error).message, loading: false });
      return false;
    }
  },

  resendVerification: async (email) => {
    const normalizedEmail =
      email?.trim().toLowerCase() ?? get().pendingVerificationEmail;
    if (!normalizedEmail || !EMAIL_PATTERN.test(normalizedEmail)) {
      set({ error: "Enter a valid email address." });
      return false;
    }

    set({ loading: true, error: null });
    try {
      const res = await authApi.resendVerification({ email: normalizedEmail });
      set({
        loading: false,
        pendingVerificationEmail: normalizedEmail,
        verificationMessage:
          res.message ??
          "Check your email to verify your Samugaa account. The link expires in 1 hour.",
      });
      return true;
    } catch (err) {
      set({ error: (err as Error).message, loading: false });
      return false;
    }
  },

  requestPasswordReset: async (email) => {
    const normalizedEmail = email.trim().toLowerCase();
    if (!EMAIL_PATTERN.test(normalizedEmail)) {
      set({ error: "Enter a valid email address." });
      return false;
    }

    set({ loading: true, error: null });
    try {
      await authApi.requestPasswordReset({ email: normalizedEmail });
      set({ loading: false });
      return true;
    } catch (err) {
      set({ error: (err as Error).message, loading: false });
      return false;
    }
  },

  logout: async () => {
    await AsyncStorage.multiRemove([
      STORAGE_KEYS.AUTH_TOKEN,
      STORAGE_KEYS.USER,
      STORAGE_KEYS.LAST_SYNC,
    ]);
    set({
      user: null,
      token: null,
      pendingVerificationEmail: null,
      verificationMessage: null,
    });
  },

  clearError: () => set({ error: null }),
}));
