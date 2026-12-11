/**
 * As cores do site da Cosmmus (index.html da raiz): o tema claro "paper" dos
 * formulários para o conteúdo, e o escuro da marca para a barra lateral e o login.
 *
 * @type {import('tailwindcss').Config}
 */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          dark: '#03010a',
          navy: '#0a041f',
          surface: '#120b24',
          purple: '#8b00ff',
          pink: '#d900ff',
          cyan: '#00ffff',
        },
        paper: {
          bg: '#f4f1fa',
          card: '#ffffff',
          line: '#e3ddf1',
          ink: '#170c2e',
          soft: '#544c6b',
          muted: '#6b6483',
          accent: '#7a00e0',
          danger: '#c2007a',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
