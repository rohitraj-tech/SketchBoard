# Troubleshooting

## Offline app opened without its workspace

The cached Vite asset response varied on the Origin header, so a module request could miss the installed cache while offline. The service worker now matches the explicitly precached same-origin release assets with `ignoreVary`; the production offline-reload browser test exercises this path.

## PNG export failed to decode the starter map

The SVG representation included an unescaped ampersand from the starter map's label. Escaping all starter-map text produces valid XML. The offline export browser test checks that PNG and SVG downloads complete.

## Shared board connection rejected during local development

Some same-origin polling requests omitted the Origin header required by the socket handshake policy. Collaboration now uses WebSocket transport, where the browser sends the Origin header, and checks it against the configured frontend origin. The two-browser collaboration test exercises the Vite WebSocket proxy.
