import {build as vite} from 'vite'
import {build as esbuild} from 'esbuild'
import tailwind from '@tailwindcss/vite'
import {mkdir} from 'node:fs/promises'
import {resolve} from 'node:path'

const root = process.cwd()
await mkdir('dist',{recursive:true})
await Promise.all([
  vite({root:resolve('extension'),envDir:root,base:'./',plugins:[tailwind()],build:{target:'chrome120',outDir:resolve('dist/extension'),emptyOutDir:true,chunkSizeWarningLimit:550}}),
  vite({root:resolve('admin'),envDir:root,base:'/admin/',plugins:[tailwind()],build:{target:'es2022',outDir:resolve('dist/admin'),emptyOutDir:true}}),
])
await Promise.all(['content','background','regex.worker'].map(entry => esbuild({
  entryPoints:[`extension/src/${entry}.ts`], outfile:`dist/extension/${entry}.js`, bundle:true,
  minify:true, target:'chrome120', format:entry === 'content' ? 'iife' : 'esm', legalComments:'linked',
})))
const {copyFile}=await import('node:fs/promises')
await mkdir('dist/extension/ocr',{recursive:true})
const ocrAssets = {
  'worker.min.js':'tesseract.js/dist/worker.min.js',
  'worker.min.js.LICENSE.txt':'tesseract.js/dist/worker.min.js.LICENSE.txt',
  'tesseract-core-simd-lstm.wasm.js':'tesseract.js-core/tesseract-core-simd-lstm.wasm.js',
  'tesseract-core-simd-lstm.wasm':'tesseract.js-core/tesseract-core-simd-lstm.wasm',
  'LICENSE-tesseract-core':'tesseract.js-core/LICENSE',
  'eng.traineddata.gz':'@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz',
}
await Promise.all(Object.entries(ocrAssets).map(([file,source])=>copyFile('node_modules/'+source,'dist/extension/ocr/'+file)))

await mkdir('dist/extension/licenses',{recursive:true})
const notices = {
  'PDF.js.txt':'pdfjs-dist/LICENSE',
  'Inter.txt':'@fontsource/inter/LICENSE',
  'Plus-Jakarta-Sans.txt':'@fontsource/plus-jakarta-sans/LICENSE',
  'Tesseract.js.txt':'tesseract.js/LICENSE.md',
}
await Promise.all(Object.entries(notices).map(([file,source])=>copyFile('node_modules/'+source,'dist/extension/licenses/'+file)))
