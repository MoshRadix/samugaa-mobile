import { create } from "zustand";
import { Note } from "../services/apiService";
import { localCache, NoteQuery, PAGE_SIZE } from "../services/localCache";

interface NoteStore {
  notes: Note[];
  loading: boolean;
  loadingMore: boolean;
  hasMore: boolean;
  totalCount: number;
  error: string | null;
  query: NoteQuery;
  loadFromStorage: (query?: NoteQuery) => Promise<void>;
  loadNextPage: () => Promise<void>;
  createNote: (title?: string, content?: string) => Note;
  updateNote: (clientId: string, data: Partial<Note>) => void;
  deleteNote: (clientId: string) => void;
  mergeServerChanges: (serverNotes: Note[]) => Promise<void>;
  markSynced: (ids: Set<string>, serverNotes: Note[]) => Promise<void>;
  setError: (e: string | null) => void;
}

const now = () => new Date().toISOString();
const createClientId = () => `note-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

async function loadPage(query: NoteQuery, offset: number) {
  const pageQuery = { ...query, limit: query.limit ?? PAGE_SIZE, offset };
  const [notes, totalCount] = await Promise.all([
    localCache.queryNotes(pageQuery),
    localCache.countNotes(query),
  ]);

  return {
    notes,
    totalCount,
    hasMore: offset + notes.length < totalCount,
  };
}

export const useNoteStore = create<NoteStore>((set, get) => ({
  notes: [],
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
        notes: page.notes,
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
      const page = await loadPage(state.query, state.notes.length);
      const byClientId = new Map(state.notes.map((note) => [note.clientId, note]));
      for (const note of page.notes) byClientId.set(note.clientId, note);

      const notes = Array.from(byClientId.values());
      set({
        notes,
        totalCount: page.totalCount,
        hasMore: notes.length < page.totalCount,
        loadingMore: false,
      });
    } catch (error) {
      set({ loadingMore: false, error: (error as Error).message });
    }
  },

  createNote: (title = "Untitled", content = "") => {
    const note: Note = {
      clientId: createClientId(),
      title,
      content,
      isDeleted: false,
      createdAt: now(),
      updatedAt: now(),
      synced: false,
    };

    set((state) => ({
      notes: [note, ...state.notes],
      totalCount: state.totalCount + 1,
    }));
    void localCache.upsertNote(note);
    return note;
  },

  updateNote: (clientId, data) => {
    const updatedAt = now();
    let updated: Note | null = null;

    set((state) => ({
      notes: state.notes.map((note) => {
        if (note.clientId !== clientId) return note;
        updated = { ...note, ...data, updatedAt, synced: false };
        return updated;
      }),
    }));

    if (updated) void localCache.upsertNote(updated);
  },

  deleteNote: (clientId) => {
    const updatedAt = now();
    let deleted: Note | null = null;

    set((state) => ({
      notes: state.notes.filter((note) => {
        if (note.clientId !== clientId) return true;
        deleted = { ...note, isDeleted: true, updatedAt, synced: false };
        return false;
      }),
      totalCount: Math.max(0, state.totalCount - 1),
    }));

    if (deleted) void localCache.upsertNote(deleted);
  },

  mergeServerChanges: async (serverNotes) => {
    const existingVisible = new Map(get().notes.map((note) => [note.clientId, note]));
    const mergedVisible = new Map(existingVisible);

    for (const serverNote of serverNotes) {
      const clientId = serverNote.clientId ?? serverNote.id;
      if (!clientId) continue;

      const local = await localCache.getNote(clientId);
      const visible = existingVisible.get(clientId);
      const candidateLocal = local ?? visible;
      const serverDate = new Date(serverNote.updatedAt).getTime();
      const localDate = candidateLocal ? new Date(candidateLocal.updatedAt).getTime() : 0;

      if (!candidateLocal || serverDate >= localDate) {
        const merged = { ...candidateLocal, ...serverNote, clientId, synced: true } as Note;
        await localCache.upsertNote(merged);
        if (!merged.isDeleted && visible) mergedVisible.set(clientId, merged);
        if (merged.isDeleted) mergedVisible.delete(clientId);
      }
    }

    set({ notes: Array.from(mergedVisible.values()).filter((note) => !note.isDeleted) });
  },

  markSynced: async (_ids, serverNotes) => {
    await localCache.markNotesSynced(Array.from(_ids), serverNotes);
    const serverMap = new Map(serverNotes.map((note) => [note.clientId, note]));
    const notes = get().notes.map((note) => {
      if (!_ids.has(note.clientId)) return note;
      const server = serverMap.get(note.clientId);
      const synced = { ...note, id: server?.id ?? note.id, synced: true };
      return synced;
    });
    set({ notes });
  },

  setError: (error) => set({ error }),
}));
