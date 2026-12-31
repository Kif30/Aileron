import type { Config } from 'tailwindcss';

const config: Config = {
  content: [
    './app/**/*.{ts,tsx}',
    './components/**/*.{ts,tsx}',
    './features/**/*.{ts,tsx}',
    './lib/**/*.{ts,tsx}',
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ['var(--font-sans)', 'Inter', 'system-ui', 'sans-serif'],
        display: ['var(--font-display)', 'var(--font-sans)', 'system-ui', 'sans-serif'],
        num: ['var(--font-sans)', 'Inter', 'system-ui', 'sans-serif'],
        mono: ['var(--font-mono)', 'ui-monospace', 'monospace'],
      },
      colors: {
        obsidian: '#111112',
        graphite: '#19191B',
        surface: '#252426',
        'surface-hi': '#302D30',
        'deep-red': '#9E262D',
        racing: '#E44747',
        'racing-soft': '#F06B68',
        ivory: '#F4F1ED',
        secondary: '#B9B2AF',
        muted: '#858083',
        border: '#393539',
      },
      boxShadow: {
        card: '0 16px 40px -22px rgba(0, 0, 0, 0.78)',
        racing: '0 12px 28px -12px rgba(228, 71, 71, 0.45)',
      },
    },
  },
  plugins: [],
};

export default config;
