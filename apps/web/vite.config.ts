import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { createHash } from 'node:crypto';

export default defineConfig({
  server: {
    proxy: {
      '/api': 'http://127.0.0.1:3001',
      '/socket.io': { target: 'http://127.0.0.1:3001', ws: true },
    },
  },
  // The React plugin provides fast refresh during development and JSX transforms for production.
  plugins: [
    react(),
    tailwindcss(),
    {
      name: 'safecanvas-offline-shell',
      apply: 'build',
      enforce: 'post',
      generateBundle(_, bundle) {
        // Precache the complete release, including lazy workspace chunks. A failed install leaves
        // the previous worker active. Only this app's old caches are removed upon activation.
        const files = [
          './index.html',
          ...Object.keys(bundle)
            .filter((k) => k.startsWith('assets/'))
            .map((k) => './' + k),
        ];
        const cache =
          'sketchboard-shell-' +
          createHash('sha256').update(files.join('|')).digest('hex').slice(0, 12);
        this.emitFile({
          type: 'asset',
          fileName: 'sw.js',
          source: `
const cache=${JSON.stringify(cache)},files=${JSON.stringify(files)};
self.addEventListener('install',e=>e.waitUntil(caches.open(cache).then(c=>c.addAll(files))));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('sketchboard-shell-')&&k!==cache).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{
 const url=new URL(e.request.url);if(e.request.method!=='GET'||url.origin!==location.origin)return;
 const root=new URL('./',self.registration.scope);
 const nav=e.request.mode==='navigate'&&(url.pathname===root.pathname||url.pathname===root.pathname+'index.html');
 if(!nav&&!files.some(f=>new URL(f,root).href===url.href))return;
 // Module scripts can send an Origin header absent from precache requests. These exact
 // same-origin build artifacts have identical bytes for every request origin.
 e.respondWith(caches.open(cache).then(async c=>(await c.match(nav?new URL('index.html',root):e.request,{ignoreVary:true}))||fetch(e.request)));
});`,
        });
      },
    },
  ],
});
