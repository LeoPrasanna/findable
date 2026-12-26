import { memo, useEffect, useState } from 'react';
import { View, Text, StyleSheet, Modal, ScrollView, Switch } from 'react-native';
import { Pressable } from './Pressable';
import { Icon } from './Icon';
import { Choices } from './Choices';
import { PRIORITIES } from './TodoEditor';
import { TodoSettings, GOAL_OPTIONS, REMINDER_TIMES } from '../services/todoSettings';
import { colors, spacing, font, radius, shadow, typeface, themed } from '../constants/theme';

const GOALS = GOAL_OPTIONS.map(n => ({ value: n as number, label: n ? String(n) : 'Off' }));
const TIMES = [{ value: 'off', label: 'Off' }, ...REMINDER_TIMES.map(t => ({ value: t as string, label: t }))];

interface Props {
  visible: boolean;
  settings: TodoSettings;
  onChange: (patch: Partial<TodoSettings>) => void;
  onClose: () => void;
}

/** One line: the setting, and its current answer. Tapping it shows the other answers. */
function Pick({ label, answer, open, onPress, children }: {
  label: string; answer: string; open: boolean; onPress: () => void; children: React.ReactNode;
}) {
  return (
    <View style={styles.item}>
      <Pressable
        style={styles.row}
        onPress={onPress}
        scaleTo={0.99}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${answer}`}
        accessibilityState={{ expanded: open }}
      >
        <Text style={styles.label}>{label}</Text>
        <Text style={styles.answer}>{answer}</Text>
      </Pressable>
      {open && <View style={styles.choices}>{children}</View>}
    </View>
  );
}

function Toggle({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <View style={[styles.item, styles.row]}>
      <Text style={styles.label}>{label}</Text>
      <Switch
        value={value}
        onValueChange={onChange}
        accessibilityLabel={label}
        trackColor={{ true: colors.accent, false: colors.border }}
        thumbColor="#FFF"
      />
    </View>
  );
}

/** Preferences for this screen only. Stored on the device — see
 *  services/todoSettings.ts for why these aren't server-side. */
function TodoSettingsSheetImpl({ visible, settings, onChange, onClose }: Props) {
  const [open, setOpen] = useState<'remind' | 'goal' | 'priority' | null>(null);
  useEffect(() => { if (!visible) setOpen(null); }, [visible]);
  const toggle = (which: typeof open) => setOpen(o => (o === which ? null : which));
  const remind = settings.reminders ? settings.reminderTime : 'off';

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <Pressable style={styles.overlay} onPress={onClose} scaleTo={1}>
        <Pressable style={styles.card} onPress={(e) => e.stopPropagation()} scaleTo={1}>
          <View style={styles.headRow}>
            <Text style={styles.heading}>Settings</Text>
            <Pressable onPress={onClose} scaleTo={0.9} hitSlop={12} accessibilityRole="button" accessibilityLabel="Close">
              <Icon name="close" size={20} color={colors.textSecondary} />
            </Pressable>
          </View>

          <ScrollView showsVerticalScrollIndicator={false}>
            {/* ⚠️ OFF BY DEFAULT, AND THE PERMISSION IS ASKED HERE (by the caller, when
                `reminders` turns on). On Android 13+ a refusal is effectively permanent, and
                this is the one moment the person has just said "yes, remind me". One
                notification a day, not one per task: services/todoDates.ts → digests. */}
            <Pick label="Remind me when due" answer={settings.reminders ? remind : 'Off'} open={open === 'remind'} onPress={() => toggle('remind')}>
              <Choices options={TIMES} value={remind} onPick={t => {
                onChange(t === 'off' ? { reminders: false } : { reminders: true, reminderTime: t });
                setOpen(null);
              }} />
            </Pick>
            <Pick label="Daily goal" answer={settings.dailyGoal ? String(settings.dailyGoal) : 'Off'} open={open === 'goal'} onPress={() => toggle('goal')}>
              <Choices options={GOALS} value={settings.dailyGoal} onPick={n => { onChange({ dailyGoal: n }); setOpen(null); }} />
            </Pick>
            <Pick
              label="New task priority"
              answer={PRIORITIES.find(p => p.value === settings.defaultPriority)?.label ?? ''}
              open={open === 'priority'}
              onPress={() => toggle('priority')}
            >
              <Choices options={PRIORITIES} value={settings.defaultPriority} onPick={p => { onChange({ defaultPriority: p }); setOpen(null); }} />
            </Pick>
            <Toggle label="Show on Home" value={settings.showOnHome} onChange={v => onChange({ showOnHome: v })} />
            <Toggle label="Show finished tasks" value={settings.showCompleted} onChange={v => onChange({ showCompleted: v })} />
            <Toggle label="Someday first" value={settings.somedayFirst} onChange={v => onChange({ somedayFirst: v })} />
            <Toggle label="Offer to delete finished saves" value={settings.askDeleteSaveOnDone} onChange={v => onChange({ askDeleteSaveOnDone: v })} />
          </ScrollView>
        </Pressable>
      </Pressable>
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
  headRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: spacing.sm },
  heading: { color: colors.textPrimary, fontFamily: typeface.displayMedium, fontSize: font.lg },

  item: { borderTopWidth: 1, borderTopColor: colors.ghostLine },
  row: { minHeight: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md },
  label: { flex: 1, color: colors.textPrimary, fontFamily: typeface.body, fontSize: font.md },
  answer: { color: colors.textSecondary, fontFamily: typeface.body, fontSize: font.md, fontVariant: ['tabular-nums'] },
  choices: { paddingBottom: spacing.md },
}));

/** Memoized for the same reason as TodoEditor — mounted-but-idle while closed. */
export const TodoSettingsSheet = memo(TodoSettingsSheetImpl);
