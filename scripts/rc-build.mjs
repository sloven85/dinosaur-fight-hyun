import {build} from 'vite';
import {cpSync} from 'node:fs';
process.env.VITE_DOT_PILOT='1';
await build({build:{copyPublicDir:false}});
await import('./copy-dot-art.mjs');
cpSync('public','dist',{recursive:true,filter:path=>
  !path.startsWith('public/assets/stages') && !path.startsWith('public/pilot') &&
  (!/^public\/assets\/characters\/[^/]+\//.test(path) || path.endsWith('/rig.json'))});
