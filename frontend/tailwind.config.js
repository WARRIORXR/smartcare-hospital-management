/**
 * tailwind.config.js
 * ------------------
 * Design tokens for SmartCare Hospital.
 * Warm limestone-paper ramp, three ink roles, cobalt accent, and toned semantics.
 */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    // Type scale: 12px is the smallest meta size; 13px (sub) and 14px (sm) carry UI copy.
    fontSize: {
      xs: ['12px', { lineHeight: '16px', letterSpacing: '0.01em' }],
      sub: ['13px', { lineHeight: '20px', letterSpacing: '0em' }],
      sm: ['14px', { lineHeight: '20px', letterSpacing: '0em' }],
      base: ['16px', { lineHeight: '24px', letterSpacing: '0em' }],
      lg: ['18px', { lineHeight: '28px', letterSpacing: '-0.01em' }],
      xl: ['20px', { lineHeight: '28px', letterSpacing: '-0.01em' }],
      '2xl': ['24px', { lineHeight: '32px', letterSpacing: '-0.015em' }],
      '3xl': ['28px', { lineHeight: '34px', letterSpacing: '-0.02em' }],
      '4xl': ['36px', { lineHeight: '42px', letterSpacing: '-0.02em' }],
      '5xl': ['48px', { lineHeight: '1.06', letterSpacing: '-0.025em' }],
      '6xl': ['56px', { lineHeight: '1.04', letterSpacing: '-0.03em' }],
    },
    extend: {
      colors: {
        page: '#F7F4EE',
        canvas: '#FDFBF7',
        card: '#FDFBF7',
        surface: '#EFEAE0',
        raised: '#EFEAE0',
        hairline: '#E5DFD3',
        'hairline-strong': '#CFC7B9',
        ink: '#1F1B16',
        muted: '#5A5147',
        faint: '#6E655A',
        cobalt: {
          DEFAULT: '#1453D6',
          hover: '#0F44B5',
          tint: '#ECF1FC',
          line: '#C5D5F7',
        },
        success: {
          DEFAULT: '#157A54',
          hover: '#106142',
          tint: '#E7F4ED',
          line: '#C1E0CE',
        },
        warning: {
          DEFAULT: '#B45309',
          hover: '#92400E',
          tint: '#FAF0E1',
          line: '#ECD3B0',
        },
        danger: {
          DEFAULT: '#C42430',
          hover: '#A11B25',
          tint: '#FBEBEB',
          line: '#EFC7CA',
        },
      },
      fontFamily: {
        // Instrument Sans leads UI text; Noto Sans faces keep Devanagari and Gurmukhi aligned.
        sans: [
          '"Instrument Sans"',
          '"Noto Sans"',
          '"Noto Sans Devanagari"',
          '"Noto Sans Gurmukhi"',
          'system-ui',
          'sans-serif',
        ],
        display: [
          '"Newsreader"',
          '"Instrument Sans"',
          '"Noto Sans"',
          '"Noto Sans Devanagari"',
          '"Noto Sans Gurmukhi"',
          'Georgia',
          'serif',
        ],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      transitionTimingFunction: {
        out: 'cubic-bezier(0.22, 1, 0.36, 1)',
      },
      transitionDuration: {
        fast: '140ms',
        DEFAULT: '160ms',
      },
    },
  },
  plugins: [],
};
