import { PropsWithChildren, useEffect, useState } from "react";
import * as Font from "expo-font";
import { AppState, AppStateStatus } from "react-native";
import { useAuthStore } from "@/store/authStore";
import { useNoteStore } from "@/store/noteStore";
import { useTodoStore } from "@/store/todoStore";
import { performSync, startBackgroundSync, stopBackgroundSync } from "@/services/syncService";
import { FARUMA_FONT_FAMILY } from "@/utils/divehi";
import { initLocalCache } from "@/services/localCache";

export function AppBootstrap({ children }: PropsWithChildren) {
  const loadSession = useAuthStore((state) => state.loadSession);
  const loadNotes = useNoteStore((state) => state.loadFromStorage);
  const loadTodos = useTodoStore((state) => state.loadFromStorage);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let alive = true;

    void (async () => {
      await Promise.all([
        loadSession(),
        Font.loadAsync({
          [FARUMA_FONT_FAMILY]: require("../../assets/fonts/Faruma.ttf"),
        }),
      ]);
      await initLocalCache();
      await Promise.all([loadNotes(), loadTodos()]);
      if (alive) {
        setReady(true);
        await startBackgroundSync();
      }
    })();

    return () => {
      alive = false;
      stopBackgroundSync();
    };
  }, [loadNotes, loadSession, loadTodos]);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state: AppStateStatus) => {
      if (state === "active") {
        void performSync();
      }
    });

    return () => subscription.remove();
  }, []);

  if (!ready) return null;

  return children;
}
