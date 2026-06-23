import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import DateTimePicker from "@react-native-community/datetimepicker";
import dayjs from "dayjs";
import { SyncButton } from "../components/sync-button";
import { Todo } from "../services/apiService";
import { performSync } from "../services/syncService";
import { useTodoStore } from "../store/todoStore";
import { COLORS, FONT, RADIUS, SPACING, priorityColor } from "../theme";

type PriorityFilter = "all" | "low" | "medium" | "high";
type StatusFilter = "all" | "pending" | "done";
type TodoForm = {
  text: string;
  dueDate: string;
  priority: "low" | "medium" | "high";
  tags: string[];
  tagInput: string;
  subtaskText: string;
};

const emptyForm: TodoForm = {
  text: "",
  dueDate: "",
  priority: "medium",
  tags: [],
  tagInput: "",
  subtaskText: "",
};

function normalizeTag(tag: string) {
  return tag.trim().replace(/\s+/g, " ").toLowerCase();
}

function normalizeTags(tags: string[]) {
  return Array.from(new Set(tags.map(normalizeTag).filter(Boolean)));
}

export default function TodoScreen() {
  const {
    todos,
    loadFromStorage,
    createTodo,
    toggleDone,
    deleteTodo,
    updateTodo,
    addSubtask,
    toggleSubtask,
    deleteSubtask,
  } = useTodoStore();

  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [priorityFilter, setPriorityFilter] = useState<PriorityFilter>("all");
  const [tagFilter, setTagFilter] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [syncing, setSyncing] = useState(false);
  const [showModal, setShowModal] = useState(false);
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [editing, setEditing] = useState<Todo | null>(null);
  const [form, setForm] = useState<TodoForm>(emptyForm);

  useEffect(() => {
    loadFromStorage();
  }, [loadFromStorage]);

  const allTags = useMemo(
    () =>
      Array.from(
        new Set(
          todos
            .filter((todo) => !todo.isDeleted)
            .flatMap((todo) => todo.tags)
            .map(normalizeTag)
            .filter(Boolean)
        )
      ).sort((a, b) => a.localeCompare(b)),
    [todos]
  );

  const visible = useMemo(() => {
    const q = query.toLowerCase();

    return todos
      .filter((todo) => !todo.isDeleted)
      .filter((todo) => statusFilter === "all" || (statusFilter === "done" ? todo.done : !todo.done))
      .filter((todo) => priorityFilter === "all" || todo.priority === priorityFilter)
      .filter((todo) => !tagFilter || todo.tags.includes(tagFilter))
      .filter((todo) => !q || todo.text.toLowerCase().includes(q) || todo.tags.some((tag) => tag.includes(q)))
      .sort((a, b) => {
        if (a.done !== b.done) return a.done ? 1 : -1;
        if (a.dueDate && b.dueDate) return a.dueDate.localeCompare(b.dueDate);
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      });
  }, [todos, statusFilter, priorityFilter, tagFilter, query]);

  const unsynced = todos.filter((todo) => !todo.isDeleted && !todo.synced).length;
  const datePickerValue = form.dueDate && dayjs(form.dueDate).isValid()
    ? dayjs(form.dueDate).toDate()
    : new Date();

  const handleSync = useCallback(async () => {
    setSyncing(true);
    await performSync();
    setSyncing(false);
  }, []);

  const openNew = () => {
    setEditing(null);
    setShowDatePicker(false);
    setForm(emptyForm);
    setShowModal(true);
  };

  const openEdit = (todo: Todo) => {
    setEditing(todo);
    setShowDatePicker(false);
    setForm({
      text: todo.text,
      dueDate: todo.dueDate ?? "",
      priority: todo.priority,
      tags: normalizeTags(todo.tags),
      tagInput: "",
      subtaskText: "",
    });
    setShowModal(true);
  };

  const closeModal = () => {
    setShowDatePicker(false);
    setShowModal(false);
  };

  const handleSave = () => {
    if (!form.text.trim()) return;

    const tags = normalizeTags([...form.tags, form.tagInput]);
    const data = {
      text: form.text.trim(),
      dueDate: form.dueDate || null,
      priority: form.priority,
      tags,
    };

    if (editing) {
      updateTodo(editing.clientId, data);
    } else {
      createTodo(data);
    }

    closeModal();
  };

  const addTagToForm = (rawTag = form.tagInput) => {
    const tag = normalizeTag(rawTag);
    if (!tag || form.tags.includes(tag)) return;
    setForm((current) => ({ ...current, tags: [...current.tags, tag], tagInput: "" }));
  };

  const removeTagFromForm = (tag: string) => {
    setForm((current) => ({ ...current, tags: current.tags.filter((item) => item !== tag) }));
  };

  const handleDateValueChange = (_event: unknown, selectedDate: Date) => {
    if (process.env.EXPO_OS !== "ios") {
      setShowDatePicker(false);
    }

    setForm((current) => ({ ...current, dueDate: dayjs(selectedDate).format("YYYY-MM-DD") }));
  };

  const handleAddSubtask = () => {
    if (!editing || !form.subtaskText.trim()) return;

    addSubtask(editing.clientId, form.subtaskText.trim());
    setForm((current) => ({ ...current, subtaskText: "" }));

    const updated = useTodoStore.getState().todos.find((todo) => todo.clientId === editing.clientId);
    if (updated) setEditing(updated);
  };

  const handleDelete = (todo: Todo) => {
    Alert.alert("Delete Task", `Delete "${todo.text}"?`, [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: () => deleteTodo(todo.clientId) },
    ]);
  };

  return (
    <View style={styles.root}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>To-Do</Text>
        <View style={styles.headerRight}>
          {unsynced > 0 && (
            <View style={styles.badge}>
              <Text style={styles.badgeText}>{unsynced}</Text>
            </View>
          )}
          <SyncButton onPress={handleSync} syncing={syncing} />
          <TouchableOpacity style={styles.newBtn} onPress={openNew}>
            <Text style={styles.newBtnText}>+</Text>
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.filterBar}
        contentContainerStyle={styles.filterContent}
      >
        {(["all", "pending", "done"] as StatusFilter[]).map((filter) => (
          <TouchableOpacity
            key={filter}
            style={[styles.pill, statusFilter === filter && styles.pillActive]}
            onPress={() => setStatusFilter(filter)}
          >
            <Text style={[styles.pillText, statusFilter === filter && styles.pillTextActive]}>
              {filter === "all" ? "All" : filter === "pending" ? "Pending" : "Done"}
            </Text>
          </TouchableOpacity>
        ))}
        <View style={styles.pillDivider} />
        {(["all", "high", "medium", "low"] as PriorityFilter[]).map((priority) => (
          <TouchableOpacity
            key={priority}
            style={[styles.pill, priorityFilter === priority && styles.pillActive]}
            onPress={() => setPriorityFilter(priority)}
          >
            <View
              style={[
                styles.priorityDot,
                priority !== "all" && { backgroundColor: priorityColor(priority) },
              ]}
            />
            <Text style={[styles.pillText, priorityFilter === priority && styles.pillTextActive]}>
              {priority === "all" ? "Any" : priority.charAt(0).toUpperCase() + priority.slice(1)}
            </Text>
          </TouchableOpacity>
        ))}
        {allTags.length > 0 && <View style={styles.pillDivider} />}
        {allTags.map((tag) => (
          <TouchableOpacity
            key={tag}
            style={[styles.pill, tagFilter === tag && styles.pillActive]}
            onPress={() => setTagFilter((current) => (current === tag ? null : tag))}
          >
            <Text style={[styles.pillText, tagFilter === tag && styles.pillTextActive]}>{tag}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      <View style={styles.searchWrap}>
        <TextInput
          style={styles.searchInput}
          placeholder="Search tasks or tags..."
          placeholderTextColor={COLORS.textMuted}
          value={query}
          onChangeText={setQuery}
          clearButtonMode="while-editing"
        />
      </View>

      <FlatList
        data={visible}
        keyExtractor={(item) => item.clientId}
        refreshControl={
          <RefreshControl refreshing={syncing} onRefresh={handleSync} tintColor={COLORS.primary} />
        }
        contentContainerStyle={visible.length === 0 ? styles.emptyContainer : styles.listContent}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Text style={styles.emptyTitle}>{query ? "No tasks found" : "No tasks yet"}</Text>
            <Text style={styles.emptySubtitle}>Tap + to add a task</Text>
          </View>
        }
        renderItem={({ item }) => (
          <TodoCard
            item={item}
            onToggle={() => toggleDone(item.clientId)}
            onEdit={() => openEdit(item)}
            onDelete={() => handleDelete(item)}
          />
        )}
      />

      <Modal visible={showModal} animationType="slide" presentationStyle="pageSheet">
        <KeyboardAvoidingView
          style={styles.modal}
          behavior={process.env.EXPO_OS === "ios" ? "padding" : undefined}
        >
          <View style={styles.modalHeader}>
            <TouchableOpacity onPress={closeModal}>
              <Text style={styles.modalCancel}>Cancel</Text>
            </TouchableOpacity>
            <Text style={styles.modalTitle}>{editing ? "Edit Task" : "New Task"}</Text>
            <TouchableOpacity onPress={handleSave}>
              <Text style={styles.modalSave}>Save</Text>
            </TouchableOpacity>
          </View>

          <ScrollView
            style={styles.modalBody}
            contentContainerStyle={styles.modalContent}
            keyboardShouldPersistTaps="handled"
          >
            <Text style={styles.fieldLabel}>Task</Text>
            <TextInput
              style={styles.fieldInput}
              value={form.text}
              onChangeText={(value) => setForm((current) => ({ ...current, text: value }))}
              placeholder="What needs to be done?"
              placeholderTextColor={COLORS.textMuted}
              multiline
              autoFocus
            />

            <Text style={styles.fieldLabel}>Due Date</Text>
            <View style={styles.dateRow}>
              <TouchableOpacity
                style={styles.datePickerButton}
                onPress={() => setShowDatePicker((visible) => !visible)}
              >
                <Text style={[styles.datePickerText, !form.dueDate && styles.placeholderText]}>
                  {form.dueDate ? dayjs(form.dueDate).format("MMM D, YYYY") : "Pick a date"}
                </Text>
              </TouchableOpacity>
              {form.dueDate && (
                <TouchableOpacity
                  style={styles.clearDateBtn}
                  onPress={() => {
                    setShowDatePicker(false);
                    setForm((current) => ({ ...current, dueDate: "" }));
                  }}
                >
                  <Text style={styles.clearDateText}>Clear</Text>
                </TouchableOpacity>
              )}
            </View>
            {showDatePicker && (
              <DateTimePicker
                value={datePickerValue}
                mode="date"
                display={process.env.EXPO_OS === "ios" ? "inline" : "default"}
                onValueChange={handleDateValueChange}
                onDismiss={() => setShowDatePicker(false)}
                minimumDate={new Date(2000, 0, 1)}
                maximumDate={new Date(2100, 11, 31)}
              />
            )}

            <Text style={styles.fieldLabel}>Priority</Text>
            <View style={styles.priorityRow}>
              {(["low", "medium", "high"] as const).map((priority) => (
                <TouchableOpacity
                  key={priority}
                  style={[
                    styles.priorityBtn,
                    form.priority === priority && {
                      backgroundColor: priorityColor(priority),
                      borderColor: priorityColor(priority),
                    },
                  ]}
                  onPress={() => setForm((current) => ({ ...current, priority }))}
                >
                  <Text
                    style={[
                      styles.priorityBtnText,
                      form.priority === priority && { color: "#fff" },
                    ]}
                  >
                    {priority.charAt(0).toUpperCase() + priority.slice(1)}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={styles.fieldLabel}>Tags</Text>
            {form.tags.length > 0 && (
              <View style={styles.editTagList}>
                {form.tags.map((tag) => (
                  <TouchableOpacity key={tag} style={styles.editTag} onPress={() => removeTagFromForm(tag)}>
                    <Text style={styles.editTagText}>{tag}</Text>
                    <Text style={styles.editTagRemove}>x</Text>
                  </TouchableOpacity>
                ))}
              </View>
            )}
            <View style={styles.tagInputRow}>
              <TextInput
                style={[styles.fieldInput, { flex: 1 }]}
                value={form.tagInput}
                onChangeText={(value) => setForm((current) => ({ ...current, tagInput: value }))}
                placeholder="Add a tag"
                placeholderTextColor={COLORS.textMuted}
                autoCapitalize="none"
                returnKeyType="done"
                onSubmitEditing={() => addTagToForm()}
              />
              <TouchableOpacity style={styles.addTagBtn} onPress={() => addTagToForm()}>
                <Text style={styles.addTagText}>Add</Text>
              </TouchableOpacity>
            </View>
            {allTags.some((tag) => !form.tags.includes(tag)) && (
              <View style={styles.suggestedTags}>
                {allTags
                  .filter((tag) => !form.tags.includes(tag))
                  .slice(0, 8)
                  .map((tag) => (
                    <TouchableOpacity key={tag} style={styles.suggestedTag} onPress={() => addTagToForm(tag)}>
                      <Text style={styles.suggestedTagText}>{tag}</Text>
                    </TouchableOpacity>
                  ))}
              </View>
            )}

            {editing && (
              <>
                <Text style={styles.fieldLabel}>Subtasks</Text>
                {editing.subtasks.map((subtask, index) => (
                  <View key={`${subtask.text}-${index}`} style={styles.subtaskRow}>
                    <TouchableOpacity
                      onPress={() => toggleSubtask(editing.clientId, index)}
                      style={[styles.subCheck, subtask.done && styles.subCheckDone]}
                    />
                    <Text style={[styles.subText, subtask.done && styles.subTextDone]}>
                      {subtask.text}
                    </Text>
                    <TouchableOpacity onPress={() => deleteSubtask(editing.clientId, index)}>
                      <Text style={styles.subDelete}>x</Text>
                    </TouchableOpacity>
                  </View>
                ))}
                <View style={styles.addSubRow}>
                  <TextInput
                    style={[styles.fieldInput, { flex: 1 }]}
                    value={form.subtaskText}
                    onChangeText={(value) => setForm((current) => ({ ...current, subtaskText: value }))}
                    placeholder="Add subtask..."
                    placeholderTextColor={COLORS.textMuted}
                    onSubmitEditing={handleAddSubtask}
                    returnKeyType="done"
                  />
                  <TouchableOpacity style={styles.addSubBtn} onPress={handleAddSubtask}>
                    <Text style={styles.addSubBtnText}>Add</Text>
                  </TouchableOpacity>
                </View>
              </>
            )}
          </ScrollView>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

function TodoCard({
  item,
  onToggle,
  onEdit,
  onDelete,
}: {
  item: Todo;
  onToggle: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const isOverdue =
    !item.done && item.dueDate && item.dueDate < dayjs().format("YYYY-MM-DD");
  const completedSubtasks = item.subtasks.filter((subtask) => subtask.done).length;

  return (
    <TouchableOpacity
      style={[styles.card, isOverdue && styles.cardOverdue, item.done && styles.cardDone]}
      onPress={onEdit}
      onLongPress={onDelete}
      activeOpacity={0.8}
    >
      <View style={styles.cardRow}>
        <TouchableOpacity
          onPress={onToggle}
          style={[styles.checkbox, item.done && styles.checkboxDone]}
        />

        <View style={styles.cardBody}>
          <View style={styles.cardTitleRow}>
            <View
              style={[
                styles.priorityDotSm,
                { backgroundColor: priorityColor(item.priority) },
              ]}
            />
            <Text style={[styles.cardText, item.done && styles.cardTextDone]} numberOfLines={2}>
              {item.text}
            </Text>
            {!item.synced && <View style={styles.dot} />}
          </View>

          {item.dueDate && (
            <Text style={[styles.dueDate, isOverdue && styles.dueDateOverdue]}>
              {isOverdue ? "Late: " : "Due: "}
              {dayjs(item.dueDate).format("MMM D, YYYY")}
            </Text>
          )}

          {item.tags.length > 0 && (
            <View style={styles.tags}>
              {item.tags.slice(0, 3).map((tag) => (
                <View key={tag} style={styles.tag}>
                  <Text style={styles.tagText}>{tag}</Text>
                </View>
              ))}
              {item.tags.length > 3 && (
                <View style={styles.tag}>
                  <Text style={styles.tagText}>+{item.tags.length - 3}</Text>
                </View>
              )}
            </View>
          )}

          {item.subtasks.length > 0 && (
            <View style={styles.subtaskProgress}>
              <View
                style={[
                  styles.progressBar,
                  { width: `${(completedSubtasks / item.subtasks.length) * 100}%` },
                ]}
              />
              <Text style={styles.subtaskCount}>
                {completedSubtasks}/{item.subtasks.length}
              </Text>
            </View>
          )}
        </View>
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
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
  badge: {
    backgroundColor: COLORS.warning,
    borderRadius: RADIUS.full,
    minWidth: 20,
    height: 20,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 5,
  },
  badgeText: { color: "#fff", fontSize: FONT.xs, fontWeight: "700" },
  newBtn: {
    backgroundColor: COLORS.primary,
    borderRadius: RADIUS.full,
    width: 38,
    height: 38,
    alignItems: "center",
    justifyContent: "center",
  },
  newBtnText: { color: "#fff", fontSize: 22, fontWeight: "300", lineHeight: 26 },
  filterBar: {
    backgroundColor: COLORS.surface,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    maxHeight: 44,
  },
  filterContent: {
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs,
    gap: SPACING.xs,
    alignItems: "center",
  },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs,
    borderRadius: RADIUS.full,
    backgroundColor: COLORS.surfaceAlt,
    gap: 4,
  },
  pillActive: { backgroundColor: COLORS.primaryLight },
  pillText: { fontSize: FONT.sm, color: COLORS.textSecondary, fontWeight: "500" },
  pillTextActive: { color: COLORS.primary },
  pillDivider: {
    width: 1,
    height: 20,
    backgroundColor: COLORS.border,
    marginHorizontal: SPACING.xs,
  },
  priorityDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: COLORS.border,
  },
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
  listContent: { padding: SPACING.md },
  emptyContainer: { flex: 1 },
  empty: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingTop: 100,
  },
  emptyTitle: { fontSize: FONT.lg, fontWeight: "600", color: COLORS.text, marginBottom: SPACING.xs },
  emptySubtitle: { fontSize: FONT.sm, color: COLORS.textMuted },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    marginBottom: SPACING.sm,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  cardOverdue: { borderColor: COLORS.danger, backgroundColor: "#fff8f8" },
  cardDone: { opacity: 0.6 },
  cardRow: { flexDirection: "row", gap: SPACING.sm },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: COLORS.border,
    marginTop: 1,
  },
  checkboxDone: { backgroundColor: COLORS.success, borderColor: COLORS.success },
  cardBody: { flex: 1, gap: 4 },
  cardTitleRow: { flexDirection: "row", alignItems: "flex-start", gap: 6 },
  cardText: { flex: 1, fontSize: FONT.md, color: COLORS.text, lineHeight: 20 },
  cardTextDone: { textDecorationLine: "line-through", color: COLORS.textMuted },
  priorityDotSm: { width: 8, height: 8, borderRadius: 4, marginTop: 6 },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: COLORS.warning,
    marginTop: 7,
  },
  dueDate: { fontSize: FONT.xs, color: COLORS.textSecondary },
  dueDateOverdue: { color: COLORS.danger },
  tags: { flexDirection: "row", flexWrap: "wrap", gap: 4 },
  tag: {
    backgroundColor: COLORS.primaryLight,
    borderRadius: RADIUS.full,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 2,
  },
  tagText: { fontSize: FONT.xs, color: COLORS.primary, fontWeight: "600" },
  subtaskProgress: { flexDirection: "row", alignItems: "center", gap: SPACING.xs, marginTop: 2 },
  progressBar: {
    height: 4,
    backgroundColor: COLORS.success,
    borderRadius: 2,
    maxWidth: "60%",
  },
  subtaskCount: { fontSize: FONT.xs, color: COLORS.textMuted },
  modal: { flex: 1, backgroundColor: COLORS.surface },
  modalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: SPACING.lg,
    paddingTop: 52,
    paddingBottom: SPACING.md,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  modalCancel: { fontSize: FONT.md, color: COLORS.textSecondary },
  modalTitle: { fontSize: FONT.lg, fontWeight: "700", color: COLORS.text },
  modalSave: { fontSize: FONT.md, color: COLORS.primary, fontWeight: "700" },
  modalBody: { flex: 1 },
  modalContent: { padding: SPACING.lg, paddingBottom: SPACING.xxl },
  fieldLabel: {
    fontSize: FONT.sm,
    fontWeight: "700",
    color: COLORS.textSecondary,
    marginBottom: SPACING.xs,
    marginTop: SPACING.lg,
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  fieldInput: {
    backgroundColor: COLORS.surfaceAlt,
    borderRadius: RADIUS.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    fontSize: FONT.md,
    color: COLORS.text,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  dateRow: { flexDirection: "row", alignItems: "center", gap: SPACING.sm },
  datePickerButton: {
    flex: 1,
    backgroundColor: COLORS.surfaceAlt,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.md,
  },
  datePickerText: { color: COLORS.text, fontSize: FONT.md, fontWeight: "600" },
  placeholderText: { color: COLORS.textMuted, fontWeight: "500" },
  clearDateBtn: {
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.md,
  },
  clearDateText: { color: COLORS.danger, fontSize: FONT.sm, fontWeight: "700" },
  priorityRow: { flexDirection: "row", gap: SPACING.sm },
  priorityBtn: {
    flex: 1,
    paddingVertical: SPACING.sm,
    borderRadius: RADIUS.md,
    borderWidth: 1.5,
    borderColor: COLORS.border,
    alignItems: "center",
  },
  priorityBtnText: { fontSize: FONT.sm, fontWeight: "700", color: COLORS.textSecondary },
  editTagList: { flexDirection: "row", flexWrap: "wrap", gap: SPACING.xs, marginBottom: SPACING.sm },
  editTag: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.xs,
    backgroundColor: COLORS.primaryLight,
    borderRadius: RADIUS.full,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 5,
  },
  editTagText: { color: COLORS.primary, fontSize: FONT.sm, fontWeight: "700" },
  editTagRemove: { color: COLORS.primary, fontSize: FONT.sm, fontWeight: "800" },
  tagInputRow: { flexDirection: "row", alignItems: "center", gap: SPACING.sm },
  addTagBtn: {
    backgroundColor: COLORS.primary,
    borderRadius: RADIUS.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
  },
  addTagText: { color: "#fff", fontSize: FONT.sm, fontWeight: "700" },
  suggestedTags: { flexDirection: "row", flexWrap: "wrap", gap: SPACING.xs, marginTop: SPACING.sm },
  suggestedTag: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.full,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 4,
  },
  suggestedTagText: { color: COLORS.textSecondary, fontSize: FONT.xs, fontWeight: "600" },
  subtaskRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.sm,
    paddingVertical: SPACING.xs,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  subCheck: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: COLORS.border,
  },
  subCheckDone: { backgroundColor: COLORS.success, borderColor: COLORS.success },
  subText: { flex: 1, fontSize: FONT.md, color: COLORS.text },
  subTextDone: { textDecorationLine: "line-through", color: COLORS.textMuted },
  subDelete: { color: COLORS.textMuted, fontSize: FONT.md, padding: SPACING.xs },
  addSubRow: { flexDirection: "row", gap: SPACING.sm, alignItems: "center", marginTop: SPACING.sm },
  addSubBtn: {
    backgroundColor: COLORS.primary,
    borderRadius: RADIUS.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
  },
  addSubBtnText: { color: "#fff", fontWeight: "700", fontSize: FONT.sm },
});
