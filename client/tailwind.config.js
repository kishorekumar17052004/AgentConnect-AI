/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/App.jsx', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        ivory: {
          DEFAULT: 'var(--color-ivory)',
          surface: 'var(--color-ivory-surface)',
          muted: 'var(--color-ivory-muted)',
          border: 'var(--color-ivory-border)'
        },
        forest: {
          DEFAULT: 'var(--color-forest)',
          elevated: 'var(--color-forest-elevated)',
          hover: 'var(--color-forest-hover)',
          muted: 'var(--color-forest-muted)'
        },
        coral: {
          DEFAULT: 'var(--color-coral)',
          tint: 'var(--color-coral-tint)'
        },
        /* Semantic aliases strictly anchored to Ivory (#E9E2D0), Forest Ink (#20251F), Signal Coral (#F06B45) */
        primary: 'var(--color-coral)',
        navy: 'var(--color-forest)',
        canvas: 'var(--color-ivory)',
        surface: 'var(--color-ivory-surface)',
        'surface-muted': 'var(--color-ivory-muted)',
        border: 'var(--color-ivory-border)',
        'border-strong': 'var(--color-forest)',
        success: 'var(--color-forest)',
        warning: 'var(--color-forest)',
        danger: 'var(--color-danger)'
      },
      fontFamily: {
        display: ['"Space Grotesk"', 'Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        sans: ['Inter', 'ui-sans-serif', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['"IBM Plex Mono"', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace']
      },
      borderRadius: {
        sm: '2px',
        md: '4px',
        lg: '6px'
      }
    }
  },
  plugins: []
};
