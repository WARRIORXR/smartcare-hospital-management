/**
 * tailwind.config.js
 * ------------------
 * Design tokens for SmartCare Hospital.
 * One neutral ramp, three text roles, one accent, and toned semantic colours.
 */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    // Type scale: 13px is the smallest text in the interface.
    fontSize: {
      xs: ['13px', { lineHeight: '18px', letterSpacing: '0em' }],
      sm: ['14px', { lineHeight: '20px', letterSpacing: '0em' }],
      base: ['16px', { lineHeight: '24px', letterSpacing: '0em' }],
      lg: ['18px', { lineHeight: '26px', letterSpacing: '-0.01em' }],
      xl: ['20px', { lineHeight: '28px', letterSpacing: '-0.01em' }],
      '2xl': ['24px', { lineHeight: '32px', letterSpacing: '-0.015em' }],
      '3xl': ['30px', { lineHeight: '36px', letterSpacing: '-0.02em' }],
      '4xl': ['36px', { lineHeight: '40px', letterSpacing: '-0.025em' }],
      '5xl': ['48px', { lineHeight: '1.1', letterSpacing: '-0.03em' }],
    },
    extend: {
      colors: {
        page: '#F4F5F7',
        canvas: '#FFFFFF',
        card: '#FFFFFF',
        surface: '#EEF0F3',
        raised: '#EEF0F3',
        hairline: '#E4E6EA',
        'hairline-strong': '#CBCFD6',
        ink: '#16191F',
        muted: '#4A5261',
        faint: '#646C7B',
        cobalt: {
          DEFAULT: '#1453D6',
          hover: '#0F44B5',
          tint: '#EDF2FD',
          line: '#C9D7F6',
        },
        success: {
          DEFAULT: '#0D7A5F',
          hover: '#0A634C',
          tint: '#E9F4EF',
          line: '#C9E4DA',
        },
        warning: {
          DEFAULT: '#B45309',
          hover: '#96430A',
          tint: '#FBF2E6',
          line: '#F0D9BB',
        },
        danger: {
          DEFAULT: '#C82333',
          hover: '#A81C2B',
          tint: '#FBECEC',
          line: '#F2CFCF',
        },
      },
      fontFamily: {
        // Noto Sans covers Latin and Devanagari; Noto Sans Gurmukhi fills the Punjabi script.
        sans: ['"Noto Sans"', '"Noto Sans Gurmukhi"', 'system-ui', 'sans-serif'],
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
