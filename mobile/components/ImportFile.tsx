import { useEffect, useState } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Body, FilledButton, Label, Row, Rule, TextAction } from './kit';
import { MascotLoader } from './MascotLoader';
import { api, ImportResult } from '../services/api';
import { pickExportFile } from '../services/importFile';
import { guideStepKey } from '../services/importGuides';
import { ImportPlatform, ParsedExport, readExport } from '../services/importParse';
import { getCachedUsage, onUsage, refreshUsage } from '../services/usageCache';
import * as haptics from '../services/haptics';
import { markEnteredLibrary } from '../services/sessionFlags';
import { emitUi } from '../services/uiBus';
import { colors, font, platformMeta, spacing, themed, tracking, typeface } from '../constants/theme';

/** The server's per-request maximum. */
const BATCH = 100;

const PROBLEM: Record<NonNullable<ParsedExport['problem']>, string> = {
  'wrong-format': 'This export is in a format we can’t read. Make a new one and choose JSON.',
  'nothing-saved': 'There are no saved posts in this file. Make a new export with your saved posts ticked.',
  unreadable: 'This file didn’t open. It may not have finished downloading, so try downloading it again.',
};

type State =
  | { at: 'idle'; error?: string }
  | { at: 'reading' }
  | { at: 'found'; file: ParsedExport; error?: string }
  | { at: 'sending'; file: ParsedExport; sent: number }
  | { at: 'done'; result: ImportResult };

const saves = (n: number) => `${n} ${n === 1 ? 'save' : 'saves'}`;

/** Pick an export, show what's in it, bring it in. Used by the list and the last guide card. */
export function ImportFile() {
  const router = useRouter();
  const [state, setState] = useState<State>({ at: 'idle' });
  const [usage, setUsage] = useState(getCachedUsage());
  useEffect(() => { refreshUsage(); return onUsage(setUsage); }, []);

  // Locked only when the server SAYS false, the same rule as the other Pro buttons.
  if (usage?.features?.import === false) {
    return (
      <View style={styles.box}>
        <Text style={styles.head}>Importing is part of Pro</Text>
        <Body style={styles.copy}>You can read the guides now and import once you upgrade.</Body>
        <FilledButton label="See Pro" trailing="→" onPress={() => router.push('/pro')} />
      </View>
    );
  }

  const choose = async () => {
    setState({ at: 'reading' });
    try {
      const bytes = await pickExportFile();
      if (!bytes) { setState({ at: 'idle' }); return; }
      // Let "Reading…" paint: unzipping blocks the JS thread.
      await new Promise(r => setTimeout(r, 50));
      const file = readExport(bytes);
      setState(file.problem ? { at: 'idle', error: PROBLEM[file.problem] } : { at: 'found', file });
    } catch (e: any) {
      setState({ at: 'idle', error: e?.message || PROBLEM.unreadable });
    }
  };

  const send = async (file: ParsedExport) => {
    const total: ImportResult = { imported: 0, already_saved: 0, unsupported: 0, no_room: 0 };
    let sent = 0;
    setState({ at: 'sending', file, sent });
    try {
      while (sent < file.items.length) {
        const batch = file.items.slice(sent, sent + BATCH);
        const r = await api.importSaves(batch);
        sent += batch.length;
        total.imported += r.imported;
        total.already_saved += r.already_saved;
        total.unsupported += r.unsupported;
        total.no_room += r.no_room;
        // Full. The rest are older still, so asking again can't change the answer.
        if (r.no_room > 0) { total.no_room += file.items.length - sent; break; }
        setState({ at: 'sending', file, sent });
      }
      haptics.success();
      // These guides are finished, so they start from card one next time.
      AsyncStorage.multiRemove(Object.keys(file.counts).map(guideStepKey)).catch(() => {});
      setState({ at: 'done', result: total });
    } catch (e: any) {
      haptics.error();
      const why = e?.message || 'Couldn’t reach the server.';
      setState({
        at: 'found', file,
        error: sent ? `${why} The first ${sent} went through. Import again to finish; nothing gets added twice.` : why,
      });
    }
  };

  const openLibrary = () => {
    markEnteredLibrary();
    router.dismissTo('/');
    emitUi('libraryState');
  };

  if (state.at === 'reading') return <View style={styles.box}><MascotLoader label="Reading your file" /></View>;

  if (state.at === 'sending') {
    return (
      <View style={styles.box}>
        <MascotLoader label={`Importing ${state.sent} of ${state.file.items.length}`} />
        <Body style={styles.copy}>Keep the app open for a moment.</Body>
      </View>
    );
  }

  if (state.at === 'found') {
    const { items, counts } = state.file;
    const limit = usage?.saves.limit;
    const room = limit == null ? Infinity : Math.max(0, limit - (usage?.saves.used ?? 0));
    return (
      <View style={styles.box}>
        <Text style={styles.head}>Found {saves(items.length)}</Text>
        <View>
          <Rule />
          {(Object.entries(counts) as [ImportPlatform, number][]).map(([platform, n]) => (
            <Row key={platform}>
              <Body tone="primary">{platformMeta[platform].label}</Body>
              <Body tone="primary">{n}</Body>
            </Row>
          ))}
        </View>
        {room < items.length && (
          <Body style={styles.copy}>
            {room === 0
              ? `Your library is full at ${limit} saves. Delete some to make room.`
              : `Your library has room for ${room} more, so the newest ones come in first.`}
          </Body>
        )}
        <Body style={styles.copy}>
          Importing uses no AI actions. Open a save and tap for its summary when you want one.
        </Body>
        {state.error ? <Text style={styles.error}>{state.error}</Text> : null}
        <FilledButton label="Import" trailing="→" disabled={room === 0} onPress={() => send(state.file)} />
        <TextAction label="Choose a different file" onPress={choose} style={styles.center} />
      </View>
    );
  }

  if (state.at === 'done') {
    const { imported, already_saved, no_room, unsupported } = state.result;
    return (
      <View style={styles.box}>
        <Text style={styles.head}>{imported ? `${saves(imported)} imported` : 'Nothing new to import'}</Text>
        <Body style={styles.copy}>
          {[
            already_saved && `${already_saved} already in your library.`,
            no_room && `${no_room} didn’t fit your plan’s limit.`,
            unsupported && `${unsupported} had links we can’t open.`,
            imported && 'They’re filed under the dates you first saved them.',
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
  head: {
    color: colors.textPrimary, fontFamily: typeface.display,
    fontSize: font.lg, letterSpacing: tracking.heading,
  },
  copy: { fontSize: font.sm, lineHeight: 20 },
  error: { color: colors.danger, fontFamily: typeface.body, fontSize: font.sm, lineHeight: 20 },
  center: { textAlign: 'center' },
}));
