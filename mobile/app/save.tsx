import { useState, useEffect, useRef } from 'react';
import { View, Text, StyleSheet, Platform, ScrollView } from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Clipboard from 'expo-clipboard';
import { Icon } from '../components/Icon';
import { api, OFFLINE } from '../services/api';
import { fetchClientMetadata } from '../services/clientExtract';
import { getCachedUsage, refreshUsage } from '../services/usageCache';
import { resetsAtLabel } from '../services/quotaReset';
import * as haptics from '../services/haptics';
import { Pressable } from '../components/Pressable';
import { SAVED, STEP_MS, SaveButton } from '../components/SaveButton';
import { SaveTour } from '../components/SaveTour';
import { Label, Body, Title } from '../components/kit';
import { colors, spacing, font, typeface, themed } from '../constants/theme';

function parseError(e: any): string {
  // api.ts already extracts FastAPI's `detail`, so e.message is the plain
  // human-readable string (was previously JSON here — the old JSON.parse made
  // this whole remap dead code, falling through to the raw detail).
  const detail: string = e?.message || '';
  if (e?.name === 'AbortError' || detail.includes('timed out'))
    return 'Request timed out. The server is taking too long — try again.';
  if (detail.includes('minutes long')) return detail;
  if (detail.includes('Could not extract')) return "Could not read this URL. Check it's a public Reel, Short, TikTok or Threads post and try again.";
  if (detail.includes('login') || detail.includes('private')) return 'This content is private or requires login. Findable can only save public content.';
  if (detail.includes('fetch') || detail.includes('Network'))
    return OFFLINE;
  return detail || 'Something went wrong. Try again.';
}

export default function SaveScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  /**
   * `url` arrives prefilled when the app was opened from the SHARE SHEET
   * (see ShareIntentHandler in app/_layout.tsx). Seeded as the initial state
   * rather than set in an effect, so the field is already filled on the first
   * frame — a share should land you on a ready-to-save screen, not on an empty
   * one that fills itself in a beat later.
   *
   * Deliberately NOT auto-submitting. A share is "I want to keep this", not
   * "spend an AI action now, unreviewed" — and the button is right there.
   */
  const { url: sharedUrl } = useLocalSearchParams<{ url?: string }>();
  const [url, setUrl] = useState(typeof sharedUrl === 'string' ? sharedUrl : '');
  /** What the button says: null is ready, then its three steps, then SAVED. */
  const [step, setStep] = useState<number | null>(null);
  const loading = step !== null;
  const [error, setError] = useState('');
  // null = don't know yet (or the check failed). Only a hard 0 shows the notice,
  // so a slow or broken usage call never invents a limit the user isn't at.
  const [aiRemaining, setAiRemaining] = useState<number | null>(
    () => getCachedUsage()?.remaining ?? null,
  );
  // Kept beside `aiRemaining` so the notice below re-renders with it. Reading
  // the cache inline during render would not re-run when the fetch lands.
  const [resetsAt, setResetsAt] = useState<string | null>(
    () => getCachedUsage()?.resets_at ?? null,
  );
  const aiExhausted = aiRemaining === 0;
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  // Seeded from the login-time fetch, then refreshed. The seed matters here:
  // this drives the "you're out of AI actions for today" notice, and the whole
  // point of that notice is to be read BEFORE you paste — a warning that
  // arrives after you've already tapped Save has missed its moment.
  useEffect(() => {
    let alive = true;
    refreshUsage().then(u => {
      if (!alive || !u) return;
      setAiRemaining(u.remaining ?? null);
      setResetsAt(u.resets_at ?? null);
    });
    return () => { alive = false; };
  }, []);

  /**
   * TAPPING THE BOX PASTES, AND THAT IS ALL IT DOES (owner, 2026-12-26). It used to open
   * the keyboard when no link was copied; nobody types a reel's address by hand.
   *
   * So the box can no longer be a dead end in silence: with nothing to paste it says so.
   * Apps often copy "Look at this <link>", so the link is picked out of the text. The
   * clipboard is only read inside this tap, so iOS asks for nothing when the screen opens.
   */
  const paste = async () => {
    let text: string | null = null;
    try {
      // iPhone keeps a copied web address apart from copied text, and `getString` misses it.
      // Asking which it is costs no prompt; reading does, so read only once.
      text = Platform.OS === 'ios' && await Clipboard.hasUrlAsync()
        ? await Clipboard.getUrlAsync()
        : await Clipboard.getStringAsync();
    } catch { /* not readable: the message below covers it */ }
    const link = text?.match(/https?:\/\/\S+/i)?.[0];
    if (link) { setUrl(link); setError(''); haptics.success(); return; }
    haptics.error();
    setError(Platform.OS === 'ios'
      ? 'No link to paste. Copy one, then tap the box and choose Allow Paste.'
      : 'No link to paste. Copy one, then tap the box.');
  };

  // The steps go by the clock: the server answers once, when all of it is done.
  const startStepTimers = () => {
    setStep(0);
    for (let i = 1; i < SAVED; i++) timers.current.push(setTimeout(() => setStep(i), i * STEP_MS));
  };
  const clearStepTimers = () => { timers.current.forEach(clearTimeout); timers.current = []; };

  const handleSave = async () => {
    const trimmed = url.trim();
    if (!trimmed) { setError('Paste a link first.'); return; }
    setError(''); startStepTimers();
    const began = Date.now();
    try {
      // Kick the device-side metadata fetch off FIRST but don't await it here —
      // it runs alongside the save so the card still appears immediately. It only
      // matters for links our server's datacenter IP can't read (Instagram/
      // Facebook); the server discards it whenever its own extraction worked.
      const metaPromise = fetchClientMetadata(trimmed);

      const reel = await api.saveReel(trimmed);

      // Fire-and-forget: deliver the metadata once it lands. Failures are silent
      // by design — the save already succeeded and the server has its own path.
      metaPromise
        .then((meta) => (meta ? api.sendClientMetadata(reel.id, meta) : null))
        .catch(() => {});

      // An answer in half a second would skip past steps nobody had time to read.
      const early = SAVED * STEP_MS - (Date.now() - began);
      if (early > 0) await new Promise(r => setTimeout(r, early));

      clearStepTimers();
      haptics.success();
      // The tick lands before the card opens: feedback first, then navigation.
      setStep(SAVED);
      setTimeout(() => router.replace(`/reel/${reel.id}`), 550);
    } catch (e: any) {
      clearStepTimers();
      haptics.error();
      setError(parseError(e));
      setStep(null);
    }
  };

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.inner} showsVerticalScrollIndicator={false}>
        <Label wide>New save</Label>
        <Title style={styles.title}>Paste a link.</Title>
        <Label style={styles.hint}>YouTube · Instagram · TikTok · Threads · LinkedIn</Label>

        {/* Looks like a field, and is a button: see `paste`. */}
        <Pressable
          style={[styles.field, loading && styles.fieldOff]}
          onPress={paste}
          disabled={loading}
          accessibilityRole="button"
          accessibilityLabel={url ? `${url}. Tap to paste another link` : 'Tap to paste the copied link'}
        >
          <Text style={[styles.input, !url && styles.inputEmpty]} numberOfLines={3}>
            {url || 'Tap to paste the copied link'}
          </Text>
          <View style={[styles.fieldRule, !!url && styles.fieldRuleOn]} />
        </Pressable>

        {/* The only way back to empty. */}
        {!loading && !!url && (
          <Pressable style={styles.paste} onPress={() => { haptics.tap(); setUrl(''); setError(''); }}>
            <Icon name="close" size={14} color={colors.textSecondary} />
            <Label tone="ink" wide>Clear</Label>
          </Pressable>
        )}

        {error ? (
          <View style={styles.errorBox}>
            <Icon name="alert-circle" size={15} color={colors.textPrimary} />
            <Body tone="primary" style={styles.errorText}>{error}</Body>
          </View>
        ) : null}

        {/* Out of AI actions — say so BEFORE the save, not after.
            ⚠️ Deliberately does NOT block saving. Saves are unrationed at every
            tier; only the AI is capped, and a user who understands that will
            still want the link kept. Blocking here would turn a soft limit into
            a hard one and lose the save entirely. Silent on a failed usage
            fetch: a wrong scare beats nothing, so we show nothing. */}
        {aiExhausted && !loading && (
          <View style={styles.quotaBox}>
            <Icon name="time" size={15} color={colors.textSecondary} />
            <Body style={styles.quotaText}>
              Today's AI actions are used up. This link will still be saved with its
              title and thumbnail — the summary, recipe and workout tools come back
              at {resetsAtLabel(resetsAt) || 'the daily reset'}.
            </Body>
          </View>
        )}

        {/* Gone once there is a link: what is left to do then is to save it. */}
        {!loading && !url && <SaveTour />}
      </ScrollView>

      {/* ⚠️ PINNED, NOT AT THE END OF THE SCROLL.
          The primary action used to sit below eight paragraphs of notes, out of sight.
          What is above it scrolls on a small phone; the button does not move. */}
      <View style={[styles.footer, { paddingBottom: insets.bottom + spacing.md }]}>
        <SaveButton step={step} onPress={handleSave} />
      </View>
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  inner: { flexGrow: 1, paddingHorizontal: spacing.lg, paddingTop: spacing.lg, paddingBottom: spacing.lg },

  title: { marginTop: spacing.sm },
  hint: { marginTop: spacing.sm },

  field: { marginTop: spacing.xl },
  fieldOff: { opacity: 0.4 },
  input: {
    color: colors.textPrimary,
    fontFamily: typeface.body,
    fontSize: font.lg,
    paddingVertical: spacing.sm,
    minHeight: 56,
  },
  inputEmpty: { color: colors.textTertiary },
  fieldRule: { height: 1, backgroundColor: colors.ghostLine },
  fieldRuleOn: { backgroundColor: colors.textPrimary },

  paste: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    alignSelf: 'flex-start',
    paddingVertical: spacing.md,
  },

  errorBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    borderWidth: 1,
    borderColor: colors.textPrimary,
    padding: spacing.md,
    marginTop: spacing.md,
  },
  // Same shape as errorBox but a hairline, not a full-weight border: this is
  // information, not a failure, and it must not read louder than a real error.
  quotaBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    borderWidth: 1,
    borderColor: colors.ghostLine,
    padding: spacing.md,
    marginTop: spacing.md,
  },
  quotaText: { flex: 1 },
  errorText: { flex: 1, fontSize: font.sm, lineHeight: 20 },

  footer: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    backgroundColor: colors.background,
    borderTopWidth: 1,
    borderTopColor: colors.ghostLine,
  },
}));
