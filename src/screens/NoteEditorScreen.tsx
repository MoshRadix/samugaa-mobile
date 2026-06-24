import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Alert,
  KeyboardAvoidingView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import dayjs from "dayjs";
import { useNoteStore } from "../store/noteStore";
import { COLORS, FONT, SPACING } from "../theme";
import { Note } from "../services/apiService";
import { divehiTextStyle } from "../utils/divehi";

const AUTOSAVE_DELAY = 800;

export default function NoteEditorScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ clientId?: string | string[] }>();
  const clientId = Array.isArray(params.clientId) ? params.clientId[0] : params.clientId;

  const { notes } = useNoteStore();
  const note = notes.find((item) => item.clientId === clientId);

  if (!clientId || !note) {
    return (
      <View style={styles.root}>
        <Text style={styles.missingText}>Note not found.</Text>
      </View>
    );
  }

  return <NoteEditorForm key={clientId} clientId={clientId} note={note} router={router} />;
}

function NoteEditorForm({
  clientId,
  note,
  router,
}: {
  clientId: string;
  note: Note;
  router: ReturnType<typeof useRouter>;
}) {
  const { updateNote, deleteNote } = useNoteStore();
  const [title, setTitle] = useState(note?.title ?? "");
  const [content, setContent] = useState(note?.content ?? "");
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const titleRef = useRef(title);
  const contentRef = useRef(content);

  useEffect(() => {
    titleRef.current = title;
  }, [title]);

  useEffect(() => {
    contentRef.current = content;
  }, [content]);

  const triggerSave = useCallback(
    (newTitle: string, newContent: string) => {
      if (saveTimer.current) {
        clearTimeout(saveTimer.current);
      }

      saveTimer.current = setTimeout(() => {
        updateNote(clientId, { title: newTitle, content: newContent });
      }, AUTOSAVE_DELAY);
    },
    [clientId, updateNote]
  );

  useEffect(() => {
    return () => {
      if (saveTimer.current) {
        clearTimeout(saveTimer.current);
      }

      if (clientId) {
        updateNote(clientId, {
          title: titleRef.current,
          content: contentRef.current,
        });
      }
    };
  }, [clientId, updateNote]);

  const handleDelete = () => {
    Alert.alert("Delete Note", "Are you sure you want to delete this note?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: () => {
          deleteNote(clientId);
          router.back();
        },
      },
    ]);
  };

  return (
    <KeyboardAvoidingView
      style={styles.root}
      behavior={process.env.EXPO_OS === "ios" ? "padding" : undefined}
    >
      <View style={styles.toolbar}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backButton}>
          <Text style={styles.backText}>Back</Text>
        </TouchableOpacity>

        <View style={styles.toolbarRight}>
          {!note.synced && <View style={styles.unsavedDot} />}
          <Text style={styles.dateText}>{dayjs(note.updatedAt).format("MMM D, h:mm A")}</Text>
          <TouchableOpacity onPress={handleDelete} style={styles.deleteButton}>
            <Text style={styles.deleteText}>Delete</Text>
          </TouchableOpacity>
        </View>
      </View>

      <TextInput
        style={[styles.titleInput, divehiTextStyle(title)]}
        value={title}
        onChangeText={(nextTitle) => {
          setTitle(nextTitle);
          triggerSave(nextTitle, content);
        }}
        placeholder="Title"
        placeholderTextColor={COLORS.textMuted}
        returnKeyType="next"
        multiline={false}
        maxLength={200}
      />

      <TextInput
        style={[styles.contentInput, divehiTextStyle(content)]}
        value={content}
        onChangeText={(nextContent) => {
          setContent(nextContent);
          triggerSave(title, nextContent);
        }}
        placeholder="Start writing..."
        placeholderTextColor={COLORS.textMuted}
        multiline
        textAlignVertical="top"
        scrollEnabled
        autoFocus={!title}
      />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.surface },
  toolbar: {
    alignItems: "center",
    borderBottomColor: COLORS.border,
    borderBottomWidth: 1,
    flexDirection: "row",
    justifyContent: "space-between",
    paddingBottom: SPACING.sm,
    paddingHorizontal: SPACING.lg,
    paddingTop: 52,
  },
  backButton: { paddingVertical: SPACING.xs },
  backText: { color: COLORS.primary, fontSize: FONT.md, fontWeight: "600" },
  toolbarRight: { alignItems: "center", flexDirection: "row", gap: SPACING.sm },
  unsavedDot: {
    backgroundColor: COLORS.warning,
    borderRadius: 4,
    height: 8,
    width: 8,
  },
  dateText: { color: COLORS.textMuted, fontSize: FONT.xs },
  deleteButton: { paddingHorizontal: SPACING.sm, paddingVertical: SPACING.xs },
  deleteText: { color: COLORS.danger, fontSize: FONT.sm, fontWeight: "700" },
  missingText: {
    color: COLORS.textMuted,
    marginTop: 100,
    textAlign: "center",
  },
  titleInput: {
    color: COLORS.text,
    fontSize: FONT.xxl,
    fontWeight: "700",
    paddingBottom: SPACING.sm,
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.lg,
  },
  contentInput: {
    color: COLORS.text,
    flex: 1,
    fontSize: FONT.md,
    lineHeight: 24,
    paddingBottom: SPACING.xxl,
    paddingHorizontal: SPACING.lg,
  },
});
