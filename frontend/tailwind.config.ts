import type { Config } from "tailwindcss";


export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  darkMode: "class",
  theme: {
    extend: {
      fontFamily: {
        cinzel: ["Cinzel", "serif"],
        lora: ["Lora", "Georgia", "serif"],
        sans: ["Lora", "Georgia", "serif"],
      },
      colors: {
        brand: {
          cream:       "#F8F4EC",
          burgundy:    "#6B1E2E",
          gold:        "#E8A820",
          brown:       "#2D1F17",
          taupe:       "#6B5E52",
          "light-cream": "#F3EDE1",
          tan:         "#D4C5B4",
          copper:      "#AA5E38",
        },
      },
    },
  },
  plugins: [],
} satisfies Config;
