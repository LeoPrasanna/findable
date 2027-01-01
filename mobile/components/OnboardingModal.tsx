import { useState, useEffect, useRef } from 'react';
import { View, Text, StyleSheet, Modal, Animated, ScrollView, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Label, Body, Rail, FilledButton } from './kit';
import { IMPORT_NAMES, PICTURE, SCENES, WelcomePicture } from './WelcomePictures';
import { colors, fit, spacing, font, tracking, typeface, motion, themed } from '../constants/theme';
import { useAuth } from '../contexts/AuthContext';
import { getCachedUsage, onUsage } from '../services/usageCache';
import { trialIntro } from '../services/saveQuota';
import type { Usage } from '../services/api';

const ONBOARDING_KEY = '@savehere:onboarding:v1';

/**
 * First-run tour, full-bleed on the canvas: eight pages, each a moving picture, a title and
 * a line or two (owner, 2026-12-26). The pictures are in WelcomePictures.tsx.
 *
 * It used to be a still icon and a paragraph per page. Next works at any moment, so nobody
 * has to wait for a picture to finish.
 */
interface Step {
  eyebrow: string;
  title: string;
  description: string;
  /** Small print, from the server's numbers. */
  fine?: (usage: Usage | null) => string;
  scene: keyof typeof SCENES;
}

const STEPS: Step[] = [
  {
    eyebrow: 'Welcome',
    title: 'Everything you save,\nin one place.',
    description: 'Reels, shorts and posts, sorted for you.',
    fine: trialIntro,
    scene: 'sorts',
  },
  {
    eyebrow: 'Ask',
    title: 'Ask your\nown library.',
    description: 'Use plain words. Answers come only from what you saved.',
    scene: 'ask',
  },
  {
    eyebrow: 'Workouts',
    title: 'Turn a gym reel\ninto a real plan.',
    description: 'Tap Build Workout for the moves, the sets and a rest timer.',
    scene: 'workout',
  },
  {
    eyebrow: 'Recipes',
    title: 'Cook along,\nstep by step.',
    description: 'Tap Get Recipe for ingredients and steps.',
    scene: 'recipe',
  },
  {
    eyebrow: 'Study',
    title: 'Do the thing,\nnot just watch it.',
    description: 'Tap Get Action Steps to turn a lesson into a checklist.',
    scene: 'study',
  },
  {
    /**
     * ⚠️ THIS STEP EXISTS BECAUSE THE FEATURE IS INVISIBLE BY DESIGN (owner,
     * 2026-09-11). Sharing to Findable saves without opening it — which is the
     * whole point, and also means a new user gets no confirmation that anything
     * happened. Nothing else in the app has that property; every other action
     * shows its own result. Told once, up front, it reads as magic; discovered
     * by accident it reads as a share that failed.
     */
    eyebrow: 'Sharing',
    title: 'Share to Findable,\nstay where you are.',
    description: 'Pick Findable in the share menu. It saves in the background.',
    scene: 'share',
  },
  {
    // Told on day one because the file takes time to arrive and the trial is short.
    // ⚠️ Which apps it names is IMPORTS in WelcomePictures.tsx, with the rule for that list.
    eyebrow: 'Already saved',
    title: 'Bring in what you\nalready saved.',
    description: `From ${IMPORT_NAMES}. The steps are in Menu, then Import your saves.`,
    scene: 'import',
  },
  {
    eyebrow: 'Ready',
    title: 'Save your\nfirst link.',
    description: 'Tap + and paste. The summary and tags appear on their own.',
    scene: 'first',
  },
];

/** Any smaller and the picture's own words cannot be read. The page scrolls instead. */
const SMALLEST = 0.5;

export function OnboardingModal() {
  const [visible, setVisible] = useState(false);
  const [step, setStep] = useState(0);
  const [checked, setChecked] = useState(false);
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  // The picture is as big as the words and the button leave room for, measured on this very
  // phone. The first page has the most words, so the pages after it keep its size.
  // Kept with the screen it was measured on, or turning the phone back would leave it small.
  const screen = `${width}x${height}`;
  const [measured, setMeasured] = useState({ screen, room: 0 });
  const room = measured.screen === screen ? measured.room : 0;
  const widest = (Math.min(width, 480) - spacing.lg * 2) / PICTURE.w;
  const u = Math.min(widest, Math.max(SMALLEST, (room || height - insets.top - insets.bottom - 400 * fit) / PICTURE.h));
  const { session } = useAuth();
  const slideX = useRef(new Animated.Value(0)).current;
  const fadeIn = useRef(new Animated.Value(0)).current;

  // Shown only to a NEWLY CREATED account, once. The local storage key alone
  // isn't enough: storage is per-device/per-origin, so an existing user signing
  // in on a new device (or a new dev-server port) used to get the tour replayed
  // on every login. The "new user" signal is the Supabase account age — only an
  // account created minutes ago sees the tour; anyone older gets the key
  // stamped silently so it can never resurface.
  const userId = session?.user?.id;
  const createdAt = session?.user?.created_at;
  const storageKey = userId ? `${ONBOARDING_KEY}:${userId}` : null;
  const isFreshAccount =
    !!createdAt && Date.now() - new Date(createdAt).getTime() < 15 * 60 * 1000;

  /**
   * ⚠️ A RETURNING USER IS NOT A NEW USER, even though their account is minutes
   * old (owner, 2026-08-15). Someone who deleted their account and signed up
   * again passes `isFreshAccount` exactly like a first-timer, so both this tour
   * and the welcome-back screen would fire on top of each other — and the tour
   * is the wrong one of the two, because they already know what the app does.
   * `returning` is derived server-side from the trial grant that outlives a
   * deleted account (see backend/app/routes/account.py). The seen-flag is still
   * stamped below, so the tour can never resurface for them later either.
   */
  const [usage, setUsage] = useState(getCachedUsage);
  useEffect(() => onUsage(setUsage), []);
  const returning = usage?.returning === true;

  /**
   * ⚠️ `returning` is in the deps because it can arrive AFTER mount — this
   * component sits outside the auth gate, so the login-time /usage fetch may
   * still be in flight when it first renders. If it flips true while the tour
   * is up, the tour is retracted and the key stamped, so the welcome-back
   * screen owns the moment and the tour cannot resurface later.
   */
  useEffect(() => {
    if (!storageKey) { setChecked(false); setVisible(false); return; }
    if (returning) {
      setVisible(false);
      AsyncStorage.setItem(storageKey, 'completed');
      setChecked(true);
      return;
    }
    AsyncStorage.getItem(storageKey).then((val) => {
      if (!val && isFreshAccount) {
        setVisible(true);
        setStep(0);
        Animated.timing(fadeIn, { toValue: 1, duration: motion.micro, useNativeDriver: true }).start();
      } else if (!val) {
        AsyncStorage.setItem(storageKey, 'completed');
      }
      setChecked(true);
    });
  }, [storageKey, returning]);

  // The next page slides in only once it is on screen: sent off with `setStep`, a slow phone
  // would slide the OLD page back in while the new picture was still being built.
  const leaving = useRef(false);
  useEffect(() => {
    leaving.current = false;
    if (!step) return;
    slideX.setValue(width);
    Animated.timing(slideX, { toValue: 0, duration: motion.micro, useNativeDriver: true }).start();
  }, [step]);

  const goNext = () => {
    if (leaving.current) return;   // a double tap must not skip a page
    if (step === STEPS.length - 1) { finish(); return; }
    leaving.current = true;
    Animated.timing(slideX, {
      toValue: -width, duration: motion.micro, useNativeDriver: true,
    }).start(() => setStep((s) => s + 1));
  };

  const finish = () => {
    Animated.timing(fadeIn, { toValue: 0, duration: motion.micro, useNativeDriver: true }).start(() => {
      if (storageKey) AsyncStorage.setItem(storageKey, 'completed');
      setVisible(false);
    });
  };

  const current = STEPS[step];
  const isLast = step === STEPS.length - 1;

  if (!checked) return null;

  return (
    <Modal visible={visible} transparent={false} animationType="fade" statusBarTranslucent>
      <Animated.View style={[styles.screen, { opacity: fadeIn }]}>
        {/* Top: which step, out of how many. No Skip — first-run onboarding is
            shown once to a brand-new account and must be seen in full; the only
            way out is stepping through to the end (decided 2026-07-20). */}
        <View style={[styles.top, { paddingTop: insets.top + spacing.md }]}>
          <Label wide>{current.eyebrow}</Label>
          <Rail step={step + 1} total={STEPS.length} />
        </View>

        <Animated.View style={[styles.page, { transform: [{ translateX: slideX }] }]}>
          {/* Scrolls only where a small phone or large text leaves too little room. */}
          <ScrollView key={step} bounces={false} showsVerticalScrollIndicator={false} contentContainerStyle={styles.pageIn}>
            <View
              style={[styles.picture, { maxHeight: PICTURE.h * (room ? u : widest) }]}
              onLayout={({ nativeEvent: { layout: { height: h } } }) => setMeasured(m => ({ screen, room: m.screen === screen && m.room ? Math.min(m.room, h) : h }))}
            >
              {visible && <WelcomePicture scene={SCENES[current.scene]} u={u} />}
            </View>
            <Text style={styles.title}>{current.title}</Text>
            <Body style={styles.desc}>{current.description}</Body>
            {current.fine && <Text style={styles.fine}>{current.fine(usage)}</Text>}
          </ScrollView>
        </Animated.View>

        <View style={[styles.foot, { paddingBottom: insets.bottom + spacing.lg }]}>
          <FilledButton
            label={isLast ? 'Start saving' : 'Next'}
            trailing="→"
            onPress={goNext}
          />
          {step === 0 && (
            <Label style={styles.terms}>
              By continuing you agree to our Terms and Privacy Policy
            </Label>
          )}
        </View>
      </Animated.View>
    </Modal>
  );
}

const styles = themed(() => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.md,
  },

  page: { flex: 1 },
  picture: { flexGrow: 1, flexShrink: 1, flexBasis: 0, minHeight: PICTURE.h * SMALLEST },
  pageIn: { flexGrow: 1, paddingHorizontal: spacing.lg, paddingBottom: spacing.md, width: '100%', maxWidth: 480, alignSelf: 'center' },
  title: {
    color: colors.textPrimary,
    fontFamily: typeface.display,
    fontSize: font.xxl,
    lineHeight: font.xxl * 1.15,
    letterSpacing: tracking.title,
    marginTop: spacing.lg,
  },
  desc: { marginTop: spacing.sm * 1.5, lineHeight: font.md * 1.53 },
  fine: { color: colors.textTertiary, fontFamily: typeface.body, fontSize: font.sm, lineHeight: 18, marginTop: spacing.sm * 1.5 },

  foot: { paddingHorizontal: spacing.lg, paddingTop: spacing.md, gap: spacing.md },
  terms: { textAlign: 'center' },
}));
