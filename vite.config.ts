import { defineConfig } from 'vite'

export default defineConfig({
  publicDir: false,
  build: {
    rollupOptions: {
      input: 'client/booking.ts',
      output: { entryFileNames: 'booking.js', assetFileNames: asset => asset.names.some(name => name.endsWith('.css')) ? 'site.css' : '[name][extname]' },
    },
  },
})
