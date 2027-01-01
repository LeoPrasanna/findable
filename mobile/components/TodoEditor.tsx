import { useState, useEffect, useRef, memo } from 'react';
import { View, Text, StyleSheet, Modal, TextInput, ScrollView, ActivityIndicator, Keyboard, KeyboardAvoidingView, Platform } from 'react-native';
import { api, Todo, TodoPriority } from '../services/api';
import { Pressable } from './Pressable';
import { Icon } from './Icon';
import { Choices } from './Choices';
import { DatePicker } from './DatePicker';
import { daysFromToday, nextWeekend, formatDue } from '../services/todoDates';
import { landsAs } from '../services/todoDrafts';
import * as haptics from '../services/haptics';
import { colors, spacing, font, radius, shadow, typeface, themed } from '../constants/theme';

export const PRIORITIES: { value: TodoPriority; label: string }[] = [
  { value: 'high', label: 'High' },
  { value: 'medium', label: 'Medium' },
  { value: 'low', label: 'Low' },
];

/** Quick-picks for the dates people actually choose. The calendar below covers
 *  anything else — these just save four taps for the common cases. */
const DATE_PRESETS = (): { label: string; value: string | null }[] => ([
  { label: 'Today', value: daysFromToday(0) },
  { label: 'Tomorrow', value: daysFromToday(1) },
  { label: 'Weekend', value: nextWeekend() },
  { label: 'Next week', value: daysFromToday(7) },
  { label: 'Someday', value: null },
]);

interface Props {
  visible: boolean;
  onClose: () => void;
  /** `replaces` is the temporary id handed to `onOptimistic`, if that path ran. */
  onSaved: (todo: Todo, replaces?: string) => void;
  /**
   * Optional FAST PATH for creating a new task.
   *
   * ⚠️ Without this the sheet stayed open `await`ing the create. On a cold
   * backend that is several seconds of spinner before a task the user has
   * already fully described appears — which reads as the app being broken.
   *
   * When supplied, the sheet closes immediately, the parent shows a draft row,
   * and the request runs behind it. `onSaved` swaps the draft for the real row;
   * `onFailed` removes it and surfaces the reason. Nothing is left in a silent
   * half-saved state either way.
   *
   * Not used when EDITING — an edit has a row on screen already, and swapping
   * it out from under the user would be worse than a brief spinner.
   */
  onOptimistic?: (draft: Todo) => void;
  onFailed?: (draftId: string, message: string) => void;
  /**
   * A failed EDIT, after the sheet has already closed.
   *
   * Deliberately separate from `onFailed`: that one removes a row by id, which
   * is right for a create that never landed and catastrophically wrong for an
   * edit — it would delete the user's existing task because renaming it
   * failed. This one only reports; the editor has already restored the
   * original row via `onSaved`.
   */
  onError?: (message: string) => void;
  /** Shows "Delete task" while editing. The caller owns the undo. */
  onDelete?: (todo: Todo) => void;
  /** Create-from-a-save: links the todo to this reel and lets the server copy
   *  in the reel's title + summary when the fields are left untouched. */
  reelId?: string;
  /** Prefill for the reel flow (shown so the user can edit before saving). */
  defaultTitle?: string;
  defaultDescription?: string;
  /** Present = edit an existing todo instead of creating one. */
  editing?: Todo | null;
  /** Starting priority for a NEW task, from the user's list settings. */
  defaultPriority?: TodoPriority;
}

function TodoEditorImpl({
  visible, onClose, onSaved, onOptimistic, onFailed, onError, onDelete, reelId, defaultTitle, defaultDescription, editing,
  defaultPriority = 'low',
}: Props) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<TodoPriority>(defaultPriority);
  const [due, setDue] = useState<string | null>(null);
  /** Which control's choices are showing. None to begin with: the sheet opens calm. */
  const [panel, setPanel] = useState<'due' | 'priority' | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Web ghost-click guard — same pattern as the reel screen's modals: a
  // double-click's second click lands on the freshly mounted overlay.
  const openedAt = useRef(0);

  /**
   * ⚠️ SEED ONCE PER OPENING, NOT ON EVERY PROP CHANGE.
   *
   * This effect used to run whenever any dep changed while the sheet was OPEN,
   * and every run calls `setDue(editing?.due_date ?? null)` — silently throwing
   * away the date the user had just tapped. That is the "the date chips don't
   * update" bug, and it also reset the title mid-typing.
   *
   * The deps are not stable in practice:
   *  • todos.tsx passes `defaultPriority={settings.defaultPriority}`, which
   *    changes when the settings sheet writes.
   *  • reel/[id].tsx passes `defaultDescription={reel.summary?.join('\n')}`,
   *    and that screen RE-FETCHES the reel every 2.5s while the summary is
   *    pending — so a save whose summary was still generating re-seeded this
   *    form roughly every two and a half seconds while you were filling it in.
   *
   * Latching on the false→true transition is the fix: reopening still seeds
   * fresh (the latch clears on close), but nothing touches your input while
   * the sheet is up.
   */
  const seeded = useRef(false);

  useEffect(() => {
    if (!visible) { seeded.current = false; return; }
    if (seeded.current) return;
    seeded.current = true;
    openedAt.current = Date.now();
    setTitle(editing?.title ?? defaultTitle ?? '');
    setDescription(editing?.description ?? defaultDescription ?? '');
    setPriority(editing?.priority ?? defaultPriority);
    setDue(editing ? editing.due_date : daysFromToday(0));
    setPanel(null);
    setError(null);
  }, [visible, editing, defaultTitle, defaultDescription, defaultPriority]);

  /**
   * The keyboard is up as soon as a new task opens (owner, 2027-01-01).
   * ⚠️ NOT `autoFocus`. Android ignores the keyboard request while the sheet's own window is
   * still opening, and React Native then counts the field as focused and never asks again.
   * So it is asked once the sheet is showing, and again if the phone was too slow for that.
   */
  const titleBox = useRef<TextInput>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const openKeyboard = () => {
    if (editing) return;
    const ask = () => { if (!Keyboard.isVisible()) { titleBox.current?.blur(); titleBox.current?.focus(); } };
    timers.current = Platform.OS === 'android' ? [setTimeout(ask, 80), setTimeout(ask, 700)] : [setTimeout(ask, 0)];
  };
  useEffect(() => () => timers.current.forEach(clearTimeout), [visible]);

  const dismiss = () => {
    if (Date.now() - openedAt.current < 350) return;
    onClose();
  };

  const toggle = (which: 'due' | 'priority') => {
    Keyboard.dismiss();   // the choices open where the keyboard is
    setPanel(p => (p === which ? null : which));
  };

  const pickDue = (value: string | null) => { setDue(value); setPanel(null); setError(null); };

  const canSave = title.trim().length > 0 && !saving && !error;

  const submit = async () => {
    if (!canSave) return;
    setError(null);
    const body = {
      title: title.replace(/\s+/g, ' ').trim(),   // a pasted title can hold line breaks
      description: description.trim() || null,
      priority,
      due_date: due,
      // due_date is nullable, so the server can't tell "omitted" from "clear it".
      clear_due_date: due === null,
    };

    // ── Fast path: close now, save behind it. See `onOptimistic` above. ──
    if (onOptimistic && !editing) {
      const draft: Todo = {
        id: `draft-${Date.now()}`,
        reel_id: reelId ?? null,
        title: body.title,
        description: body.description,
        priority,
        due_date: due,
        completed: false,
        completed_at: null,
        completed_on: null,
        created_at: new Date().toISOString(),
      };
      haptics.success();
      onOptimistic(draft);
      onClose();
      try {
        const created = reelId
          ? api.createTodoFromReel(reelId, body)
          : api.createTodo({ ...body, title: body.title });
        landsAs(draft.id, created);
        onSaved(await created, draft.id);
      } catch (e: any) {
        haptics.error();
        onFailed?.(draft.id, e?.message || 'Could not save that. Try again.');
      }
      return;
    }

    /**
     * ── EDIT: optimistic too (owner, 2026-08-12) ──────────────────────────
     *
     * Changing a due date is the most common edit there is, and it sat behind
     * a spinner for a full round-trip — on a cold backend, several seconds to
     * change a date the user had already picked, on a row that is already on
     * screen. The new values are entirely the user's own input; there is
     * nothing the server needs to tell us before showing them.
     *
     * The ORIGINAL row is kept and restored if the write fails, and the reason
     * is surfaced through `onError`. Note the failure mode differs from a
     * create: a failed create removes a row that never existed, a failed edit
     * must put the OLD row back — which is why `onFailed` (which deletes by id)
     * would be exactly wrong here.
     */
    if (editing) {
      const previous = editing;
      haptics.success();
      onSaved({ ...editing, ...body, description: body.description ?? null });
      onClose();
      try {
        onSaved(await api.updateTodo(editing.id, body));
      } catch (e: any) {
        haptics.error();
        onSaved(previous);
        onError?.(e?.message || 'Could not save that change. Try again.');
      }
      return;
    }

    setSaving(true);
    try {
      const saved = reelId
        ? await api.createTodoFromReel(reelId, body)
        : await api.createTodo({ ...body, title: body.title });
      haptics.success();
      onSaved(saved);
      onClose();
    } catch (e: any) {
      haptics.error();
      setError(e?.message || 'Could not save that. Try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} onShow={openKeyboard} statusBarTranslucent>
      {/* ⚠️ THE MODAL NEEDS ITS OWN KeyboardAvoidingView. A Modal is a separate
          Android window, so it is never resized by the IME even where the main
          window would be — and this sheet centres itself, autofocuses the title
          and puts WHEN/PRIORITY/Add BELOW that field. The keyboard covered
          exactly the controls you needed next. `padding` (not `height`) so the
          card shrinks from the bottom rather than jumping. */}
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
      <Pressable style={styles.overlay} onPress={dismiss} scaleTo={1}>
        {/* Card swallows its own presses so typing inside never bubbles to the
            close-on-press overlay (react-native-web). */}
        <Pressable style={styles.card} onPress={(e) => e.stopPropagation()} scaleTo={1}>
          <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            <View style={styles.headRow}>
              <TextInput
                ref={titleBox}
                style={styles.title}
                value={title}
                onChangeText={setTitle}
                placeholder={editing ? 'Task' : 'New task'}
                placeholderTextColor={colors.textTertiary}
                accessibilityLabel="Task"
                maxLength={200}
                multiline   // a save's title is long, and one line cut it off
                /* ⚠️ Enter must NOT save. It used to, so the reflex Enter after a title
                   closed the sheet before a date or priority could be chosen. It only
                   puts the keyboard away. Saving is the button, and only the button. */
                returnKeyType="done"
                submitBehavior="blurAndSubmit"
              />
              {editing && onDelete && (
                <Pressable
                  onPress={() => { onClose(); onDelete(editing); }}
                  scaleTo={0.9}
                  hitSlop={12}
                  style={styles.headBtn}
                  accessibilityRole="button"
                  accessibilityLabel="Delete task"
                >
                  <Icon name="trash" size={18} color={colors.textSecondary} />
                </Pressable>
              )}
              <Pressable style={styles.headBtn} onPress={onClose} scaleTo={0.9} hitSlop={12} accessibilityRole="button" accessibilityLabel="Close">
                <Icon name="close" size={20} color={colors.textSecondary} />
              </Pressable>
            </View>

            <TextInput
              style={styles.notes}
              value={description}
              onChangeText={setDescription}
              placeholder="Notes"
              placeholderTextColor={colors.textTertiary}
              accessibilityLabel="Notes"
              maxLength={2000}
              multiline
            />

            {reelId && !editing && (
              <View style={styles.link}>
                <Icon name="link" size={13} color={colors.textTertiary} />
                <Text style={styles.linkText}>From this save</Text>
              </View>
            )}

            <View style={styles.tools}>
              <Pressable
                style={[styles.tool, panel === 'due' && styles.toolOpen]}
                onPress={() => toggle('due')}
                scaleTo={0.96}
                accessibilityRole="button"
                accessibilityLabel={`When: ${formatDue(due)}`}
                accessibilityState={{ expanded: panel === 'due' }}
              >
                <Icon name="calendar" size={15} color={due ? colors.accent : colors.textSecondary} />
                <Text style={styles.toolText} numberOfLines={1}>{formatDue(due)}</Text>
              </Pressable>
              <Pressable
                style={[styles.tool, panel === 'priority' && styles.toolOpen]}
                onPress={() => toggle('priority')}
                scaleTo={0.96}
                accessibilityRole="button"
                accessibilityLabel={`Priority: ${priority}`}
                accessibilityState={{ expanded: panel === 'priority' }}
              >
                <Icon name="flag" size={15} color={priority === 'high' ? colors.danger : colors.textSecondary} />
                <Text style={styles.toolText} numberOfLines={1}>{PRIORITIES.find(p => p.value === priority)?.label}</Text>
              </Pressable>
              <Pressable
                style={[styles.save, !canSave && styles.saveOff]}
                onPress={submit}
                scaleTo={0.96}
                disabled={!canSave}
                accessibilityRole="button"
              >
                {saving
                  ? <ActivityIndicator color={colors.onAction} size="small" />
                  : <Text style={[styles.saveText, !canSave && styles.saveTextOff]}>{editing ? 'Save' : 'Add'}</Text>}
              </Pressable>
            </View>

            {panel === 'due' && (
              <View style={styles.panel}>
                <Choices options={DATE_PRESETS()} value={due} onPick={pickDue} />
                <DatePicker value={due} onChange={pickDue} />
              </View>
            )}
            {panel === 'priority' && (
              <View style={styles.panel}>
                <Choices options={PRIORITIES} value={priority} onPick={(p) => { setPriority(p); setPanel(null); }} />
              </View>
            )}

            {error && (
              <View style={styles.errorRow}>
                <Icon name="alert-circle" size={14} color={colors.danger} />
                <Text style={styles.errorText}>{error}</Text>
              </View>
            )}
          </ScrollView>
        </Pressable>
      </Pressable>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = themed(() => StyleSheet.create({
  overlay: {
    flex: 1, backgroundColor: 'rgba(0,0,0,0.6)',
    alignItems: 'center', justifyContent: 'center', padding: spacing.lg,
  },
  card: {
    width: '100%', maxWidth: 460, maxHeight: '86%',
    backgroundColor: colors.surface, borderRadius: radius.lg,
    borderWidth: 1, borderColor: colors.border, padding: spacing.lg, ...shadow.md,
  },
  headRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
  headBtn: { paddingTop: 10 },
  title: {
    flex: 1, minWidth: 0, maxHeight: 96, paddingVertical: spacing.sm,
    color: colors.textPrimary, fontFamily: typeface.displayMedium, fontSize: font.lg,
  },
  notes: {
    minHeight: 40, maxHeight: 120, paddingVertical: spacing.sm, textAlignVertical: 'top',
    color: colors.textSecondary, fontFamily: typeface.body, fontSize: font.md,
  },
  link: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingTop: spacing.xs },
  linkText: { color: colors.textTertiary, fontFamily: typeface.body, fontSize: font.sm },

  tools: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.md },
  tool: {
    flexShrink: 1, minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: 6,
    paddingHorizontal: 12, borderRadius: radius.full, backgroundColor: colors.card,
    borderWidth: 1, borderColor: 'transparent',
  },
  toolOpen: { borderColor: colors.borderLight },
  toolText: { flexShrink: 1, color: colors.textPrimary, fontFamily: typeface.body, fontSize: font.sm },
  save: {
    marginLeft: 'auto', minHeight: 40, minWidth: 64, paddingHorizontal: spacing.md,
    alignItems: 'center', justifyContent: 'center',
    borderRadius: radius.full, backgroundColor: colors.action,
  },
  // Colours, not opacity: Pressable animates its own.
  saveOff: { backgroundColor: colors.card },
  saveTextOff: { color: colors.textTertiary },
  saveText: { color: colors.onAction, fontFamily: typeface.bodyBold, fontSize: font.md },
  panel: { marginTop: spacing.md },

  errorRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.xs, marginTop: spacing.md },
  errorText: { flex: 1, color: colors.danger, fontFamily: typeface.body, fontSize: font.sm },
}));

/** Memoized: the sheet stays MOUNTED while closed so <Modal animationType="fade">
 *  keeps its exit animation, but its body (ScrollView, date presets, priority
 *  list) no longer re-evaluates every time the todos screen re-renders.
 *  Requires stable handler props — see the useCallbacks in app/todos.tsx. */
export const TodoEditor = memo(TodoEditorImpl);
