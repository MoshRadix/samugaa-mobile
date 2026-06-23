export const COLORS = {
  background: "#f4f7fb",
  surface: "#ffffff",
  surfaceAlt: "#eef3f9",
  border: "#d8e1ea",
  primary: "#1677ff",
  primaryLight: "#e6f0ff",
  text: "#102033",
  textSecondary: "#4b5b70",
  textMuted: "#7b8ba0",
  success: "#1f9d55",
  warning: "#d97706",
  danger: "#d64545",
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
      return "#22a06b";
    case "medium":
      return "#1677ff";
    case "high":
      return "#d64545";
  }
}
