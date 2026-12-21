/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        navy: {
          50: '#eef4fb',
          100: '#d6e4f5',
          700: '#16355c',
          800: '#0f2847',
          900: '#0a1c34',
          950: '#061224',
        },
        water: {
          50: '#eff9ff',
          100: '#dff1ff',
          200: '#b8e3ff',
          400: '#38bdf8',
          500: '#0ea5e9',
          600: '#0284c7',
          700: '#0369a1',
        },
        tealx: {
          50: '#f0fdfa',
          100: '#ccfbf1',
          500: '#14b8a6',
          600: '#0d9488',
          700: '#0f766e',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'Roboto', 'sans-serif'],
      },
      boxShadow: {
        card: '0 1px 3px 0 rgba(10, 28, 52, 0.06), 0 1px 2px -1px rgba(10, 28, 52, 0.04)',
        elevated: '0 10px 25px -5px rgba(10, 28, 52, 0.08), 0 8px 10px -6px rgba(10, 28, 52, 0.04)',
      },
    },
  },
  plugins: [],
};
