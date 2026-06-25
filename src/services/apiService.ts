// src/services/apiService.ts
// Central HTTP client for all Samugaa API calls.
// Reads token + deviceId from AsyncStorage on every request (no in-memory state).

import AsyncStorage from "@react-native-async-storage/async-storage";
import { getDeviceId } from "./deviceService";

// ─── Config ────────────────────────────────────────────────────────────────

export const API_BASE_URL =
  process.env.EXPO_PUBLIC_SAMUGAA_API_URL ??
  "https://moshradix-site.vercel.app";

// ─── Storage keys ──────────────────────────────────────────────────────────

export const STORAGE_KEYS = {
  AUTH_TOKEN: "samugaa:auth_token",
  USER: "samugaa:user",
  DEVICE_ID: "samugaa:device_id",
  LAST_SYNC: "samugaa:last_sync",
  NOTES: "samugaa:notes",
  TODOS: "samugaa:todos",
} as const;

type ApiErrorBody = {
  error?: unknown;
};

// ─── Types ─────────────────────────────────────────────────────────────────

export interface ApiUser {
  id: string;
  email: string;
  name?: string;
}

export type AuthSessionResponse = {
  token: string;
  user: ApiUser;
  deviceId: string;
};

export type RegisterResponse =
  | AuthSessionResponse
  | {
      success: true;
      requiresVerification: true;
      message: string;
      user?: ApiUser;
      deviceId?: string;
    };

export interface Note {
  id?: string;
  clientId: string;
  title: string;
  content: string;
  isDeleted: boolean;
  createdAt: string;
  updatedAt: string;
  syncVersion?: number;
  synced?: boolean; // local flag only
}

export interface Subtask {
  id?: string;
  text: string;
  done: boolean;
  sortOrder: number;
}

export interface Todo {
  id?: string;
  clientId: string;
  text: string;
  done: boolean;
  doneAt?: string;
  dueDate?: string | null;
  priority: "low" | "medium" | "high";
  tags: string[];
  isDeleted: boolean;
  createdAt: string;
  updatedAt: string;
  subtasks: Subtask[];
  syncVersion?: number;
  synced?: boolean;
}

export type PageParams = {
  limit?: number;
  offset?: number;
  cursor?: string;
  updated_after?: string;
  since?: string;
  q?: string;
};

export type TodoPageParams = PageParams & {
  done?: string;
  priority?: string;
  tag?: string;
  due_from?: string;
  due_to?: string;
};

export type PageResponse<T> = {
  items: T[];
  total?: number;
  nextCursor?: string | null;
  hasMore: boolean;
};

// ─── Core fetch wrapper ────────────────────────────────────────────────────

async function apiFetch<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const token = await AsyncStorage.getItem(STORAGE_KEYS.AUTH_TOKEN);
  const deviceId = await getDeviceId();

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(deviceId ? { "X-Device-ID": deviceId } : {}),
    ...(options.headers as Record<string, string>),
  };

  const res = await fetch(`${API_BASE_URL}${path}`, { ...options, headers });

  if (!res.ok) {
    const errorBody = (await res.json().catch(() => ({ error: res.statusText }))) as ApiErrorBody;
    throw Object.assign(new Error(formatApiError(errorBody, res.statusText)), {
      status: res.status,
      body: errorBody,
    });
  }

  return res.json() as Promise<T>;
}

function formatApiError(errorBody: ApiErrorBody, fallback: string) {
  const { error } = errorBody;

  if (typeof error === "string") {
    return error;
  }

  if (isValidationError(error)) {
    const messages = [
      ...error.formErrors,
      ...Object.entries(error.fieldErrors).flatMap(([field, fieldErrors]) =>
        fieldErrors.map((message) => `${field}: ${message}`),
      ),
    ];

    if (messages.length > 0) {
      return messages.join("\n");
    }
  }

  return fallback || "API error";
}

function isValidationError(
  error: unknown,
): error is { formErrors: string[]; fieldErrors: Record<string, string[]> } {
  if (!error || typeof error !== "object") {
    return false;
  }

  const candidate = error as {
    formErrors?: unknown;
    fieldErrors?: unknown;
  };

  return Array.isArray(candidate.formErrors) && isFieldErrorMap(candidate.fieldErrors);
}

function isFieldErrorMap(value: unknown): value is Record<string, string[]> {
  return (
    !!value &&
    typeof value === "object" &&
    Object.values(value).every(
      (messages) =>
        Array.isArray(messages) &&
        messages.every((message) => typeof message === "string"),
    )
  );
}

// ─── Auth ──────────────────────────────────────────────────────────────────

export const authApi = {
  register: (data: {
    email: string;
    password: string;
    name?: string;
    deviceName: string;
    platform: string;
  }) =>
    apiFetch<RegisterResponse>("/api/auth", {
      method: "POST",
      body: JSON.stringify({ action: "register", ...data }),
    }),

  login: (data: {
    email: string;
    password: string;
    deviceName?: string;
    platform?: string;
    deviceId?: string;
    pushToken?: string;
  }) =>
    apiFetch<AuthSessionResponse>("/api/auth", {
      method: "POST",
      body: JSON.stringify({ action: "login", ...data }),
    }),

  resendVerification: (data: { email: string }) =>
    apiFetch<{ message?: string }>("/api/auth", {
      method: "POST",
      body: JSON.stringify({ action: "resendVerification", ...data }),
    }),

  requestPasswordReset: (data: { email: string }) =>
    apiFetch<{ message?: string }>("/api/auth", {
      method: "POST",
      body: JSON.stringify({ action: "requestPasswordReset", ...data }),
    }),

  me: () => apiFetch<{ user: ApiUser }>("/api/auth?action=me"),

  devices: () => apiFetch<{ devices: unknown[] }>("/api/auth?action=devices"),
};

// ─── Notes ─────────────────────────────────────────────────────────────────

export const notesApi = {
  list: (params?: PageParams) => {
    const qs = new URLSearchParams(
      Object.entries(params ?? {}).filter(([, v]) => v != null) as [
        string,
        string,
      ][],
    ).toString();
    return apiFetch<{ notes: Note[]; total: number }>(
      `/api/notes${qs ? `?${qs}` : ""}`,
    );
  },

  listPage: async (params: PageParams = {}): Promise<PageResponse<Note>> => {
    const limit = params.limit ?? 200;
    const result = await notesApi.list({ ...params, limit });
    return {
      items: result.notes,
      total: result.total,
      nextCursor: result.notes.length >= limit
        ? (params.offset != null ? String(params.offset + result.notes.length) : undefined)
        : null,
      hasMore: result.notes.length >= limit,
    };
  },

  create: (note: Pick<Note, "title" | "content" | "clientId">) =>
    apiFetch<{ note: Note }>("/api/notes", {
      method: "POST",
      body: JSON.stringify(note),
    }),

  update: (id: string, data: Partial<Note>, clientUpdatedAt?: string) =>
    apiFetch<{ note: Note }>(`/api/notes/${id}`, {
      method: "PUT",
      headers: clientUpdatedAt
        ? { "X-Client-Updated-At": clientUpdatedAt }
        : {},
      body: JSON.stringify(data),
    }),

  delete: (id: string) =>
    apiFetch<{ success: boolean }>(`/api/notes/${id}`, { method: "DELETE" }),
};

// ─── Todos ─────────────────────────────────────────────────────────────────

export const todosApi = {
  list: (params?: TodoPageParams) => {
    const qs = new URLSearchParams(
      Object.entries(params ?? {}).filter(([, v]) => v != null) as [
        string,
        string,
      ][],
    ).toString();
    return apiFetch<{ todos: Todo[]; total: number }>(
      `/api/todos${qs ? `?${qs}` : ""}`,
    );
  },

  listPage: async (params: TodoPageParams = {}): Promise<PageResponse<Todo>> => {
    const limit = params.limit ?? 200;
    const result = await todosApi.list({ ...params, limit });
    return {
      items: result.todos,
      total: result.total,
      nextCursor: result.todos.length >= limit
        ? (params.offset != null ? String(params.offset + result.todos.length) : undefined)
        : null,
      hasMore: result.todos.length >= limit,
    };
  },

  create: (todo: Omit<Todo, "id" | "synced" | "syncVersion">) =>
    apiFetch<{ todo: Todo }>("/api/todos", {
      method: "POST",
      body: JSON.stringify(todo),
    }),

  update: (id: string, data: Partial<Todo>) =>
    apiFetch<{ todo: Todo }>(`/api/todos/${id}`, {
      method: "PUT",
      body: JSON.stringify(data),
    }),

  delete: (id: string) =>
    apiFetch<{ success: boolean }>(`/api/todos/${id}`, { method: "DELETE" }),
};

// ─── Bulk sync ─────────────────────────────────────────────────────────────

export const syncApi = {
  sync: (payload: {
    since?: string;
    notes: Partial<Note>[];
    todos: Partial<Todo>[];
  }) =>
    apiFetch<{
      syncedAt: string;
      notes: {
        created: string[];
        updated: string[];
        conflicts: unknown[];
        serverChanges: Note[];
      };
      todos: {
        created: string[];
        updated: string[];
        conflicts: unknown[];
        serverChanges: Todo[];
      };
    }>("/api/sync", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
};
