import {build as vite} from 'vite'
import {build as esbuild} from 'esbuild'
import tailwind from '@tailwindcss/vite'
import {mkdir,readFile,writeFile} from 'node:fs/promises'
import {validPublicKey,planIds} from '../shared/license.mjs'
import {resolve} from 'node:path'

const root = process.cwd()
await mkdir('dist',{recursive:true})
await vite({root:resolve('extension'),envDir:root,base:'./',plugins:[tailwind()],build:{target:'chrome120',outDir:resolve('dist/extension'),emptyOutDir:true,chunkSizeWarningLimit:550}})
if(process.env.WF_PUBLISHER_CONFIG){
  const source=JSON.parse(await readFile(process.env.WF_PUBLISHER_CONFIG,'utf8'))
  if(!validPublicKey(source.publicKey))throw new Error('Publisher configuration requires a public P-256 JWK.')
  const {kty,crv,x,y}=source.publicKey
  const pricing={}
  for(const id of planIds){
    const row=source.pricing?.[id]
    if(!row)continue
    if(!Number.isSafeInteger(row.amount)||row.amount<0||row.amount>999_999_999)throw new Error('Invalid publisher price.')
    if(row.checkout){
      const url=new URL(row.checkout)
      if(url.protocol!=='https:'||url.username||url.password||url.href.length>500)throw new Error('Invalid checkout link.')
    }
    pricing[id]={amount:row.amount,...(row.checkout?{checkout:row.checkout}:{})}
  }
  await writeFile('dist/extension/publisher.json',JSON.stringify({publicKey:{kty,crv,x,y},pricing})+'\n')
}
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
