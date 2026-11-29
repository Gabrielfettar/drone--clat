import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: ["class"],
  content: [
    "./src/pages/**/*.{ts,tsx}",
    "./src/components/**/*.{ts,tsx}",
    "./src/app/**/*.{ts,tsx}",
    "./src/**/*.{ts,tsx}",
  ],
  theme: {
    container: {
      center: true,
      padding: "2rem",
      screens: { "2xl": "1400px" },
    },
    extend: {
      colors: {
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        primary: {
          DEFAULT: "hsl(var(--primary))",
          foreground: "hsl(var(--primary-foreground))",
        },
        secondary: {
          DEFAULT: "hsl(var(--secondary))",
          foreground: "hsl(var(--secondary-foreground))",
        },
        destructive: {
          DEFAULT: "hsl(var(--destructive))",
          foreground: "hsl(var(--destructive-foreground))",
        },
        muted: {
          DEFAULT: "hsl(var(--muted))",
          foreground: "hsl(var(--muted-foreground))",
        },
        accent: {
          DEFAULT: "hsl(var(--accent))",
          foreground: "hsl(var(--accent-foreground))",
        },
        popover: {
          DEFAULT: "hsl(var(--popover))",
          foreground: "hsl(var(--popover-foreground))",
        },
        card: {
          DEFAULT: "hsl(var(--card))",
          foreground: "hsl(var(--card-foreground))",
        },
        // Drone Éclat : marine #0A1F37 et bleu #0091EB (les noms « navy » / « gold » restent pour l'API des composants)
        navy: {
          50: "#F5F8FB",
          100: "#E8EEF5",
          200: "#D3DDE9",
          300: "#A9BACF",
          400: "#7189A6",
          500: "#4A6383",
          600: "#344B69",
          700: "#233952",
          800: "#162B44",
          900: "#0A1F37",
          950: "#061325",
        },
        gold: {
          50: "#EAF6FE",
          100: "#D0ECFD",
          200: "#A3D9FB",
          300: "#6CC2F7",
          400: "#33A9F2",
          500: "#0091EB",
          600: "#0075C2",
          700: "#005D9B",
          800: "#064C7D",
          900: "#0A3F66",
          950: "#0A1F37",
        },
        marine: "#0A1F37",
        eclat: "#0091EB",
        encre: "#0A1F37",
        craie: "#F7FAFC",
        // anciens noms de couleurs encore utilisés par les composants, remappés sur la charte
        ambre: "#33A9F2",
        orange: "#0091EB",
        braise: "#0075C2",
        rouge: "#D91C1C",
      },
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
      },
      fontFamily: {
        sans: ["var(--font-sans)", "system-ui", "sans-serif"],
        display: ["var(--font-display)", "var(--font-sans)", "sans-serif"],
      },
      backgroundImage: {
        "gold-gradient":
          "linear-gradient(135deg, #33A9F2 0%, #0091EB 50%, #0075C2 100%)",
        "navy-gradient":
          "linear-gradient(135deg, #233952 0%, #0A1F37 60%, #061325 100%)",
        "navy-radial":
          "radial-gradient(ellipse at top, rgba(0,145,235,0.14), transparent 50%), radial-gradient(ellipse at bottom, rgba(10,31,55,0.08), transparent 50%)",
        ember: "linear-gradient(135deg, #33A9F2 0%, #0091EB 50%, #0075C2 100%)",
        grid: "linear-gradient(rgba(253,251,248,0.035) 1px, transparent 1px), linear-gradient(90deg, rgba(253,251,248,0.035) 1px, transparent 1px)",
      },
      keyframes: {
        "accordion-down": {
          from: { height: "0" },
          to: { height: "var(--radix-accordion-content-height)" },
        },
        "accordion-up": {
          from: { height: "var(--radix-accordion-content-height)" },
          to: { height: "0" },
        },
        shimmer: {
          "100%": { transform: "translateX(100%)" },
        },
        glow: {
          "0%,100%": { opacity: "0.6" },
          "50%": { opacity: "1" },
        },
        float: {
          "0%,100%": { transform: "translateY(0px)" },
          "50%": { transform: "translateY(-6px)" },
        },
      },
      animation: {
        "accordion-down": "accordion-down 0.2s ease-out",
        "accordion-up": "accordion-up 0.2s ease-out",
        shimmer: "shimmer 2s linear infinite",
        glow: "glow 2.5s ease-in-out infinite",
        float: "float 4s ease-in-out infinite",
      },
      boxShadow: {
        gold: "0 0 0 1px rgba(0,145,235,0.35), 0 8px 30px -10px rgba(0,117,194,0.45)",
        elevated:
          "0 1px 0 0 rgba(253,251,248,0.05) inset, 0 12px 32px -14px rgba(23,17,15,0.72)",
        card: "0 1px 2px rgba(23,17,15,0.08), 0 12px 32px -12px rgba(23,17,15,0.3)",
        lift: "0 2px 4px rgba(23,17,15,0.08), 0 24px 48px -16px rgba(23,17,15,0.5)",
      },
    },
  },
  plugins: [require("tailwindcss-animate")],
};
export default config;
