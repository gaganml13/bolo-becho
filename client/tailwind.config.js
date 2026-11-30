/**
 * Design tokens lifted verbatim from the Google Stitch export (design/*\/code.html).
 * Note: the radius scale here is the one the exported HTML actually rendered with
 * (lg = 0.5rem, xl = 0.75rem), which differs from design/vernacular_voice/DESIGN.md.
 */
const noto = ['"Noto Sans"', '"Noto Sans Kannada"', 'system-ui', 'sans-serif'];

/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        'primary-container': '#f2994a',
        'inverse-surface': '#32302c',
        'on-primary': '#ffffff',
        'on-primary-container': '#663500',
        'on-secondary-fixed': '#000e5f',
        'surface-variant': '#e7e2db',
        'secondary-fixed': '#dfe0ff',
        'error-container': '#ffdad6',
        'on-tertiary-container': '#004c24',
        background: '#fef8f1',
        'on-tertiary-fixed-variant': '#005228',
        'surface-dim': '#dfd9d2',
        'surface-container-highest': '#e7e2db',
        'on-secondary': '#ffffff',
        secondary: '#4b57aa',
        'surface-container-lowest': '#ffffff',
        'on-background': '#1d1b17',
        'on-secondary-fixed-variant': '#323f91',
        'on-primary-fixed-variant': '#6e3900',
        'primary-fixed-dim': '#ffb77d',
        'surface-bright': '#fef8f1',
        'outline-variant': '#d9c2b3',
        'surface-tint': '#904d00',
        'on-tertiary-fixed': '#00210c',
        'tertiary-fixed-dim': '#61de8a',
        'tertiary-container': '#44c473',
        'on-surface': '#1d1b17',
        tertiary: '#006d37',
        'secondary-container': '#98a5fe',
        outline: '#76635a', // Stitch #867366 darkened for WCAG AA text contrast (5.1:1 on surface)
        'surface-container': '#f3ede6',
        error: '#ba1a1a',
        primary: '#904d00',
        'tertiary-fixed': '#7efba4',
        'inverse-on-surface': '#f6f0e9',
        'primary-fixed': '#ffdcc3',
        'on-error': '#ffffff',
        'secondary-fixed-dim': '#bbc3ff',
        surface: '#fef8f1',
        'on-secondary-container': '#2a3789',
        'on-primary-fixed': '#2f1500',
        'surface-container-low': '#f9f3ec',
        'on-tertiary': '#ffffff',
        'surface-container-high': '#ede7e0',
        'on-error-container': '#93000a',
        'on-surface-variant': '#544438',
        'inverse-primary': '#ffb77d',
        whatsapp: '#0F7B5F', // brand #25D366 fails contrast with white text (2:1); this is 5.2:1
      },
      borderRadius: {
        DEFAULT: '0.25rem',
        lg: '0.5rem',
        xl: '0.75rem',
        full: '9999px',
      },
      spacing: {
        margin: '1.25rem',
        'space-sm': '0.75rem',
        gutter: '1rem',
        'space-lg': '1.75rem',
        'space-xs': '0.375rem',
        'space-md': '1.25rem',
        'margin-tablet': '2rem',
        'space-xl': '2.5rem',
        'gutter-tablet': '1.5rem',
      },
      maxWidth: {
        app: '430px',
      },
      fontFamily: {
        'headline-sm': noto,
        'body-md': noto,
        'label-english-secondary': noto,
        'headline-md': noto,
        'body-lg': noto,
        'label-vernacular-primary': noto,
        'headline-lg': noto,
        'display-hero': noto,
        caption: noto,
      },
      fontSize: {
        'headline-sm': ['20px', { lineHeight: '28px', fontWeight: '600' }],
        'body-md': ['18px', { lineHeight: '28px', fontWeight: '400' }],
        'label-english-secondary': ['13px', { lineHeight: '18px', letterSpacing: '0.02em', fontWeight: '500' }],
        'headline-md': ['24px', { lineHeight: '34px', fontWeight: '700' }],
        'body-lg': ['19px', { lineHeight: '30px', fontWeight: '500' }],
        'label-vernacular-primary': ['20px', { lineHeight: '28px', fontWeight: '700' }],
        'headline-lg': ['30px', { lineHeight: '40px', fontWeight: '700' }],
        'display-hero': ['36px', { lineHeight: '48px', fontWeight: '700' }],
        caption: ['15px', { lineHeight: '22px', fontWeight: '500' }],
      },
      keyframes: {
        // From screens 6 & 7 (<style> block in the export)
        'pulse-ring': {
          '0%': { transform: 'scale(0.95)', boxShadow: '0 0 0 0 rgba(242,153,74,0.45)' },
          '70%': { transform: 'scale(1.04)', boxShadow: '0 0 0 16px rgba(242,153,74,0)' },
        },
      },
      animation: {
        'pulse-ring': 'pulse-ring 2.4s cubic-bezier(0.4, 0, 0.6, 1) infinite',
      },
    },
  },
  plugins: [],
};
