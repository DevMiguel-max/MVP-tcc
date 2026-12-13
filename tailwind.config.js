/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./src/**/*.{ts,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        navy: {
          DEFAULT: "#0b1117",
          50: "#e8f0fc",
          100: "#c5d9f5",
          200: "#8db3ea",
          300: "#558cd0",
          400: "#2d6ab5",
          500: "#164f8f",
          600: "#0f3d6f",
          700: "#111c25",
          800: "#0b1117",
          900: "#071428",
        },
        accent: {
          DEFAULT: "#4de0b0",
          dark: "#34c597",
          light: "#4ade80",
        },
      },
      fontFamily: {
        display: ['"Space Grotesk Variable"', "system-ui", "sans-serif"],
        body: ["Inter Variable", "system-ui", "sans-serif"],
      },
    },
  },
  plugins: [],
};
