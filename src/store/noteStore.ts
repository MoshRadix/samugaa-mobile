// src/store/noteStore.ts
import { create } from "zustand";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Note, STORAGE_KEYS } from "../services/apiService";

interface NoteStore {
  notes: Note[];
  loading: boolean;
  error: string | null;
  // Actions
  loadFromStorage: () => Promise<void>;
  createNote: (title?: string, content?: string) => Note;
  updateNote: (clientId: string, data: Partial<Note>) => void;
  deleteNote: (clientId: string) => void;
  mergeServerChanges: (serverNotes: Note[]) => void;
  markSynced: (ids: Set<string>, serverNotes: Note[]) => void;
  setError: (e: string | null) => void;
}

const now = () => new Date().toISOString();

const createClientId = () => `note-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

function persistNotes(notes: Note[]) {
  AsyncStorage.setItem(STORAGE_KEYS.NOTES, JSON.stringify(notes)).catch(() => {});
}

export const useNoteStore = create<NoteStore>((set, get) => ({
  notes: [],
  loading: false,
  error: null,

  // ── Load from AsyncStorage on app boot ──────────────────────────────
  loadFromStorage: async () => {
    set({ loading: true });
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEYS.NOTES);
      const notes: Note[] = raw ? JSON.parse(raw) : [];
      set({ notes, loading: false });
    } catch {
      set({ loading: false });
    }
  },

  // ── Create ──────────────────────────────────────────────────────────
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
    const notes = [note, ...get().notes];
    set({ notes });
    persistNotes(notes);
    return note;
  },

  // ── Update ──────────────────────────────────────────────────────────
  updateNote: (clientId, data) => {
    const notes = get().notes.map((n) =>
      n.clientId === clientId
        ? { ...n, ...data, updatedAt: now(), synced: false }
        : n
    );
    set({ notes });
    persistNotes(notes);
  },

  // ── Delete (soft) ───────────────────────────────────────────────────
  deleteNote: (clientId) => {
    const notes = get().notes.map((n) =>
      n.clientId === clientId
        ? { ...n, isDeleted: true, updatedAt: now(), synced: false }
        : n
    );
    set({ notes });
    persistNotes(notes);
  },

  // ── Merge server changes (last-write-wins by updatedAt) ─────────────
  mergeServerChanges: (serverNotes) => {
    const existing = get().notes;
    const byClientId = new Map(existing.map((n) => [n.clientId, n]));
    const byServerId = new Map(existing.filter((n) => n.id).map((n) => [n.id!, n]));

    for (const sn of serverNotes) {
      const local = sn.clientId
        ? byClientId.get(sn.clientId)
        : sn.id
        ? byServerId.get(sn.id)
        : undefined;

      const serverDate = new Date(sn.updatedAt).getTime();
      const localDate = local ? new Date(local.updatedAt).getTime() : 0;

      if (!local) {
        // Brand new from server
        byClientId.set(sn.clientId ?? sn.id!, { ...sn, synced: true });
      } else if (serverDate >= localDate) {
        // Server wins
        byClientId.set(local.clientId, { ...local, ...sn, synced: true });
      }
      // else local is newer – keep local (it'll be pushed on next sync)
    }

    const notes = Array.from(byClientId.values()).filter((n) => !n.isDeleted);
    set({ notes });
    persistNotes(notes);
  },

  // ── Mark notes as synced after successful push ───────────────────────
  markSynced: (_ids, serverNotes) => {
    const serverMap = new Map(serverNotes.map((n) => [n.clientId, n]));
    const notes = get().notes.map((n) => {
      const sv = serverMap.get(n.clientId);
      if (sv) return { ...n, id: sv.id ?? n.id, synced: true };
      return n;
    });
    set({ notes });
    persistNotes(notes);
  },

  setError: (error) => set({ error }),
}));
