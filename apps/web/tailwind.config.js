/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: '#173b38',
        cyan: '#0f9f8b',
        sky: '#54c7b1',
        panel: '#ffffff',
      },
      boxShadow: {
        panel: '0 0 0 1px rgba(13,148,136,0.16), 0 18px 44px rgba(15,118,110,0.08)',
        neon: '0 0 18px rgba(20,184,166,0.2)',
      },
      fontFamily: {
        display: [
          'Microsoft YaHei',
          'PingFang SC',
          'Noto Sans SC',
          'Source Han Sans SC',
          'sans-serif',
        ],
        sans: [
          'Microsoft YaHei',
          'PingFang SC',
          'Noto Sans SC',
          'Source Han Sans SC',
          'sans-serif',
        ],
      },
      keyframes: {
        float: {
          '0%, 100%': { transform: 'translateY(0px)' },
          '50%': { transform: 'translateY(-6px)' },
        },
        pulseGlow: {
          '0%, 100%': { opacity: '0.55', transform: 'scale(1)' },
          '50%': { opacity: '1', transform: 'scale(1.1)' },
        },
        fadeSlideIn: {
          '0%': { opacity: '0', transform: 'translateY(18px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
      },
      animation: {
        float: 'float 6s ease-in-out infinite',
        'pulse-glow': 'pulseGlow 1.8s ease-in-out infinite',
        'fade-slide-in': 'fadeSlideIn 0.8s ease forwards',
      },
    },
  },
  plugins: [],
}
