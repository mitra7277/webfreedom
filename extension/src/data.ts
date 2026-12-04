import {openDB, type DBSchema} from 'idb'
import type { Item } from './model'
interface Library extends DBSchema { items: {key: string; value: Item; indexes: {kind: Item['kind']}} }
const db = () => openDB<Library>('webfreedom-library', 1, {
  upgrade(instance) { instance.createObjectStore('items', {keyPath:'id'}).createIndex('kind','kind') },
})
export async function entries(includeDeleted = false) {
  return (await (await db()).getAll('items')).filter(x => includeDeleted || !x.deleted).sort((a,b) => b.created - a.created)
}
export async function save(record: Item, cap?: {kinds: Item['kind'][]; count: number}) {
  const tx = (await db()).transaction('items','readwrite')
  const current = await tx.store.get(record.id)
  if (!current && cap) {
    const rows = await tx.store.getAll()
    if (rows.filter(row => !row.deleted && cap.kinds.includes(row.kind)).length >= cap.count) {
      throw new Error('You’ve reached the free limit. Delete an entry or upgrade to Pro.')
    }
  }
  await tx.store.put(record)
  await tx.done
}
export async function remove(record: Item) {
  await save({id:record.id, kind:record.kind, title:'', text:'', created:record.created, updated:Date.now(), deleted:true})
}
export async function merge(remote: Item[]) {
  const tx = (await db()).transaction('items','readwrite')
  for (const row of remote) {
    const current = await tx.store.get(row.id)
    if (!current || row.updated > current.updated || (row.updated === current.updated && row.deleted)) await tx.store.put(row)
  }
  await tx.done
}
export async function clearLibrary() { await (await db()).clear('items') }
