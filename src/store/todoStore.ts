// src/store/todoStore.ts
import { create } from "zustand";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Todo, Subtask, STORAGE_KEYS } from "../services/apiService";

interface TodoStore {
  todos: Todo[];
  loading: boolean;
  error: string | null;
  // Actions
  loadFromStorage: () => Promise<void>;
  createTodo: (data: Partial<Todo>) => Todo;
  updateTodo: (clientId: string, data: Partial<Todo>) => void;
  toggleDone: (clientId: string) => void;
  deleteTodo: (clientId: string) => void;
  addSubtask: (todoClientId: string, text: string) => void;
  toggleSubtask: (todoClientId: string, subtaskIdx: number) => void;
  deleteSubtask: (todoClientId: string, subtaskIdx: number) => void;
  mergeServerChanges: (serverTodos: Todo[]) => void;
  markSynced: (ids: Set<string>, serverTodos: Todo[]) => void;
  setError: (e: string | null) => void;
}

const now = () => new Date().toISOString();

const createClientId = () => `todo-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

function persist(todos: Todo[]) {
  AsyncStorage.setItem(STORAGE_KEYS.TODOS, JSON.stringify(todos)).catch(() => {});
}

export const useTodoStore = create<TodoStore>((set, get) => ({
  todos: [],
  loading: false,
  error: null,

  loadFromStorage: async () => {
    set({ loading: true });
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEYS.TODOS);
      const todos: Todo[] = raw ? JSON.parse(raw) : [];
      set({ todos, loading: false });
    } catch {
      set({ loading: false });
    }
  },

  createTodo: (data) => {
    const todo: Todo = {
      clientId: createClientId(),
      text: data.text ?? "",
      done: false,
      dueDate: data.dueDate ?? null,
      priority: data.priority ?? "medium",
      tags: data.tags ?? [],
      isDeleted: false,
      createdAt: now(),
      updatedAt: now(),
      subtasks: data.subtasks ?? [],
      synced: false,
    };
    const todos = [todo, ...get().todos];
    set({ todos });
    persist(todos);
    return todo;
  },

  updateTodo: (clientId, data) => {
    const todos = get().todos.map((t) =>
      t.clientId === clientId
        ? { ...t, ...data, updatedAt: now(), synced: false }
        : t
    );
    set({ todos });
    persist(todos);
  },

  toggleDone: (clientId) => {
    const todos = get().todos.map((t) =>
      t.clientId === clientId
        ? { ...t, done: !t.done, doneAt: !t.done ? now() : undefined, updatedAt: now(), synced: false }
        : t
    );
    set({ todos });
    persist(todos);
  },

  deleteTodo: (clientId) => {
    const todos = get().todos.map((t) =>
      t.clientId === clientId
        ? { ...t, isDeleted: true, updatedAt: now(), synced: false }
        : t
    );
    set({ todos });
    persist(todos);
  },

  addSubtask: (todoClientId, text) => {
    const todos = get().todos.map((t) => {
      if (t.clientId !== todoClientId) return t;
      const subtask: Subtask = { text, done: false, sortOrder: t.subtasks.length };
      return { ...t, subtasks: [...t.subtasks, subtask], updatedAt: now(), synced: false };
    });
    set({ todos });
    persist(todos);
  },

  toggleSubtask: (todoClientId, idx) => {
    const todos = get().todos.map((t) => {
      if (t.clientId !== todoClientId) return t;
      const subtasks = t.subtasks.map((s, i) =>
        i === idx ? { ...s, done: !s.done } : s
      );
      return { ...t, subtasks, updatedAt: now(), synced: false };
    });
    set({ todos });
    persist(todos);
  },

  deleteSubtask: (todoClientId, idx) => {
    const todos = get().todos.map((t) => {
      if (t.clientId !== todoClientId) return t;
      const subtasks = t.subtasks.filter((_, i) => i !== idx);
      return { ...t, subtasks, updatedAt: now(), synced: false };
    });
    set({ todos });
    persist(todos);
  },

  mergeServerChanges: (serverTodos) => {
    const existing = get().todos;
    const byClientId = new Map(existing.map((t) => [t.clientId, t]));

    for (const st of serverTodos) {
      const local = st.clientId ? byClientId.get(st.clientId) : undefined;
      const serverDate = new Date(st.updatedAt).getTime();
      const localDate = local ? new Date(local.updatedAt).getTime() : 0;

      if (!local) {
        byClientId.set(st.clientId ?? st.id!, { ...st, synced: true });
      } else if (serverDate >= localDate) {
        byClientId.set(local.clientId, { ...local, ...st, synced: true });
      }
    }

    const todos = Array.from(byClientId.values()).filter((t) => !t.isDeleted);
    set({ todos });
    persist(todos);
  },

  markSynced: (_ids, serverTodos) => {
    const serverMap = new Map(serverTodos.map((t) => [t.clientId, t]));
    const todos = get().todos.map((t) => {
      const sv = serverMap.get(t.clientId);
      if (sv) return { ...t, id: sv.id ?? t.id, synced: true };
      return t;
    });
    set({ todos });
    persist(todos);
  },

  setError: (error) => set({ error }),
}));
