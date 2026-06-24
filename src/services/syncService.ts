import NetInfo from "@react-native-community/netinfo";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Note, notesApi, STORAGE_KEYS, syncApi, Todo, todosApi } from "./apiService";
import { localCache, PAGE_SIZE } from "./localCache";
import { useNoteStore } from "../store/noteStore";
import { useTodoStore } from "../store/todoStore";

let _syncTimer: ReturnType<typeof setTimeout> | null = null;
const SYNC_INTERVAL_MS = 5 * 60 * 1000;
const SYNC_PAGE_SIZE = 200;

type PullResult = {
  notes: Note[];
  todos: Todo[];
};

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
  const netState = await NetInfo.fetch();
  if (!netState.isConnected) {
    return { success: false, message: "Offline - using cached data" };
  }

  const token = await AsyncStorage.getItem(STORAGE_KEYS.AUTH_TOKEN);
  if (!token) {
    return { success: false, message: "Not authenticated" };
  }

  const since = (await localCache.getMeta("lastSync")) ?? undefined;
  const noteState = useNoteStore.getState();
  const todoState = useTodoStore.getState();

  const unsyncedNotes = (await localCache.getUnsyncedNotes()).map((note) => ({
    id: note.id,
    clientId: note.clientId,
    title: note.title,
    content: note.content,
    isDeleted: note.isDeleted,
    clientUpdatedAt: note.updatedAt,
  }));

  const unsyncedTodos = (await localCache.getUnsyncedTodos()).map((todo) => ({
    id: todo.id,
    clientId: todo.clientId,
    text: todo.text,
    done: todo.done,
    dueDate: todo.dueDate,
    priority: todo.priority,
    tags: todo.tags,
    isDeleted: todo.isDeleted,
    subtasks: todo.subtasks,
    clientUpdatedAt: todo.updatedAt,
  }));

  try {
    const result = await syncApi.sync({
      since,
      notes: unsyncedNotes,
      todos: unsyncedTodos,
    });

    await noteState.mergeServerChanges(result.notes.serverChanges);
    await todoState.mergeServerChanges(result.todos.serverChanges);

    await noteState.markSynced(
      new Set([...result.notes.created, ...result.notes.updated]),
      result.notes.serverChanges,
    );
    await todoState.markSynced(
      new Set([...result.todos.created, ...result.todos.updated]),
      result.todos.serverChanges,
    );

    const pulled = await pullDeltaPages(result.syncedAt);
    if (pulled.notes.length > 0) await noteState.mergeServerChanges(pulled.notes);
    if (pulled.todos.length > 0) await todoState.mergeServerChanges(pulled.todos);

    await localCache.setMeta("lastSync", result.syncedAt);
    await AsyncStorage.setItem(STORAGE_KEYS.LAST_SYNC, result.syncedAt);

    await Promise.all([
      noteState.loadFromStorage(noteState.query),
      todoState.loadFromStorage(todoState.query),
    ]);

    return { success: true };
  } catch (err) {
    console.error("[SyncService] Sync failed:", err);
    return { success: false, message: (err as Error).message };
  }
}

async function pullDeltaPages(syncedAt: string): Promise<PullResult> {
  const since = (await localCache.getMeta("lastSync")) ?? undefined;
  const notes: Note[] = [];
  const todos: Todo[] = [];

  let noteOffset = 0;
  while (true) {
    const page = await notesApi.listPage({
      updated_after: since,
      limit: SYNC_PAGE_SIZE,
      offset: noteOffset,
    });
    notes.push(...page.items.map((note) => ({ ...note, synced: true })));
    noteOffset += page.items.length;
    await localCache.setMeta("notesTotal", String(page.total ?? notes.length));
    await localCache.setMeta("notesCursor", page.nextCursor ?? "");
    if (!page.hasMore || page.items.length === 0) break;
  }

  let todoOffset = 0;
  while (true) {
    const page = await todosApi.listPage({
      updated_after: since,
      limit: SYNC_PAGE_SIZE,
      offset: todoOffset,
    });
    todos.push(...page.items.map((todo) => ({ ...todo, synced: true })));
    todoOffset += page.items.length;
    await localCache.setMeta("todosTotal", String(page.total ?? todos.length));
    await localCache.setMeta("todosCursor", page.nextCursor ?? "");
    if (!page.hasMore || page.items.length === 0) break;
  }

  await localCache.setMeta("lastDeltaAttempt", syncedAt);
  await localCache.upsertNotes(notes);
  await localCache.upsertTodos(todos);

  return { notes, todos };
}

export async function prefetchAllPages() {
  let offset = 0;
  while (true) {
    const page = await notesApi.listPage({ limit: PAGE_SIZE, offset });
    await localCache.upsertNotes(page.items.map((note) => ({ ...note, synced: true })));
    offset += page.items.length;
    if (!page.hasMore || page.items.length === 0) break;
  }

  offset = 0;
  while (true) {
    const page = await todosApi.listPage({ limit: PAGE_SIZE, offset });
    await localCache.upsertTodos(page.items.map((todo) => ({ ...todo, synced: true })));
    offset += page.items.length;
    if (!page.hasMore || page.items.length === 0) break;
  }
}

function scheduleNext() {
  _syncTimer = setTimeout(async () => {
    await performSync();
    scheduleNext();
  }, SYNC_INTERVAL_MS);
}
