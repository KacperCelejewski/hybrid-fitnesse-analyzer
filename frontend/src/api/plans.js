import { apiRequest } from './client'

export async function getCurrentPlan() {
  try {
    return await apiRequest('/api/plans/current')
  } catch (error) {
    if (error.status === 404) return null
    throw error
  }
}

export function generatePlan(payload) {
  return apiRequest('/api/plans/generate', { method: 'POST', body: payload })
}

export function updatePlanDay(id, date, changes) {
  return apiRequest(`/api/plans/${id}/days/${date}`, { method: 'PATCH', body: changes })
}

export function getPlanProjection(id) {
  return apiRequest(`/api/plans/${id}/projection`)
}
