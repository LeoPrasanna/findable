import { useEffect, useState } from 'react';
import { Image, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { Icon } from './Icon';
import { Pressable } from './Pressable';
import { thumbCandidates, type Reel } from '../services/api';
import { localThumb } from '../services/thumbStore';
import { pictureFor } from '../constants/phoneSize';
import { colors, font, onImage, platformMeta, spacing, themed, tracking, typeface } from '../constants/theme';

/** The two buttons: one thumb high. */
const BAR = 44;

/**
 * The picture at the top of a save, WHOLE, with its two buttons (owner, 2027-01-01).
 *
 * It used to be cut to one wide box, which threw away most of a tall reel. Now the picture
 * keeps its own shape, and a blurred copy of it fills the space beside it and under the
 * buttons, so they take the picture's colours and still cover none of it.
 */
export function SavePicture({ reel, copied, onOpen, onCopy }: {
  reel: Pick<Reel, 'id' | 'url' | 'platform' | 'thumbnail_url'>;
  copied: boolean; onOpen: () => void; onCopy: () => void;
}) {
  const platform = platformMeta[reel.platform as keyof typeof platformMeta] ?? platformMeta.unknown;
  const wide = reel.platform === 'linkedin' || (reel.platform === 'youtube' && !reel.url.includes('/shorts/'));
  const screen = useWindowDimensions();
  const [room, setRoom] = useState(0);
  const [failed, setFailed] = useState(0);
  // A guess until the file answers, so the page below does not jump for most saves.
  const [size, setSize] = useState(wide ? { w: 16, h: 9 } : { w: 9, h: 16 });
  const uri = [localThumb(reel.id), ...thumbCandidates(reel.thumbnail_url)].filter(Boolean)[failed];

  useEffect(() => {
    if (!uri) return;
    let live = true;
    Image.getSize(uri, (w, h) => { if (live && w && h) setSize({ w, h }); }, () => {});
    return () => { live = false; };
  }, [uri]);

  const box = pictureFor(uri ? size : { w: 16, h: 9 }, room || screen.width - 2 * spacing.md, screen.height, !!uri?.includes('ytimg.com'));
  // White on the blurred picture in both schemes: the photograph does not invert.
  const ink = uri ? onImage.primary : colors.textPrimary;

  return (
    <View style={styles.frame} onLayout={e => setRoom(e.nativeEvent.layout.width - 2)}>
      {uri ? (
        <>
          <Image source={{ uri }} style={styles.blur} resizeMode="cover" blurRadius={24} accessible={false} />
          <View style={styles.shade} />
        </>
      ) : null}
      <Pressable onPress={onOpen} style={styles.stage} accessibilityLabel="Open the original">
        {uri ? (
          <Image key={uri} source={{ uri }} style={box} resizeMode="cover" onError={() => setFailed(failed + 1)} />
        ) : (
          <View style={[styles.none, box]}><Icon name="play" size={44} color={colors.textTertiary} /></View>
        )}
      </Pressable>
      <View style={styles.bar}>
        {/* ⚠️ 0.46 behind the words is the floor: with the shade it keeps them readable on a white picture. */}
        {uri ? (
          <LinearGradient
            colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.46)', 'rgba(0,0,0,0.6)']} locations={[0, 0.34, 1]}
            style={StyleSheet.absoluteFill} pointerEvents="none"
          />
        ) : null}
        <Pressable style={[styles.button, styles.open]} onPress={onOpen} accessibilityRole="link">
          <Ionicons name={platform.icon as any} size={14} color={ink} />
          <Text style={[styles.words, { color: ink }]} numberOfLines={1}>
            {platform === platformMeta.unknown ? 'OPEN LINK' : `OPEN IN ${platform.label.toUpperCase()}`}
          </Text>
        </Pressable>
        <View style={[styles.seam, { backgroundColor: uri ? 'rgba(248,248,248,0.28)' : colors.ghostLine }]} />
        <Pressable style={[styles.button, styles.copy]} onPress={onCopy} accessibilityRole="button">
          <Icon name={copied ? 'checkmark' : 'copy'} size={13} color={ink} />
          <Text style={[styles.words, { color: ink }]} numberOfLines={1}>{copied ? 'COPIED' : 'COPY LINK'}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  frame: { overflow: 'hidden', borderWidth: 1, borderColor: colors.ghostLine, backgroundColor: colors.card },
  // A little larger than the frame, or the blur fades out along its own edges.
  blur: { position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', transform: [{ scale: 1.15 }] },
  shade: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.18)' },
  stage: { alignItems: 'center' },
  none: { alignItems: 'center', justifyContent: 'center' },
  bar: { height: BAR, flexDirection: 'row' },
  button: { height: '100%', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: spacing.sm },
  open: { flex: 1 },
  seam: { width: 1, marginVertical: 12 },
  // One width for both words, or the seam jumps when it says COPIED.
  copy: { minWidth: 122 },
  words: { fontFamily: typeface.label, fontSize: font.xs, letterSpacing: tracking.labelWide },
}));
