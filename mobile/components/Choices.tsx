import { View, Text, StyleSheet } from 'react-native';
import { Pressable } from './Pressable';
import { colors, spacing, font, radius, typeface, themed } from '../constants/theme';

/** A row of choices, one of them picked. Shown only after its control is tapped, so the
 *  Slate's sheets open with nothing on them but the current answers. */
export function Choices<T extends string | number | null>({ options, value, onPick }: {
  options: readonly { value: T; label: string }[];
  value: T;
  onPick: (value: T) => void;
}) {
  return (
    <View style={styles.row}>
      {options.map(o => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.label}
            style={[styles.chip, on && styles.chipOn]}
            onPress={() => onPick(o.value)}
            scaleTo={0.95}
            hitSlop={4}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
          >
            <Text style={[styles.text, on && styles.textOn]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  chip: {
    minWidth: 44, minHeight: 36, alignItems: 'center', justifyContent: 'center',
    paddingHorizontal: 12, borderRadius: radius.full, backgroundColor: colors.card,
    borderWidth: 1, borderColor: 'transparent',
  },
  chipOn: { borderColor: colors.accent },
  text: { color: colors.textSecondary, fontFamily: typeface.body, fontSize: font.sm },
  textOn: { color: colors.textPrimary, fontFamily: typeface.bodyBold },
}));
