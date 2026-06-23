import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { SymbolView } from "expo-symbols";
import { COLORS, FONT, RADIUS, SPACING } from "@/theme";

type SyncButtonProps = {
  disabled?: boolean;
  label?: string;
  onPress: () => void;
  syncing?: boolean;
  variant?: "compact" | "full";
};

export function SyncButton({
  disabled,
  label = "Sync Now",
  onPress,
  syncing,
  variant = "compact",
}: SyncButtonProps) {
  const isFull = variant === "full";

  return (
    <TouchableOpacity
      accessibilityLabel={syncing ? "Syncing" : label}
      accessibilityRole="button"
      disabled={disabled || syncing}
      onPress={onPress}
      style={[
        isFull ? styles.fullButton : styles.compactButton,
        (disabled || syncing) && styles.disabled,
      ]}
    >
      {syncing ? (
        <ActivityIndicator color={isFull ? "#fff" : COLORS.primary} size="small" />
      ) : (
        <View style={isFull ? styles.fullContent : styles.compactContent}>
          <SymbolView
            fallback={<Text style={isFull ? styles.fullFallbackIcon : styles.compactFallbackIcon}>Sync</Text>}
            name={{
              ios: "arrow.triangle.2.circlepath",
              android: "sync",
              web: "sync",
            }}
            size={isFull ? 18 : 21}
            tintColor={isFull ? "#fff" : COLORS.primary}
          />
          {isFull && <Text style={styles.fullLabel}>{label}</Text>}
        </View>
      )}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  compactButton: {
    alignItems: "center",
    backgroundColor: COLORS.surfaceAlt,
    borderRadius: RADIUS.full,
    height: 38,
    justifyContent: "center",
    width: 38,
  },
  compactContent: {
    alignItems: "center",
    height: 24,
    justifyContent: "center",
    width: 24,
  },
  compactFallbackIcon: {
    color: COLORS.primary,
    fontSize: FONT.xs,
    fontWeight: "800",
    lineHeight: 14,
  },
  disabled: {
    opacity: 0.65,
  },
  fullButton: {
    alignItems: "center",
    backgroundColor: COLORS.primary,
    borderRadius: RADIUS.md,
    justifyContent: "center",
    minHeight: 44,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
  },
  fullContent: {
    alignItems: "center",
    flexDirection: "row",
    gap: SPACING.sm,
    justifyContent: "center",
  },
  fullFallbackIcon: {
    color: "#fff",
    fontSize: FONT.sm,
    fontWeight: "800",
  },
  fullLabel: {
    color: "#fff",
    fontSize: FONT.md,
    fontWeight: "700",
  },
});
