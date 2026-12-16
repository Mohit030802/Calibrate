/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ["var(--font-sans)", "system-ui", "-apple-system", "sans-serif"],
        mono: ["var(--font-mono)", "ui-monospace", "SFMono-Regular", "monospace"],
      },
      colors: {
        canvas: "#F4F2EE",
        ink: {
          DEFAULT: "#141413",
          muted: "#57534E",
          subtle: "#A8A29E",
        },
        signal: {
          DEFAULT: "#0F766E",
          soft: "#CCFBF1",
          dark: "#115E59",
        },
        flare: {
          DEFAULT: "#FF4D00",
          soft: "#FFF1EC",
          dark: "#DC3D00",
        },
        hairline: {
          DEFAULT: "#E2DED6",
          strong: "#C9C3B8",
        },
      },
      keyframes: {
        "fade-up": {
          "0%": { opacity: "0", transform: "translateY(8px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
        "signal-flow": {
          "0%": { strokeDashoffset: "28" },
          "100%": { strokeDashoffset: "0" },
        },
        "slide-up": {
          "0%": { opacity: "0", transform: "translateY(16px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
      },
      animation: {
        "fade-up": "fade-up 0.28s cubic-bezier(0.16, 1, 0.3, 1) both",
        "signal-flow": "signal-flow 1.2s linear infinite",
        "slide-up": "slide-up 0.24s cubic-bezier(0.16, 1, 0.3, 1) both",
      },
    },
  },
  plugins: [],
};
