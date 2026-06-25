// src/screens/SettingsScreen.tsx
import React, { useEffect, useState } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  Alert,
  ActivityIndicator,
  Switch,
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useAuthStore } from "../store/authStore";
import { performSync } from "../services/syncService";
import { STORAGE_KEYS } from "../services/apiService";
import { localCache } from "../services/localCache";
import { COLORS, SPACING, RADIUS, FONT } from "../theme";
import { SyncButton } from "../components/sync-button";
import dayjs from "dayjs";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function SettingsScreen() {
  const {
    user,
    loading,
    error,
    pendingVerificationEmail,
    verificationMessage,
    login,
    register,
    resendVerification,
    requestPasswordReset,
    logout,
    clearError,
    loadSession,
  } = useAuthStore();

  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [lastSync, setLastSync] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [resettingPassword, setResettingPassword] = useState(false);
  const [passwordResetMessage, setPasswordResetMessage] = useState<string | null>(null);
  const [autoSync, setAutoSync] = useState(true);

  useEffect(() => {
    loadSession();
    AsyncStorage.getItem(STORAGE_KEYS.LAST_SYNC).then(setLastSync);
  }, [loadSession]);

  const handleAuth = async () => {
    clearError();
    setPasswordResetMessage(null);
    let success: boolean;
    if (mode === "register") {
      success = await register(email, password, name);
    } else {
      success = await login(email, password);
    }

    const currentUser = useAuthStore.getState().user;
    if (success && currentUser) {
      await performSync();
      AsyncStorage.getItem(STORAGE_KEYS.LAST_SYNC).then(setLastSync);
      return;
    }

    if (success && mode === "register") {
      setPassword("");
      setMode("login");
      Alert.alert(
        "Verify Your Email",
        "Check your inbox for the verification link. It expires in 1 hour, and unverified accounts are deleted after that."
      );
    }
  };

  const handleResendVerification = async () => {
    clearError();
    setPasswordResetMessage(null);
    const success = await resendVerification(email || pendingVerificationEmail || undefined);
    if (success) {
      Alert.alert(
        "Verification Email Sent",
        "Check your inbox for the new verification link. It expires in 1 hour."
      );
    }
  };

  const handlePasswordReset = async () => {
    clearError();
    setPasswordResetMessage(null);
    const normalizedEmail = email.trim().toLowerCase();
    if (!EMAIL_PATTERN.test(normalizedEmail)) {
      Alert.alert("Enter Your Email", "Type your account email first, then tap Forgot password.");
      setPasswordResetMessage("Type your account email first, then tap Forgot password.");
      return;
    }

    setResettingPassword(true);
    try {
      const success = await requestPasswordReset(normalizedEmail);
      if (success) {
        setPasswordResetMessage("If an account exists for that email, a reset link has been sent.");
        Alert.alert(
          "Check Your Email",
          "If an account exists for that email, you'll receive a password reset link shortly."
        );
      } else {
        const latestError = useAuthStore.getState().error;
        const message =
          latestError ??
          "The password reset service is not ready yet. Please try again later.";
        setPasswordResetMessage(message);
        Alert.alert("Reset Link Not Sent", message);
      }
    } finally {
      setResettingPassword(false);
    }
  };

  const handleSync = async () => {
    setSyncing(true);
    const result = await performSync();
    setSyncing(false);
    const newTs = await AsyncStorage.getItem(STORAGE_KEYS.LAST_SYNC);
    setLastSync(newTs);
    Alert.alert(
      result.success ? "Sync Complete" : "Sync Failed",
      result.message ?? "All changes synced."
    );
  };

  const handleLogout = () => {
    Alert.alert("Sign Out", "You'll need to sign in again to sync.", [
      { text: "Cancel", style: "cancel" },
      { text: "Sign Out", style: "destructive", onPress: logout },
    ]);
  };

  if (!user) {
    // ── Auth form ────────────────────────────────────────────
    return (
      <ScrollView style={s.root} contentContainerStyle={s.authContainer}>
            <Text style={s.authLogo}>Samugaa</Text>
        <Text style={s.authTitle}>MTO Samugaa</Text>
        <Text style={s.authSubtitle}>
          Sign in to sync your notes and tasks across devices.
        </Text>

        <View style={s.segmented}>
          <TouchableOpacity
            style={[s.segBtn, mode === "login" && s.segBtnActive]}
            onPress={() => setMode("login")}
          >
            <Text style={[s.segText, mode === "login" && s.segTextActive]}>Sign In</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[s.segBtn, mode === "register" && s.segBtnActive]}
            onPress={() => setMode("register")}
          >
            <Text style={[s.segText, mode === "register" && s.segTextActive]}>Register</Text>
          </TouchableOpacity>
        </View>

        {mode === "register" && (
          <TextInput
            style={s.input}
            placeholder="Full name (optional)"
            placeholderTextColor={COLORS.textMuted}
            value={name}
            onChangeText={setName}
            autoCapitalize="words"
          />
        )}
        <TextInput
          style={s.input}
          placeholder="Email"
          placeholderTextColor={COLORS.textMuted}
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          keyboardType="email-address"
          autoComplete="email"
        />
        <TextInput
          style={s.input}
          placeholder="Password"
          placeholderTextColor={COLORS.textMuted}
          value={password}
          onChangeText={setPassword}
          autoComplete="current-password"
          secureTextEntry
        />

        {mode === "login" && (
          <TouchableOpacity
            accessibilityLabel="Reset forgotten password"
            accessibilityRole="button"
            disabled={loading || resettingPassword}
            hitSlop={{ top: 10, right: 10, bottom: 10, left: 10 }}
            onPress={handlePasswordReset}
            style={s.forgotPasswordBtn}
          >
            <Text style={s.forgotPasswordText}>
              {resettingPassword ? "Sending..." : "Forgot password?"}
            </Text>
          </TouchableOpacity>
        )}

        {passwordResetMessage && (
          <Text style={s.resetMessage}>{passwordResetMessage}</Text>
        )}

        {(verificationMessage || pendingVerificationEmail) && (
          <View style={s.verificationBox}>
            <Text style={s.verificationTitle}>Verify your email</Text>
            <Text style={s.verificationText}>
              {verificationMessage ??
                "Check your inbox for the verification link before signing in."}
            </Text>
            {pendingVerificationEmail && (
              <Text style={s.verificationEmail}>{pendingVerificationEmail}</Text>
            )}
            <TouchableOpacity
              accessibilityLabel="Resend verification email"
              accessibilityRole="button"
              disabled={loading}
              onPress={handleResendVerification}
              style={[s.resendBtn, loading && s.authBtnDisabled]}
            >
              <Text style={s.resendText}>Resend verification email</Text>
            </TouchableOpacity>
          </View>
        )}

        {error && <Text style={s.errorText}>{error}</Text>}

        <TouchableOpacity
          style={[s.authBtn, loading && s.authBtnDisabled]}
          onPress={handleAuth}
          disabled={loading}
        >
          {loading ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={s.authBtnText}>
              {mode === "login" ? "Sign In" : "Create Account"}
            </Text>
          )}
        </TouchableOpacity>

        <Text style={s.offlineNote}>
          📱 Notes and tasks are always saved locally, even without an account.
        </Text>
      </ScrollView>
    );
  }

  // ── Logged-in settings ──────────────────────────────────────
  return (
    <ScrollView style={s.root} contentContainerStyle={s.settingsContainer}>
      <Text style={s.sectionTitle}>Account</Text>
      <View style={s.card}>
        <View style={s.row}>
          <View style={s.avatar}>
            <Text style={s.avatarText}>
              {(user.name ?? user.email)[0].toUpperCase()}
            </Text>
          </View>
          <View style={{ flex: 1 }}>
            {user.name && <Text style={s.userName}>{user.name}</Text>}
            <Text style={s.userEmail}>{user.email}</Text>
          </View>
        </View>
        <TouchableOpacity style={s.signOutBtn} onPress={handleLogout}>
          <Text style={s.signOutText}>Sign Out</Text>
        </TouchableOpacity>
      </View>

      <Text style={s.sectionTitle}>Sync</Text>
      <View style={s.card}>
        <View style={s.settingRow}>
          <View>
            <Text style={s.settingLabel}>Auto-sync</Text>
            <Text style={s.settingDesc}>Sync automatically every 5 minutes</Text>
          </View>
          <Switch
            value={autoSync}
            onValueChange={setAutoSync}
            trackColor={{ false: COLORS.border, true: COLORS.primary }}
          />
        </View>

        {lastSync && (
          <Text style={s.lastSync}>
            Last synced: {dayjs(lastSync).format("MMM D, h:mm A")}
          </Text>
        )}

        <SyncButton onPress={handleSync} syncing={syncing} variant="full" />
      </View>

      <Text style={s.sectionTitle}>Storage</Text>
      <View style={s.card}>
        <TouchableOpacity
          style={s.dangerBtn}
          onPress={() =>
            Alert.alert(
              "Clear Local Data",
              "This removes all locally cached data. Your synced data on the server is preserved.",
              [
                { text: "Cancel", style: "cancel" },
                {
                  text: "Clear",
                  style: "destructive",
                  onPress: async () => {
                    await AsyncStorage.multiRemove([
                      STORAGE_KEYS.NOTES,
                      STORAGE_KEYS.TODOS,
                      STORAGE_KEYS.LAST_SYNC,
                    ]);
                    await localCache.clearContent();
                    await performSync(); // re-pull from server
                  },
                },
              ]
            )
          }
        >
          <Text style={s.dangerBtnText}>Clear Local Cache</Text>
        </TouchableOpacity>
      </View>

      <Text style={s.version}>MTO Samugaa Mobile v1.0.0</Text>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.background },
  authContainer: {
    padding: SPACING.xl,
    alignItems: "center",
    paddingTop: 80,
  },
  authLogo: { fontSize: 56, marginBottom: SPACING.md },
  authTitle: { fontSize: FONT.xxl, fontWeight: "800", color: COLORS.text, marginBottom: SPACING.xs },
  authSubtitle: {
    fontSize: FONT.md,
    color: COLORS.textSecondary,
    textAlign: "center",
    marginBottom: SPACING.xl,
    lineHeight: 22,
  },
  segmented: {
    flexDirection: "row",
    backgroundColor: COLORS.surfaceAlt,
    borderRadius: RADIUS.md,
    padding: 3,
    marginBottom: SPACING.xl,
    width: "100%",
  },
  segBtn: {
    flex: 1,
    paddingVertical: SPACING.sm,
    alignItems: "center",
    borderRadius: RADIUS.sm,
  },
  segBtnActive: { backgroundColor: COLORS.surface },
  segText: { fontSize: FONT.md, color: COLORS.textSecondary, fontWeight: "500" },
  segTextActive: { color: COLORS.text, fontWeight: "700" },
  input: {
    width: "100%",
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.md,
    fontSize: FONT.md,
    color: COLORS.text,
    marginBottom: SPACING.sm,
  },
  errorText: { color: COLORS.danger, fontSize: FONT.sm, marginBottom: SPACING.sm, textAlign: "center" },
  forgotPasswordBtn: {
    alignSelf: "flex-end",
    marginBottom: SPACING.sm,
    paddingHorizontal: SPACING.xs,
    paddingVertical: SPACING.xs,
  },
  forgotPasswordText: {
    color: COLORS.primary,
    fontSize: FONT.sm,
    fontWeight: "700",
  },
  resetMessage: {
    color: COLORS.textSecondary,
    fontSize: FONT.sm,
    lineHeight: 18,
    marginBottom: SPACING.sm,
    textAlign: "center",
  },
  verificationBox: {
    width: "100%",
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.primary,
    backgroundColor: COLORS.primaryLight,
    padding: SPACING.md,
    marginBottom: SPACING.sm,
    gap: SPACING.xs,
  },
  verificationTitle: {
    color: COLORS.text,
    fontSize: FONT.md,
    fontWeight: "800",
  },
  verificationText: {
    color: COLORS.textSecondary,
    fontSize: FONT.sm,
    lineHeight: 18,
  },
  verificationEmail: {
    color: COLORS.text,
    fontSize: FONT.sm,
    fontWeight: "700",
  },
  resendBtn: {
    alignSelf: "flex-start",
    paddingVertical: SPACING.xs,
  },
  resendText: {
    color: COLORS.primary,
    fontSize: FONT.sm,
    fontWeight: "800",
  },
  authBtn: {
    width: "100%",
    backgroundColor: COLORS.primary,
    borderRadius: RADIUS.md,
    paddingVertical: SPACING.md,
    alignItems: "center",
    marginTop: SPACING.sm,
  },
  authBtnDisabled: { opacity: 0.6 },
  authBtnText: { color: "#fff", fontSize: FONT.md, fontWeight: "700" },
  offlineNote: {
    marginTop: SPACING.xl,
    fontSize: FONT.sm,
    color: COLORS.textMuted,
    textAlign: "center",
    lineHeight: 18,
  },
  settingsContainer: { padding: SPACING.lg, paddingTop: 60, gap: SPACING.sm },
  sectionTitle: {
    fontSize: FONT.sm,
    fontWeight: "700",
    color: COLORS.textMuted,
    textTransform: "uppercase",
    letterSpacing: 1,
    marginTop: SPACING.lg,
    marginBottom: SPACING.xs,
  },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.md,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: SPACING.md,
  },
  row: { flexDirection: "row", alignItems: "center", gap: SPACING.md },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: COLORS.primaryLight,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: { fontSize: FONT.xl, color: COLORS.primary, fontWeight: "700" },
  userName: { fontSize: FONT.md, fontWeight: "600", color: COLORS.text },
  userEmail: { fontSize: FONT.sm, color: COLORS.textSecondary },
  signOutBtn: {
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    paddingTop: SPACING.md,
    alignItems: "center",
  },
  signOutText: { color: COLORS.danger, fontSize: FONT.md, fontWeight: "600" },
  settingRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  settingLabel: { fontSize: FONT.md, fontWeight: "600", color: COLORS.text },
  settingDesc: { fontSize: FONT.sm, color: COLORS.textMuted, marginTop: 2 },
  lastSync: { fontSize: FONT.sm, color: COLORS.textMuted },
  dangerBtn: {
    borderRadius: RADIUS.md,
    paddingVertical: SPACING.sm,
    alignItems: "center",
    borderWidth: 1,
    borderColor: COLORS.danger,
  },
  dangerBtnText: { color: COLORS.danger, fontWeight: "600", fontSize: FONT.md },
  version: { fontSize: FONT.xs, color: COLORS.textMuted, textAlign: "center", marginTop: SPACING.xl },
});
