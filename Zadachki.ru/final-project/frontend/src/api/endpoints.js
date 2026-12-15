import { api } from './client';

export const authApi = {
  me: () => api.get('/auth/me/'),
};

export const projectsApi = {
  list: (params) => api.get('/projects/', params),
  get: (id) => api.get(`/projects/${id}/`),
  create: (payload) => api.post('/projects/', payload),
  update: (id, payload) => api.patch(`/projects/${id}/`, payload),
  remove: (id) => api.del(`/projects/${id}/`),
};

export const tasksApi = {
  list: (params) => api.get('/tasks/', params),
  get: (id) => api.get(`/tasks/${id}/`),
  create: (payload) => api.post('/tasks/', payload),
  update: (id, payload) => api.patch(`/tasks/${id}/`, payload),
  remove: (id) => api.del(`/tasks/${id}/`),
  transition: (id, status) => api.post(`/tasks/${id}/transition/`, { status }),
  history: (id, params) => api.get(`/tasks/${id}/history/`, params),
};

export const commentsApi = {
  list: (params) => api.get('/comments/', params),
  create: (payload) => api.post('/comments/', payload),
  remove: (id) => api.del(`/comments/${id}/`),
};

export const gamificationApi = {
  overview: (params) => api.get('/stats/overview/', params),
  leaderboard: () => api.get('/leaderboard/'),
  achievements: () => api.get('/achievements/'),
  adminStats: (params) => api.get('/admin/stats/', params),
};

export const usersApi = {
  list: (params) => api.get('/users/', params),
  update: (id, payload) => api.patch(`/users/${id}/`, payload),
};

export const dataApi = {
  exportTasks: (params) => api.download('/export/tasks/', params),
  importTasks: (formData) => api.upload('/import/tasks/', formData),
};
