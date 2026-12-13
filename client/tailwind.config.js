/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/App.jsx', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        /* Reference Minimalist Neutral Palette + Signal Coral Primary CTA */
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

        coral: {
          DEFAULT: 'var(--color-coral)',
          hover: 'var(--color-coral-hover)',
          active: 'var(--color-coral-active)',
          tint: 'var(--color-coral-tint)'
        },

        /* Preserved semantic aliases strictly bound to brand palette */
        primary: 'var(--color-coral)',
        navy: 'var(--color-black)',
        success: 'var(--color-black)',
        warning: 'var(--color-black)',
        danger: 'var(--color-danger)',

        /* Consistent neutral/coral bridge aliases */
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
