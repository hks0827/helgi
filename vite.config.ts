import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// GitHub Pages 등 하위 경로 배포 시 BASE_PATH=/helgi/ 로 빌드한다.
const base = process.env.BASE_PATH ?? '/'

export default defineConfig({
  base,
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg'],
      manifest: {
        name: '헬기 - 헬스 기록',
        short_name: '헬기',
        description: '개인 운동 기록 앱',
        lang: 'ko',
        display: 'standalone',
        start_url: base,
        scope: base,
        background_color: '#0b0f14',
        theme_color: '#0b0f14',
        icons: [{ src: 'favicon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }],
      },
      workbox: { globPatterns: ['**/*.{js,css,html,svg,png,ico,webmanifest}'] },
    }),
  ],
})
