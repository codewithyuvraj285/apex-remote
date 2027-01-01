#!/bin/sh
# Rebuild js/legacy/*.js (for old TV browsers). Run after changing any file in js/, then commit.
set -e
cd "$(dirname "$0")"
tmp=$(mktemp -d)
npm install --prefix "$tmp" --no-save --silent esbuild@0.24.0 three@0.160.0 peerjs@1.5.4
cat > "$tmp/build.cjs" <<'JS'
const esbuild = require('esbuild'), path = require('path');
const three = path.join(__dirname, 'node_modules/three');
const cdn = 'https://cdn.jsdelivr.net/npm/three@0.160.0/';
esbuild.build({
  entryPoints: ['js/game.js', 'js/versus.js'], outdir: 'js/legacy', bundle: true, format: 'iife',
  target: 'chrome61', minify: true, logLevel: 'warning',
  plugins: [{ name: 'three', setup(b) {
    b.onResolve({ filter: /^(three$|https:\/\/cdn\.jsdelivr\.net\/npm\/three@)/ }, a => ({
      path: a.path === 'three' ? path.join(three, 'build/three.module.js') : path.join(three, a.path.slice(cdn.length))
    }));
  } }]
}).catch(() => process.exit(1));
JS
node "$tmp/build.cjs"
# PeerJS ships modern syntax that old TV browsers cannot parse, so build our own copy.
echo "import {Peer} from 'peerjs'; window.Peer = Peer;" > "$tmp/peer.js"
"$tmp/node_modules/.bin/esbuild" "$tmp/peer.js" --bundle --format=iife --target=chrome61 --minify --log-level=warning --outfile=js/vendor/peerjs.min.js
rm -rf "$tmp"
