import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// The ASP.NET server (API, SignalR hub, health, OpenAPI document).
// BF_API and BF_WEB_PORT let a second copy of the project run next to the main one.
const server = process.env.BF_API ?? 'http://localhost:5080'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { '@': path.resolve(import.meta.dirname, './src') },
  },
  server: {
    // IPv4 loopback, so the tunnel agent always finds the dev server.
    host: '127.0.0.1',
    port: Number(process.env.BF_WEB_PORT ?? 5173),
    strictPort: true,
    // The phone reaches the dev server through the public tunnel.
    allowedHosts: ['.ngrok-free.app', '.ngrok-free.dev', '.ngrok.app', '.ngrok.dev', '.trycloudflare.com'],
    hmr: { clientPort: 443 },
    proxy: {
      '/api': server,
      '/health': server,
      '/openapi': server,
      '/hubs': { target: server, ws: true },
    },
  },
  build: {
    // ASP.NET serves the built client from wwwroot (single origin in release).
    outDir: '../src/BeyondFest.Server/wwwroot',
    emptyOutDir: true,
  },
})
