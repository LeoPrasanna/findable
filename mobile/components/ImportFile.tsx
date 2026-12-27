import { useEffect, useState } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Icon } from './Icon';
import { Body, FilledButton, Label, Row, Rule, TextAction } from './kit';
import { Pressable } from './Pressable';
import { MascotLoader } from './MascotLoader';
import { api, ImportCheck, ImportResult } from '../services/api';
import { pickExportFile } from '../services/importFile';
import { guideStepKey } from '../services/importGuides';
import { importChoices, ImportItem, ImportPlatform, ParsedExport, readExport } from '../services/importParse';
import { getCachedUsage, onUsage, refreshUsage } from '../services/usageCache';
import * as haptics from '../services/haptics';
import { markEnteredLibrary } from '../services/sessionFlags';
import { emitUi } from '../services/uiBus';
import { colors, font, platformMeta, radius, spacing, themed, tracking, typeface } from '../constants/theme';

/** The server's per-request maximums. */
const BATCH = 100;
const CHECK_MAX = 5000;

const PROBLEM: Record<NonNullable<ParsedExport['problem']>, string> = {
  'wrong-format': 'This export is in a format we can’t read. Make a new one and choose JSON.',
  'nothing-saved': 'There are no saved posts in this file. Make a new export with your saved posts ticked.',
  unreadable: 'This file didn’t open. It may not have finished downloading, so try downloading it again.',
};

/** `fresh` is what's in the file and not in the library, newest first. */
type Found = { at: 'found'; file: ParsedExport; fresh: ImportItem[]; check: ImportCheck; pick: number; error?: string };

type State =
  | { at: 'idle'; error?: string }
  | { at: 'reading'; label: string }
  | Found
  | { at: 'sending'; total: number; sent: number }
  | { at: 'done'; result: ImportResult };

const saves = (n: number) => `${n} ${n === 1 ? 'save' : 'saves'}`;

/**
 * ⚠️ SHOWN BEFORE THE GUIDES, NOT AFTER (owner, 2026-12-27). It sat under them, so someone on
 * the free plan could follow all the steps, wait days for a file, and only then meet the lock.
 */
export function ImportLock() {
  const router = useRouter();
  return (
    <View style={styles.lock}>
      <Text style={styles.head}>Importing is part of Pro</Text>
      <Body style={styles.copy}>
        Upgrade first, then ask for your file. Some apps take a few days to send it.
        Already have one? It will still work.
      </Body>
      <FilledButton label="See Pro" trailing="→" onPress={() => router.push('/pro')} />
    </View>
  );
}

/** Pick an export, show what's in it, bring it in. Used by the list and the last guide card. */
export function ImportFile({ onOpen }: { onOpen?: (open: boolean) => void }) {
  const router = useRouter();
  const [state, setState] = useState<State>({ at: 'idle' });
  const [usage, setUsage] = useState(getCachedUsage());
  useEffect(() => { refreshUsage(); return onUsage(setUsage); }, []);
  const open = state.at !== 'idle' && state.at !== 'reading';
  useEffect(() => { onOpen?.(open); }, [open]);

  // Locked only when the server SAYS false, the same rule as the other Pro buttons.
  if (usage?.features?.import === false) return <ImportLock />;

  const choose = async () => {
    setState({ at: 'reading', label: 'Reading your file' });
    try {
      const bytes = await pickExportFile();
      if (!bytes) { setState({ at: 'idle' }); return; }
      // Let "Reading…" paint: unzipping blocks the JS thread.
      await new Promise(r => setTimeout(r, 50));
      const file = readExport(bytes);
      if (file.problem) { setState({ at: 'idle', error: PROBLEM[file.problem] }); return; }
      setState({ at: 'reading', label: 'Checking your library' });
      const check = await api.checkImport(file.items.slice(0, CHECK_MAX).map(i => i.url));
      const { best } = importChoices(check.fresh.length, check.room, check.keep_free);
      setState({ at: 'found', file, check, fresh: check.fresh.map(n => file.items[n]), pick: best });
    } catch (e: any) {
      setState({ at: 'idle', error: e?.message || PROBLEM.unreadable });
    }
  };

  const send = async (found: Found) => {
    const items = found.fresh.slice(0, found.pick);
    const total: ImportResult = { imported: 0, already_saved: 0, unsupported: 0, no_room: 0, deleted_before: 0 };
    let sent = 0;
    setState({ at: 'sending', total: items.length, sent });
    try {
      while (sent < items.length) {
        const batch = items.slice(sent, sent + BATCH);
        const r = await api.importSaves(batch);
        sent += batch.length;
        total.imported += r.imported;
        total.already_saved += r.already_saved;
        total.unsupported += r.unsupported;
        total.no_room += r.no_room;
        // Full. The rest are older still, so asking again can't change the answer.
        if (r.no_room > 0) { total.no_room += items.length - sent; break; }
        setState({ at: 'sending', total: items.length, sent });
      }
      haptics.success();
      // These guides are finished, so they start from card one next time.
      AsyncStorage.multiRemove(Object.keys(found.file.counts).map(guideStepKey)).catch(() => {});
      setState({ at: 'done', result: total });
    } catch (e: any) {
      haptics.error();
      const why = e?.message || 'Couldn’t reach the server.';
      setState({
        ...found,
        error: sent ? `${why} The first ${sent} went through. Import again to finish; nothing gets added twice.` : why,
      });
    }
  };

  const openLibrary = () => {
    markEnteredLibrary();
    router.dismissTo('/');
    emitUi('libraryState');
  };

  if (state.at === 'reading') return <View style={styles.box}><MascotLoader label={state.label} /></View>;

  if (state.at === 'sending') {
    return (
      <View style={styles.box}>
        <MascotLoader label={`Importing ${state.sent} of ${state.total}`} />
        <Body style={styles.copy}>Keep the app open for a moment.</Body>
      </View>
    );
  }

  if (state.at === 'found') {
    const { file, fresh, check, pick } = state;
    const { options, best } = importChoices(fresh.length, check.room, check.keep_free);
    const full = check.room === 0;
    const left = check.room == null ? null : check.room - pick;
    const most = options[options.length - 1];
    return (
      <View style={styles.box}>
        <Text style={styles.head}>Found {saves(file.items.length)}</Text>
        <View>
          <Rule />
          {(Object.entries(file.counts) as [ImportPlatform, number][]).map(([platform, n]) => (
            <Row key={platform}>
              <Body tone="primary">{platformMeta[platform].label}</Body>
              <Body tone="primary">{n}</Body>
            </Row>
          ))}
        </View>
        {check.already_saved > 0 && <Body style={styles.copy}>{`${check.already_saved} already in your library, so we’ll skip ${check.already_saved === 1 ? 'it' : 'them'}.`}</Body>}
        {check.deleted_before > 0 && (
          <Body style={styles.copy}>
            {`${check.deleted_before} you deleted from Findable before, so we’ll leave ${check.deleted_before === 1 ? 'it' : 'them'} out. To get one back, share it to Findable again.`}
          </Body>
        )}
        {check.unsupported > 0 && <Body style={styles.copy}>{`${check.unsupported} had links we can’t open.`}</Body>}
        {fresh.length === 0 ? <Text style={styles.head}>Nothing new to import</Text> : null}
        {fresh.length > 0 && full ? (
          <Body style={styles.copy}>{`Your library is full at ${check.limit} saves. Delete some to make room.`}</Body>
        ) : null}
        {options.length > 1 && (
          <View>
            <Label style={styles.ask}>How many to import</Label>
            <Rule />
            {options.map(n => (
              <View key={n}>
                <Pressable
                  style={styles.option}
                  accessibilityRole="button"
                  accessibilityState={{ selected: n === pick }}
                  onPress={() => { haptics.tap(); setState({ ...state, pick: n }); }}
                >
                  <View style={styles.grow}>
                    <Body tone="primary">{n < most ? `Newest ${n}` : n === fresh.length ? `All ${n}` : `Newest ${n}, all that fit`}</Body>
                    {n === best ? <Label>Suggested</Label> : null}
                  </View>
                  <View style={[styles.tick, n === pick && styles.tickOn]}>
                    {n === pick ? <Icon name="checkmark" size={12} color={colors.onAccent} strokeWidth={3} /> : null}
                  </View>
                </Pressable>
                <Rule />
              </View>
            ))}
          </View>
        )}
        {pick > 0 && left != null && (
          <Body style={styles.copy}>
            {left > 0
              ? `After this you’ll have ${left} of ${check.limit} spaces left for new saves.`
              : 'This fills your library. The next reel you share won’t fit until you delete something.'}
          </Body>
        )}
        {pick > 0 && (
          <Body style={styles.copy}>
            Importing uses no AI actions. Open a save and tap for its summary when you want one.
          </Body>
        )}
        {state.error ? <Text style={styles.error}>{state.error}</Text> : null}
        {pick > 0 && <FilledButton label={`Import ${pick}`} trailing="→" onPress={() => send(state)} />}
        <TextAction label="Choose a different file" onPress={choose} style={styles.center} />
      </View>
    );
  }

  if (state.at === 'done') {
    const { imported, no_room } = state.result;
    return (
      <View style={styles.box}>
        <Text style={styles.head}>{imported ? `${saves(imported)} imported` : 'Nothing new to import'}</Text>
        <Body style={styles.copy}>
          {[
            no_room && `${no_room} didn’t fit your plan’s limit.`,
            imported && 'They’re filed under the dates you first saved them, and marked Imported until you summarize them.',
          ].filter(Boolean).join(' ')}
        </Body>
        <FilledButton label="Open my library" trailing="→" onPress={openLibrary} />
      </View>
    );
  }

  return (
    <View style={styles.box}>
      {state.error ? <Text style={styles.error}>{state.error}</Text> : null}
      <FilledButton label="Choose my file" onPress={choose} />
      <Label style={styles.center}>Read on your phone. Only your saves are sent.</Label>
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  box: { gap: spacing.md },
  lock: { gap: spacing.md, padding: spacing.md, borderWidth: 1, borderColor: colors.textPrimary, borderRadius: radius.lg },
  head: {
    color: colors.textPrimary, fontFamily: typeface.display,
    fontSize: font.lg, letterSpacing: tracking.heading,
  },
  copy: { fontSize: font.sm, lineHeight: 20 },
  error: { color: colors.danger, fontFamily: typeface.body, fontSize: font.sm, lineHeight: 20 },
  center: { textAlign: 'center' },
  ask: { marginBottom: spacing.sm },
  grow: { flex: 1 },
  option: { minHeight: 52, paddingVertical: spacing.sm, flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  // The to-do list's tick, so "selected" looks the same everywhere.
  tick: {
    width: 21, height: 21, borderRadius: radius.full, borderWidth: 1.5,
    borderColor: colors.borderLight, alignItems: 'center', justifyContent: 'center',
  },
  tickOn: { backgroundColor: colors.accent, borderColor: colors.accent },
}));
