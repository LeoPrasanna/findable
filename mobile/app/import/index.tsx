import { useCallback, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Body, Label, Row, Rule, Title } from '../../components/kit';
import { Icon } from '../../components/Icon';
import { ImportFile } from '../../components/ImportFile';
import { TAB_BAR_CLEARANCE } from '../../components/TabBar';
import { GUIDES, guideStepKey } from '../../services/importGuides';
import { colors, font, spacing, themed } from '../../constants/theme';

export default function ImportScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [reached, setReached] = useState<Record<string, number>>({});
  const [open, setOpen] = useState(false);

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

          <View style={styles.list}>
            <Rule />
            {GUIDES.map(g => (
              <Row key={g.platform} onPress={() => router.push(`/import/${g.platform}`)}>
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

          <Label wide style={styles.section}>Already have the file?</Label>
        </>
      )}
      <ImportFile onOpen={setOpen} />
    </ScrollView>
  );
}

const styles = themed(() => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { paddingHorizontal: spacing.lg, paddingTop: spacing.lg },
  sub: { marginTop: spacing.md, fontSize: font.sm, lineHeight: 20 },
  list: { marginTop: spacing.xl },
  rowText: { flex: 1, gap: 2 },
  brings: { fontSize: font.sm, lineHeight: 18 },
  section: { marginTop: spacing.xl, marginBottom: spacing.md },
}));
