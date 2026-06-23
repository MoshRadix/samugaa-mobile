// src/services/syncService.ts
// Offline-first background sync.
// Strategy:
//   1. On open / periodic interval, POST /api/sync with all unsynced local changes.
//   2. Merge server changes back into local stores (last-write-wins).
//   3. If offline, changes accumulate in local stores (synced=false) and flush when online.

import NetInfo from "@react-native-community/netinfo";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { syncApi, STORAGE_KEYS } from "./apiService";
import { useNoteStore } from "../store/noteStore";
import { useTodoStore } from "../store/todoStore";

let _syncTimer: ReturnType<typeof setTimeout> | null = null;
const SYNC_INTERVAL_MS = 5 * 60 * 1000; // 5 minutes

// ─── Public API ────────────────────────────────────────────────────────────

export async function startBackgroundSync() {
  await performSync();
  scheduleNext();
}

export function stopBackgroundSync() {
  if (_syncTimer) {
    clearTimeout(_syncTimer);
    _syncTimer = null;
  }
}

export async function performSync(): Promise<{ success: boolean; message?: string }> {
  // Check network
  const netState = await NetInfo.fetch();
  if (!netState.isConnected) {
    return { success: false, message: "Offline – changes queued" };
  }

  const token = await AsyncStorage.getItem(STORAGE_KEYS.AUTH_TOKEN);
  if (!token) {
    return { success: false, message: "Not authenticated" };
  }

  const since = (await AsyncStorage.getItem(STORAGE_KEYS.LAST_SYNC)) ?? undefined;

  // Collect unsynced local changes
  const noteState = useNoteStore.getState();
  const todoState = useTodoStore.getState();

  const unsyncedNotes = noteState.notes
    .filter((n) => !n.synced)
    .map((n) => ({
      id: n.id,
      clientId: n.clientId,
      title: n.title,
      content: n.content,
      isDeleted: n.isDeleted,
      clientUpdatedAt: n.updatedAt,
    }));

  const unsyncedTodos = todoState.todos
    .filter((t) => !t.synced)
    .map((t) => ({
      id: t.id,
      clientId: t.clientId,
      text: t.text,
      done: t.done,
      dueDate: t.dueDate,
      priority: t.priority,
      tags: t.tags,
      isDeleted: t.isDeleted,
      subtasks: t.subtasks,
      clientUpdatedAt: t.updatedAt,
    }));

  try {
    const result = await syncApi.sync({
      since,
      notes: unsyncedNotes,
      todos: unsyncedTodos,
    });

    // ── Apply server note changes ──────────────────────────────────────
    if (result.notes.serverChanges.length > 0) {
      noteState.mergeServerChanges(result.notes.serverChanges);
    }
    // Mark locally unsynced notes as synced (by clientId)
    const syncedClientIds = new Set([
      ...result.notes.created,
      ...result.notes.updated,
    ]);
    noteState.markSynced(syncedClientIds, result.notes.serverChanges);

    // ── Apply server todo changes ──────────────────────────────────────
    if (result.todos.serverChanges.length > 0) {
      todoState.mergeServerChanges(result.todos.serverChanges);
    }
    todoState.markSynced(new Set([
      ...result.todos.created,
      ...result.todos.updated,
    ]), result.todos.serverChanges);

    // ── Update last-sync timestamp ─────────────────────────────────────
    await AsyncStorage.setItem(STORAGE_KEYS.LAST_SYNC, result.syncedAt);

    return { success: true };
  } catch (err) {
    console.error("[SyncService] Sync failed:", err);
    return { success: false, message: (err as Error).message };
  }
}

// ─── Private ───────────────────────────────────────────────────────────────

function scheduleNext() {
  _syncTimer = setTimeout(async () => {
    await performSync();
    scheduleNext();
  }, SYNC_INTERVAL_MS);
}
