import * as SQLite from "expo-sqlite";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Note, STORAGE_KEYS, Todo } from "./apiService";

export const PAGE_SIZE = 150;

type TodoRow = {
  id: string | null;
  clientId: string;
  text: string;
  done: number;
  doneAt: string | null;
  dueDate: string | null;
  priority: Todo["priority"];
  tags: string;
  isDeleted: number;
  createdAt: string;
  updatedAt: string;
  subtasks: string;
  syncVersion: number | null;
  synced: number;
};

type NoteRow = {
  id: string | null;
  clientId: string;
  title: string;
  content: string;
  isDeleted: number;
  createdAt: string;
  updatedAt: string;
  syncVersion: number | null;
  synced: number;
};

type CountRow = { count: number };
type MetaRow = { value: string };

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

function getDb() {
  dbPromise ??= SQLite.openDatabaseAsync("samugaa-cache.db");
  return dbPromise;
}

export async function initLocalCache() {
  const db = await getDb();

  await db.execAsync(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS notes (
      clientId TEXT PRIMARY KEY NOT NULL,
      id TEXT,
      title TEXT NOT NULL,
      content TEXT NOT NULL,
      isDeleted INTEGER NOT NULL DEFAULT 0,
      createdAt TEXT NOT NULL,
      updatedAt TEXT NOT NULL,
      syncVersion INTEGER,
      synced INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS idx_notes_updated ON notes(updatedAt DESC);
    CREATE INDEX IF NOT EXISTS idx_notes_deleted ON notes(isDeleted);

    CREATE TABLE IF NOT EXISTS todos (
      clientId TEXT PRIMARY KEY NOT NULL,
      id TEXT,
      text TEXT NOT NULL,
      done INTEGER NOT NULL DEFAULT 0,
      doneAt TEXT,
      dueDate TEXT,
      priority TEXT NOT NULL,
      tags TEXT NOT NULL,
      isDeleted INTEGER NOT NULL DEFAULT 0,
      createdAt TEXT NOT NULL,
      updatedAt TEXT NOT NULL,
      subtasks TEXT NOT NULL,
      syncVersion INTEGER,
      synced INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS idx_todos_due_done ON todos(dueDate, done);
    CREATE INDEX IF NOT EXISTS idx_todos_updated ON todos(updatedAt DESC);
    CREATE INDEX IF NOT EXISTS idx_todos_deleted ON todos(isDeleted);

    CREATE TABLE IF NOT EXISTS sync_meta (
      key TEXT PRIMARY KEY NOT NULL,
      value TEXT NOT NULL
    );
  `);

  await migrateLegacyAsyncStorage();
}

function toNote(row: NoteRow): Note {
  return {
    id: row.id ?? undefined,
    clientId: row.clientId,
    title: row.title,
    content: row.content,
    isDeleted: !!row.isDeleted,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    syncVersion: row.syncVersion ?? undefined,
    synced: !!row.synced,
  };
}

function toTodo(row: TodoRow): Todo {
  return {
    id: row.id ?? undefined,
    clientId: row.clientId,
    text: row.text,
    done: !!row.done,
    doneAt: row.doneAt ?? undefined,
    dueDate: row.dueDate,
    priority: row.priority,
    tags: JSON.parse(row.tags || "[]") as string[],
    isDeleted: !!row.isDeleted,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    subtasks: JSON.parse(row.subtasks || "[]") as Todo["subtasks"],
    syncVersion: row.syncVersion ?? undefined,
    synced: !!row.synced,
  };
}

export type TodoQuery = {
  limit?: number;
  offset?: number;
  q?: string;
  done?: boolean;
  tag?: string | null;
  priority?: Todo["priority"] | "all";
  dueFrom?: string;
  dueTo?: string;
};

export type NoteQuery = {
  limit?: number;
  offset?: number;
  q?: string;
};

export const localCache = {
  async setMeta(key: string, value: string) {
    const db = await getDb();
    await db.runAsync(
      "INSERT OR REPLACE INTO sync_meta (key, value) VALUES (?, ?)",
      [key, value],
    );
  },

  async getMeta(key: string) {
    const db = await getDb();
    const row = await db.getFirstAsync<MetaRow>(
      "SELECT value FROM sync_meta WHERE key = ?",
      [key],
    );
    return row?.value ?? null;
  },

  async upsertNote(note: Note) {
    const db = await getDb();
    await db.runAsync(
      `INSERT OR REPLACE INTO notes
        (clientId, id, title, content, isDeleted, createdAt, updatedAt, syncVersion, synced)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        note.clientId,
        note.id ?? null,
        note.title,
        note.content,
        note.isDeleted ? 1 : 0,
        note.createdAt,
        note.updatedAt,
        note.syncVersion ?? null,
        note.synced ? 1 : 0,
      ],
    );
  },

  async upsertNotes(notes: Note[]) {
    for (const note of notes) {
      await this.upsertNote(note);
    }
  },

  async queryNotes(query: NoteQuery = {}) {
    const db = await getDb();
    const limit = query.limit ?? PAGE_SIZE;
    const offset = query.offset ?? 0;
    const args: (string | number)[] = [];
    let where = "WHERE isDeleted = 0";

    if (query.q?.trim()) {
      where += " AND (LOWER(title) LIKE ? OR LOWER(content) LIKE ?)";
      const q = `%${query.q.trim().toLowerCase()}%`;
      args.push(q, q);
    }

    const rows = await db.getAllAsync<NoteRow>(
      `SELECT * FROM notes ${where} ORDER BY updatedAt DESC LIMIT ? OFFSET ?`,
      [...args, limit, offset],
    );
    return rows.map(toNote);
  },

  async countNotes(query: NoteQuery = {}) {
    const db = await getDb();
    const args: string[] = [];
    let where = "WHERE isDeleted = 0";

    if (query.q?.trim()) {
      where += " AND (LOWER(title) LIKE ? OR LOWER(content) LIKE ?)";
      const q = `%${query.q.trim().toLowerCase()}%`;
      args.push(q, q);
    }

    const row = await db.getFirstAsync<CountRow>(
      `SELECT COUNT(*) as count FROM notes ${where}`,
      args,
    );
    return row?.count ?? 0;
  },

  async getNote(clientId: string) {
    const db = await getDb();
    const row = await db.getFirstAsync<NoteRow>(
      "SELECT * FROM notes WHERE clientId = ?",
      [clientId],
    );
    return row ? toNote(row) : null;
  },

  async getUnsyncedNotes() {
    const db = await getDb();
    const rows = await db.getAllAsync<NoteRow>("SELECT * FROM notes WHERE synced = 0");
    return rows.map(toNote);
  },

  async markNotesSynced(clientIds: string[], serverNotes: Note[] = []) {
    const db = await getDb();
    const serverMap = new Map(serverNotes.map((note) => [note.clientId, note]));

    for (const clientId of clientIds) {
      const server = serverMap.get(clientId);
      await db.runAsync(
        "UPDATE notes SET id = COALESCE(?, id), synced = 1 WHERE clientId = ?",
        [server?.id ?? null, clientId],
      );
    }
  },

  async upsertTodo(todo: Todo) {
    const db = await getDb();
    await db.runAsync(
      `INSERT OR REPLACE INTO todos
        (clientId, id, text, done, doneAt, dueDate, priority, tags, isDeleted, createdAt, updatedAt, subtasks, syncVersion, synced)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        todo.clientId,
        todo.id ?? null,
        todo.text,
        todo.done ? 1 : 0,
        todo.doneAt ?? null,
        todo.dueDate ?? null,
        todo.priority,
        JSON.stringify(todo.tags ?? []),
        todo.isDeleted ? 1 : 0,
        todo.createdAt,
        todo.updatedAt,
        JSON.stringify(todo.subtasks ?? []),
        todo.syncVersion ?? null,
        todo.synced ? 1 : 0,
      ],
    );
  },

  async upsertTodos(todos: Todo[]) {
    for (const todo of todos) {
      await this.upsertTodo(todo);
    }
  },

  async queryTodos(query: TodoQuery = {}) {
    const db = await getDb();
    const limit = query.limit ?? PAGE_SIZE;
    const offset = query.offset ?? 0;
    const args: (string | number)[] = [];
    let where = "WHERE isDeleted = 0";

    if (query.q?.trim()) {
      where += " AND (LOWER(text) LIKE ? OR LOWER(tags) LIKE ?)";
      const q = `%${query.q.trim().toLowerCase()}%`;
      args.push(q, q);
    }

    if (query.done != null) {
      where += " AND done = ?";
      args.push(query.done ? 1 : 0);
    }

    if (query.priority && query.priority !== "all") {
      where += " AND priority = ?";
      args.push(query.priority);
    }

    if (query.tag) {
      where += " AND LOWER(tags) LIKE ?";
      args.push(`%"${query.tag.toLowerCase()}"%`);
    }

    if (query.dueFrom) {
      where += " AND dueDate >= ?";
      args.push(query.dueFrom);
    }

    if (query.dueTo) {
      where += " AND dueDate <= ?";
      args.push(query.dueTo);
    }

    const rows = await db.getAllAsync<TodoRow>(
      `SELECT * FROM todos ${where}
       ORDER BY
        CASE WHEN dueDate IS NULL THEN 1 ELSE 0 END ASC,
        dueDate ASC,
        done ASC,
        createdAt DESC
       LIMIT ? OFFSET ?`,
      [...args, limit, offset],
    );
    return rows.map(toTodo);
  },

  async countTodos(query: TodoQuery = {}) {
    const db = await getDb();
    const args: (string | number)[] = [];
    let where = "WHERE isDeleted = 0";

    if (query.q?.trim()) {
      where += " AND (LOWER(text) LIKE ? OR LOWER(tags) LIKE ?)";
      const q = `%${query.q.trim().toLowerCase()}%`;
      args.push(q, q);
    }

    if (query.done != null) {
      where += " AND done = ?";
      args.push(query.done ? 1 : 0);
    }

    if (query.priority && query.priority !== "all") {
      where += " AND priority = ?";
      args.push(query.priority);
    }

    if (query.tag) {
      where += " AND LOWER(tags) LIKE ?";
      args.push(`%"${query.tag.toLowerCase()}"%`);
    }

    if (query.dueFrom) {
      where += " AND dueDate >= ?";
      args.push(query.dueFrom);
    }

    if (query.dueTo) {
      where += " AND dueDate <= ?";
      args.push(query.dueTo);
    }

    const row = await db.getFirstAsync<CountRow>(
      `SELECT COUNT(*) as count FROM todos ${where}`,
      args,
    );
    return row?.count ?? 0;
  },

  async getTodo(clientId: string) {
    const db = await getDb();
    const row = await db.getFirstAsync<TodoRow>(
      "SELECT * FROM todos WHERE clientId = ?",
      [clientId],
    );
    return row ? toTodo(row) : null;
  },

  async getUnsyncedTodos() {
    const db = await getDb();
    const rows = await db.getAllAsync<TodoRow>("SELECT * FROM todos WHERE synced = 0");
    return rows.map(toTodo);
  },

  async markTodosSynced(clientIds: string[], serverTodos: Todo[] = []) {
    const db = await getDb();
    const serverMap = new Map(serverTodos.map((todo) => [todo.clientId, todo]));

    for (const clientId of clientIds) {
      const server = serverMap.get(clientId);
      await db.runAsync(
        "UPDATE todos SET id = COALESCE(?, id), synced = 1 WHERE clientId = ?",
        [server?.id ?? null, clientId],
      );
    }
  },

  async clearContent() {
    const db = await getDb();
    await db.execAsync("DELETE FROM notes; DELETE FROM todos; DELETE FROM sync_meta;");
  },
};

async function migrateLegacyAsyncStorage() {
  const migrated = await localCache.getMeta("legacyAsyncStorageMigrated");
  if (migrated === "true") return;

  const [rawNotes, rawTodos] = await Promise.all([
    AsyncStorage.getItem(STORAGE_KEYS.NOTES),
    AsyncStorage.getItem(STORAGE_KEYS.TODOS),
  ]);

  if (rawNotes) {
    const notes = JSON.parse(rawNotes) as Note[];
    await localCache.upsertNotes(notes);
  }

  if (rawTodos) {
    const todos = JSON.parse(rawTodos) as Todo[];
    await localCache.upsertTodos(todos);
  }

  await localCache.setMeta("legacyAsyncStorageMigrated", "true");
}
