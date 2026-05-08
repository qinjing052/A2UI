/** @type {import('tailwindcss').Config} */
export default {
  // 文件作用：
  // 让 Tailwind 扫描前端源码 + A2UI SDK 包内 class，生成标准组件所需样式。
  content: [
    "./index.html",
    "./src/**/*.{js,jsx,ts,tsx}",
    "./node_modules/@a2ui-sdk/react/dist/**/*.{js,mjs}",
  ],
  theme: {
    // 语义化 token：与 SDK 标准组件使用的类名（bg-card/text-muted-foreground 等）对齐。
    extend: {
      colors: {
        border: "hsl(var(--sdk-border) / <alpha-value>)",
        input: "hsl(var(--sdk-input) / <alpha-value>)",
        ring: "hsl(var(--sdk-ring) / <alpha-value>)",
        background: "hsl(var(--sdk-background) / <alpha-value>)",
        foreground: "hsl(var(--sdk-foreground) / <alpha-value>)",
        primary: {
          DEFAULT: "hsl(var(--sdk-primary) / <alpha-value>)",
          foreground: "hsl(var(--sdk-primary-foreground) / <alpha-value>)",
        },
        secondary: {
          DEFAULT: "hsl(var(--sdk-secondary) / <alpha-value>)",
          foreground: "hsl(var(--sdk-secondary-foreground) / <alpha-value>)",
        },
        destructive: {
          DEFAULT: "hsl(var(--sdk-destructive) / <alpha-value>)",
          foreground: "hsl(var(--sdk-destructive-foreground) / <alpha-value>)",
        },
        muted: {
          DEFAULT: "hsl(var(--sdk-muted) / <alpha-value>)",
          foreground: "hsl(var(--sdk-muted-foreground) / <alpha-value>)",
        },
        accent: {
          DEFAULT: "hsl(var(--sdk-accent) / <alpha-value>)",
          foreground: "hsl(var(--sdk-accent-foreground) / <alpha-value>)",
        },
        popover: {
          DEFAULT: "hsl(var(--sdk-popover) / <alpha-value>)",
          foreground: "hsl(var(--sdk-popover-foreground) / <alpha-value>)",
        },
        card: {
          DEFAULT: "hsl(var(--sdk-card) / <alpha-value>)",
          foreground: "hsl(var(--sdk-card-foreground) / <alpha-value>)",
        },
      },
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
      },
      boxShadow: {
        xs: "0 1px 2px rgba(0, 0, 0, 0.08)",
      },
    },
  },
  plugins: [],
};
