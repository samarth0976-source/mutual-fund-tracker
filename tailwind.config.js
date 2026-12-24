// Lets classes such as bg-primary/10 work with CSS variables
const themeColor = (name) => `color-mix(in srgb, var(${name}) calc(<alpha-value> * 100%), transparent)`;

/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        background: themeColor('--background'),
        surface: themeColor('--surface'),
        'card-bg': themeColor('--card-bg'),
        primary: themeColor('--primary'),
        'primary-light': themeColor('--primary-light'),
        'primary-dark': themeColor('--primary-dark'),
        secondary: themeColor('--secondary'),
        accent: themeColor('--accent'),
        success: themeColor('--success'),
        danger: themeColor('--danger'),
        warning: themeColor('--warning'),
        text: themeColor('--text'),
        muted: themeColor('--muted'),
        border: themeColor('--border'),
        fill: 'var(--fill)', // Subtle background for hovered rows, badges and placeholders
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
      },
    },
  },
  plugins: [],
}

