// Single-record IndexedDB store; key and ciphertext are written in one transaction.
const DB_NAME = 'loadpace-offline'
const STORE = 'snapshot'
const RECORD_KEY = 'plan'

function openDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1)
    request.onupgradeneeded = () => request.result.createObjectStore(STORE)
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

async function run(mode, action) {
  const db = await openDb()
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, mode)
      const request = action(tx.objectStore(STORE))
      tx.oncomplete = () => resolve(request.result)
      tx.onerror = () => reject(tx.error)
      tx.onabort = () => reject(tx.error)
    })
  } finally {
    db.close()
  }
}

export const idbStorage = {
  get: () => run('readonly', (store) => store.get(RECORD_KEY)),
  async put(record, allowed) {
    const result = await run('readwrite', (store) => (
      allowed() ? store.put(record, RECORD_KEY) : store.get(RECORD_KEY)
    ))
    return result === RECORD_KEY
  },
  clear: (keep) => run('readwrite', (store) => {
    const request = store.get(RECORD_KEY)
    request.onsuccess = () => {
      if (request.result && !keep(request.result)) store.delete(RECORD_KEY)
    }
    return request
  }),
}
