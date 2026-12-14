/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        valorant: {
          // Accent ("flair") and best-stat colors are user settings: the
          // channels live in CSS variables set by settingsStore.
          red: 'rgb(var(--flair) / <alpha-value>)',
          onflair: 'rgb(var(--flair-fg) / <alpha-value>)',
          best: 'rgb(var(--best) / <alpha-value>)',
          // Heatmap kill/death: green/red, or blue/orange (colorblind).
          kill: 'rgb(var(--kill) / <alpha-value>)',
          death: 'rgb(var(--death) / <alpha-value>)',
          dark: '#0F1923',
          panel: '#1A2632',
          panel2: '#22313F',
          accent: '#ECE8E1',
          muted: '#768079',
        },
        cls: {
          controller: '#9b8fff',
          duelist: '#ff6b6b',
          initiator: '#7ad6c0',
          sentinel: '#ffd166',
        },
      },
    },
  },
  plugins: [],
};
