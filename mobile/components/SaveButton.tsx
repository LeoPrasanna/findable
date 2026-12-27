import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, StyleSheet } from 'react-native';
import { Icon } from './Icon';
import { Pressable } from './Pressable';
import { colors, font, radius, themed, tracking, typeface } from '../constants/theme';

/**
 * The save button, which also tells you how the save is going (owner, 2026-12-26). It replaced
 * a list of the same three steps above a button that only said "WORKING 2/3".
 *
 * The words roll from one step to the next and each step's icon acts it out: a glass looks
 * around, a bookmark drops in, sparkles twinkle, a tick lands. The last step's icon keeps
 * going, so a slow server looks busy and not stuck.
 *
 * Moves, sizes and fades only, on the native driver.
 */
const STEPS = [
  { icon: 'search', words: 'Checking the link' },
  { icon: 'bookmark', words: 'Saving your card' },
  { icon: 'sparkles', words: 'Handing off to the AI' },
  { icon: 'checkmark', words: 'Saved' },
];
export const SAVED = STEPS.length - 1;
/** How long each step is on show at least. A quick save would otherwise skip past them unread. */
export const STEP_MS = 400;

/** `step`: null is ready to press, then 0, 1, 2 while it works, then SAVED. */
export function SaveButton({ step, onPress }: { step: number | null; onPress: () => void }) {
  const row = useRef(new Animated.Value(-1)).current;  // which words are on show; -1 is the button's own
  const beat = useRef(new Animated.Value(0)).current;  // 0 to 1, over and over, for the icon
  const [still, setStill] = useState(false);

  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled().then(v => { if (alive) setStill(v); }).catch(() => {});
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    Animated.timing(row, { toValue: step ?? -1, duration: 240, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
    beat.setValue(still ? 0.5 : 0);   // half way through, every icon is in its place
    if (step === null || still) return;
    const act = Animated.loop(
      Animated.timing(beat, { toValue: step === SAVED ? 0.5 : 1, duration: step === SAVED ? 400 : 800, easing: Easing.linear, useNativeDriver: true }),
      { iterations: step === SAVED ? 1 : -1 },
    );
    act.start();
    return () => act.stop();
  }, [step, still, row, beat]);

  const on = (...o: number[]) => beat.interpolate({ inputRange: [0, 0.25, 0.5, 0.75, 1], outputRange: o });
  const acts = [
    [{ translateX: on(0, 3, 0, -3, 0) }, { translateY: on(-2, 0, 2, 0, -2) }],
    [{ translateY: on(-9, 0, 0, 0, 0) }],
    [{ scale: on(0.8, 1.15, 1, 1.15, 0.8) }],
    [{ scale: on(0.4, 1.3, 1, 1, 1) }],
  ];
  const place = (i: number) => {
    const near = (o: number[]) => row.interpolate({ inputRange: [i - 1, i, i + 1], outputRange: o, extrapolate: 'clamp' });
    return { opacity: near([0, 1, 0]), transform: [{ translateY: near(still ? [0, 0, 0] : [16, 0, -16]) }] };
  };

  return (
    <Pressable
      style={styles.button}
      onPress={onPress}
      disabled={step !== null}
      accessibilityRole="button"
      accessibilityLabel={step === null ? 'Save & summarize' : STEPS[step].words}
      accessibilityState={{ disabled: step !== null }}
    >
      {/* In the flow, so the button is as tall as its words at any text size. */}
      <Animated.Text style={[styles.words, place(-1)]}>{'SAVE & SUMMARIZE  →'}</Animated.Text>
      {STEPS.map(({ icon, words }, i) => (
        <Animated.View key={icon} style={[StyleSheet.absoluteFill, styles.row, place(i)]}>
          <Animated.View style={{ transform: acts[i] }}>
            <Icon name={icon} size={17} strokeWidth={2.2} color={colors.background} />
          </Animated.View>
          <Animated.Text style={styles.words} numberOfLines={1}>{words.toUpperCase()}</Animated.Text>
        </Animated.View>
      ))}
    </Pressable>
  );
}

const styles = themed(() => StyleSheet.create({
  // `FilledButton` in kit.tsx, which can only hold one label.
  button: {
    backgroundColor: colors.textPrimary,
    borderRadius: radius.full,
    paddingVertical: 16,
    paddingHorizontal: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  words: { color: colors.background, fontFamily: typeface.label, fontSize: font.sm, letterSpacing: tracking.labelWide },
}));
