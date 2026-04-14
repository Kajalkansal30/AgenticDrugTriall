import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
    plugins: [react({ include: '**/*.{jsx,js}' })],
    base: '/agentictrial/',
    server: {
        port: 3000,
        proxy: {
            '/api': {
                target: 'http://localhost:4500',
                changeOrigin: true,
                ws: true,
            }
        }
    },
    build: { outDir: 'build', sourcemap: true },
    esbuild: { loader: 'jsx', include: /src\/.*\.js$/, exclude: [] },
    optimizeDeps: { esbuildOptions: { loader: { '.js': 'jsx' } } },
})
