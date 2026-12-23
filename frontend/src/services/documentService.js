import { apiRequest } from './api'

export async function getDocuments() {
  const data = await apiRequest('/api/documents')
  return data.documents || []
}

export async function getDocumentEditorConfig(documentId) {
  return apiRequest(`/api/documents/${documentId}/editor-config`)
}

export async function getDocumentVersions(documentId) {
  const data = await apiRequest(`/api/documents/${documentId}/versions`)
  return data.versions || []
}

export async function getDocumentAudit(documentId) {
  const data = await apiRequest(`/api/documents/${documentId}/audit`)
  return data.audit || []
}

export async function getDocumentHistory(documentId) {
  return apiRequest(`/api/documents/${documentId}/history`)
}

export async function getDocumentHistoryVersion(documentId, versionNumber) {
  return apiRequest(`/api/documents/${documentId}/history/${versionNumber}`)
}

export async function createDocument(title, fileType = 'docx') {
  return apiRequest('/api/documents', { method: 'POST', body: JSON.stringify({ title, fileType }) })
}

export async function renameDocument(documentId, title) {
  return apiRequest(`/api/documents/${documentId}/title`, {
    method: 'PATCH',
    body: JSON.stringify({ title }),
  })
}

export async function uploadDocument(file) {
  return apiRequest('/api/documents/upload', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/octet-stream',
      'X-File-Name': encodeURIComponent(file.name),
    },
    body: file,
  })
}

export async function saveDocument(documentId) {
  return apiRequest(`/api/documents/${documentId}/save`, { method: 'POST' })
}
