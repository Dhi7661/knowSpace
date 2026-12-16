import { apiFetch } from './client';

export type ApiDocumentStatus =
  | 'QUEUED'
  | 'EXTRACTING'
  | 'EMBEDDING'
  | 'READY'
  | 'FAILED';

export interface ApiDocument {
  id: string;
  workspaceId: string;
  workspaceName?: string;
  originalFileName: string;
  mimeType: string;
  fileSize: number;
  sha256: string;
  pageCount: number | null;
  status: ApiDocumentStatus;
  processingError: string | null;
  summary: string | null;
  summaryUpdatedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export async function listAllDocuments() {
  return apiFetch<{ documents: ApiDocument[] }>('/api/documents');
}

export async function listWorkspaceDocuments(workspaceId: string) {
  return apiFetch<{ documents: ApiDocument[] }>(
    `/api/workspaces/${encodeURIComponent(workspaceId)}/documents`
  );
}

export async function getDocument(id: string) {
  return apiFetch<{ document: ApiDocument }>(`/api/documents/${encodeURIComponent(id)}`);
}

export async function uploadDocument(workspaceId: string, file: File) {
  const formData = new FormData();
  formData.append('file', file);
  return apiFetch<{ document: ApiDocument }>(
    `/api/workspaces/${encodeURIComponent(workspaceId)}/documents`,
    {
      method: 'POST',
      body: formData,
    }
  );
}

export async function deleteDocument(id: string) {
  return apiFetch<void>(`/api/documents/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export async function reprocessDocument(id: string) {
  return apiFetch<{ document: ApiDocument }>(
    `/api/documents/${encodeURIComponent(id)}/reprocess`,
    {
      method: 'POST',
    }
  );
}

export interface ApiDocumentChunk {
  id: string;
  documentId: string;
  chunkIndex: number;
  pageNumber: number | null;
  locator: string;
  content: string;
  tokenCount: number;
}

export async function listDocumentChunks(documentId: string) {
  return apiFetch<{ chunks: ApiDocumentChunk[] }>(
    `/api/documents/${encodeURIComponent(documentId)}/chunks`
  );
}

export async function getDocumentChunk(documentId: string, chunkId: string) {
  return apiFetch<{ chunk: ApiDocumentChunk }>(
    `/api/documents/${encodeURIComponent(documentId)}/chunks/${encodeURIComponent(chunkId)}`
  );
}

export interface ApiFoundDocumentSnippet {
  chunkId: string;
  locator: string;
  pageNumber: number | null;
  excerpt: string;
  score: number;
}

export interface ApiFoundDocumentMatch {
  documentId: string;
  originalFileName: string;
  mimeType: string;
  pageCount: number | null;
  workspaceId: string;
  workspaceName: string;
  summary: string | null;
  updatedAt: string;
  score: number;
  snippets: ApiFoundDocumentSnippet[];
}

export async function findDocuments(params: {
  query: string;
  workspaceId?: string;
  limit?: number;
}) {
  return apiFetch<{ matches: ApiFoundDocumentMatch[] }>('/api/documents/find', {
    method: 'POST',
    body: JSON.stringify(params),
  });
}
