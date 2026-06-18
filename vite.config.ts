import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { resolve } from 'path'
import { copyFileSync, mkdirSync, existsSync, readFileSync, writeFileSync } from 'fs'

function stripDistPrefix(value: unknown): unknown {
  if (typeof value === 'string') return value.replace(/^dist\//, '')
  if (Array.isArray(value)) return value.map(stripDistPrefix)
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, entry]) => [key, stripDistPrefix(entry)])
    )
  }
  return value
}

function makeExtensionHtmlPortable(html: string): string {
  return html
    .replace(/\/src\/popup\/index\.tsx/g, 'popup/popup.js')
    .replace(/src="\.\/index\.tsx"/g, 'src="popup/popup.js"')
    .replace(/src="\/popup\/popup\.js"/g, 'src="popup/popup.js"')
    .replace(/src="\/sidepanel\/sidepanel\.js"/g, 'src="sidepanel/sidepanel.js"')
    .replace(/src="\/offscreen\/offscreen\.js"/g, 'src="offscreen/offscreen.js"')
    .replace(/href="\/chunks\//g, 'href="chunks/')
    .replace(/href="\/assets\//g, 'href="assets/')
    .replace(/src="\/chunks\//g, 'src="chunks/')
    .replace(/src="\/assets\//g, 'src="assets/')
}

export default defineConfig({
  plugins: [
    react(),
    {
      // Plugin to copy manifest and icons to dist
      name: 'copy-extension-files',
      async writeBundle() {
        // Copy manifest and normalize paths for loading the dist folder directly.
        const rootManifest = JSON.parse(
          readFileSync(resolve(__dirname, 'manifest.json'), 'utf-8')
        )
        writeFileSync(
          resolve(__dirname, 'dist/manifest.json'),
          JSON.stringify(stripDistPrefix(rootManifest), null, 2)
        )

        // Copy icons
        const iconsDir = resolve(__dirname, 'dist/icons')
        if (!existsSync(iconsDir)) mkdirSync(iconsDir, { recursive: true })

        ;['16', '32', '48', '128'].forEach((size) => {
          try {
            copyFileSync(
              resolve(__dirname, `public/icons/icon${size}.png`),
              resolve(__dirname, `dist/icons/icon${size}.png`)
            )
          } catch {}
        })

        // Move HTML files to root of dist
        try {
          const popupHtml = makeExtensionHtmlPortable(
            readFileSync(resolve(__dirname, 'dist/src/popup/index.html'), 'utf-8')
          )
          writeFileSync(resolve(__dirname, 'dist/popup.html'), popupHtml)

          const sidepanelHtml = makeExtensionHtmlPortable(
            readFileSync(resolve(__dirname, 'dist/src/sidepanel/index.html'), 'utf-8')
              .replace(/src="popup\/popup\.js"/, 'src="sidepanel/sidepanel.js"')
          )
          writeFileSync(resolve(__dirname, 'dist/sidepanel.html'), sidepanelHtml)

          const offscreenHtml = makeExtensionHtmlPortable(
            readFileSync(resolve(__dirname, 'dist/src/offscreen/index.html'), 'utf-8')
              .replace(/src="popup\/popup\.js"/, 'src="offscreen/offscreen.js"')
          )
          writeFileSync(resolve(__dirname, 'dist/offscreen.html'), offscreenHtml)
        } catch (e) {
          console.warn('Could not copy HTML files:', e)
        }

        console.log('Extension files copied to dist/')
      },
    },
  ],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    rollupOptions: {
      input: {
        background: resolve(__dirname, 'src/background/index.ts'),
        content: resolve(__dirname, 'src/content/index.ts'),
        popup: resolve(__dirname, 'src/popup/index.html'),
        sidepanel: resolve(__dirname, 'src/sidepanel/index.html'),
        offscreen: resolve(__dirname, 'src/offscreen/index.html'),
      },
      output: {
        entryFileNames: (chunkInfo) => {
          if (chunkInfo.name === 'background') return 'background.js'
          if (chunkInfo.name === 'content') return 'content.js'
          if (chunkInfo.name === 'popup') return 'popup/popup.js'
          if (chunkInfo.name === 'sidepanel') return 'sidepanel/sidepanel.js'
          if (chunkInfo.name === 'offscreen') return 'offscreen/offscreen.js'
          return '[name]/[name].js'
        },
        chunkFileNames: 'chunks/[name]-[hash].js',
        assetFileNames: (assetInfo) => {
          if (assetInfo.name === 'content.css') return 'content.css'
          if (assetInfo.name?.endsWith('.css')) return 'assets/[name]-[hash][extname]'
          return 'assets/[name]-[hash][extname]'
        },
      },
    },
    target: 'esnext',
    minify: false,
  },
  resolve: {
    alias: {
      '@': resolve(__dirname, 'src'),
    },
  },
  define: {
    'process.env.NODE_ENV': JSON.stringify(process.env.NODE_ENV || 'production'),
  },
})
