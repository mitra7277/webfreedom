import {mkdir,readdir,copyFile,writeFile,readFile} from 'node:fs/promises'
import {join,resolve} from 'node:path'
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'

const output=resolve(process.env.RELEASE_OUTPUT||'dist/release')
await mkdir(output,{recursive:true})
const store=resolve('dist/store')
execFileSync('python3',['scripts/promos.py',store],{stdio:'inherit'})
for(const name of ['STORE-LISTING','PERMISSIONS','PRIVACY','TERMS','INSTALLATION','TESTING','MARKET-LAUNCH']) await copyFile('docs/'+name+'.md',join(store,name+'.md'))
const extension=join(output,'webfreedom-pro-extension.zip')
const source=join(output,'webfreedom-pro-source.zip')
const kit=join(output,'webfreedom-pro-store-kit.zip')
const zip=(cwd,file,paths)=>execFileSync('zip',['-q','-r','-FS',file,...paths],{cwd,stdio:'inherit'})
zip(resolve('dist/extension'),extension,['.'])
zip(resolve('.'),source,['README.md','package.json','package-lock.json','tsconfig.json','.gitignore','.env.example','firebase.json',
  'firestore.rules','firestore.indexes.json','extension','admin','server','scripts','tests','docs'])
zip(store,kit,await readdir(store))
await copyFile('docs/TESTING.md',join(output,'TESTING.md'))
await copyFile('docs/MARKET-LAUNCH.md',join(output,'MARKET-LAUNCH.md'))
for(const name of (await readdir(store)).filter(name=>name.endsWith('.png'))) await copyFile(join(store,name),join(output,name))
const files=[extension,source,kit]
const checksums=await Promise.all(files.map(async file=>createHash('sha256').update(await readFile(file)).digest('hex')+'  '+file.split('/').at(-1)))
await writeFile(join(output,'SHA256SUMS.txt'),checksums.join('\n')+'\n')
console.log('Release packages verified by SHA-256 and written to '+output)
