import type { Config } from "tailwindcss";
export default {
  content: ["./src/**/*.{ts,tsx}"],
  theme: { extend: { colors: { bg: "var(--bg)", surf: "var(--surf)", line: "var(--line)", ink: "var(--text)", muted: "var(--muted)", blue: "var(--blue)", cyan: "var(--cyan)" } } },
  plugins: []
} satisfies Config;
