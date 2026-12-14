import { build } from 'esbuild'
await build({
  entryPoints: ['src/app.js'],
  bundle: true,
  format: 'iife',
  target: 'safari15.4',
  minify: true,
  outfile: 'public/app.js',
  legalComments: 'eof',
})
