import { useCallback, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Body, Label, Row, Rule, Title } from '../../components/kit';
import { Icon } from '../../components/Icon';
import { ImportFile, ImportLock } from '../../components/ImportFile';
import { TAB_BAR_CLEARANCE } from '../../components/TabBar';
import { GUIDES, guideStepKey } from '../../services/importGuides';
import { trialDaysLeft } from '../../services/saveQuota';
import { getCachedUsage, onUsage, refreshUsage } from '../../services/usageCache';
import { colors, font, radius, spacing, themed } from '../../constants/theme';

export default function ImportScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [reached, setReached] = useState<Record<string, number>>({});
  const [open, setOpen] = useState(false);
  const [usage, setUsage] = useState(getCachedUsage);
  useEffect(() => { refreshUsage(); return onUsage(setUsage); }, []);
  // Locked only when the server SAYS false, the same rule as the other Pro buttons.
  const locked = usage?.features?.import === false;

  useFocusEffect(useCallback(() => {
    Promise.all(GUIDES.map(async g => [g.platform, Number(await AsyncStorage.getItem(guideStepKey(g.platform))) || 0]))
      .then(all => setReached(Object.fromEntries(all)))
      .catch(() => {});
  }, []));

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + TAB_BAR_CLEARANCE + spacing.xl }]}
      showsVerticalScrollIndicator={false}
    >
      {/* Once a file is open its result takes the screen. Below the list, it hides under the tab bar. */}
      {!open && (
        <>
          <Title>Bring in what you’ve already saved.</Title>
          <Body style={styles.sub}>
            Each app lets you download a copy of your saves. Pick one for the steps, then
            give Findable the file.
          </Body>

          {locked ? <View style={styles.above}><ImportLock /></View> : null}
          {/* The file can take days and the trial is ten, so waiting to ask can cost them the import. */}
          {usage?.tier === 'trial' && usage.trial_ends_at ? (
            <View style={[styles.above, styles.hurry]}>
              <Body tone="primary" style={styles.brings}>
                {`Ask for your file today. Some apps take a few days, and your trial has ${trialDaysLeft(usage.trial_ends_at)} left.`}
              </Body>
            </View>
          ) : null}

          <View style={[styles.list, locked && styles.listOff]}>
            <Rule />
            {GUIDES.map(g => (
              <Row key={g.platform} onPress={locked ? undefined : () => router.push(`/import/${g.platform}`)}>
                <View style={styles.rowText}>
                  <Body tone="primary">{g.name}</Body>
                  <Body style={styles.brings}>{g.brings}</Body>
                  {reached[g.platform] ? (
                    <Label tone="ink">{`Continue from step ${reached[g.platform] + 1}`}</Label>
                  ) : g.onComputer ? <Label>Needs a computer</Label> : null}
                </View>
                <Icon name="chevron-right" size={15} color={colors.textTertiary} />
              </Row>
            ))}
          </View>

          {locked ? null : <Label wide style={styles.section}>Already have the file?</Label>}
        </>
      )}
      {locked ? null : <ImportFile onOpen={setOpen} />}
    </ScrollView>
  );
}

const styles = themed(() => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { paddingHorizontal: spacing.lg, paddingTop: spacing.lg },
  sub: { marginTop: spacing.md, fontSize: font.sm, lineHeight: 20 },
  above: { marginTop: spacing.lg },
  hurry: { padding: spacing.md, borderWidth: 1, borderColor: colors.borderLight, borderRadius: radius.md },
  list: { marginTop: spacing.xl },
  listOff: { opacity: 0.35 },
  rowText: { flex: 1, gap: 2 },
  brings: { fontSize: font.sm, lineHeight: 18 },
  section: { marginTop: spacing.xl, marginBottom: spacing.md },
}));
