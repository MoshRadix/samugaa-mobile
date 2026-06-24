export const COLORS = {
  background: "#f6f3ee",
  surface: "#ffffff",
  surfaceAlt: "#f0f5f2",
  border: "#dfe5df",
  primary: "#256f68",
  primaryLight: "#dff1ee",
  text: "#17211f",
  textSecondary: "#51615d",
  textMuted: "#84918c",
  success: "#2f8f5b",
  warning: "#be7a19",
  danger: "#c84c53",
  accent: "#b76e79",
  accentLight: "#f6e6e8",
  sky: "#6a91c8",
  skyLight: "#e6edf7",
} as const;

export const SPACING = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const;

export const RADIUS = {
  sm: 8,
  md: 12,
  lg: 16,
  full: 9999,
} as const;

export const FONT = {
  xs: 12,
  sm: 13,
  md: 16,
  lg: 20,
  xl: 24,
  xxl: 30,
} as const;

export function priorityColor(priority: "low" | "medium" | "high") {
  switch (priority) {
    case "low":
      return COLORS.success;
    case "medium":
      return COLORS.sky;
    case "high":
      return COLORS.danger;
  }
}
