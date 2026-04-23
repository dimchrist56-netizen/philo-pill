/** @type {import('tailwindcss').Config} */
export default {
  darkMode: "class",
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      // Responsive breakpoints for mobile-first design
      screens: {
        'xs': '375px',
        'sm': '640px',
        'md': '768px',
        'lg': '1024px',
        'xl': '1280px',
        '2xl': '1536px',
        // Touch device detection
        'touch': { 'raw': '(hover: none)' },
        'hover': { 'raw': '(hover: hover)' },
      },
      // Responsive spacing
      spacing: {
        '18': '4.5rem',
        '88': '22rem',
        '128': '32rem',
      },
      // Min widths for responsive containers
      minWidth: {
        '0': '0',
        'xs': '20rem',
        'sm': '24rem',
        'md': '28rem',
        'lg': '32rem',
        'xl': '36rem',
      },
      // Max widths for responsive containers
      maxWidth: {
        'xs': '20rem',
        'sm': '24rem',
        'md': '28rem',
        'lg': '32rem',
        'xl': '36rem',
        '2xl': '48rem',
        '3xl': '56rem',
        '4xl': '64rem',
        '5xl': '72rem',
        '6xl': '80rem',
        '7xl': '90rem',
      },
      // Responsive heights
      height: {
        'screen-sm': '100vw',
        'screen-md': '75vh',
        'screen-lg': '50vh',
      },
      minHeight: {
        'screen-sm': '100vw',
        'screen-md': '75vh',
        'screen-lg': '50vh',
      },
      colors: {
        technoBg: '#0a0a0f',
        technoSurface: 'rgba(255, 255, 255, 0.05)',
        technoText: '#e0e0e8',
        technoTextSoft: 'rgba(224, 224, 232, 0.7)',
        technoRed: '#FB7185',
        technoRedSolid: '#EF4444',
        // Tree glow colors
        treeGlowBlue: '#87CEEB',
        treeGlowPurple: '#E0B0FF',
        treeEnergyBlue: '#22D3EE',
        treeEnergyOrange: '#FB7185',
        // Keep capsule colors for backward compatibility
        capsule: {
          white: "rgba(255, 255, 255, 0.05)",
          whiteSoft: "rgba(255, 255, 255, 0.02)",
          whiteInset: "rgba(255, 255, 255, 0.08)",
          black: "#0a0a0f",
          blackSoft: "#1a1a24",
          line: "rgba(135, 206, 235, 0.25)",
          red: "#FB7185",
        },
      },
      borderRadius: {
        monolith: "1.4rem",
      },
      boxShadow: {
        capsule:
          "0 0 30px rgba(135, 206, 235, 0.2), 0 18px 45px rgba(0, 0, 0, 0.8)",
        techno: "0 10px 40px rgba(0, 0, 0, 0.5), 0 2px 8px rgba(0, 0, 0, 0.3)",
        glow: "0 0 40px rgba(135, 206, 235, 0.3), 0 0 80px rgba(224, 176, 255, 0.2)",
      },
      backgroundImage: {
        "capsule-plate":
          "linear-gradient(135deg, rgba(255,255,255,0.05), rgba(135,206,235,0.05))",
        "cosmic-glow":
          "radial-gradient(circle at 30% 30%, rgba(135, 206, 235, 0.05) 0%, transparent 50%), radial-gradient(circle at 70% 70%, rgba(224, 176, 255, 0.05) 0%, transparent 50%)",
      },
      fontFamily: {
        sans: ["Inter", "system-ui", "sans-serif"],
      },
      animation: {
        'glow-pulse': 'glow-pulse 3.5s ease-in-out infinite',
        'float': 'float 6s ease-in-out infinite',
        'drift': 'drift 8s ease-in-out infinite',
        'tap': 'tap 0.15s ease-out',
      },
      keyframes: {
        'glow-pulse': {
          '0%, 100%': { opacity: '0.3' },
          '50%': { opacity: '0.6' },
        },
        'float': {
          '0%, 100%': { transform: 'translateY(0px)' },
          '50%': { transform: 'translateY(-4px)' },
        },
        'drift': {
          '0%, 100%': { transform: 'translateX(0px)' },
          '50%': { transform: 'translateX(2px)' },
        },
        'tap': {
          '0%': { transform: 'scale(0.98)' },
          '50%': { transform: 'scale(0.96)' },
          '100%': { transform: 'scale(1)' },
        },
      },
    },
  },
  plugins: [],
};

