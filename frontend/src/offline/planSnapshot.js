const ALGORITHM = 'AES-GCM'

const encoder = new TextEncoder()
const decoder = new TextDecoder()

// Clearing invalidates in-flight writes.
let epoch = 0

// Persist only the fields needed to render the plan.
export function pickPlanFields(plan) {
  return {
    id: plan.id,
    startDate: plan.startDate,
    timeZone: plan.timeZone,
    generatedAt: plan.generatedAt,
    updatedAt: plan.updatedAt,
    days: plan.days.map((day) => ({
      date: day.date,
      session: day.session
        ? {
          type: day.session.type,
          title: day.session.title,
          durationMin: day.session.durationMin,
          targetRpe: day.session.targetRpe,
        }
        : null,
    })),
  }
}

function owner(userId) {
  return String(userId)
}

export async function saveSnapshot(storage, cryptoApi, userId, consentId, plan, now = new Date()) {
  const startedAt = epoch
  const key = await cryptoApi.subtle.generateKey({ name: ALGORITHM, length: 256 }, false, ['encrypt', 'decrypt'])
  const iv = cryptoApi.getRandomValues(new Uint8Array(12))
  const payload = { userId: owner(userId), savedAt: now.toISOString(), plan: pickPlanFields(plan) }
  const data = await cryptoApi.subtle.encrypt(
    { name: ALGORITHM, iv, additionalData: encoder.encode(JSON.stringify([owner(userId), consentId])) },
    key,
    encoder.encode(JSON.stringify(payload)),
  )
  if (startedAt !== epoch) return false
  return storage.put({ userId: owner(userId), consentId, key, iv, data })
}

export async function loadSnapshot(storage, cryptoApi, consentId, userId) {
  const record = await storage.get()
  if (!record || !consentId || record.consentId !== consentId
    || (userId != null && record.userId !== owner(userId))) return null
  try {
    const clear = await cryptoApi.subtle.decrypt(
      { name: ALGORITHM, iv: record.iv, additionalData: encoder.encode(JSON.stringify([record.userId, consentId])) },
      record.key,
      record.data,
    )
    const payload = JSON.parse(decoder.decode(clear))
    if (payload.userId !== record.userId) return null
    return { plan: payload.plan, savedAt: payload.savedAt }
  } catch {
    return null
  }
}

export async function clearSnapshot(storage) {
  epoch += 1
  await storage.clear()
}
