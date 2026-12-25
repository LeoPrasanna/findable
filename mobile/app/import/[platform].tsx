import { useEffect, useRef, useState } from 'react';
import { Linking, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Body, FilledButton, GhostButton, Label, Rail, Rule } from '../../components/kit';
import { GuideScreen } from '../../components/GuideScreen';
import { ImportFile } from '../../components/ImportFile';
import { GUIDES, GuideStep, guideStepKey } from '../../services/importGuides';
import { colors, font, spacing, themed, tracking, typeface } from '../../constants/theme';

/**
 * One guide as swipeable cards. The last card takes the file.
 *
 * ⚠️ IT REMEMBERS THE CARD. Every step happens in another app, and the file can take
 * days, so coming back to card one would lose people at exactly the wrong moment.
 */
export default function ImportGuideScreen() {
  const { platform } = useLocalSearchParams<{ platform: string }>();
  const guide = GUIDES.find(g => g.platform === platform);
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const pager = useRef<ScrollView>(null);
  const laidOut = useRef(0);
  const [step, setStep] = useState<number | null>(null);   // null until the saved card is read

  const cards: (GuideStep | null)[] = guide ? [...guide.steps, null] : [];
  const last = cards.length - 1;

  useEffect(() => {
    AsyncStorage.getItem(guideStepKey(platform))
      .then(v => setStep(Math.min(Math.max(0, Number(v) || 0), last)))
      .catch(() => setStep(0));
  }, [platform]);

  if (!guide) return <View style={styles.missing}><Body>We don’t have a guide for this one.</Body></View>;
  if (step === null) return <View style={styles.screen} />;

  const go = (n: number) => pager.current?.scrollTo({ x: n * width, animated: true });
  /** The counter follows the card on screen, however it got there: a swipe or a button.
   *  Setting it from the buttons too is how the two end up disagreeing. */
  const settle = (x: number) => {
    const n = Math.round(x / width);
    if (Math.abs(x / width - n) > 0.02 || n === step || n < 0 || n > last) return;
    setStep(n);
    AsyncStorage.setItem(guideStepKey(platform), String(n)).catch(() => {});
  };

  return (
    <View style={styles.screen}>
      <View style={styles.top}>
        <Label wide>{`Import from ${guide.name}`}</Label>
        <Rail step={step + 1} total={cards.length} />
      </View>
      <Rule />

      {/* onScroll as well as onMomentumScrollEnd: web never fires the second one. */}
      <ScrollView
        ref={pager}
        style={styles.pager}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        scrollEventThrottle={16}
        onScroll={e => settle(e.nativeEvent.contentOffset.x)}
        onMomentumScrollEnd={e => settle(e.nativeEvent.contentOffset.x)}
        // First layout restores the saved card; a rotation keeps the current one.
        onContentSizeChange={w => {
          if (w === laidOut.current) return;
          laidOut.current = w;
          pager.current?.scrollTo({ x: step * width, animated: false });
        }}
      >
        {cards.map((item, i) => (
          <ScrollView key={i} style={{ width }} contentContainerStyle={styles.card} showsVerticalScrollIndicator={false}>
            <Text style={styles.title} accessibilityRole="header">{item ? item.title : 'Give Findable the file'}</Text>
            <Body style={styles.hint}>
              {item ? item.hint : 'Choose it just as it downloaded. There’s no need to unzip it.'}
            </Body>
            {item ? <GuideScreen step={item} /> : <ImportFile />}
            {item ? <Label style={styles.example}>Example screen. Yours may look different.</Label> : null}
          </ScrollView>
        ))}
      </ScrollView>

      <View style={[styles.foot, { paddingBottom: insets.bottom + spacing.md }]}>
        {step > 0 ? <GhostButton label="Back" onPress={() => go(step - 1)} style={styles.back} /> : null}
        {step < last ? (
          <FilledButton label="Next" trailing="→" onPress={() => go(step + 1)} style={styles.grow} />
        ) : null}
        {guide.open && step < last ? (
          <GhostButton label={guide.open.label} onPress={() => Linking.openURL(guide.open!.url).catch(() => {})} style={styles.open} />
        ) : null}
      </View>
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  missing: { flex: 1, backgroundColor: colors.background, padding: spacing.lg },
  top: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: spacing.lg, paddingVertical: spacing.md,
  },
  pager: { flex: 1 },
  card: { paddingHorizontal: spacing.lg, paddingTop: spacing.lg, paddingBottom: spacing.lg },
  example: { textAlign: 'center', marginTop: spacing.md },
  title: {
    color: colors.textPrimary, fontFamily: typeface.display, fontSize: font.xl,
    lineHeight: font.xl * 1.15, letterSpacing: tracking.title,
  },
  hint: { marginTop: spacing.sm, marginBottom: spacing.lg, fontSize: font.sm, lineHeight: 20 },
  foot: {
    flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm,
    paddingHorizontal: spacing.lg, paddingTop: spacing.md,
  },
  back: { paddingHorizontal: spacing.lg },
  grow: { flex: 1 },
  open: { width: '100%' },
}));
