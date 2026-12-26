import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
export default defineConfig({ base: '/smart/', plugins: [react()], publicDir: false })
