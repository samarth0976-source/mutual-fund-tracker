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
        text: themeColor('--text'),
        muted: themeColor('--muted'),
        border: themeColor('--border'),
        ink: themeColor('--ink'),
        'on-ink': themeColor('--on-ink'),
        primary: themeColor('--primary'),
        accent: themeColor('--accent'),
        success: themeColor('--success'),
        danger: themeColor('--danger'),
        warning: themeColor('--warning'),
        fill: 'var(--fill)', // Subtle background for hovered rows, badges and placeholders
      },
      boxShadow: { float: 'var(--shadow)' },
      fontFamily: {
        sans: ['Geist Variable', 'system-ui', 'sans-serif'],
        display: ['Bricolage Grotesque Variable', 'Geist Variable', 'system-ui', 'sans-serif'],
      },
    },
  },
  plugins: [],
}

