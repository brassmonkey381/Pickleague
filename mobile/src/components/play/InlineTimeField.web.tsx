// The web build's InlineTimeField (see InlineTimeField.tsx): the browser's
// own time input, to the minute, 44 px tall. Phones show their native time
// wheel for it.
import React from 'react';
import { textStyles } from '@just-messin-around/expo-foundation/typography';
import { useTheme } from '../../lib/ThemeContext';
import type { InlineTimeFieldProps } from './InlineTimeField';

const pad = (n: number) => String(n).padStart(2, '0');

export default function InlineTimeField({ value, onChange, accessibilityLabel }: InlineTimeFieldProps) {
  const { colors: c } = useTheme();
  // The app's own type (the input's default is the browser's).
  const title = textStyles(c).title as { fontFamily?: string; fontWeight?: string | number };
  return React.createElement('input', {
    type: 'time',
    step: 60,
    value: `${pad(value.getHours())}:${pad(value.getMinutes())}`,
    'aria-label': accessibilityLabel,
    onChange: (e: { target: { value: string } }) => {
      const m = /^(\d{1,2}):(\d{2})/.exec(e.target.value);
      if (m) onChange(Number(m[1]), Number(m[2]));
    },
    style: {
      minHeight: 44,
      minWidth: 140,
      fontSize: 18,
      fontWeight: title.fontWeight ?? 600,
      fontFamily: title.fontFamily ?? 'system-ui, sans-serif',
      padding: '8px 12px',
      border: `1px solid ${c.border}`,
      borderRadius: 10,
      backgroundColor: c.surfaceAlt,
      color: c.text,
      boxSizing: 'border-box',
      cursor: 'pointer',
    },
  });
}
