import {openDB, type DBSchema} from 'idb'
import type { Item,ItemKind } from './model'
interface Library extends DBSchema {
  items: {key: string; value: Item; indexes: {kind: Item['kind']}}
  private: {key:string;value:unknown}
}
let connection:ReturnType<typeof openDB<Library>>|undefined
const db = () => {
  if(!connection) connection=openDB<Library>('webfreedom-library',2,{
    upgrade(instance,version) {
      if(version<1)instance.createObjectStore('items',{keyPath:'id'}).createIndex('kind','kind')
      if(version<2)instance.createObjectStore('private')
    },
    blocking(){void connection?.then(database=>database.close());connection=undefined},
    terminated(){connection=undefined},
  }).catch(error=>{connection=undefined;throw error})
  return connection
}
export async function entries(includeDeleted = false) {
  return (await (await db()).getAll('items')).filter(x => includeDeleted || !x.deleted).sort((a,b) => b.created - a.created)
}
export async function save(record: Item, cap?: {kinds: Item['kind'][]; count: number}) {
  const tx=(await db()).transaction('items','readwrite')
  const current=await tx.store.get(record.id)
  if((!current||current.deleted)&&cap&&!record.deleted){
    const candidates=await Promise.all(cap.kinds.map(kind=>tx.store.index('kind').getAll(kind)))
    if(candidates.flat().filter(row=>!row.deleted).length>=cap.count) {
      await tx.done
      throw new Error('You’ve reached the free limit. Delete an entry or activate Pro.')
    }
  }
  await tx.store.put(record)
  await tx.done
}
export async function remove(record:Item) {
  await save({id:record.id,kind:record.kind,title:'',text:'',created:record.created,updated:Date.now(),deleted:true})
}
function fingerprint(row:Item) {return JSON.stringify([row.kind,row.title,row.text,row.url,row.answer,row.tags])}
export async function mergeBackup(remote:Item[]) {
  const tx=(await db()).transaction('items','readwrite')
  const rows=await tx.store.getAll()
  const byId=new Map(rows.map(row=>[row.id,row]))
  const fingerprints=new Set(rows.filter(row=>!row.deleted&&row.kind!=='focus').map(fingerprint))
  let added=0,duplicates=0
  for(const row of remote){
    const old=byId.get(row.id)
    const key=fingerprint(row)
    if((old&&old.updated>=row.updated)||(row.kind!=='focus'&&!old&&fingerprints.has(key))){duplicates++;continue}
    await tx.store.put(row)
    byId.set(row.id,row)
    if(row.kind!=='focus')fingerprints.add(key)
    added++
  }
  await tx.done
  return {added,duplicates}
}
export async function clearKinds(kinds:ItemKind[]) {
  const tx=(await db()).transaction('items','readwrite')
  for(const kind of kinds) for(const key of await tx.store.index('kind').getAllKeys(kind)) await tx.store.delete(key)
  await tx.done
}
export async function localGet<T>(key:string) {return (await (await db()).get('private',key)) as T|undefined}
export async function localSet(key:string,value:unknown){await (await db()).put('private',value,key)}
export async function localDelete(key:string){await (await db()).delete('private',key)}
export async function localUpdate<T>(key:string,update:(current:T|undefined)=>T) {
  const tx=(await db()).transaction('private','readwrite')
  const value=update(await tx.store.get(key) as T|undefined)
  await tx.store.put(value,key)
  await tx.done
  return value
}
export async function clearLibrary() {
  const tx=(await db()).transaction(['items','private'],'readwrite')
  await tx.objectStore('items').clear()
  await tx.objectStore('private').clear()
  await tx.done
}
