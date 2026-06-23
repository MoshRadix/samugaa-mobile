import { PropsWithChildren, useEffect } from "react";
import { AppState, AppStateStatus } from "react-native";
import { useAuthStore } from "@/store/authStore";
import { useNoteStore } from "@/store/noteStore";
import { useTodoStore } from "@/store/todoStore";
import { performSync, startBackgroundSync, stopBackgroundSync } from "@/services/syncService";

export function AppBootstrap({ children }: PropsWithChildren) {
  const loadSession = useAuthStore((state) => state.loadSession);
  const loadNotes = useNoteStore((state) => state.loadFromStorage);
  const loadTodos = useTodoStore((state) => state.loadFromStorage);

  useEffect(() => {
    let alive = true;

    void (async () => {
      await Promise.all([loadSession(), loadNotes(), loadTodos()]);
      if (alive) {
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

  return children;
}
