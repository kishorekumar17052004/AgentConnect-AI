/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/App.jsx', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        /* Chocolate Brown Primary Dark + Preserved Neutral Palette + Signal Coral CTA */
        chocolate: {
          DEFAULT: 'var(--color-chocolate)',
          elevated: '#5B3A2E',
          hover: '#664336',
          muted: 'var(--color-text-secondary)'
        },
        ink: 'var(--color-chocolate)',
        'soft-ivory': 'var(--color-ivory)',
        'light-grey': 'var(--color-light-grey)',
        surface: 'var(--color-white)',
        'surface-muted': 'var(--color-light-grey)',
        canvas: 'var(--color-white)',
        border: 'var(--color-border)',
        'border-strong': 'var(--color-chocolate)',
        'ink-secondary': 'var(--color-text-secondary)',
        'ink-muted': 'var(--color-text-muted)',

        coral: {
          DEFAULT: 'var(--color-coral)',
          hover: 'var(--color-coral-hover)',
          active: 'var(--color-coral-active)',
          tint: 'var(--color-coral-tint)'
        },

        /* Semantic aliases bound strictly to brand palette */
        primary: 'var(--color-coral)',
        navy: 'var(--color-chocolate)',
        success: 'var(--color-chocolate)',
        warning: 'var(--color-chocolate)',
        danger: 'var(--color-danger)',

        /* Consistent neutral/chocolate bridge aliases */
        ivory: {
          DEFAULT: 'var(--color-ivory)',
          surface: 'var(--color-white)',
          muted: 'var(--color-light-grey)',
          border: 'var(--color-border)'
        },
        forest: {
          DEFAULT: 'var(--color-chocolate)',
          elevated: '#5B3A2E',
          hover: '#664336',
          muted: 'var(--color-text-secondary)'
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
