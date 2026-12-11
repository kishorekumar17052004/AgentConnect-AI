/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/App.jsx', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        primary: '#1D4ED8',
        navy: '#0F172A',
        canvas: '#F8FAFC',
        surface: '#FFFFFF',
        border: '#E2E8F0',
        success: '#15803D',
        warning: '#B45309',
        danger: '#B91C1C'
      },
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', '-apple-system', 'sans-serif']
      }
    }
  },
  plugins: []
};
