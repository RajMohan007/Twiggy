/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: { extend: { colors: { brand: { DEFAULT: "#FC8019", dark: "#E56F0C", light: "#FFE8D1" } } } },
  plugins: [],
};
