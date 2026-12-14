import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  // The React plugin provides fast refresh during development and JSX transforms for production.
  plugins: [react(), tailwindcss()],
});
