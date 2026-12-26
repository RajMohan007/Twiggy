/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: { extend: { keyframes: { steam: { "0%": { transform: "translateY(0) scale(.6)", opacity: ".7" }, "100%": { transform: "translateY(-22px) scale(1.4)", opacity: "0" } }, wiggle: { "0%,100%": { transform: "rotate(-8deg)" }, "50%": { transform: "rotate(8deg)" } }, drop: { "0%": { transform: "translateY(-26px) scale(.8)", opacity: "0" }, "60%": { opacity: "1" }, "100%": { transform: "translateY(4px) scale(1)", opacity: "1" } }, bob: { "0%,100%": { transform: "translateY(0)" }, "50%": { transform: "translateY(-3px)" } }, road: { "100%": { backgroundPositionX: "-24px" } }, slide: { "0%": { transform: "translateX(-100%)" }, "100%": { transform: "translateX(300%)" } } }, fontFamily: { sans: ["Poppins", "ui-sans-serif", "system-ui", "Segoe UI", "sans-serif"] }, colors: { brand: { DEFAULT: "#FC8019", dark: "#E56F0C", light: "#FFE8D1" } } } },
  plugins: [],
};
