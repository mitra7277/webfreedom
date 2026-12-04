export function memoryFirestore(seed={}){
  const values=new Map(Object.entries(seed).map(([key,value])=>[key,structuredClone(value)]))
  const snapshot=(path)=>{
    const value=values.get(path)
    return {id:path.split('/').at(-1),exists:value!==undefined,data:()=>structuredClone(value)}
  }
  const ref=path=>({path,id:path.split('/').at(-1),get:async()=>snapshot(path),
    set:async(data,{merge=false}={})=>values.set(path,structuredClone(merge?{...values.get(path),...data}:data)),
    update:async data=>{if(!values.has(path))throw new Error('Missing document '+path);values.set(path,structuredClone({...values.get(path),...data}))},
    create:async data=>{if(values.has(path))throw new Error('Document exists '+path);values.set(path,structuredClone(data))},
    delete:async()=>values.delete(path)})
  let serial=Promise.resolve()
  const collection=path=>{
    function query(filters=[],sorting=null,count=Infinity){
      return {doc:id=>ref(path+'/'+id),
        add:async data=>{const doc=ref(path+'/'+crypto.randomUUID());await doc.create(data);return doc},
        where:(field,op,value)=>query([...filters,[field,op,value]],sorting,count),
        orderBy:(field,dir='asc')=>query(filters,[field,dir],count),limit:n=>query(filters,sorting,n),
        async get(){
          let docs=[...values.keys()].filter(key=>key.startsWith(path+'/')).map(snapshot).filter(doc=>filters.every(([field,op,value])=>{
            const other=doc.data()[field]
            return op==='=='?other===value:op==='>='?other>=value:op==='>'?other>value:false
          }))
          if(sorting){const [field,dir]=sorting;docs=docs.sort((a,b)=>(a.data()[field]>b.data()[field]?1:-1)*(dir==='asc'?1:-1))}
          docs=docs.slice(0,count)
          return {docs,size:docs.length}
        },
      }
    }
    return query()
  }
  function transaction(fn){
    const next=serial.then(async()=>{
      const callbacks=[]
      const tx={get:doc=>doc.get()}
      for(const name of ['create','update','set','delete'])tx[name]=(doc,...args)=>callbacks.push(()=>doc[name](...args))
      const result=await fn(tx)
      for(const callback of callbacks)await callback()
      return result
    })
    serial=next.catch(()=>{})
    return next
  }
  return {collection,runTransaction:transaction,values}
}
