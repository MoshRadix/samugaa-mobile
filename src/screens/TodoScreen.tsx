import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Alert,
  ActivityIndicator,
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
type TodoDateGroup = {
  key: string;
  title: string;
  subtitle: string;
  data: Todo[];
};
type TodoForm = {
  text: string;
  dueDate: string;
  priority: "low" | "medium" | "high";
  tags: string[];
  tagInput: string;
};

type PillTone = "status" | "priorityHigh" | "priorityMedium" | "priorityLow" | "custom";

const emptyForm: TodoForm = {
  text: "",
  dueDate: "",
  priority: "medium",
  tags: [],
  tagInput: "",
};

type AbstractShape = {
  id: string;
  size: number;
  top: number;
  left: number;
  color: string;
  opacity: number;
  rotate: string;
  radius: number;
};

const abstractPalette = [
  COLORS.primaryLight,
  COLORS.accentLight,
  COLORS.skyLight,
  "#f4ecd8",
  "#e9f3e5",
];

function createAbstractShapes() {
  return Array.from({ length: 9 }, (_, index): AbstractShape => {
    const size = 58 + Math.round(Math.random() * 112);
    return {
      id: `shape-${index}`,
      size,
      top: Math.round(Math.random() * 760) - 80,
      left: Math.round(Math.random() * 360) - 72,
      color: abstractPalette[index % abstractPalette.length],
      opacity: 0.3 + Math.random() * 0.22,
      rotate: `${Math.round(Math.random() * 56) - 28}deg`,
      radius: index % 3 === 0 ? 28 : RADIUS.full,
    };
  });
}

const abstractShapes = createAbstractShapes();

const statusFilters: { value: StatusFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "pending", label: "In Progress" },
  { value: "done", label: "Completed" },
];

const priorityFilters: { value: PriorityFilter; label: string; tone: PillTone }[] = [
  { value: "all", label: "Any", tone: "custom" },
  { value: "high", label: "High", tone: "priorityHigh" },
  { value: "medium", label: "Medium", tone: "priorityMedium" },
  { value: "low", label: "Low", tone: "priorityLow" },
];

function normalizeTag(tag: string) {
  return tag.trim().replace(/\s+/g, " ").toLowerCase();
}

function normalizeTags(tags: string[]) {
  return Array.from(new Set(tags.map(normalizeTag).filter(Boolean)));
}

function getTodoDateKey(todo: Todo) {
  return todo.dueDate || "no-date";
}

function formatGroupTitle(key: string) {
  if (key === "no-date") return "No date";

  const date = dayjs(key);
  if (date.isSame(dayjs(), "day")) return "Today";
  if (date.isSame(dayjs().add(1, "day"), "day")) return "Tomorrow";
  if (date.isSame(dayjs().subtract(1, "day"), "day")) return "Yesterday";

  return date.format("dddd, MMM D");
}

function formatGroupSubtitle(key: string, count: number) {
  const taskLabel = count === 1 ? "task" : "tasks";
  if (key === "no-date") return `${count} ${taskLabel}`;

  return `${dayjs(key).format("YYYY-MM-DD")} · ${count} ${taskLabel}`;
}

function compareByDateThenProgress(a: Todo, b: Todo) {
  const aDate = getTodoDateKey(a);
  const bDate = getTodoDateKey(b);

  if (aDate !== bDate) {
    if (aDate === "no-date") return 1;
    if (bDate === "no-date") return -1;
    return aDate.localeCompare(bDate);
  }

  if (a.done !== b.done) return a.done ? 1 : -1;

  return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
}

function compareDateKeys(a: string, b: string) {
  if (a === "no-date") return 1;
  if (b === "no-date") return -1;
  return a.localeCompare(b);
}

function formatLateLabel(dueDate: string) {
  const daysLate = dayjs().startOf("day").diff(dayjs(dueDate).startOf("day"), "day");
  const dayLabel = daysLate === 1 ? "day" : "days";

  return `Late by ${daysLate} ${dayLabel}`;
}

export default function TodoScreen() {
  const {
    todos,
    loadFromStorage,
    loadNextPage,
    createTodo,
    toggleDone,
    deleteTodo,
    updateTodo,
    loadingMore,
    hasMore,
  } = useTodoStore();

  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [priorityFilter, setPriorityFilter] = useState<PriorityFilter>("all");
  const [filtersCollapsed, setFiltersCollapsed] = useState(true);
  const [tagFilter, setTagFilter] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [syncing, setSyncing] = useState(false);
  const [showModal, setShowModal] = useState(false);
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [editing, setEditing] = useState<Todo | null>(null);
  const [form, setForm] = useState<TodoForm>(emptyForm);

  useEffect(() => {
    const timeout = setTimeout(() => {
      loadFromStorage({
        q: query,
        done: statusFilter === "all" ? undefined : statusFilter === "done",
        priority: priorityFilter,
        tag: tagFilter,
      });
    }, 180);

    return () => clearTimeout(timeout);
  }, [loadFromStorage, priorityFilter, query, statusFilter, tagFilter]);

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
      .sort(compareByDateThenProgress);
  }, [todos, statusFilter, priorityFilter, tagFilter, query]);

  const visibleGroups = useMemo<TodoDateGroup[]>(() => {
    const groups = new Map<string, Todo[]>();

    for (const todo of visible) {
      const key = getTodoDateKey(todo);
      const group = groups.get(key) ?? [];
      group.push(todo);
      groups.set(key, group);
    }

    return Array.from(groups.entries())
      .sort(([aKey, aData], [bKey, bData]) => {
        const aHasPending = aData.some((todo) => !todo.done);
        const bHasPending = bData.some((todo) => !todo.done);

        if (aHasPending !== bHasPending) return aHasPending ? -1 : 1;

        return compareDateKeys(aKey, bKey);
      })
      .map(([key, data]) => ({
        key,
        title: formatGroupTitle(key),
        subtitle: formatGroupSubtitle(key, data.length),
        data: data.sort(compareByDateThenProgress),
      }));
  }, [visible]);

  const unsynced = todos.filter((todo) => !todo.isDeleted && !todo.synced).length;
  const statusSummary =
    statusFilters.find((status) => status.value === statusFilter)?.label ?? "All";
  const prioritySummary =
    priorityFilters.find((priority) => priority.value === priorityFilter)?.label ?? "Any";
  const filterSummary = [statusSummary, prioritySummary, tagFilter]
    .filter((item, index) => index < 2 || Boolean(item))
    .join(" / ");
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

  const handleDelete = (todo: Todo) => {
    Alert.alert("Delete Task", `Delete "${todo.text}"?`, [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: () => deleteTodo(todo.clientId) },
    ]);
  };

  return (
    <View style={styles.root}>
      <AbstractBackdrop shapes={abstractShapes} />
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

      <View style={styles.topPanel}>
        <View style={styles.searchWrap}>
          <TextInput
            style={styles.searchInput}
            placeholder="Search tasks or tags..."
            placeholderTextColor={COLORS.textMuted}
            value={query}
            onChangeText={setQuery}
            clearButtonMode="while-editing"
            accessibilityLabel="Search tasks and tags"
          />
        </View>

        <View style={styles.filtersPanel}>
          <TouchableOpacity
            style={styles.filterHeader}
            onPress={() => setFiltersCollapsed((collapsed) => !collapsed)}
            activeOpacity={0.72}
            accessibilityRole="button"
            accessibilityState={{ expanded: !filtersCollapsed }}
            accessibilityLabel="Task filters"
          >
            <Text style={[styles.filterLabel, styles.filterHeaderLabel]}>Tags</Text>
            <View style={styles.filterHeaderRight}>
              <Text style={styles.filterSummary} numberOfLines={1}>
                {filterSummary}
              </Text>
              <Text style={styles.filterToggle}>{filtersCollapsed ? "Show" : "Hide"}</Text>
            </View>
          </TouchableOpacity>

          {!filtersCollapsed && (
            <>
              <FilterGroup title="Status">
                {statusFilters.map((filter) => (
                  <FilterPill
                    key={filter.value}
                    label={filter.label}
                    tone="status"
                    shape="status"
                    selected={statusFilter === filter.value}
                    onPress={() => setStatusFilter(filter.value)}
                  />
                ))}
              </FilterGroup>

              <FilterGroup title="Priority">
                {priorityFilters.map((priority) => (
                  <FilterPill
                    key={priority.value}
                    label={priority.label}
                    tone={priority.tone}
                    shape="priority"
                    selected={priorityFilter === priority.value}
                    onPress={() => setPriorityFilter(priority.value)}
                  />
                ))}
              </FilterGroup>

              {allTags.length > 0 && (
                <FilterGroup title="Custom">
                  {allTags.map((tag) => (
                    <FilterPill
                      key={tag}
                      label={tag}
                      tone="custom"
                      shape="custom"
                      selected={tagFilter === tag}
                      onPress={() => setTagFilter((current) => (current === tag ? null : tag))}
                    />
                  ))}
                </FilterGroup>
              )}
            </>
          )}
        </View>
      </View>

      <FlatList
        data={visibleGroups}
        style={styles.list}
        keyExtractor={(item) => item.key}
        refreshControl={
          <RefreshControl refreshing={syncing} onRefresh={handleSync} tintColor={COLORS.primary} />
        }
        contentContainerStyle={visibleGroups.length === 0 ? styles.emptyContainer : styles.listContent}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Text style={styles.emptyTitle}>{query ? "No tasks found" : "No tasks yet"}</Text>
            <Text style={styles.emptySubtitle}>Tap + to add a task</Text>
          </View>
        }
        onEndReached={() => {
          if (hasMore) void loadNextPage();
        }}
        onEndReachedThreshold={0.4}
        ListFooterComponent={
          loadingMore ? (
            <View style={styles.footerLoading}>
              <ActivityIndicator color={COLORS.primary} />
            </View>
          ) : null
        }
        renderItem={({ item }) => (
          <DatePanel
            group={item}
            onToggle={(todo) => toggleDone(todo.clientId)}
            onEdit={openEdit}
            onDelete={handleDelete}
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

          </ScrollView>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

function FilterGroup({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={styles.filterGroup}>
      <Text style={styles.filterLabel}>{title}</Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.filterContent}
      >
        {children}
      </ScrollView>
    </View>
  );
}

function FilterPill({
  label,
  tone,
  shape,
  selected,
  onPress,
}: {
  label: string;
  tone: PillTone;
  shape: "status" | "priority" | "custom";
  selected: boolean;
  onPress: () => void;
}) {
  const toneStyle = pillToneStyles[tone];

  return (
    <TouchableOpacity
      style={[
        styles.pill,
        { backgroundColor: selected ? toneStyle.activeBackground : toneStyle.background },
        { borderColor: selected ? toneStyle.activeBorder : toneStyle.border },
      ]}
      onPress={onPress}
      activeOpacity={0.78}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={`${label} ${shape} filter`}
    >
      <View
        style={[
          styles.pillIcon,
          styles[`${shape}Icon`],
          { backgroundColor: selected ? toneStyle.activeIcon : toneStyle.icon },
        ]}
      />
      <Text style={[styles.pillText, { color: selected ? toneStyle.activeText : toneStyle.text }]}>
        {label}
      </Text>
    </TouchableOpacity>
  );
}

function AbstractBackdrop({ shapes }: { shapes: AbstractShape[] }) {
  return (
    <View pointerEvents="none" style={styles.backdrop}>
      {shapes.map((shape) => (
        <View
          key={shape.id}
          style={[
            styles.abstractShape,
            {
              width: shape.size,
              height: shape.size,
              top: shape.top,
              left: shape.left,
              backgroundColor: shape.color,
              opacity: shape.opacity,
              borderRadius: shape.radius,
              transform: [{ rotate: shape.rotate }],
            },
          ]}
        />
      ))}
      <View style={styles.abstractLine} />
    </View>
  );
}

function TodoCard({
  item,
  onToggle,
  onEdit,
  onDelete,
  isLast,
}: {
  item: Todo;
  onToggle: () => void;
  onEdit: () => void;
  onDelete: () => void;
  isLast?: boolean;
}) {
  const isOverdue =
    !item.done && item.dueDate && item.dueDate < dayjs().format("YYYY-MM-DD");

  return (
    <TouchableOpacity
      style={[
        styles.taskItem,
        isOverdue && styles.taskItemOverdue,
        item.done && styles.taskItemDone,
        isLast && styles.taskItemLast,
      ]}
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
              {isOverdue ? `${formatLateLabel(item.dueDate)}: ` : "Due: "}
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

        </View>
      </View>
    </TouchableOpacity>
  );
}

function DatePanel({
  group,
  onToggle,
  onEdit,
  onDelete,
}: {
  group: TodoDateGroup;
  onToggle: (todo: Todo) => void;
  onEdit: (todo: Todo) => void;
  onDelete: (todo: Todo) => void;
}) {
  return (
    <View style={styles.datePanel}>
      <View style={styles.datePanelHeader}>
        <Text style={styles.datePanelTitle}>{group.title}</Text>
        <Text style={styles.datePanelSubtitle}>{group.subtitle}</Text>
      </View>
      <View style={styles.datePanelBody}>
        {group.data.map((todo, index) => (
          <TodoCard
            key={todo.clientId}
            item={todo}
            onToggle={() => onToggle(todo)}
            onEdit={() => onEdit(todo)}
            onDelete={() => onDelete(todo)}
            isLast={index === group.data.length - 1}
          />
        ))}
      </View>
    </View>
  );
}

const pillToneStyles = {
  status: {
    background: "#eef8f2",
    border: "#bfdcc9",
    text: "#22583a",
    icon: COLORS.success,
    activeBackground: "#246b45",
    activeBorder: "#246b45",
    activeText: "#ffffff",
    activeIcon: "#ffffff",
  },
  priorityHigh: {
    background: "#fff0f1",
    border: "#f2c7cc",
    text: "#9f3038",
    icon: COLORS.danger,
    activeBackground: "#b13c45",
    activeBorder: "#b13c45",
    activeText: "#ffffff",
    activeIcon: "#ffffff",
  },
  priorityMedium: {
    background: COLORS.skyLight,
    border: "#bfd0e8",
    text: "#2d558a",
    icon: COLORS.sky,
    activeBackground: "#365f96",
    activeBorder: "#365f96",
    activeText: "#ffffff",
    activeIcon: "#ffffff",
  },
  priorityLow: {
    background: "#edf8f1",
    border: "#badfc8",
    text: "#27613f",
    icon: COLORS.success,
    activeBackground: "#34784d",
    activeBorder: "#34784d",
    activeText: "#ffffff",
    activeIcon: "#ffffff",
  },
  custom: {
    background: "#fbf5e8",
    border: "#e8d7ad",
    text: "#6e5515",
    icon: COLORS.warning,
    activeBackground: "#7b611d",
    activeBorder: "#7b611d",
    activeText: "#ffffff",
    activeIcon: "#ffffff",
  },
} as const;

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.background },
  backdrop: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    overflow: "hidden",
  },
  abstractShape: {
    position: "absolute",
  },
  abstractLine: {
    position: "absolute",
    width: 180,
    height: 180,
    right: -74,
    top: 94,
    borderRadius: RADIUS.full,
    borderWidth: 26,
    borderColor: "rgba(37, 111, 104, 0.08)",
  },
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
    zIndex: 1,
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
    width: 36,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
  },
  newBtnText: { color: "#fff", fontSize: 22, fontWeight: "300", lineHeight: 26 },
  topPanel: {
    backgroundColor: "rgba(255, 255, 255, 0.82)",
    borderBottomWidth: 1,
    borderBottomColor: "rgba(37, 111, 104, 0.08)",
    paddingBottom: SPACING.sm,
    zIndex: 1,
    boxShadow: "0 12px 28px rgba(25, 35, 31, 0.06)",
  },
  filtersPanel: {
    gap: SPACING.xs,
  },
  filterGroup: {
    gap: SPACING.xs,
    paddingBottom: SPACING.xs,
  },
  filterHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: SPACING.lg,
    minHeight: 28,
  },
  filterHeaderLabel: {
    paddingHorizontal: 0,
  },
  filterHeaderRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.sm,
  },
  filterLabel: {
    paddingHorizontal: SPACING.lg,
    fontSize: FONT.xs,
    fontWeight: "800",
    color: COLORS.textMuted,
    textTransform: "uppercase",
    letterSpacing: 0.8,
  },
  filterSummary: {
    fontSize: FONT.xs,
    fontWeight: "700",
    color: COLORS.textSecondary,
  },
  filterToggle: {
    fontSize: FONT.xs,
    fontWeight: "800",
    color: COLORS.primary,
  },
  filterContent: {
    paddingHorizontal: SPACING.lg,
    paddingVertical: 2,
    gap: SPACING.xs,
    alignItems: "center",
  },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    borderRadius: RADIUS.full,
    backgroundColor: "rgba(255, 255, 255, 0.84)",
    borderWidth: 1,
    borderColor: "rgba(37, 111, 104, 0.08)",
    gap: 6,
    minHeight: 36,
  },
  pillText: { fontSize: FONT.sm, color: COLORS.textSecondary, fontWeight: "500" },
  pillIcon: {
    width: 8,
    height: 8,
  },
  statusIcon: {
    borderRadius: RADIUS.full,
  },
  priorityIcon: {
    borderRadius: 2,
    transform: [{ rotate: "45deg" }],
  },
  customIcon: {
    borderRadius: 2,
  },
  searchWrap: {
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.sm,
  },
  searchInput: {
    backgroundColor: COLORS.surfaceAlt,
    borderRadius: RADIUS.lg,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    fontSize: FONT.md,
    color: COLORS.text,
    borderWidth: 1,
    borderColor: "rgba(37, 111, 104, 0.08)",
  },
  list: { flex: 1 },
  listContent: { padding: SPACING.md, paddingTop: SPACING.lg, paddingBottom: 96 },
  emptyContainer: { flexGrow: 1, padding: SPACING.md, paddingBottom: 96 },
  empty: {
    flex: 1,
    alignItems: "center",
    justifyContent: "flex-start",
    paddingTop: SPACING.xxl,
  },
  emptyTitle: { fontSize: FONT.lg, fontWeight: "600", color: COLORS.text, marginBottom: SPACING.xs },
  emptySubtitle: { fontSize: FONT.sm, color: COLORS.textMuted },
  footerLoading: {
    alignItems: "center",
    paddingVertical: SPACING.lg,
  },
  datePanel: {
    backgroundColor: "rgba(255, 255, 255, 0.9)",
    borderRadius: RADIUS.lg,
    marginBottom: SPACING.md,
    borderWidth: 1,
    borderColor: "rgba(37, 111, 104, 0.1)",
    boxShadow: "0 12px 30px rgba(25, 35, 31, 0.07)",
    overflow: "hidden",
  },
  datePanelHeader: {
    alignItems: "center",
    backgroundColor: "rgba(223, 241, 238, 0.64)",
    borderBottomWidth: 1,
    borderBottomColor: "rgba(37, 111, 104, 0.08)",
    flexDirection: "row",
    justifyContent: "space-between",
    gap: SPACING.md,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.sm,
  },
  datePanelTitle: {
    color: COLORS.text,
    flex: 1,
    fontSize: FONT.md,
    fontWeight: "800",
  },
  datePanelSubtitle: {
    color: COLORS.textMuted,
    flexShrink: 0,
    fontSize: FONT.xs,
    fontVariant: ["tabular-nums"],
    fontWeight: "700",
    textAlign: "right",
  },
  datePanelBody: {
    backgroundColor: "rgba(255, 255, 255, 0.76)",
  },
  taskItem: {
    padding: SPACING.lg,
    borderBottomWidth: 1.5,
    borderBottomColor: "rgba(37, 111, 104, 0.18)",
  },
  taskItemOverdue: { backgroundColor: "#fff8f8" },
  taskItemDone: { opacity: 0.6 },
  taskItemLast: { borderBottomWidth: 0 },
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
    paddingVertical: 4,
    borderWidth: 1,
    borderColor: "rgba(37, 111, 104, 0.08)",
  },
  tagText: { fontSize: FONT.xs, color: COLORS.primary, fontWeight: "600" },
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
});
