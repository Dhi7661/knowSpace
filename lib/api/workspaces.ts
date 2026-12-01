import { apiFetch } from './client';

export interface ApiWorkspace {
  id: string;
  name: string;
  description: string | null;
  createdAt: string;
  updatedAt: string;
  documentCount: number;
  chatCount: number;
}

export async function listWorkspaces() {
  return apiFetch<{ workspaces: ApiWorkspace[] }>('/api/workspaces');
}

export async function getWorkspace(id: string) {
  return apiFetch<{ workspace: ApiWorkspace }>(`/api/workspaces/${encodeURIComponent(id)}`);
}

export async function createWorkspace(input: { name: string; description?: string }) {
  return apiFetch<{ workspace: ApiWorkspace }>('/api/workspaces', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function updateWorkspace(
  id: string,
  input: { name?: string; description?: string | null }
) {
  return apiFetch<{ workspace: ApiWorkspace }>(`/api/workspaces/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
}

export async function deleteWorkspace(id: string) {
  return apiFetch<void>(`/api/workspaces/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

