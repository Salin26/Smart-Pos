const LEGACY_DB_NAME = 'smart-baki-khata'
const LEGACY_STORE = 'kv'

export interface LegacySnapshot {
  exportedAt: string
  source: string
  data: Record<string, unknown>
}

export async function readLegacyIndexedDB(): Promise<Record<string, unknown> | null> {
  if (typeof indexedDB === 'undefined') return null

  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(LEGACY_DB_NAME)
      req.onerror = () => resolve(null)
      req.onupgradeneeded = () => {
        req.transaction?.abort()
        resolve(null)
      }
      req.onsuccess = () => {
        const db = req.result
        if (!db.objectStoreNames.contains(LEGACY_STORE)) {
          db.close()
          resolve(null)
          return
        }
        const tx = db.transaction(LEGACY_STORE, 'readonly')
        const store = tx.objectStore(LEGACY_STORE)
        const out: Record<string, unknown> = {}
        const cursorReq = store.openCursor()
        cursorReq.onsuccess = () => {
          const cur = cursorReq.result
          if (cur) {
            out[String(cur.key)] = cur.value
            cur.continue()
          } else {
            db.close()
            resolve(Object.keys(out).length > 0 ? out : null)
          }
        }
        cursorReq.onerror = () => {
          db.close()
          resolve(null)
        }
      }
    } catch {
      resolve(null)
    }
  })
}

export async function downloadLegacyBackupJSON(): Promise<boolean> {
  const data = await readLegacyIndexedDB()
  if (!data) return false

  const snapshot: LegacySnapshot = {
    exportedAt: new Date().toISOString(),
    source: 'indexeddb:legacy-import',
    data,
  }
  const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `smart-pos-legacy-export-${new Date().toISOString().slice(0, 10)}.json`
  a.click()
  URL.revokeObjectURL(url)
  return true
}
