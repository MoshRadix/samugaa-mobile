import { NativeTabs } from "expo-router/unstable-native-tabs";

export default function TabsLayout() {
  return (
    <NativeTabs
      tintColor="#1677ff"
      labelStyle={{
        fontSize: 12,
        fontWeight: "600",
      }}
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
