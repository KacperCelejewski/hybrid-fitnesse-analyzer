import test from 'node:test'
import assert from 'node:assert/strict'
import { webcrypto } from 'node:crypto'
import { clearSnapshot, loadSnapshot, saveSnapshot } from './planSnapshot.js'

const consent = 'synthetic-consent'

function memoryStorage() {
  let record
  return {
    get: async () => record,
    put: async (value) => {
      record = value
      return true
    },
    clear: async () => { record = undefined },
  }
}

const plan = {
  id: 7,
  startDate: '2026-11-20',
  timeZone: 'Europe/Warsaw',
  generatedAt: '2026-11-19T10:00:00Z',
  updatedAt: '2026-11-19T10:00:00Z',
  notes: 'must not be stored',
  days: [
    { date: '2026-11-20', session: { type: 'RUN', title: 'Run', durationMin: 40, targetRpe: 5, secret: 'x' } },
    { date: '2026-11-21', session: null },
  ],
}

test('round trip keeps only whitelisted plan fields', async () => {
  const storage = memoryStorage()
  await saveSnapshot(storage, webcrypto, 1, consent, plan, new Date('2026-11-19T12:00:00Z'))
  const loaded = await loadSnapshot(storage, webcrypto, consent, 1)
  assert.equal(loaded.savedAt, '2026-11-19T12:00:00.000Z')
  assert.equal(loaded.plan.notes, undefined)
  assert.equal(loaded.plan.days[0].session.secret, undefined)
  assert.deepEqual(loaded.plan.days[1], { date: '2026-11-21', session: null })
  assert.equal(loaded.plan.days[0].session.targetRpe, 5)
})

test('stored record does not contain plaintext and the key is not extractable', async () => {
  const storage = memoryStorage()
  await saveSnapshot(storage, webcrypto, 1, consent, plan)
  const record = await storage.get()
  assert.equal(record.key.extractable, false)
  assert.ok(!String.fromCharCode(...new Uint8Array(record.data)).includes('Europe/Warsaw'))
})

test('another user cannot read the copy', async () => {
  const storage = memoryStorage()
  await saveSnapshot(storage, webcrypto, 1, consent, plan)
  assert.equal(await loadSnapshot(storage, webcrypto, consent, 2), null)
})

test('tampered owner, consent or ciphertext fails authentication', async () => {
  const storage = memoryStorage()
  await saveSnapshot(storage, webcrypto, 1, consent, plan)
  const record = await storage.get()
  await storage.put({ ...record, userId: '2' })
  assert.equal(await loadSnapshot(storage, webcrypto, consent, 2), null)
  await storage.put({ ...record, consentId: 'different-consent' })
  assert.equal(await loadSnapshot(storage, webcrypto, 'different-consent'), null)
  const bytes = new Uint8Array(record.data)
  bytes[0] ^= 1
  await storage.put({ ...record, data: bytes.buffer })
  assert.equal(await loadSnapshot(storage, webcrypto, consent, 1), null)
})

test('clear removes the copy', async () => {
  const storage = memoryStorage()
  await saveSnapshot(storage, webcrypto, 1, consent, plan)
  assert.ok(await loadSnapshot(storage, webcrypto, consent))
  await clearSnapshot(storage)
  assert.equal(await loadSnapshot(storage, webcrypto, consent), null)
})

test('offline read requires matching consent even without a confirmed user id', async () => {
  const storage = memoryStorage()
  await saveSnapshot(storage, webcrypto, 1, consent, plan)
  assert.ok(await loadSnapshot(storage, webcrypto, consent))
  assert.equal(await loadSnapshot(storage, webcrypto, 'different-consent'), null)
  assert.equal(await loadSnapshot(storage, webcrypto, null), null)
  const record = await storage.get()
  delete record.consentId
  assert.equal(await loadSnapshot(storage, webcrypto, consent), null)
})

test('a save in flight during clear is discarded', async () => {
  const storage = memoryStorage()
  const pending = saveSnapshot(storage, webcrypto, 1, consent, plan)
  await clearSnapshot(storage)
  assert.equal(await pending, false)
  assert.equal(await storage.get(), undefined)
})
