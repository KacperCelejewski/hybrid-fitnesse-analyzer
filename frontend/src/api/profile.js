import { apiRequest } from './client'

export function getProfile() {
  return apiRequest('/api/profile')
}

export function updateProfile(payload) {
  return apiRequest('/api/profile', { method: 'PUT', body: payload })
}
