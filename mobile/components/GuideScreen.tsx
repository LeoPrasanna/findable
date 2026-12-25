import { View, Text, StyleSheet } from 'react-native';
import { Icon } from './Icon';
import { Label, Rule } from './kit';
import type { GuideStep } from '../services/importGuides';
import { colors, font, radius, spacing, themed, tracking, typeface } from '../constants/theme';

/**
 * A small drawing of the screen a guide step is talking about.
 *
 * ⚠️ DRAWN IN FINDABLE'S STYLE ON PURPOSE, not the other app's: it should read as a
 * guide, never as a real Instagram or Google screen. People match the WORDS.
 *
 * Hidden from screen readers: the step's title and hint already say all of it, and
 * these buttons do nothing.
 */
export function GuideScreen({ step }: { step: GuideStep }) {
  // Numbered only when there's an order to get wrong: clear all, THEN tick Saved.
  const taps = [step.menu && 'menu', step.link && 'link', step.rows?.some(r => r.tap) && 'row', step.button && 'button'].filter(Boolean);
  const order = (what: string) => (taps.length > 1 ? taps.indexOf(what) + 1 : undefined);
  return (
    <View
      style={styles.panel}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      aria-hidden
    >
      <View style={styles.header}>
        <Text style={styles.headerText} numberOfLines={1}>{step.head}</Text>
        {step.menu ? <View><Icon name="menu" size={20} color={colors.textPrimary} /><Finger n={order('menu')} style={styles.onMenu} /></View> : null}
      </View>
      <Rule />
      <View style={styles.body}>
        {step.search ? (
          <View style={styles.search}>
            <Icon name="search" size={16} color={colors.textTertiary} />
            <Text style={styles.searchText}>{step.search}</Text>
          </View>
        ) : null}
        {step.link ? (
          <View style={styles.linkRow}>
            <Finger n={order('link')} />
            <Text style={styles.link}>{step.link}</Text>
          </View>
        ) : null}
        {step.rows?.map(row => (
          <View key={row.label}>
            <View style={styles.row}>
              <View style={styles.rowText}>
                <Text style={styles.rowLabel}>{row.label}</Text>
                {row.note ? <Text style={styles.rowNote}>{row.note}</Text> : null}
              </View>
              {row.tap ? <Finger n={order('row')} /> : null}
              {row.mark === 'next' ? <Icon name="chevron-right" size={16} color={colors.textTertiary} /> : null}
              {row.mark === 'on' || row.mark === 'off' ? (
                <View style={[styles.tick, row.mark === 'on' && styles.tickOn]}>
                  {row.mark === 'on' ? <Icon name="checkmark" size={12} color={colors.onAccent} strokeWidth={3} /> : null}
                </View>
              ) : null}
            </View>
            <Rule />
          </View>
        ))}
        {step.button ? (
          <View style={styles.button}>
            <Label wide style={styles.buttonText}>{step.button}</Label>
            <Finger dark n={order('button')} style={styles.onButton} />
          </View>
        ) : null}
      </View>
    </View>
  );
}

/** Where to tap. `dark` sits on the filled button, which is inverted. */
function Finger({ n, dark, style }: { n?: number; dark?: boolean; style?: object }) {
  return (
    <View style={[styles.finger, dark && styles.fingerDark, style]}>
      {n ? <Text style={[styles.order, dark && styles.orderDark]}>{n}</Text> : null}
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  panel: {
    backgroundColor: colors.card, borderRadius: radius.xl,
    borderWidth: 1, borderColor: colors.ghostLine, overflow: 'hidden',
  },
  header: {
    height: 52, paddingHorizontal: 20, flexDirection: 'row',
    alignItems: 'center', justifyContent: 'space-between',
  },
  headerText: { flex: 1, color: colors.textPrimary, fontFamily: typeface.display, fontSize: font.md },
  body: { paddingHorizontal: 20, paddingTop: spacing.xs, paddingBottom: 20 },

  search: {
    flexDirection: 'row', alignItems: 'center', gap: 10, height: 44,
    borderBottomWidth: 1, borderBottomColor: colors.textPrimary,
  },
  searchText: { color: colors.textPrimary, fontFamily: typeface.body, fontSize: font.lg },
  linkRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: spacing.sm, height: 44 },
  link: {
    color: colors.textPrimary, fontFamily: typeface.label, fontSize: font.sm,
    textDecorationLine: 'underline',
  },

  row: { minHeight: 52, paddingVertical: spacing.sm, flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  rowText: { flex: 1 },
  rowLabel: { color: colors.textPrimary, fontFamily: typeface.label, fontSize: font.md, lineHeight: 20 },
  rowNote: { color: colors.textSecondary, fontFamily: typeface.body, fontSize: font.sm, lineHeight: 17 },
  // The to-do list's tick, so "selected" looks the same everywhere.
  tick: {
    width: 21, height: 21, borderRadius: radius.full, borderWidth: 1.5,
    borderColor: colors.borderLight, alignItems: 'center', justifyContent: 'center',
  },
  tickOn: { backgroundColor: colors.accent, borderColor: colors.accent },

  button: {
    height: 46, marginTop: 20, borderRadius: radius.full, backgroundColor: colors.textPrimary,
    alignItems: 'center', justifyContent: 'center',
  },
  buttonText: { color: colors.background, fontSize: font.sm, lineHeight: 16, letterSpacing: tracking.labelWide },

  finger: {
    width: 28, height: 28, borderRadius: radius.full, borderWidth: 1.5,
    borderColor: colors.textPrimary, backgroundColor: colors.borderLight,
    alignItems: 'center', justifyContent: 'center',
  },
  order: { color: colors.textPrimary, fontFamily: typeface.label, fontSize: font.sm, lineHeight: 16 },
  orderDark: { color: colors.background },
  fingerDark: { borderColor: colors.background, backgroundColor: colors.textTertiary },
  onMenu: { position: 'absolute', top: -4, left: -4 },
  onButton: { position: 'absolute', right: 20 },
}));
