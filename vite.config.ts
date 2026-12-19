import { defineConfig } from 'vite'

export default defineConfig({
  // relative base + hash routes = works on GitHub Pages, Netlify or Vercel without rewrites
  base: './',
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 650,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'three', test: /node_modules[\\/]three[\\/]/ },
            { name: 'gsap', test: /node_modules[\\/](gsap|lenis)[\\/]/ },
          ],
        },
      },
    },
  },
})
