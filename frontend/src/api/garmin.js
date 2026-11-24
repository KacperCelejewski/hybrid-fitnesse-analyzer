import { apiRequest } from './client'

export function getGarminStatus() {
  return apiRequest('/api/integrations/garmin/status')
}

export function syncGarmin() {
  return apiRequest('/api/integrations/garmin/sync', { method: 'POST' })
}
