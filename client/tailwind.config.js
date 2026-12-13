/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/App.jsx', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        ivory: {
          DEFAULT: '#E9E2D0',
          bright: '#F4EFE3',
          recessed: '#DDD4BE',
          hairline: '#C8BFA8'
        },
        ink: {
          DEFAULT: '#20251F',
          deep: '#151914',
          muted: '#485046',
          subtle: '#646C61'
        },
        coral: {
          DEFAULT: '#F06B45',
          ink: '#B33C1B',
          tint: '#F7DDD1'
        },
        /* Semantic tokens mapped strictly to tonal variations of Ivory, Forest Ink, and Signal Coral */
        primary: 'var(--color-primary)',
        navy: 'var(--color-navy)',
        canvas: 'var(--color-canvas)',
        surface: 'var(--color-surface)',
        'surface-muted': 'var(--color-surface-muted)',
        border: 'var(--color-border)',
        'border-strong': 'var(--color-border-strong)',
        success: 'var(--color-success)',
        warning: 'var(--color-warning)',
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
