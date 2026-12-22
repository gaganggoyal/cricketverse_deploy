// Local auditions stay in this browser. Never send a microphone take to the server.
const store='recordings'
export type Recording={id:string;audio:Blob}

// Keep the original twelve recording keys valid. New calls use the exact
// broadcast stem, including the variant, so two lines never share an override.
export const recordingId=(stem:string)=>stem.replace(/^show-(.+)-0$/,'$1')

function localAudio<T>(mode:IDBTransactionMode,request:(db:IDBObjectStore)=>IDBRequest<T>):Promise<T> {
  return new Promise((resolve,reject)=>{
    const connection=indexedDB.open('quickcric.commentary',1)
    connection.onupgradeneeded=()=>connection.result.createObjectStore(store,{keyPath:'id'})
    connection.onerror=()=>reject(connection.error)
    let blocked=false
    connection.onblocked=()=>{
      blocked=true
      reject(new Error('Audio storage unavailable'))
    }
    connection.onsuccess=()=>{
      const db=connection.result
      if(blocked){db.close();return}
      let tx:IDBTransaction|undefined
      try {
        tx=db.transaction(store,mode)
        const op=request(tx.objectStore(store))
        tx.oncomplete=()=>resolve(op.result)
        tx.onabort=()=>reject(tx?.error??new Error('Audio storage transaction aborted'))
      } catch(error) {
        // A failed write may have already aborted the transaction.
        try {tx?.abort()} catch { /* No active writes remain. */ }
        reject(error)
      } finally {
        // Existing transactions may complete after close().
        db.close()
      }
    }
  })
}

export async function recordingKeys(){
  const keys=await localAudio('readonly',db=>db.getAllKeys())
  return new Set(keys.map(String))
}
export async function readVoice(id:string):Promise<Blob|undefined> {
  const record:Recording|undefined=await localAudio('readonly',db=>db.get(id))
  return record?.audio
}

// Commit the accepted pack in one transaction. A quota error rolls it all back.
export function saveVoices(takes:Recording[]) {
  if(!takes.length)return Promise.reject(new Error('No takes selected'))
  return localAudio('readwrite',db=>{
    let last=db.put(takes[0])
    for(let i=1;i<takes.length;i++)last=db.put(takes[i])
    return last
  })
}
export const saveVoice=(id:string,audio:Blob)=>saveVoices([{id,audio}])
export const removeVoice=(id:string)=>localAudio('readwrite',db=>db.delete(id))
