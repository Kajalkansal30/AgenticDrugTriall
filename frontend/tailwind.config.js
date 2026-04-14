/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  important: '#root',
  corePlugins: { preflight: false },
  theme: {
    extend: {
      colors: {
        clinical: {
          navy: '#0F2B46',
          navyLight: '#1A3D5C',
          teal: '#0D9488',
          tealLight: '#14B8A6',
          slate: '#64748B',
          bg: '#F8FAFC',
        },
      },
    },
  },
  plugins: [],
}
