import { NativeTabs } from "expo-router/unstable-native-tabs";

import { COLORS, FONT } from "@/theme";

export default function TabsLayout() {
  return (
    <NativeTabs
      backgroundColor="rgba(255, 255, 255, 0.96)"
      blurEffect="systemThinMaterialLight"
      iconColor={{
        default: COLORS.textMuted,
        selected: COLORS.primary,
      }}
      indicatorColor={COLORS.primaryLight}
      labelVisibilityMode="labeled"
      labelStyle={{
        default: {
          color: COLORS.textMuted,
          fontSize: FONT.xs,
          fontWeight: "600",
        },
        selected: {
          color: COLORS.primary,
          fontSize: FONT.xs,
          fontWeight: "700",
        },
      }}
      rippleColor="rgba(37, 111, 104, 0.12)"
      shadowColor="rgba(23, 33, 31, 0.14)"
      tintColor={COLORS.primary}
      titlePositionAdjustment={{ vertical: -1 }}
      minimizeBehavior="onScrollDown"
    >
      <NativeTabs.Trigger name="notes" disableTransparentOnScrollEdge>
        <NativeTabs.Trigger.Icon
          sf={{ default: "note.text", selected: "note.text" }}
          md="description"
        />
        <NativeTabs.Trigger.Label>Notes</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="todos" disableTransparentOnScrollEdge>
        <NativeTabs.Trigger.Icon
          sf={{ default: "checklist", selected: "checklist" }}
          md="checklist"
        />
        <NativeTabs.Trigger.Label>To-Do</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="settings" disableTransparentOnScrollEdge>
        <NativeTabs.Trigger.Icon
          sf={{ default: "gearshape", selected: "gearshape.fill" }}
          md="settings"
        />
        <NativeTabs.Trigger.Label>Settings</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
