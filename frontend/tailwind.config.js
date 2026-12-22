/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        // Primary Brand Palette (Sage Green #9CAF88, Off-White #F7F5EF, Tomato Red #E8412C)
        sage: {
          50: '#F4F6F1',
          100: '#E8EDE2',
          200: '#D2DBC7',
          300: '#B8C6A7',
          400: '#9CAF88',
          500: '#82976D',
          600: '#677B55',
          700: '#4E5F40',
          800: '#39462F',
          900: '#252E1F',
        },
        cream: {
          50: '#FCFAF6',
          100: '#F7F5EF',
          200: '#EFEBE1',
          300: '#E4DED1',
          400: '#CFC6B4',
        },
        tomato: {
          50: '#FEF2F0',
          100: '#FDE2DE',
          200: '#FAC7C0',
          300: '#F59E92',
          400: '#EE6F5E',
          500: '#E8412C',
          600: '#C9321F',
          700: '#A52717',
          800: '#832014',
          900: '#631A11',
        },
        ink: {
          50: '#F5F6F4',
          100: '#E7E9E5',
          200: '#CFD3CC',
          400: '#8C9488',
          500: '#666E62',
          600: '#4D544A',
          700: '#363C34',
          800: '#252A23',
          900: '#1B1F1A',
        },
        // Harmonized aliases so all existing pages inherit the Sage / Off-White / Charcoal palette cleanly
        navy: {
          50: '#F4F6F1',
          100: '#E8EDE2',
          700: '#39462F',
          800: '#252E1F',
          900: '#1E241C',
          950: '#141812',
        },
        water: {
          50: '#F4F6F1',
          100: '#E8EDE2',
          200: '#D2DBC7',
          400: '#9CAF88',
          500: '#82976D',
          600: '#677B55',
          700: '#4E5F40',
        },
        tealx: {
          50: '#F4F6F1',
          100: '#E4EAE0',
          500: '#82976D',
          600: '#5C734B',
          700: '#465838',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'Roboto', 'sans-serif'],
      },
      boxShadow: {
        card: '0 1px 2px 0 rgba(27, 31, 26, 0.04), 0 4px 14px -4px rgba(27, 31, 26, 0.05)',
        elevated: '0 10px 28px -8px rgba(27, 31, 26, 0.10), 0 2px 6px -2px rgba(27, 31, 26, 0.05)',
      },
    },
  },
  plugins: [],
};
