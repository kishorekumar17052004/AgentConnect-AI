/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/App.jsx', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        /* Reference Minimalist Neutral Palette */
        ink: 'var(--color-black)',
        'soft-ivory': 'var(--color-ivory)',
        'light-grey': 'var(--color-light-grey)',
        surface: 'var(--color-white)',
        'surface-muted': 'var(--color-light-grey)',
        canvas: 'var(--color-white)',
        border: 'var(--color-border)',
        'border-strong': 'var(--color-black)',
        'ink-secondary': 'var(--color-text-secondary)',
        'ink-muted': 'var(--color-text-muted)',

        /* Preserved semantic aliases strictly bound to the neutral palette */
        primary: 'var(--color-black)',
        navy: 'var(--color-black)',
        success: 'var(--color-black)',
        warning: 'var(--color-black)',
        danger: 'var(--color-danger)',

        /* Temporary Phase-2 bridge aliases for pages awaiting Phases 3–9 */
        ivory: {
          DEFAULT: 'var(--color-ivory)',
          surface: 'var(--color-white)',
          muted: 'var(--color-light-grey)',
          border: 'var(--color-border)'
        },
        forest: {
          DEFAULT: 'var(--color-black)',
          elevated: '#2A2A2A',
          hover: '#303030',
          muted: 'var(--color-text-secondary)'
        },
        coral: {
          DEFAULT: 'var(--color-light-grey)',
          tint: 'var(--color-ivory)'
        }
      },
      fontFamily: {
        sans: ['"General Sans"', '-apple-system', 'BlinkMacSystemFont', '"Segoe UI"', 'sans-serif'],
        display: ['"General Sans"', '-apple-system', 'BlinkMacSystemFont', '"Segoe UI"', 'sans-serif'],
        mono: ['ui-monospace', 'SFMono-Regular', 'Menlo', 'Monaco', 'monospace']
      }
    }
  },
  plugins: []
};
