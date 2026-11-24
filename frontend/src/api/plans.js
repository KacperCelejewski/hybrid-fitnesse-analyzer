import { apiRequest } from './client'

export async function getCurrentPlan(token) {
  try {
    return await apiRequest('/api/plans/current', { token })
  } catch (error) {
    if (error.status === 404) return null
    throw error
  }
}

export function generatePlan(payload, token) {
  return apiRequest('/api/plans/generate', { method: 'POST', body: payload, token })
}

export function updatePlanDay(id, date, changes, token) {
  return apiRequest(`/api/plans/${id}/days/${date}`, { method: 'PATCH', body: changes, token })
}

export function getPlanProjection(id) {
  return apiRequest(`/api/plans/${id}/projection`)
}
