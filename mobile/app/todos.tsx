import { useState, useCallback, useMemo, useRef, useEffect, memo } from 'react';
import { Animated, Easing, View, Text, Image, StyleSheet, ScrollView, ActivityIndicator, RefreshControl, Modal } from 'react-native';
import { useRouter, useFocusEffect, useNavigation } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { MotiView, AnimatePresence } from 'moti';
import { api, thumbCandidates, todoWrites, Todo, TodoStats } from '../services/api';
import { Pressable } from '../components/Pressable';
import { Icon } from '../components/Icon';
import { TodoEditor } from '../components/TodoEditor';
import { MascotLoader } from '../components/MascotLoader';
import { TodoGoalBar } from '../components/TodoGoalBar';
import { Avatar } from '../components/Avatar';
import { useAuth } from '../contexts/AuthContext';
import { emitUi, useDismissOnBackground } from '../services/uiBus';
import { Label, Title } from '../components/kit';
import { EmptySlate } from '../components/EmptySlate';
import { TAB_BAR_CLEARANCE } from '../components/TabBar';
import { TodoSettingsSheet } from '../components/TodoSettingsSheet';
import { syncReminders, askReminderPermission } from '../services/reminders';
import { bucketOf, formatDue, todayISO, Bucket } from '../services/todoDates';
import { mergeTodoList } from '../services/todoMerge';
import { idNow, rowOf } from '../services/todoDrafts';
import { useTodoSettings } from '../services/todoSettings';
import { fetchSlate, heldSlate, holdSlate, slateRead } from '../services/todoCache';
import { keepThumb, localThumb } from '../services/thumbStore';
import { TODO_QUOTES, TODO_ROLL_NAMES } from '../constants/todoBrand';
import * as haptics from '../services/haptics';
import { colors, spacing, font, radius, tracking, typeface, gradients, shadow, themed } from '../constants/theme';

/** Said in words, and only when it is not the ordinary case. It was a small square, solid
 *  or hollow, that nobody could be expected to decode. */
const PRIORITY_TEXT = { high: 'High priority', medium: 'Medium priority', low: null } as const;

/** "Someday" sits last by default — undated items are the ones you're least
 *  committed to, and burying them keeps the top of the list honest. Settings can
 *  flip it for people who work the other way round. */
/**
 * ⚠️ THE THUMBS-UP USED TO FIRE HERE, when the fetch came back. It moved to
 * `TodoGoalBar` (owner, 2026-08-10). A celebration belongs on something the
 * PERSON did — no task app in the reference set celebrates a network response,
 * and this screen already owns a real reward gesture in the task tick below.
 * Loading now just loads. Do not reintroduce a completion beat here.
 */

/** `now` gets the large cards. The size is the message: this is today, that is later. */
const SECTIONS: { key: Bucket; label: string; now?: boolean }[] = [
  { key: 'overdue', label: 'OVERDUE', now: true },
  { key: 'today', label: 'TODAY', now: true },
  { key: 'upcoming', label: 'UPCOMING' },
  { key: 'someday', label: 'SOMEDAY' },
];

/**
 * How long a deleted task can be taken back.
 *
 * ⚠️ Was 2000. Two seconds is not long enough to notice a bar appear, read
 * which task it names and move a thumb to it — the window closed while you were
 * still deciding, which is half of why undo "didn't work". (The other half was
 * that the bar was rendering underneath the floating tab bar; see
 * TAB_BAR_CLEARANCE.) Five seconds is the common bar-style-undo default.
 */
const UNDO_MS = 5000;
/** Clears the New task bar (its 50px button plus the bar's own padding). */
const UNDO_ABOVE_BAR = 74;
/** Scroll content has to clear the New task bar too, plus a little air so the
 *  last row isn't flush against it. Sits on top of TAB_BAR_CLEARANCE. */
const BOTTOM_BAR_CLEARANCE = 92;

/**
 * One name and one quote a day, and neither moves.
 *
 * ⚠️ BOTH USED TO ROLL, on two timers, above a list people are trying to read (owner,
 * 2026-12-26: "too many moving text"). The variety survives as something new each
 * morning. Do not put a timer back here.
 */
function pickOfTheDay<T>(list: readonly T[]): T {
  const now = new Date();
  const day = Math.floor((now.getTime() - now.getTimezoneOffset() * 60_000) / 86_400_000);
  return list[day % list.length];
}

/** Settings button that spins a full turn each time it's pressed.
 *  Press-triggered rather than always-spinning on purpose: perpetual motion in
 *  the corner of a list you're trying to read is a distraction, not a delight. */
function SpinningGear({ onPress }: { onPress: () => void }) {
  const [turns, setTurns] = useState(0);
  return (
    <Pressable
      style={styles.gearBtn}
      onPress={() => { setTurns(t => t + 1); onPress(); }}
      scaleTo={0.9}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel="Settings"
    >
      <MotiView
        animate={{ rotate: `${turns * 360}deg` }}
        transition={{ type: 'timing', duration: 520 }}
      >
        <Icon name="settings" size={20} color={colors.textPrimary} />
      </MotiView>
    </Pressable>
  );
}

/** Ticked to gone: a third to change your mind, half to fade, the rest for the list to close up. */
const LEAVE_MS = 2600;

/**
 * The linked save's own picture. This is where the Slate's colour comes from: the theme
 * keeps the controls grey so that people's saves are the only colour on screen, and this
 * screen used to show none of them.
 *
 * The copy on the phone first, then the link. Both can be gone, so there is a plain tile
 * behind. Repairing a dead link stays the library's job.
 */
function SaveThumb({ id, url, small }: { id: string; url?: string | null; small?: boolean }) {
  const [failed, setFailed] = useState(0);
  const uri = [localThumb(id), ...thumbCandidates(url)].filter(Boolean)[failed];
  return (
    <View style={[styles.thumb, small && styles.thumbSmall]}>
      <Icon name="play" size={small ? 11 : 15} color={colors.textTertiary} />
      {!!uri && (
        <Image
          source={{ uri }}
          style={StyleSheet.absoluteFill}
          resizeMode="cover"
          onLoad={() => { keepThumb(id, uri); }}
          onError={() => setFailed(n => n + 1)}
        />
      )}
    </View>
  );
}

/**
 * Memoized. The handlers take the todo instead of closing over it, so the
 * screen can pass ONE stable reference per action to every row — with
 * per-row arrows (`onToggle={() => toggle(t)}`) every row's props changed
 * identity on every render and memo would have been decorative.
 */
const TodoRow = memo(function TodoRow({ todo, now, onToggle, onEdit, onOpenReel, onGone }: {
  todo: Todo;
  /** Called once a task ticked here has faded away. Left out when finished tasks are kept in view. */
  onGone?: (todo: Todo) => void;
  now?: boolean;
  onToggle: (todo: Todo) => void;
  onEdit: (todo: Todo) => void;
  onOpenReel: (todo: Todo) => void;
}) {
  const done = todo.completed;
  const bucket = bucketOf(todo.due_date);
  const overdue = bucket === 'overdue' && !done;
  // Under a TODAY or SOMEDAY heading the date would only repeat the heading.
  const due = bucket === 'today' || bucket === 'someday' ? null : formatDue(todo.due_date);
  const meta = [due, PRIORITY_TEXT[todo.priority]].filter(Boolean).join(' · ');

  // Ticked: crossed out and grey, a moment to change your mind, a slow fade, then the list
  // closes up. Another tap at any point brings it back. A task that was already done when it
  // arrived (Undo put it back) stays.
  const cameDone = useRef(done);
  const latest = useRef(todo);
  latest.current = todo;   // it may get its real id while it fades
  const going = done && !!onGone && !cameDone.current;
  const left = useRef(new Animated.Value(0)).current;
  const tall = useRef(0);
  useEffect(() => {
    if (!done) cameDone.current = false;
    if (!going) return;
    const run = Animated.timing(left, { toValue: 1, duration: LEAVE_MS, easing: Easing.linear, useNativeDriver: false });
    run.start(({ finished }) => { if (finished) onGone?.(latest.current); });
    return () => { run.stop(); left.setValue(0); };
  }, [going, done]);
  const at = (inputRange: number[], outputRange: number[]) => left.interpolate({ inputRange, outputRange });

  return (
    <Animated.View
      onLayout={e => { if (!going) tall.current = e.nativeEvent.layout.height; }}
      style={going && {
        overflow: 'hidden', opacity: at([0, 0.35, 0.85, 1], [1, 1, 0, 0]),
        height: tall.current ? at([0, 0.85, 1], [tall.current, tall.current, 0]) : undefined,
        marginBottom: at([0, 0.85, 1], [0, 0, now ? -spacing.sm : 0]),
      }}
    >
    {/* The whole row eases back when it's done: it stays readable (so tapping
        again to undo is obvious) but visibly stops competing with what's left. */}
    <MotiView
      animate={{ opacity: done ? 0.5 : 1, scale: done ? 0.99 : 1 }}
      transition={{ type: 'timing', duration: 260 }}
      style={now ? styles.card : styles.row}
    >
      <Pressable
        onPress={() => onToggle(todo)}
        scaleTo={0.85}
        hitSlop={12}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: done }}
        accessibilityLabel={todo.title}
      >
        <View style={[styles.checkBox, done && styles.checkBoxOn]}>
          <AnimatePresence initial={false}>
            {done && (
              <MotiView
                // Springs in from nothing so the tick lands with some weight —
                // this is the moment the whole feature is asking the user to enjoy.
                from={{ scale: 0, opacity: 0, rotate: '-45deg' }}
                animate={{ scale: 1, opacity: 1, rotate: '0deg' }}
                exit={{ scale: 0, opacity: 0 }}
                transition={{ type: 'spring', damping: 11, stiffness: 220 }}
              >
                <Icon name="checkmark" size={13} color={colors.onAction} />
              </MotiView>
            )}
          </AnimatePresence>
        </View>

        {/* One-shot ring that expands and fades the instant it's ticked. */}
        <AnimatePresence initial={false}>
          {done && (
            <MotiView
              key={`burst-${todo.id}`}
              pointerEvents="none"
              from={{ scale: 0.7, opacity: 0.55 }}
              animate={{ scale: 2.1, opacity: 0 }}
              transition={{ type: 'timing', duration: 520 }}
              style={styles.burst}
            />
          )}
        </AnimatePresence>
      </Pressable>

      <Pressable style={styles.rowBody} onPress={() => onEdit(todo)} scaleTo={0.99}>
        <Text style={[styles.rowTitle, now && styles.cardTitle, done && styles.rowTitleDone]} numberOfLines={2}>
          {todo.title}
        </Text>
        {now && !!todo.description && (!done || going) && (
          <Text style={styles.rowDesc} numberOfLines={1}>{todo.description}</Text>
        )}
        {!!meta && <Text style={[styles.meta, overdue && styles.metaOverdue]}>{meta}</Text>}
      </Pressable>

      {todo.reel_id && (
        <Pressable
          onPress={() => onOpenReel(todo)}
          scaleTo={0.95}
          accessibilityRole="button"
          accessibilityLabel="Open the save"
        >
          <SaveThumb id={todo.reel_id} url={todo.thumbnail_url} small={!now} />
        </Pressable>
      )}
    </MotiView>
    </Animated.View>
  );
});

export default function TodosScreen() {
  const router = useRouter();
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const { profile } = useAuth();
  const name = pickOfTheDay(TODO_ROLL_NAMES);
  // What this phone already knows, painted on the first frame. The loader is only for a
  // phone that has never held a list.
  const [seed] = useState(heldSlate);
  const [todos, setTodos] = useState<Todo[]>(seed?.items ?? []);
  const [stats, setStats] = useState<TodoStats | null>(seed?.stats ?? null);
  const [loading, setLoading] = useState(!seed);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<Todo | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  // Declared up here because load() reads it — see the delete/undo block below
  // for what it's for.
  const pending = useRef<{ todo: Todo; timer: ReturnType<typeof setTimeout> } | null>(null);
  /**
   * Tasks the user brought back with Undo.
   *
   * ⚠️ THE MIRROR OF `pending`. That ref keeps a deleted-but-not-yet-committed
   * row OUT of a refetch; this one keeps a restored row IN.
   *
   * Needed because `load()` asks the server for `settings.showCompleted`. Undo a
   * COMPLETED task while completed items are hidden and the server correctly
   * omits it — so every later refetch (a pull, a focus, saving another task)
   * silently dropped the row again. The task was never deleted; it was
   * invisible, which to the user is the same thing.
   *
   * Cleared when the user changes that filter themselves, or leaves the screen.
   */
  const restored = useRef<Map<string, Todo>>(new Map());
  /** Where the write counter stood when this screen came into view. */
  const visit = useRef(0);
  const [undoFor, setUndoFor] = useState<Todo | null>(null);
  const { settings, update: updateSettings, ready: settingsReady } = useTodoSettings();
  // Set when a reel-linked task is completed: the "delete the saved card?" ask.
  const [finished, setFinished] = useState<Todo | null>(null);
  const [deletingReel, setDeletingReel] = useState(false);

  /**
   * Leaving the app closes this screen's sheets (owner report, 2026-08-14).
   *
   * ⚠️ `TodoEditor` is the one that matters most here: it stays MOUNTED while
   * closed on purpose (so its fade-out survives), so its state is long-lived —
   * a half-written task left open before a share was still open on return, on
   * top of whatever the user came back for. Dismissal fires on `background`
   * only, never on iOS's transient `inactive`, so pulling down the
   * notification shade does not throw away what you were typing.
   */
  useDismissOnBackground(() => {
    setEditorOpen(false);
    setSettingsOpen(false);
    setFinished(null);
  });

  const load = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    try {
      const d = await fetchSlate(settings.showCompleted);
      // A refresh inside the undo window would otherwise resurrect the row the
      // user just deleted — the server hasn't been told yet, by design.
      // Both client-side facts the server can't know about, in one tested
      // place — see services/todoMerge.ts and its test.
      setTodos(shown => mergeTodoList(d.items, {
        dropId: pending.current?.todo.id,
        restored: restored.current,
        shown: !isRefresh && todoWrites.mark() !== visit.current ? shown : undefined,
      }));
      setStats(d.stats);
      setError(null);
    } catch (e: any) {
      setError(e?.message || "Couldn't load your list.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [settings.showCompleted]);

  // Only matters when a reminder opens the app straight here, before the disk was read.
  useEffect(() => {
    if (seed) return;
    slateRead().then(() => {
      const h = heldSlate();
      if (!h) return;
      setStats(s => { if (!s) setTodos(h.items); return s ?? h.stats; });
      setLoading(false);
    });
  }, [seed]);

  // Whatever is on screen is what the next open starts from.
  useEffect(() => {
    if (stats) holdSlate(settings.showCompleted, todos, stats);
  }, [todos, stats, settings.showCompleted]);

  // Changing the filter is an explicit instruction about what to show; a row
  // held open by Undo must not outlive it.
  useEffect(() => { restored.current.clear(); visit.current = todoWrites.mark(); }, [settings.showCompleted]);

  /**
   * Keep the scheduled reminders in step with the list.
   *
   * ⚠️ HERE, NOT IN _layout.tsx. Rescheduling needs the tasks, and the root
   * layout does not have them — putting it there would mean fetching the whole
   * to-do list on every app resume for a feature most people leave off. This
   * screen already holds the list, and it is the screen you are on when you
   * change a due date, so it is where the schedule can be right for free.
   *
   * ⚠️ THE HONEST LIMIT OF THAT: a task added on ANOTHER device does not move
   * this phone's schedule until this screen is next opened. Local notifications
   * are scheduled on the device; without push there is no other moment to learn
   * about it. Documented rather than papered over.
   */
  useEffect(() => {
    syncReminders(todos, { enabled: settings.reminders, time: settings.reminderTime });
  }, [todos, settings.reminders, settings.reminderTime]);

  useFocusEffect(useCallback(() => {
    // The rolling hero is the page title, so the nav bar carries no title —
    // but it KEEPS its global hamburger (the owner's requirement that the menu
    // is reachable from every page). The body's own Home/Library/menu trio was
    // removed rather than the header's.
    navigation.setOptions({ title: '' });
    if (settingsReady) load();
  }, [load, navigation, settingsReady]));
  useFocusEffect(useCallback(() => {
    visit.current = todoWrites.mark();
  }, []));

  const toggle = useCallback(async (todo: Todo) => {
    const next = !todo.completed;
    // Optimistic. The row then fades out by itself (see TodoRow), and tapping it again
    // before it is gone is the undo.
    setTodos(ts => ts.map(t => (t.id === todo.id ? { ...t, completed: next } : t)));
    setStats(s => s && {
      ...s,
      open: s.open + (next ? -1 : 1),
      completed: s.completed + (next ? 1 : -1),
      completed_today: s.completed_today === null
        ? null
        : Math.max(0, s.completed_today + (next ? 1 : -1)),
    });
    next ? haptics.success() : haptics.tap();

    // Shown IMMEDIATELY, before the request — not after it. Waiting on the round
    // trip meant a cold Render instance could leave the user staring at a ticked
    // box for seconds before anything acknowledged it. The prompt only offers to
    // delete a save, and that deletion is its own explicit confirmed action, so
    // there is nothing unsafe about asking optimistically; a failed update
    // dismisses it again below. When the row is about to fade away the question waits for
    // that (`gone`), or it would cover the very thing it is about.
    if (next && settings.showCompleted && todo.reel_id && settings.askDeleteSaveOnDone) {
      setFinished({ ...todo, completed: true });
    }

    try {
      await api.updateTodo(todo.id, {
        completed: next,
        // Stamped from the DEVICE, so the daily goal counts against the user's
        // own calendar day rather than the server's UTC one.
        completed_on: next ? todayISO() : null,
      });
    } catch (e: any) {
      // The tick didn't stick, so the celebration mustn't stand either.
      setFinished(null);
      setTodos(ts => ts.map(t => (rowOf(t.id) === rowOf(todo.id) ? { ...t, completed: !next } : t)));
      setStats(s => s && {
        ...s,
        open: s.open + (next ? 1 : -1),
        completed: s.completed + (next ? -1 : 1),
        completed_today: s.completed_today === null
          ? null
          : Math.max(0, s.completed_today + (next ? -1 : 1)),
      });
      const why = e?.message || "Couldn't update that.";
      setError(why);
      // On a slow connection the row has already faded away, and it may not even exist any
      // more. The server knows; the reason stays on screen either way.
      await load();
      setError(why);
    }
  }, [settings.askDeleteSaveOnDone, settings.showCompleted, load]);

  /** A ticked row has finished fading. Only now is it out of the way of the question. */
  const gone = useCallback((todo: Todo) => {
    setTodos(ts => ts.filter(t => t.id !== todo.id || !t.completed));
    if (todo.reel_id && settings.askDeleteSaveOnDone && navigation.isFocused()) setFinished(todo);
  }, [settings.askDeleteSaveOnDone, navigation]);

  /** "Yes, delete the saved card." The task itself survives — the server
   *  unlinks it rather than cascading, so the record of what you did remains. */
  const deleteLinkedReel = async () => {
    if (!finished?.reel_id) return;
    setDeletingReel(true);
    try {
      await api.deleteReel(finished.reel_id);
      haptics.warning();
      setFinished(null);
      load();
    } catch (e: any) {
      setError(e?.message || "Couldn't delete that save.");
      setFinished(null);
    } finally {
      setDeletingReel(false);
    }
  };

  /**
   * Delete with a 2-second window to take it back.
   *
   * The row vanishes instantly but the DELETE is DEFERRED, not sent-and-undone:
   * undoing is then a cancelled timer rather than a re-create, so the task keeps
   * its id, its creation date and its completion stamp. Re-creating would mint a
   * new row and silently rewrite that history.
   *
   * Leaving the screen with one still pending commits it immediately (see the
   * unmount effect) — the user did ask for it; only the grace period is lost.
   */

  const commitDelete = useCallback((id: string) => {
    api.deleteTodo(id).catch(() => {/* best effort; the row is already gone */});
  }, []);

  const flushPending = useCallback(() => {
    if (!pending.current) return;
    clearTimeout(pending.current.timer);
    commitDelete(pending.current.todo.id);
    pending.current = null;
  }, [commitDelete]);

  // Anything still in the grace window when the screen goes away gets committed.
  useEffect(() => flushPending, [flushPending]);

  const remove = useCallback((picked: Todo) => {
    const todo = { ...picked, id: idNow(picked.id) };   // it may have been created while its sheet was open
    // A second delete inside the window commits the first — one undo slot keeps
    // the interaction honest instead of stacking toasts nobody reads.
    flushPending();
    // Deleting something previously restored retracts that restoration —
    // otherwise `load()` would keep re-inserting a row the user just binned.
    restored.current.delete(todo.id);
    setTodos(ts => ts.filter(t => t.id !== todo.id));
    setStats(s => s && {
      ...s,
      total: Math.max(0, s.total - 1),
      open: todo.completed ? s.open : Math.max(0, s.open - 1),
      completed: todo.completed ? Math.max(0, s.completed - 1) : s.completed,
    });
    haptics.warning();
    setUndoFor(todo);

    const timer = setTimeout(() => {
      commitDelete(todo.id);
      pending.current = null;
      setUndoFor(null);
    }, UNDO_MS);
    pending.current = { todo, timer };
  }, [flushPending, commitDelete]);

  const undoDelete = () => {
    if (!pending.current) return;
    clearTimeout(pending.current.timer);
    const { todo } = pending.current;
    pending.current = null;
    setUndoFor(null);
    haptics.tap();
    // Back instantly so the undo feels immediate…
    setTodos(ts => [...ts, todo]);
    setStats(s => s && {
      ...s,
      total: s.total + 1,
      open: todo.completed ? s.open : s.open + 1,
      completed: todo.completed ? s.completed + 1 : s.completed,
    });
    // Remember it, so no later refetch can drop it again — see `restored`.
    // An earlier fix merely SKIPPED the refetch for this case, which delayed the
    // disappearance to the next pull/focus/save instead of preventing it.
    restored.current.set(todo.id, todo);
    // …then a quiet refetch restores its real position. Sorting locally would
    // mean a second copy of the server's date-then-priority rule, which is
    // exactly the kind of duplicate that drifts.
    load();
  };

  /** A brand-new task, shown before the server has confirmed it. */
  const onOptimistic = useCallback((draft: Todo) => {
    setTodos(ts => [...ts, draft]);
    setStats(s => s && { ...s, total: s.total + 1, open: s.open + 1 });
  }, []);

  /**
   * The server's version of a task, replacing the draft if there was one.
   *
   * ⚠️ NO `load()` HERE ANY MORE. It used to refetch the whole list purely to
   * get ordering right, which on a cold backend meant a SECOND multi-second wait
   * after the create — the new task sat there looking stuck. Grouping is done
   * client-side from `due_date` anyway, so the row lands in the correct section
   * immediately; only its position WITHIN a section waits for the next natural
   * refresh, which nobody notices.
   */
  const onSaved = useCallback((saved: Todo, replaces?: string) => {
    const same = (t: Todo) => rowOf(t.id) === rowOf(saved.id);
    // Deleted before it was even created: Undo has to bring back the real one.
    const binned = pending.current;
    if (replaces && binned && same(binned.todo)) binned.todo = { ...saved, completed: binned.todo.completed };
    setTodos(ts => {
      const was = ts.find(same);
      if (replaces && !was) return ts;   // already ticked and gone, or deleted
      return [
        ...ts.filter(t => !same(t)),
        {
          ...saved, id: idNow(saved.id),
          // The server answers with what it was sent, which was before any tick since.
          completed: replaces && was ? was.completed : saved.completed,
          thumbnail_url: saved.thumbnail_url ?? was?.thumbnail_url,
        },
      ];
    });
  }, []);

  /** The create failed after the sheet closed. Take the draft back out and say why. */
  const onFailed = useCallback((draftId: string, message: string) => {
    setTodos(ts => ts.filter(t => t.id !== draftId));
    setStats(s => s && { ...s, total: Math.max(0, s.total - 1), open: Math.max(0, s.open - 1) });
    setError(message);
  }, []);

  // Stable so the memoized sheets below actually skip re-rendering. An inline
  // arrow here would defeat their memo on every parent render.
  const closeEditor = useCallback(() => { setEditorOpen(false); setEditing(null); }, []);
  const closeSettings = useCallback(() => setSettingsOpen(false), []);

  const openNew = () => { setEditing(null); setEditorOpen(true); };
  const openEdit = useCallback((t: Todo) => { setEditing(t); setEditorOpen(true); }, []);
  const openReel = useCallback((t: Todo) => { router.push(`/reel/${t.reel_id}`); }, [router]);

  // Memoized: these ran on every render, and each pass calls bucketOf() —
  // which parses a date — once per todo per section plus once more for the
  // overdue count. That is ~5N date parses on the JS thread before commit,
  // fired by anything that re-rendered the screen, including a checkbox tap.
  const grouped = useMemo(() => {
    const order = settings.somedayFirst
      ? [SECTIONS[3], SECTIONS[0], SECTIONS[1], SECTIONS[2]]
      : SECTIONS;
    return order
      .map(s => ({ ...s, items: todos.filter(t => bucketOf(t.due_date) === s.key) }))
      .filter(s => s.items.length > 0);
  }, [todos, settings.somedayFirst]);

  if (loading) {
    return <View style={styles.center}><MascotLoader /></View>;
  }

  return (
    <View style={styles.screen}>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + TAB_BAR_CLEARANCE + BOTTOM_BAR_CLEARANCE }]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => load(true)}
            tintColor={colors.accent}
            colors={[colors.accent]}
            progressBackgroundColor={colors.card}
            title="Refreshing…"
            titleColor={colors.textSecondary}
          />
        }
      >
        <View style={styles.hero}>
          <View style={styles.heroText}>
            <Label wide>
              {new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}
            </Label>
            <Title numberOfLines={1}>{`${name.name} ${name.emoji}`}</Title>
            <Text style={styles.heroSub}>
              {stats ? `${stats.open} to do${stats.completed ? ` · ${stats.completed} done` : ''}` : ' '}
            </Text>
          </View>
          <Pressable
            style={styles.avatar}
            onPress={() => { haptics.tap(); emitUi('openProfile'); }}
            accessibilityRole="button"
            accessibilityLabel="Your profile"
          >
            <Avatar value={profile.avatar} size={44} />
          </Pressable>
        </View>

        {/* Rendered only once settings have loaded, so the bar can't flash the default
            goal and then snap to the user's real one. */}
        {settingsReady && stats?.completed_today != null && (
          <TodoGoalBar done={stats.completed_today} goal={settings.dailyGoal} />
        )}

        {error && (
          <Pressable style={styles.errorBanner} onPress={() => load()} scaleTo={0.99}>
            <Icon name="alert-circle" size={14} color={colors.danger} />
            <Text style={styles.errorText}>{error} Tap to retry.</Text>
          </Pressable>
        )}

        {todos.length === 0 && !error ? (
          /* ⚠️ NO WORDS HERE, AND THAT IS THE OWNER'S CALL (2026-10-07), MADE TWICE.
             This was "All clear / Nothing to follow through on" plus a paragraph
             teaching "Add to your slate"; the first attempt kept all three and put
             the drawing above them, which is not what "instead of that text" meant.
             All of it is gone. What is lost is the only prompt for the SECOND way
             to add a todo (open a save → "Add to your slate"); the "+ New task"
             button below still teaches the first. The stat row above already says
             0 OPEN · n DONE, so the state itself is not unsaid — it is just said in
             numbers rather than a sentence.
             `EmptySlate` carries the screen-reader label the deleted text used to. */
          <EmptySlate />
        ) : (
          grouped.map(section => (
            <View key={section.key} style={section.now && styles.sectionNow}>
              <View style={styles.sectionHead}>
                <Label wide style={section.key === 'overdue' && { color: colors.danger }}>{section.label}</Label>
                <Label>{String(section.items.length)}</Label>
              </View>
              {section.items.map(t => (
                <TodoRow
                  key={rowOf(t.id)}
                  todo={t}
                  now={section.now}
                  onToggle={toggle}
                  onEdit={openEdit}
                  onOpenReel={openReel}
                  onGone={settings.showCompleted ? undefined : gone}
                />
              ))}
            </View>
          ))
        )}
        {todos.length > 0 && <Text style={styles.quote}>{pickOfTheDay(TODO_QUOTES)}</Text>}
      </ScrollView>

      {/* ── Undo bar. Sits above the New task button and rises from beneath
          it, so it reads as coming from the bar rather than dropping over the
          list. Works for completed and incomplete tasks alike. ── */}
      <AnimatePresence>
        {undoFor && (
          <MotiView
            key="undo"
            from={{ opacity: 0, translateY: 48 }}
            animate={{ opacity: 1, translateY: 0 }}
            exit={{ opacity: 0, translateY: 48 }}
            transition={{ type: 'timing', duration: 240 }}
            style={[styles.undoWrap, { bottom: insets.bottom + TAB_BAR_CLEARANCE + UNDO_ABOVE_BAR }]}
            pointerEvents="box-none"
          >
            <View style={styles.undoBar}>
              <Icon name="trash" size={14} color={colors.textSecondary} />
              <Text style={styles.undoText} numberOfLines={1}>
                Deleted “{undoFor.title}”
              </Text>
              <Pressable onPress={undoDelete} scaleTo={0.94} hitSlop={8} style={styles.undoBtn} accessibilityRole="button">
                <Text style={styles.undoBtnText}>Undo</Text>
              </Pressable>
            </View>
          </MotiView>
        )}
      </AnimatePresence>

      <View style={[styles.bottomBar, { paddingBottom: insets.bottom + TAB_BAR_CLEARANCE }]}>
        <Pressable style={styles.addWrap} onPress={openNew} scaleTo={0.97} accessibilityRole="button">
          <LinearGradient colors={gradients.primary} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.addBtn}>
            <Icon name="add" size={18} color={colors.onAction} />
            <Text style={styles.addText}>New task</Text>
          </LinearGradient>
        </Pressable>
        {/* Settings live bottom-right (owner) — out of the reading path, still
            one thumb-reach away on a phone. */}
        <SpinningGear onPress={() => setSettingsOpen(true)} />
      </View>

      <TodoEditor
        visible={editorOpen}
        editing={editing}
        defaultPriority={settings.defaultPriority}
        onClose={closeEditor}
        onOptimistic={onOptimistic}
        onFailed={onFailed}
        /* Edit failures only REPORT — the editor has already put the original
           row back. Routing them through onFailed would delete the task. */
        onError={setError}
        onDelete={remove}
        onSaved={onSaved}
      />


      <TodoSettingsSheet
        visible={settingsOpen}
        settings={settings}
        onChange={patch => {
          // ⚠️ ASK AT THE TOGGLE, NOT AT LAUNCH. This is the one moment the user
          // has just said they want to be notified; anywhere else the sheet
          // arrives unprompted and gets refused, which on Android 13+ is
          // effectively permanent. The setting is saved either way — a refused
          // permission is not a reason to lie about what the switch says.
          if (patch.reminders) askReminderPermission();
          updateSettings(patch);
        }}
        onClose={closeSettings}
      />

      {/* ── Done → keep or delete the save it came from ────────────────────
          "Keep it" is the primary action and the only thing a stray tap can
          reach: deleting a reel cascades to its summary, notes, tasks, workout
          and itinerary, and there is no trash to recover it from. The delete
          button is styled as the destructive secondary and says what is lost. */}
      <Modal visible={!!finished} transparent animationType="fade" onRequestClose={() => setFinished(null)} statusBarTranslucent>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Done. Delete the save too?</Text>
            <Text style={styles.modalBody} numberOfLines={2}>{finished?.title}</Text>
            {/* Said, however short the rest gets: this cannot be undone. */}
            <Text style={styles.modalWarn}>Its summary, notes and steps go with it, for good.</Text>

            <Pressable style={styles.keepWrap} onPress={() => setFinished(null)} scaleTo={0.97}>
              <LinearGradient colors={gradients.primary} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.keepBtn}>
                <Text style={styles.keepText}>Keep it</Text>
              </LinearGradient>
            </Pressable>
            <Pressable style={styles.dangerBtn} onPress={deleteLinkedReel} scaleTo={0.97} disabled={deletingReel}>
              {deletingReel
                ? <ActivityIndicator color={colors.danger} size="small" />
                : <Text style={styles.dangerText}>Delete the save</Text>}
            </Pressable>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingTop: spacing.sm, gap: spacing.lg, flexGrow: 1 },

  // ── Hero ────────────────────────────────────────────────────────────
  hero: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  heroText: { flex: 1, minWidth: 0, gap: 6 },
  heroSub: { color: colors.textSecondary, fontFamily: typeface.body, fontSize: font.md },
  // Square frame, 0 radius: the app went square on avatars everywhere.
  avatar: { width: 46, height: 46, borderWidth: 1, borderColor: colors.border },
  gearBtn: {
    width: 50, height: 50, borderRadius: radius.md,
    backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border,
    alignItems: 'center', justifyContent: 'center',
  },

  // ── Completion prompt ───────────────────────────────────────────────
  modalOverlay: {
    flex: 1, backgroundColor: 'rgba(0,0,0,0.68)',
    alignItems: 'center', justifyContent: 'center', padding: spacing.lg,
  },
  modalCard: {
    width: '100%', maxWidth: 420,
    backgroundColor: colors.surface, borderRadius: radius.lg,
    borderWidth: 1, borderColor: colors.border, padding: spacing.lg,
    alignItems: 'center', gap: spacing.sm, ...shadow.md,
  },
  modalTitle: { color: colors.textPrimary, fontFamily: typeface.display, fontSize: font.lg, textAlign: 'center' },
  modalBody: { color: colors.textSecondary, fontFamily: typeface.body, fontSize: font.md, textAlign: 'center' },
  modalWarn: { color: colors.textTertiary, fontFamily: typeface.body, fontSize: font.sm, lineHeight: 18, textAlign: 'center' },
  keepWrap: { width: '100%', borderRadius: radius.md, marginTop: spacing.sm },
  keepBtn: { borderRadius: radius.md, paddingVertical: spacing.md, alignItems: 'center' },
  keepText: { color: colors.onAction, fontFamily: typeface.bodyBold, fontSize: font.md },
  dangerBtn: {
    width: '100%', borderRadius: radius.md, paddingVertical: spacing.sm + 4,
    alignItems: 'center', justifyContent: 'center', minHeight: 44,
    borderWidth: 1, borderColor: colors.danger + '55',
  },
  dangerText: { color: colors.danger, fontFamily: typeface.bodyBold, fontSize: font.sm },

  errorBanner: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.xs,
    backgroundColor: colors.danger + '18', borderRadius: radius.md,
    borderWidth: 1, borderColor: colors.danger + '40', padding: spacing.sm,
  },
  errorText: { flex: 1, color: colors.danger, fontSize: font.xs },


  sectionNow: { gap: spacing.sm },
  sectionHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.xs },

  // Today and overdue: a card with the save's picture.
  card: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 88,
    backgroundColor: colors.card, borderRadius: radius.lg, padding: spacing.sm + 4, paddingLeft: spacing.md,
  },
  cardTitle: { fontFamily: typeface.display, fontSize: font.lg, lineHeight: font.lg * 1.28, letterSpacing: tracking.heading },
  // Later: a plain line, so it never competes with today.
  row: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.md,
    paddingVertical: spacing.sm + 4, paddingLeft: spacing.md, paddingRight: spacing.sm + 4,
    borderBottomWidth: 1, borderBottomColor: colors.ghostLine,
  },
  checkBox: {
    width: 26, height: 26, borderRadius: radius.circle,
    borderWidth: 1.5, borderColor: colors.textTertiary,
    alignItems: 'center', justifyContent: 'center',
  },
  checkBoxOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  burst: {
    position: 'absolute', top: 0, left: 0,
    width: 26, height: 26, borderRadius: radius.circle,
    borderWidth: 2, borderColor: colors.accent,
  },
  rowBody: { flex: 1, minWidth: 0, gap: 3 },
  rowTitle: { color: colors.textPrimary, fontFamily: typeface.bodyBold, fontSize: font.md, lineHeight: 20 },
  rowTitleDone: { color: colors.textTertiary, textDecorationLine: 'line-through' },
  rowDesc: { color: colors.textSecondary, fontFamily: typeface.body, fontSize: font.sm, lineHeight: 17 },

  meta: { color: colors.textTertiary, fontFamily: typeface.body, fontSize: font.sm },
  metaOverdue: { color: colors.danger, fontFamily: typeface.bodyBold },

  thumb: {
    width: 56, height: 72, borderRadius: radius.sm, overflow: 'hidden',
    alignItems: 'center', justifyContent: 'center', backgroundColor: colors.cardElevated,
  },
  thumbSmall: { width: 36, height: 46, borderRadius: 6 },

  quote: {
    color: colors.textTertiary, fontFamily: typeface.body, fontSize: font.sm, lineHeight: 18,
    textAlign: 'center', paddingHorizontal: spacing.lg,
  },

  // ── Undo bar ────────────────────────────────────────────────────────
  undoWrap: { position: 'absolute', left: 0, right: 0, paddingHorizontal: spacing.lg },
  undoBar: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.sm,
    // Accent-tinted rather than a flat grey slab: the light highlight is what
    // makes it register as "something just happened, you can still act".
    backgroundColor: colors.cardElevated,
    borderRadius: radius.md, borderWidth: 1, borderColor: colors.accent + '55',
    paddingLeft: spacing.md, paddingRight: spacing.xs, paddingVertical: spacing.sm,
    ...shadow.md,
  },
  undoText: { flex: 1, color: colors.textSecondary, fontSize: font.xs },
  undoBtn: {
    paddingHorizontal: spacing.md, paddingVertical: 6,
    borderRadius: radius.full, backgroundColor: colors.accent + '22',
  },
  undoBtnText: { color: colors.accentLight, fontSize: font.xs, fontWeight: '800' },

  bottomBar: {
    position: 'absolute', left: 0, right: 0, bottom: 0,
    flexDirection: 'row', alignItems: 'center', gap: spacing.sm,
    paddingHorizontal: spacing.lg, paddingTop: spacing.sm,
    backgroundColor: colors.background,
    borderTopWidth: 1, borderTopColor: colors.border,
  },
  addWrap: { flex: 1, borderRadius: radius.md, ...shadow.glow },
  addBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm,
    borderRadius: radius.md, height: 50,
  },
  addText: { color: colors.onAction, fontFamily: typeface.display, fontSize: font.md },
}));
