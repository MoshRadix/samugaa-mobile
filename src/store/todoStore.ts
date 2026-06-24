import { create } from "zustand";
import { Todo, Subtask } from "../services/apiService";
import { localCache, PAGE_SIZE, TodoQuery } from "../services/localCache";

interface TodoStore {
  todos: Todo[];
  loading: boolean;
  loadingMore: boolean;
  hasMore: boolean;
  totalCount: number;
  error: string | null;
  query: TodoQuery;
  loadFromStorage: (query?: TodoQuery) => Promise<void>;
  loadNextPage: () => Promise<void>;
  createTodo: (data: Partial<Todo>) => Todo;
  updateTodo: (clientId: string, data: Partial<Todo>) => void;
  toggleDone: (clientId: string) => void;
  deleteTodo: (clientId: string) => void;
  addSubtask: (todoClientId: string, text: string) => void;
  toggleSubtask: (todoClientId: string, subtaskIdx: number) => void;
  deleteSubtask: (todoClientId: string, subtaskIdx: number) => void;
  mergeServerChanges: (serverTodos: Todo[]) => Promise<void>;
  markSynced: (ids: Set<string>, serverTodos: Todo[]) => Promise<void>;
  setError: (e: string | null) => void;
}

const now = () => new Date().toISOString();
const createClientId = () => `todo-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

async function loadPage(query: TodoQuery, offset: number) {
  const pageQuery = { ...query, limit: query.limit ?? PAGE_SIZE, offset };
  const [todos, totalCount] = await Promise.all([
    localCache.queryTodos(pageQuery),
    localCache.countTodos(query),
  ]);

  return {
    todos,
    totalCount,
    hasMore: offset + todos.length < totalCount,
  };
}

export const useTodoStore = create<TodoStore>((set, get) => ({
  todos: [],
  loading: false,
  loadingMore: false,
  hasMore: true,
  totalCount: 0,
  error: null,
  query: { limit: PAGE_SIZE },

  loadFromStorage: async (query = {}) => {
    const nextQuery = { limit: PAGE_SIZE, ...query };
    set({ loading: true, query: nextQuery, error: null });
    try {
      const page = await loadPage(nextQuery, 0);
      set({
        todos: page.todos,
        totalCount: page.totalCount,
        hasMore: page.hasMore,
        loading: false,
      });
    } catch (error) {
      set({ loading: false, error: (error as Error).message });
    }
  },

  loadNextPage: async () => {
    const state = get();
    if (state.loading || state.loadingMore || !state.hasMore) return;

    set({ loadingMore: true });
    try {
      const page = await loadPage(state.query, state.todos.length);
      const byClientId = new Map(state.todos.map((todo) => [todo.clientId, todo]));
      for (const todo of page.todos) byClientId.set(todo.clientId, todo);

      const todos = Array.from(byClientId.values());
      set({
        todos,
        totalCount: page.totalCount,
        hasMore: todos.length < page.totalCount,
        loadingMore: false,
      });
    } catch (error) {
      set({ loadingMore: false, error: (error as Error).message });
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

    set((state) => ({
      todos: [todo, ...state.todos],
      totalCount: state.totalCount + 1,
    }));
    void localCache.upsertTodo(todo);
    return todo;
  },

  updateTodo: (clientId, data) => {
    const updatedAt = now();
    let updated: Todo | null = null;

    set((state) => ({
      todos: state.todos.map((todo) => {
        if (todo.clientId !== clientId) return todo;
        updated = { ...todo, ...data, updatedAt, synced: false };
        return updated;
      }),
    }));

    if (updated) void localCache.upsertTodo(updated);
  },

  toggleDone: (clientId) => {
    const updatedAt = now();
    let updated: Todo | null = null;

    set((state) => ({
      todos: state.todos.map((todo) => {
        if (todo.clientId !== clientId) return todo;
        updated = {
          ...todo,
          done: !todo.done,
          doneAt: !todo.done ? updatedAt : undefined,
          updatedAt,
          synced: false,
        };
        return updated;
      }),
    }));

    if (updated) void localCache.upsertTodo(updated);
  },

  deleteTodo: (clientId) => {
    const updatedAt = now();
    let deleted: Todo | null = null;

    set((state) => ({
      todos: state.todos.filter((todo) => {
        if (todo.clientId !== clientId) return true;
        deleted = { ...todo, isDeleted: true, updatedAt, synced: false };
        return false;
      }),
      totalCount: Math.max(0, state.totalCount - 1),
    }));

    if (deleted) void localCache.upsertTodo(deleted);
  },

  addSubtask: (todoClientId, text) => {
    const updatedAt = now();
    let updated: Todo | null = null;

    set((state) => ({
      todos: state.todos.map((todo) => {
        if (todo.clientId !== todoClientId) return todo;
        const subtask: Subtask = { text, done: false, sortOrder: todo.subtasks.length };
        updated = {
          ...todo,
          subtasks: [...todo.subtasks, subtask],
          updatedAt,
          synced: false,
        };
        return updated;
      }),
    }));

    if (updated) void localCache.upsertTodo(updated);
  },

  toggleSubtask: (todoClientId, idx) => {
    const updatedAt = now();
    let updated: Todo | null = null;

    set((state) => ({
      todos: state.todos.map((todo) => {
        if (todo.clientId !== todoClientId) return todo;
        const subtasks = todo.subtasks.map((subtask, index) =>
          index === idx ? { ...subtask, done: !subtask.done } : subtask,
        );
        updated = { ...todo, subtasks, updatedAt, synced: false };
        return updated;
      }),
    }));

    if (updated) void localCache.upsertTodo(updated);
  },

  deleteSubtask: (todoClientId, idx) => {
    const updatedAt = now();
    let updated: Todo | null = null;

    set((state) => ({
      todos: state.todos.map((todo) => {
        if (todo.clientId !== todoClientId) return todo;
        updated = {
          ...todo,
          subtasks: todo.subtasks.filter((_, index) => index !== idx),
          updatedAt,
          synced: false,
        };
        return updated;
      }),
    }));

    if (updated) void localCache.upsertTodo(updated);
  },

  mergeServerChanges: async (serverTodos) => {
    const visible = new Map(get().todos.map((todo) => [todo.clientId, todo]));
    const mergedVisible = new Map(visible);

    for (const serverTodo of serverTodos) {
      const clientId = serverTodo.clientId ?? serverTodo.id;
      if (!clientId) continue;

      const local = await localCache.getTodo(clientId);
      const visibleTodo = visible.get(clientId);
      const candidateLocal = local ?? visibleTodo;
      const serverDate = new Date(serverTodo.updatedAt).getTime();
      const localDate = candidateLocal ? new Date(candidateLocal.updatedAt).getTime() : 0;

      if (!candidateLocal || serverDate >= localDate) {
        const merged = { ...candidateLocal, ...serverTodo, clientId, synced: true } as Todo;
        await localCache.upsertTodo(merged);
        if (!merged.isDeleted && visibleTodo) mergedVisible.set(clientId, merged);
        if (merged.isDeleted) mergedVisible.delete(clientId);
      }
    }

    set({ todos: Array.from(mergedVisible.values()).filter((todo) => !todo.isDeleted) });
  },

  markSynced: async (_ids, serverTodos) => {
    await localCache.markTodosSynced(Array.from(_ids), serverTodos);
    const serverMap = new Map(serverTodos.map((todo) => [todo.clientId, todo]));
    const todos = get().todos.map((todo) => {
      if (!_ids.has(todo.clientId)) return todo;
      const server = serverMap.get(todo.clientId);
      const synced = { ...todo, id: server?.id ?? todo.id, synced: true };
      return synced;
    });
    set({ todos });
  },

  setError: (error) => set({ error }),
}));
