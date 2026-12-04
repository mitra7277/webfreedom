import {getDocument,GlobalWorkerOptions} from 'pdfjs-dist/legacy/build/pdf.mjs'
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'
GlobalWorkerOptions.workerSrc=workerUrl
export async function readPdf(file:File) {
  if (file.size>16_000_000) throw new Error('Choose a PDF smaller than 16 MB.')
  const task=getDocument({data:await file.arrayBuffer(),useWasm:false,useSystemFonts:true})
  try {
    const doc=await task.promise
    const lines:string[]=[]
    let size=0
    for (let page=1;page<=Math.min(50,doc.numPages)&&size<50000;page++) {
      const body=await (await doc.getPage(page)).getTextContent()
      const text=body.items.flatMap(entry=>'str' in entry?[entry.str+(entry.hasEOL?'\n':' ')]:[]).join('')
      lines.push(text);size+=text.length
    }
    const output=lines.join('\n\n').trim().slice(0,50000)
    if(!output) throw new Error('This PDF has no text layer. Render a page as an image and use OCR.')
    return output
  } finally {await task.destroy()}
}
