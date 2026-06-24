// src/screens/NotesScreen.tsx
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  FlatList,
  StyleSheet,
  StatusBar,
  RefreshControl,
  Alert,
  ActivityIndicator,
} from "react-native";
import { useRouter } from "expo-router";
import { useNoteStore } from "../store/noteStore";
import { performSync } from "../services/syncService";
import { COLORS, SPACING, RADIUS, FONT } from "../theme";
import { SyncButton } from "../components/sync-button";
import { containsThaana, divehiTextStyle } from "../utils/divehi";
import dayjs from "dayjs";
import relativeTime from "dayjs/plugin/relativeTime";
dayjs.extend(relativeTime);

export default function NotesScreen() {
  const router = useRouter();
  const {
    notes,
    createNote,
    deleteNote,
    loadFromStorage,
    loadNextPage,
    loadingMore,
    hasMore,
  } = useNoteStore();
  const [query, setQuery] = useState("");
  const [syncing, setSyncing] = useState(false);

  useEffect(() => {
    const timeout = setTimeout(() => {
      loadFromStorage({ q: query });
    }, 180);

    return () => clearTimeout(timeout);
  }, [loadFromStorage, query]);

  const visible = useMemo(() => {
    const q = query.toLowerCase();
    return notes
      .filter((n) => !n.isDeleted)
      .filter(
        (n) =>
          !q ||
          n.title.toLowerCase().includes(q) ||
          n.content.toLowerCase().includes(q)
      )
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  }, [notes, query]);

  const handleSync = useCallback(async () => {
    setSyncing(true);
    await performSync();
    setSyncing(false);
  }, []);

  const handleNew = useCallback(() => {
    const note = createNote();
    router.push({ pathname: "/note/[clientId]", params: { clientId: note.clientId } });
  }, [createNote, router]);

  const handleDelete = useCallback(
    (clientId: string, title: string) => {
      Alert.alert("Delete Note", `Delete "${title}"?`, [
        { text: "Cancel", style: "cancel" },
        { text: "Delete", style: "destructive", onPress: () => deleteNote(clientId) },
      ]);
    },
    [deleteNote]
  );

  const unsynced = notes.filter((n) => !n.isDeleted && !n.synced).length;

  return (
    <View style={s.root}>
      <StatusBar barStyle="dark-content" backgroundColor={COLORS.surface} />

      {/* ── Header ───────────────────────────────────────────── */}
      <View style={s.header}>
        <Text style={s.headerTitle}>Notes</Text>
        <View style={s.headerRight}>
          {unsynced > 0 && (
            <View style={s.unsyncedBadge}>
              <Text style={s.unsyncedText}>{unsynced}</Text>
            </View>
          )}
          <SyncButton onPress={handleSync} syncing={syncing} />
          <TouchableOpacity style={s.newBtn} onPress={handleNew}>
            <Text style={s.newBtnText}>+</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* ── Search ───────────────────────────────────────────── */}
      <View style={s.searchWrap}>
        <TextInput
          style={s.searchInput}
          placeholder="Search notes…"
          placeholderTextColor={COLORS.textMuted}
          value={query}
          onChangeText={setQuery}
          clearButtonMode="while-editing"
        />
      </View>

      {/* ── List ─────────────────────────────────────────────── */}
      <FlatList
        data={visible}
        keyExtractor={(item) => item.clientId}
        contentContainerStyle={visible.length === 0 ? s.emptyContainer : s.listContent}
        refreshControl={
          <RefreshControl
            refreshing={syncing}
            onRefresh={handleSync}
            tintColor={COLORS.primary}
          />
        }
        ListEmptyComponent={
          <View style={s.empty}>
            <Text style={s.emptyIcon}>📝</Text>
            <Text style={s.emptyTitle}>
              {query ? "No notes found" : "No notes yet"}
            </Text>
            <Text style={s.emptySubtitle}>
              {query ? "Try a different search" : "Tap + to create your first note"}
            </Text>
          </View>
        }
        onEndReached={() => {
          if (hasMore) void loadNextPage();
        }}
        onEndReachedThreshold={0.4}
        ListFooterComponent={
          loadingMore ? (
            <View style={s.footerLoading}>
              <ActivityIndicator color={COLORS.primary} />
            </View>
          ) : null
        }
        renderItem={({ item }) => {
          const hasDivehiTitle = containsThaana(item.title);
          const hasDivehiContent = containsThaana(item.content);

          return (
            <TouchableOpacity
              style={s.card}
              onPress={() =>
                router.push({ pathname: "/note/[clientId]", params: { clientId: item.clientId } })
              }
              onLongPress={() => handleDelete(item.clientId, item.title)}
              activeOpacity={0.7}
            >
              <View style={s.cardTop}>
                <Text
                  style={[s.cardTitle, hasDivehiTitle && divehiTextStyle(item.title)]}
                  numberOfLines={1}
                >
                  {item.title || "Untitled"}
                </Text>
                {!item.synced && <View style={s.dot} />}
              </View>
              <Text
                style={[s.cardPreview, hasDivehiContent && divehiTextStyle(item.content)]}
                numberOfLines={2}
              >
                {item.content?.replace(/\n/g, " ") || "No content"}
              </Text>
              <Text style={s.cardDate}>{dayjs(item.updatedAt).fromNow()}</Text>
            </TouchableOpacity>
          );
        }}
      />
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.background },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: SPACING.lg,
    paddingTop: 52,
    paddingBottom: SPACING.md,
    backgroundColor: COLORS.surface,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  headerTitle: { fontSize: FONT.xxl, fontWeight: "700", color: COLORS.text },
  headerRight: { flexDirection: "row", alignItems: "center", gap: SPACING.sm },
  unsyncedBadge: {
    backgroundColor: COLORS.warning,
    borderRadius: RADIUS.full,
    minWidth: 20,
    height: 20,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 5,
  },
  unsyncedText: { color: "#fff", fontSize: FONT.xs, fontWeight: "700" },
  newBtn: {
    backgroundColor: COLORS.primary,
    borderRadius: RADIUS.full,
    width: 36,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
  },
  newBtnText: { color: "#fff", fontSize: 22, fontWeight: "300", lineHeight: 26 },
  searchWrap: {
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.sm,
    backgroundColor: COLORS.surface,
  },
  searchInput: {
    backgroundColor: COLORS.surfaceAlt,
    borderRadius: RADIUS.lg,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    fontSize: FONT.md,
    color: COLORS.text,
  },
  listContent: { padding: SPACING.md, gap: SPACING.sm },
  emptyContainer: { flex: 1 },
  empty: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingTop: 100,
  },
  emptyIcon: { fontSize: 48, marginBottom: SPACING.md },
  emptyTitle: { fontSize: FONT.lg, fontWeight: "600", color: COLORS.text, marginBottom: SPACING.xs },
  emptySubtitle: { fontSize: FONT.sm, color: COLORS.textMuted, textAlign: "center" },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    marginBottom: SPACING.sm,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  cardTop: { flexDirection: "row", alignItems: "center", gap: SPACING.xs, marginBottom: 4 },
  cardTitle: { flex: 1, fontSize: FONT.md, fontWeight: "600", color: COLORS.text },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: COLORS.warning,
  },
  cardPreview: { fontSize: FONT.sm, color: COLORS.textSecondary, marginBottom: 6, lineHeight: 18 },
  cardDate: { fontSize: FONT.xs, color: COLORS.textMuted },
  footerLoading: {
    alignItems: "center",
    paddingVertical: SPACING.lg,
  },
});
