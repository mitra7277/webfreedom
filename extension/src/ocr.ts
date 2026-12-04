import {createWorker} from 'tesseract.js'
export async function ocrImage(input:File|string,onProgress:(value:number)=>void) {
  const base=chrome.runtime.getURL('ocr/')
  const worker=await createWorker('eng',1,{
    workerPath:base+'worker.min.js',corePath:base+'tesseract-core-simd-lstm.wasm.js',
    langPath:base,workerBlobURL:false,cacheMethod:'none',
    logger:event=>{if(event.status==='recognizing text') onProgress(event.progress)},
  })
  try {
    const result=await worker.recognize(input)
    return result.data.text.trim()
  } finally {await worker.terminate()}
}
