import { apiFetch } from './client';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  createdAt: string;
}

export async function register(input: { name: string; email: string; password: string }) {
  return apiFetch<{ user: AuthUser }>('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function login(input: { email: string; password: string }) {
  return apiFetch<{ user: AuthUser }>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function logout() {
  return apiFetch<void>('/api/auth/logout', {
    method: 'POST',
  });
}

export async function getMe() {
  return apiFetch<{ user: AuthUser }>('/api/auth/me');
}

export async function deleteAccount() {
  return apiFetch<void>('/api/auth/me', {
    method: 'DELETE',
  });
}

