// A time of day, to the minute, picked in place (PKL-098 round 3: Brian
// wants "granular time picking", not preset lengths). iOS: the native
// compact time picker (it opens its own popover, so it works inside a
// BottomSheet, where a second RN Modal can't open). Android: a 44 px button
// that opens the system time dialog. The web build has its own file
// (InlineTimeField.web.tsx: <input type="time">). It reports hours and
// minutes; the caller places them inside the part (lib/sessionParts
// placeClockTime), so times outside it are clamped there.
//
// Generic: hoist to expo-foundation (ui/) when the kit next releases.
import React, { useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import RNDateTimePicker, { type DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { textStyles } from '@just-messin-around/expo-foundation/typography';
import { useTheme } from '../../lib/ThemeContext';
import { clockFull } from '../../lib/sessionParts';

export type InlineTimeFieldProps = {
  value: Date;
  minimumDate?: Date;
  maximumDate?: Date;
  onChange: (hours: number, minutes: number) => void;
  accessibilityLabel: string;
};

export default function InlineTimeField({ value, minimumDate, maximumDate, onChange, accessibilityLabel }: InlineTimeFieldProps) {
  const { colors: c } = useTheme();
  const t = textStyles(c);
  const [open, setOpen] = useState(false);

  if (Platform.OS === 'ios') {
    return (
      <View style={S.iosWrap} accessibilityLabel={accessibilityLabel}>
        <RNDateTimePicker
          mode="time"
          display="compact"
          value={value}
          minimumDate={minimumDate}
          maximumDate={maximumDate}
          minuteInterval={1}
          onChange={(_e: DateTimePickerEvent, d?: Date) => {
            if (d) onChange(d.getHours(), d.getMinutes());
          }}
        />
      </View>
    );
  }

  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        style={({ pressed }) => [S.button, { borderColor: c.border, backgroundColor: c.surfaceAlt }, pressed && { opacity: 0.7 }]}
        accessibilityRole="button"
        accessibilityLabel={`${accessibilityLabel}, ${clockFull(value)}`}
      >
        <Text style={t.title}>{clockFull(value)}</Text>
      </Pressable>
      {open ? (
        <RNDateTimePicker
          mode="time"
          value={value}
          onChange={(e: DateTimePickerEvent, d?: Date) => {
            setOpen(false);
            if (e.type === 'set' && d) onChange(d.getHours(), d.getMinutes());
          }}
        />
      ) : null}
    </>
  );
}

const S = StyleSheet.create({
  iosWrap: { minHeight: 44, justifyContent: 'center', alignItems: 'flex-start' },
  button: { minHeight: 44, minWidth: 120, paddingHorizontal: 16, borderWidth: 1, borderRadius: 10, justifyContent: 'center', alignItems: 'center' },
});
