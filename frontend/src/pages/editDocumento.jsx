import { useEffect, useRef, useState } from 'react'
import { io } from 'socket.io-client'
import { useLocation, useNavigate } from 'react-router-dom'
import HeaderGobMX from '../components/HeaderGobMx'
import NavbarGobMX from '../components/navbar'
import FooterGobMX from '../components/footer'
import { SOCKET_PATH, SOCKET_URL } from '../services/api'
import { getCurrentUser } from '../services/authService'
import { createDocument, getDocumentAudit, getDocumentEditorConfig, getDocumentHistory, getDocumentHistoryVersion, getDocuments, getDocumentVersions, renameDocument, saveDocument, uploadDocument } from '../services/documentService'
import '../App.css'

const AUDIT_PAGE_SIZE = 8
const DOCUMENTS_PAGE_SIZE = 12
const DOCUMENT_TYPES = [
  { value: 'docx', label: 'DOCX', description: 'Documento de texto' },
  { value: 'xlsx', label: 'XLSX', description: 'Hoja de cálculo' },
  { value: 'pptx', label: 'PPTX', description: 'Presentación' },
]

function readSavedUser() {
  try { return JSON.parse(localStorage.getItem('user') || 'null') } catch { return null }
}

export default function EditDocumento() {
  const location = useLocation()
  const navigate = useNavigate()
  const token = localStorage.getItem('token')
  const [user, setUser] = useState(location.state?.user || readSavedUser())
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [saving, setSaving] = useState(false)
  const [creating, setCreating] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [documentId, setDocumentId] = useState(null)
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [documents, setDocuments] = useState([])
  const [documentSearch, setDocumentSearch] = useState('')
  const [documentsPage, setDocumentsPage] = useState(1)
  const [versions, setVersions] = useState([])
  const [audit, setAudit] = useState([])
  const [auditPage, setAuditPage] = useState(1)
  const [onlineUsers, setOnlineUsers] = useState([])
  const [editorTheme, setEditorTheme] = useState('theme-light')
  const [onlineUsersOpen, setOnlineUsersOpen] = useState(false)
  const [editorReady, setEditorReady] = useState(false)
  const [pendingSaveRequestId, setPendingSaveRequestId] = useState(null)
  const [viewingHistory, setViewingHistory] = useState(false)
  const [editorSession, setEditorSession] = useState(0)
  const [showCreateModal, setShowCreateModal] = useState(false)
  const [showRenameModal, setShowRenameModal] = useState(false)
  const [newDocTitle, setNewDocTitle] = useState('')
  const [renameTitle, setRenameTitle] = useState('')
  const [renameError, setRenameError] = useState('')
  const [renaming, setRenaming] = useState(false)
  const [newDocType, setNewDocType] = useState('docx')
  const [createModalError, setCreateModalError] = useState('')
  const editorRef = useRef(null)
  const uploadInputRef = useRef(null)
  const confirmedSaveRequestsRef = useRef(new Set())
  const pendingSaveRequestIdRef = useRef(null)
  const auditMaxIdRef = useRef(0)
  const auditSignatureRef = useRef('')
  const saveAuditBaselineRef = useRef(0)
  const pluginWindowRef = useRef(null)
  const pluginOriginRef = useRef('*')
  const pendingAcceptChangesRef = useRef(new Map())
  const onlineUsersRef = useRef(null)
  const activeDocument = documents.find((document) => String(document.id) === String(documentId))
  const auditPageCount = Math.max(1, Math.ceil(audit.length / AUDIT_PAGE_SIZE))
  const visibleAudit = audit.slice((auditPage - 1) * AUDIT_PAGE_SIZE, auditPage * AUDIT_PAGE_SIZE)
  const normalizedSearch = normalizeSearchText(documentSearch)
  const filteredDocuments = normalizedSearch
    ? documents.filter((document) => normalizeSearchText(document.title).includes(normalizedSearch))
    : documents
  const documentsPageCount = Math.max(1, Math.ceil(filteredDocuments.length / DOCUMENTS_PAGE_SIZE))
  const currentDocumentsPage = Math.min(documentsPage, documentsPageCount)
  const visibleDocuments = filteredDocuments.slice((currentDocumentsPage - 1) * DOCUMENTS_PAGE_SIZE, currentDocumentsPage * DOCUMENTS_PAGE_SIZE)
  const inicial = user?.nombre?.trim().charAt(0).toUpperCase() || 'O';

  function resumeEditing() {
    setViewingHistory(false)
    setSidebarCollapsed(true)
    setEditorSession((session) => session + 1)
  }

  function handleCollapseSidebar() {
    if (viewingHistory) {
      resumeEditing()
      return
    }
    setSidebarCollapsed(true)
  }

  async function handleOpenHistoryFromCollapsedPanel() {
    if (!documentId || !editorRef.current) return
    try {
      const history = await getDocumentHistory(documentId)
      // ONLYOFFICE no siempre selecciona la última revisión al abrir el modo
      // histórico si se envía únicamente la lista. Indicamos explícitamente
      // la versión actual para que sus cambios se carguen inmediatamente.
      editorRef.current.refreshHistory({
        ...history,
        currentVersion: Number(history.currentVersion),
      })
      setViewingHistory(true)
    } catch (cause) {
      setError(`No se pudo cargar el historial: ${cause.message}`)
    }
  }

  function handleReturnToDocuments() {
    setDocumentId(null)
    setSidebarCollapsed(false)
    setMessage('')
  }

  useEffect(() => {
    // El panel se colapsa automáticamente al entrar al editor y permanece
    // visible en la vista inicial de documentos.
    setSidebarCollapsed(Boolean(documentId))
  }, [documentId])

  useEffect(() => {
    setOnlineUsersOpen(false)
  }, [documentId])

  useEffect(() => {
    if (!onlineUsersOpen) return undefined
    function handleOutsideClick(event) {
      if (!onlineUsersRef.current?.contains(event.target)) setOnlineUsersOpen(false)
    }
    function handleEscape(event) {
      if (event.key === 'Escape') setOnlineUsersOpen(false)
    }
    document.addEventListener('mousedown', handleOutsideClick)
    document.addEventListener('keydown', handleEscape)
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick)
      document.removeEventListener('keydown', handleEscape)
    }
  }, [onlineUsersOpen])

  useEffect(() => {
    let active = true
    if (!token) { navigate('/login', { replace: true }); return undefined }
    getCurrentUser().then((currentUser) => {
      if (!active) return
      setUser(currentUser)
      localStorage.setItem('user', JSON.stringify(currentUser))
    }).catch(() => navigate('/login', { replace: true }))
    return () => { active = false }
  }, [token, navigate])

  useEffect(() => {
    if (!user || documentId) return undefined
    let cancelled = false
    getDocuments()
      .then((items) => {
        if (!cancelled) {
          setDocuments(items)
        }
      })
      .catch((cause) => { if (!cancelled) setError(cause.message) })
    return () => { cancelled = true }
  }, [user, documentId])

  useEffect(() => {
    let editor
    let cancelled = false
    setEditorReady(false)
    setOnlineUsers([])
    setViewingHistory(false)
    if (!user || !documentId) return undefined

    async function initializeEditor() {
      try {
        const { documentServerUrl, config } = await getDocumentEditorConfig(documentId)
        setEditorTheme(normalizeEditorTheme(config?.editorConfig?.customization?.uiTheme))
        await loadOnlyOfficeApi(documentServerUrl)
        if (cancelled) return
        editor = new window.DocsAPI.DocEditor('onlyoffice-editor', {
          ...config,
          width: '100%',
          height: '100%',
          events: {
            ...config.events,
            onDocumentReady: () => setEditorReady(true),
            onError: (event) => setError(event?.data?.errorDescription || 'ONLYOFFICE reportó un error.'),
            onRequestHistory: async () => {
              try {
                const history = await getDocumentHistory(documentId)
                editor?.refreshHistory({
                  ...history,
                  currentVersion: Number(history.currentVersion),
                })
                setViewingHistory(true)
              } catch (cause) { setError(`No se pudo cargar el historial: ${cause.message}`) }
            },
            onRequestHistoryClose: resumeEditing,
            onRequestHistoryData: async (event) => {
              try {
                const versionData = await getDocumentHistoryVersion(documentId, event.data)
                editor?.setHistoryData(versionData)
              } catch (cause) {
                setError(`No se pudo abrir la versión: ${cause.message}`)
                editor?.setHistoryData({ error: 'No se pudo cargar esta versión.', version: event.data })
              }
            },
          },
        })
        editorRef.current = editor
        setError('')
      } catch (cause) {
        if (!cancelled) setError(cause.message || 'No se pudo iniciar ONLYOFFICE.')
      }
    }
    initializeEditor()
    return () => {
      cancelled = true
      pluginWindowRef.current = null
      try { editor?.destroyEditor() } catch { /* noop */ }
      if (editorRef.current === editor) editorRef.current = null
    }
  }, [documentId, user, editorSession])

  useEffect(() => {
    const pendingAccepts = pendingAcceptChangesRef.current
    const handlePluginMessage = (event) => {
      const data = event?.data
      if (!data || typeof data !== 'object') return
      if (data.type === 'onlyoffice-plugin:ready' && event.source) {
        pluginWindowRef.current = event.source
        pluginOriginRef.current = event.origin && event.origin !== 'null' ? event.origin : '*'
        return
      }
      if (data.type === 'onlyoffice-plugin:theme-changed') {
        setEditorTheme(normalizeEditorTheme(data.theme))
        return
      }
      if (data.type === 'onlyoffice-plugin:changes-accepted' && data.requestId) {
        const resolver = pendingAccepts.get(data.requestId)
        if (resolver) {
          pendingAccepts.delete(data.requestId)
          resolver(data)
        }
      }
    }

    window.addEventListener('message', handlePluginMessage)
    return () => {
      window.removeEventListener('message', handlePluginMessage)
      for (const resolver of pendingAccepts.values()) resolver({ ok: false })
      pendingAccepts.clear()
    }
  }, [])

  useEffect(() => {
    setAuditPage(1)
    pendingSaveRequestIdRef.current = null
    confirmedSaveRequestsRef.current.clear()
    setPendingSaveRequestId(null)
    if (!documentId) { setVersions([]); setAudit([]); return undefined }
    let cancelled = false
    Promise.all([getDocumentVersions(documentId), getDocumentAudit(documentId)])
      .then(([nextVersions, nextAudit]) => {
        if (!cancelled) {
          setVersions(nextVersions)
          setAudit(nextAudit)
          auditMaxIdRef.current = Math.max(0, ...nextAudit.map((entry) => Number(entry.id) || 0))
          auditSignatureRef.current = auditSignature(nextAudit, nextVersions)
        }
      })
      .catch((cause) => { if (!cancelled) setError(cause.message) })
    return () => { cancelled = true }
  }, [documentId])

  useEffect(() => {
    if (!documentId || !pendingSaveRequestId) return undefined
    let cancelled = false
    let attempts = 0
    let timer

    async function confirmSaveFromAudit() {
      try {
        const [nextVersions, nextAudit] = await Promise.all([
          getDocumentVersions(documentId),
          getDocumentAudit(documentId),
        ])
        if (cancelled) return
        const latestAuditId = Math.max(0, ...nextAudit.map((entry) => Number(entry.id) || 0))
        const latestSignature = auditSignature(nextAudit, nextVersions)
        auditMaxIdRef.current = latestAuditId
        if (latestAuditId > saveAuditBaselineRef.current || latestSignature !== auditSignatureRef.current) {
          setVersions(nextVersions)
          setAudit(nextAudit)
          auditSignatureRef.current = latestSignature
          setAuditPage(1)
          pendingSaveRequestIdRef.current = null
          setPendingSaveRequestId(null)
          setMessage('Guardado confirmado por ONLYOFFICE.')
          return
        }
      } catch { /* Reintenta mientras ONLYOFFICE entrega el callback. */ }

      attempts += 1
      if (attempts >= 30) {
        pendingSaveRequestIdRef.current = null
        setPendingSaveRequestId(null)
        setError('ONLYOFFICE no confirmó el guardado. Revisa el callback del servidor.')
        return
      }
      timer = window.setTimeout(confirmSaveFromAudit, 2000)
    }

    timer = window.setTimeout(confirmSaveFromAudit, 1000)
    return () => { cancelled = true; window.clearTimeout(timer) }
  }, [documentId, pendingSaveRequestId])

  useEffect(() => {
    if (!token || !documentId || !editorReady) return undefined
    const socket = io(SOCKET_URL, { path: SOCKET_PATH, auth: { token }, transports: ['websocket', 'polling'] })
    socket.on('connect', () => socket.emit('document:join', documentId))
    socket.on('presence:update', setOnlineUsers)
    socket.on('audit:update', async (event = {}) => {
      await refreshAudit(documentId)
      const requestId = event.saveRequestId
      if (!requestId) return
      if (pendingSaveRequestIdRef.current === requestId) {
        pendingSaveRequestIdRef.current = null
        setPendingSaveRequestId(null)
        setMessage('Guardado confirmado.')
      } else {
        confirmedSaveRequestsRef.current.add(requestId)
      }
    })
    socket.on('connect_error', () => setError('No se pudo conectar al canal de colaboración.'))
    return () => { socket.disconnect(); setOnlineUsers([]) }
  }, [documentId, token, editorReady])

  async function refreshAudit(id = documentId) {
    if (!id) return
    try {
      const [nextVersions, nextAudit] = await Promise.all([getDocumentVersions(id), getDocumentAudit(id)])
      setVersions(nextVersions)
      setAudit(nextAudit)
      auditMaxIdRef.current = Math.max(0, ...nextAudit.map((entry) => Number(entry.id) || 0))
      auditSignatureRef.current = auditSignature(nextAudit, nextVersions)
    } catch { /* La conexión realtime volverá a emitir al reintentar. */ }
  }

  function handleCreateDocument() {
    // setNewDocTitle('Documento')
    setNewDocType('docx')
    setCreateModalError('')
    setShowCreateModal(true)
  }

  function handleOpenRenameModal() {
    setRenameTitle(activeDocument?.title || '')
    setRenameError('')
    setShowRenameModal(true)
  }

  function handleCloseRenameModal() {
    if (renaming) return
    setShowRenameModal(false)
    setRenameError('')
  }

  async function handleRenameDocumentSubmit(event) {
    event.preventDefault()
    const trimmedTitle = renameTitle.trim()
    if (!trimmedTitle) {
      setRenameError('Ingresa un nombre para el documento.')
      return
    }
    if (trimmedTitle.length > 255) {
      setRenameError('El nombre no puede exceder 255 caracteres.')
      return
    }
    const existingDoc = documents.find(
      (doc) => String(doc.id) !== String(documentId)
        && String(doc.title || '').trim().toLowerCase() === trimmedTitle.toLowerCase(),
    )
    if (existingDoc) {
      setRenameError(`Ya existe un documento llamado “${existingDoc.title}”. Usa un nombre diferente.`)
      return
    }
    setRenaming(true)
    setRenameError('')
    try {
      const result = await renameDocument(documentId, trimmedTitle)
      const nextDocuments = await getDocuments()
      setDocuments(nextDocuments)
      setShowRenameModal(false)
      setMessage(`Documento renombrado a “${result.document?.title || trimmedTitle}”.`)
    } catch (cause) {
      setRenameError(cause.message || 'No se pudo renombrar el documento.')
    } finally {
      setRenaming(false)
    }
  }

  function handleCloseCreateModal() {
    if (creating) return
    setShowCreateModal(false)
    setCreateModalError('')
  }

  async function handleCreateDocumentSubmit(event) {
    event.preventDefault()
    const trimmedTitle = newDocTitle.trim()
    if (!trimmedTitle) {
      setCreateModalError('Ingresa un nombre para el documento.')
      return
    }
    if (trimmedTitle.length > 255) {
      setCreateModalError('El nombre no puede exceder 255 caracteres.')
      return
    }
    const existingDoc = documents.find(
      (doc) => String(doc.title || '').trim().toLowerCase() === trimmedTitle.toLowerCase(),
    )
    if (existingDoc) {
      setCreateModalError(`Ya existe un documento llamado “${existingDoc.title}”. Usa un nombre diferente.`)
      return
    }
    setCreating(true)
    setCreateModalError('')
    setMessage('')
    try {
      const result = await createDocument(trimmedTitle, newDocType)
      const nextDocuments = await getDocuments()
      setDocuments(nextDocuments)
      setDocumentsPage(1)
      setShowCreateModal(false)
      setDocumentId(String(result.id))
      setMessage('Documento creado. Ya puedes editarlo.')
    } catch (cause) {
      setCreateModalError(cause.message || 'No se pudo crear el documento.')
    } finally {
      setCreating(false)
    }
  }

  async function handleUploadDocument(event) {
    const file = event.target.files?.[0]
    if (!file) return
    const uploadTitle = file.name.replace(/\.[^.]+$/, '').trim()
    const existingDoc = documents.find(
      (doc) => String(doc.title || '').trim().toLowerCase() === uploadTitle.toLowerCase(),
    )
    if (existingDoc) {
      setMessage('')
      setError(`Ya existe un documento llamado “${existingDoc.title}”. Cambia el nombre del archivo antes de subirlo.`)
      event.target.value = ''
      return
    }
    setUploading(true)
    setError('')
    setMessage('')
    try {
      const result = await uploadDocument(file)
      const nextDocuments = await getDocuments()
      setDocuments(nextDocuments)
      setDocumentsPage(Math.ceil(nextDocuments.length / DOCUMENTS_PAGE_SIZE) || 1)
      setDocumentId(String(result.id))
      setMessage(`Se cargó “${file.name}”. Ya puedes editarlo.`)
    } catch (cause) {
      setError(cause.message)
    } finally {
      setUploading(false)
      event.target.value = ''
    }
  }

  async function acceptAllChangesInEditor() {
    const targetWindow = pluginWindowRef.current
    if (!targetWindow) return { accepted: false, reason: 'plugin-not-ready' }
    if (activeDocument?.file_type && activeDocument.file_type !== 'docx') {
      return { accepted: false, reason: 'unsupported-file-type' }
    }

    const requestId = `${Date.now()}-${Math.random().toString(36).slice(2)}`
    const result = await new Promise((resolve) => {
      const timer = window.setTimeout(() => {
        pendingAcceptChangesRef.current.delete(requestId)
        resolve({ ok: false, timeout: true })
      }, 2500)

      pendingAcceptChangesRef.current.set(requestId, (result) => {
        window.clearTimeout(timer)
        resolve(result)
      })

      try {
        targetWindow.postMessage(
          { type: 'onlyoffice-plugin:accept-all-changes', requestId },
          pluginOriginRef.current || '*',
        )
      } catch {
        window.clearTimeout(timer)
        pendingAcceptChangesRef.current.delete(requestId)
        resolve({ ok: false })
      }
    })
    await new Promise((resolve) => window.setTimeout(resolve, 150))
    return result
  }

  async function handleSave() {
    if (!documentId) return
    setSaving(true)
    setMessage('')
    saveAuditBaselineRef.current = auditMaxIdRef.current
    if (!auditSignatureRef.current) auditSignatureRef.current = auditSignature(audit, versions)
    try {
      setMessage('Aceptando todos los cambios…')
      const acceptResult = await acceptAllChangesInEditor()
      if (acceptResult?.accepted === false && acceptResult.reason === 'plugin-not-ready') {
        setMessage('Guardando los cambios…')
      }

      // El guardado se solicita únicamente después de terminar la aceptación.
      const result = await saveDocument(documentId)
      if (result.saved && result.requestId) {
        pendingSaveRequestIdRef.current = result.requestId
        setPendingSaveRequestId(result.requestId)
        if (confirmedSaveRequestsRef.current.delete(result.requestId)) {
          pendingSaveRequestIdRef.current = null
          setPendingSaveRequestId(null)
          setMessage('Guardado confirmado por ONLYOFFICE')
          await refreshAudit()
        } else {
          setMessage('Guardado solicitado.')
        }
      } else {
        setMessage(result.message)
      }
      if (!result.saved) await refreshAudit()
    } catch (cause) { setError(cause.message) }
    finally { setSaving(false) }
  }

  async function handleShowChanges(entry) {
    if (!entry.version_number || entry.source === 'initial') {
      setMessage('Esta entrada no tiene una versión anterior para consultar.')
      return
    }
    try {
      const history = await getDocumentHistory(documentId)
      // refreshHistory selecciona la revisión de esta entrada en la lista nativa de ONLYOFFICE.
      editorRef.current?.refreshHistory({ ...history, currentVersion: Number(entry.history_version || entry.version_number) })
      setViewingHistory(true)
      if (!entry.history_version) setMessage('Se abrirá la versión guardada; ONLYOFFICE no entregó datos para resaltar sus diferencias.')
    } catch (cause) { setError(`No se pudo abrir la comparación: ${cause.message}`) }
  }

  if (!user) return <main className="login-container">Cargando sesión…</main>

  return (
    <div className="documento-page">
      <HeaderGobMX />
      <NavbarGobMX />
      <main className="app-shell" id="mainContent">

        {documentId && (
          <div className="editor-top-bar">
            <button
              type="button"
              className="btn-regresar editor-collapsed-action"
              onClick={handleReturnToDocuments}
            >
              <i className="snd__icono snd-return icono--24" aria-hidden="true"></i> Regresar a documentos disponibles
            </button>
            <div className="editor-top-info">
              <button type="button" className="rename-document-button" onClick={handleOpenRenameModal} title="Renombrar documento">
                Renombrar documento
              </button>
              <div className="brand-info">
                <div className="brand-mark">{inicial}</div>
                <div className="brand-copy">
                  <strong>{activeDocument?.title}</strong>
                  <span>{user?.nombre} · {user?.correo}</span>
                </div>
              </div>
              <div className="editor-online-users-wrapper" ref={onlineUsersRef}>
                <button
                  type="button"
                  className="editor-online-users"
                  aria-expanded={onlineUsersOpen}
                  aria-controls="editor-online-users-tooltip"
                  aria-label="Mostrar usuarios en línea"
                  onClick={() => setOnlineUsersOpen((open) => !open)}
                >
                  <span className="online-dot" aria-hidden="true"></span>
                  <i className="snd__icono snd-user icono--24" aria-hidden="true"></i>
                  <span>{onlineUsers.length} en línea</span>
                </button>
                {onlineUsersOpen && (
                  <div id="editor-online-users-tooltip" className="editor-online-users-tooltip" role="tooltip">
                    <strong>Usuarios en línea</strong>
                    {onlineUsers.length === 0 ? (
                      <span className="editor-online-users-empty">No hay usuarios conectados.</span>
                    ) : (
                      <ul>
                        {onlineUsers.map((onlineUser) => (
                          <li key={onlineUser.idusuario}>
                            <span className="presence-dot" aria-hidden="true"></span>
                            <span>{onlineUser.nombre || onlineUser.correo || `Usuario ${onlineUser.idusuario}`}</span>
                            {String(onlineUser.idusuario) === String(user.idusuario) && <small>(tú)</small>}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {error && <div className="error-banner" role="alert">{error}</div>}
        {message && <div className="info-banner" role="status">{message}</div>}

        <div className={`editor-layout${sidebarCollapsed ? ' editor-layout--sidebar-collapsed' : ''}`}>
          <section className="editor-frame" aria-label="Editor de documentos">
            {documentId ? (
              <>
                {sidebarCollapsed && (
                  // <aside className="editor-collapsed-toolbar" aria-label="Acciones del editor"></aside>
                  <aside aria-label="Acciones del editor">
                    {/* <button
                      type="button"
                      className="editor-collapsed-action editor-collapsed-action--save"
                      onClick={viewingHistory ? resumeEditing : handleSave}
                      disabled={viewingHistory ? !editorReady : saving || !editorReady || Boolean(pendingSaveRequestId)}
                      title={viewingHistory ? 'Seguir editando' : 'Guardar'}
                    >
                      <i className={`snd__icono ${viewingHistory ? 'snd-snd-document-edit' : 'snd-save'} icono--24`} aria-hidden="true"></i>
                      <span>{viewingHistory ? 'Seguir editando' : 'Guardar'}</span>
                    </button> */}
                    {/* <button
                      type="button"
                      className="editor-collapsed-action"
                      onClick={handleReturnToDocuments}
                      title="Regresar a documentos"
                    >
                      <i className="snd__icono snd-return icono--24" aria-hidden="true"></i>
                      <span>Regresar</span>
                    </button> */}
                    {/* <button
                      type="button"
                      className="sidebar-toggle sidebar-toggle--expand"
                      onClick={handleOpenHistoryFromCollapsedPanel}
                      aria-label="Mostrar historial de versiones"
                      title="Mostrar historial de versiones"
                    >
                      <i className="snd__icono snd-folder--details icono--24" aria-hidden="true"></i>
                    </button> */}
                    {/* Para volver a desplegar el aside de colaboración:
                    onClick={() => setSidebarCollapsed(false)}
                    */}
                  </aside>
                )}
                <div
                  key={`editor-${documentId}`}
                  className="onlyoffice-editor-shell"
                  data-editor-theme={editorTheme}
                  data-editor-type={resolveFileType(activeDocument?.file_type)}
                >
                  <div className="editor-frame-brand" aria-label="Gobierno de México">
                    {/* <img src={buenGobiernoLogo} alt="Buen Gobierno" /> */}
                  </div>
                  <div className='parche-about'></div>
                  <div id="onlyoffice-editor" />
                </div>
              </>
            ) : (
              <div key="documents-browser" className="documents-browser">
                <div className="documents-browser-header">
                  <h2>
                    Documentos disponibles{' '}
                    <span className="count-badge">
                      {normalizedSearch ? `${filteredDocuments.length} / ${documents.length}` : documents.length}
                    </span>
                  </h2>
                  <div className="documents-search-box">
                    <svg className="documents-search-icon" viewBox="0 0 24 24" aria-hidden="true">
                      <path
                        fill="currentColor"
                        d="M15.5 14h-.79l-.28-.27A6.471 6.471 0 0 0 16 9.5 6.5 6.5 0 1 0 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z"
                      />
                    </svg>
                    <input
                      type="text"
                      role="searchbox"
                      className="documents-search-input"
                      value={documentSearch}
                      onChange={(event) => {
                        setDocumentSearch(event.target.value)
                        setDocumentsPage(1)
                      }}
                      placeholder="Buscar archivo por nombre…"
                      aria-label="Buscar archivo por nombre"
                    />
                    {documentSearch && (
                      <button
                        type="button"
                        className="documents-search-clear"
                        onClick={() => {
                          setDocumentSearch('')
                          setDocumentsPage(1)
                        }}
                        aria-label="Limpiar búsqueda"
                      >
                        ×
                      </button>
                    )}
                  </div>
                </div>

                {documents.length === 0 ? (
                  <div className="editor-empty documents-empty-state">
                    No hay documentos todavía. Crea o sube uno en el panel derecho para iniciar.
                  </div>
                ) : filteredDocuments.length === 0 ? (
                  <div className="editor-empty documents-empty-state">
                    <p>No se encontraron documentos con “{documentSearch}”.</p>
                    <button
                      type="button"
                      className="toolbar-button"
                      onClick={() => {
                        setDocumentSearch('')
                        setDocumentsPage(1)
                      }}
                    >
                      Mostrar todos los documentos
                    </button>
                  </div>
                ) : (
                  <>
                    <ul className="documents-grid">
                      {visibleDocuments.map((document) => {
                        const fileType = resolveFileType(document.file_type)
                        return (
                          <li key={document.id}>
                            <button
                              type="button"
                              className="document-grid-item"
                              onClick={() => {
                                setMessage('')
                                setDocumentId(String(document.id))
                              }}
                            >
                              <div className="document-card-top">
                                <span className={`document-card-icon document-card-icon--${fileType}`} aria-hidden="true">
                                  <DocumentFileIcon fileType={fileType} />
                                </span>
                                <div className="document-card-badges">
                                  <span className={`document-card-type document-card-type--${fileType}`}>
                                    {fileType.toUpperCase()}
                                  </span>
                                  <span className="document-card-version">v{document.current_version}</span>
                                </div>
                              </div>
                              <strong className="document-card-title" title={document.title}>
                                {document.title}
                              </strong>
                              <div className="document-card-meta">
                                <span>Documento {document.id}</span>
                                {document.updated_at && (
                                  <time dateTime={document.updated_at}>
                                    {new Date(document.updated_at).toLocaleDateString('es-MX', {
                                      day: '2-digit',
                                      month: 'short',
                                      year: 'numeric',
                                    })}
                                  </time>
                                )}
                              </div>
                            </button>
                          </li>
                        )
                      })}
                    </ul>
                    {filteredDocuments.length > DOCUMENTS_PAGE_SIZE && (
                      <nav className="audit-pagination document-pagination" aria-label="Paginación de documentos">
                        <button
                          type="button"
                          onClick={() => setDocumentsPage((page) => Math.max(1, page - 1))}
                          disabled={currentDocumentsPage === 1}
                        >
                          <i className="snd__icono snd-arrow--left icono--24" aria-hidden="true"></i>
                        </button>
                        <span>Página {currentDocumentsPage} de {documentsPageCount} · {filteredDocuments.length} documentos</span>
                        <button
                          type="button"
                          onClick={() => setDocumentsPage((page) => Math.min(documentsPageCount, page + 1))}
                          disabled={currentDocumentsPage === documentsPageCount}
                        >
                          <i className="snd__icono snd-arrow--right icono--24" aria-hidden="true"></i>
                        </button>
                      </nav>
                    )}
                  </>
                )}
              </div>
            )}
          </section>

          <aside className={`collaboration-sidebar${documentId ? ' collaboration-sidebar--editing' : ''}${sidebarCollapsed ? ' collaboration-sidebar--collapsed' : ''}`} aria-label="Documentos y colaboración">
            {documentId && !sidebarCollapsed && (
              <button
                type="button"
                className="sidebar-toggle sidebar-toggle--collapse"
                onClick={handleCollapseSidebar}
                aria-label="Ocultar panel de colaboración"
                title="Ocultar panel de colaboración"
              >
                <i className="snd__icono snd-close icono--24" aria-hidden="true"></i>
              </button>
            )}
            {!documentId ? (
              <section className="sidebar-section document-list-section">
                <h2>Acciones</h2>
                <button className="toolbar-button primary new-document-button" onClick={handleCreateDocument} disabled={creating}>{creating ? 'Creando…' : 'Nuevo documento'}</button>
                <input
                  ref={uploadInputRef}
                  className="file-upload-input"
                  type="file"
                  accept=".docx,.xlsx,.pptx"
                  onChange={handleUploadDocument}
                  aria-label="Seleccionar archivo Office para subir"
                />
                <button
                  type="button"
                  className="toolbar-button upload-document-button"
                  onClick={() => uploadInputRef.current?.click()}
                  disabled={uploading}
                >
                  {uploading ? 'Subiendo…' : 'Subir documento'}
                </button>
                <p className="empty-state sidebar-hint">
                  Selecciona un archivo en la cuadrícula para editarlo, o crea o sube un documento nuevo.
                </p>
              </section>
            ) : (
              <>
                <div className="brand-header">
                  <div className="brand-info">
                    <div className="brand-mark">{inicial}</div>
                    <div className="brand-copy">
                      <strong>{activeDocument?.title || 'Editor colaborativo'}</strong>
                      <span>{user?.nombre} · {user?.correo}</span>
                    </div>
                  </div>

                  {documentId && (
                    <button
                      className={`back-to-documents editor-action-button${viewingHistory ? ' editor-mode-button' : ' toolbar-button primary'}`}
                      onClick={viewingHistory ? resumeEditing : handleSave}
                      disabled={viewingHistory ? !editorReady : saving || !editorReady || Boolean(pendingSaveRequestId)}
                    >
                      <i className={`snd__icono ${viewingHistory ? 'snd-snd-document-edit' : 'snd-save'} icono--24`} aria-hidden="true"></i>
                      <span>{viewingHistory ? 'Seguir editando' : saving ? 'Guardando…' : pendingSaveRequestId ? 'Confirmando…' : 'Guardar'}</span>
                    </button>
                  )}
                </div>

                {/* <button className="back-to-documents" onClick={handleReturnToDocuments}>
                  <i className="snd__icono snd-return icono--24" aria-hidden="true"></i>
                  <span>Regresar</span>
                </button> */}
                <section className="sidebar-section">
                  <h2><i className="snd__icono snd-user--online icono--24" aria-hidden="true"></i><span>Usuarios en línea</span> <span className="count-badge">{onlineUsers.length}</span></h2>
                  {onlineUsers.length === 0 ? <p className="empty-state">Conectando al documento…</p> : <ul className="online-list">{onlineUsers.map((onlineUser) => <li key={onlineUser.idusuario}><span className="presence-dot" />{onlineUser.nombre}{String(onlineUser.idusuario) === String(user.idusuario) && <small> (tú)</small>}</li>)}</ul>}
                </section>
                <section className="sidebar-section audit-section">
                  <h2><i className="snd__icono snd-document--view icono--24" aria-hidden="true"></i><span>Historico</span></h2>
                  {audit.length === 0 ? <p className="empty-state">Aún no hay modificaciones registradas.</p> : <>
                    <ol className="audit-list">{visibleAudit.map((entry) => <li key={entry.id}>
                      <strong>{entry.nombre}</strong><span>{auditLabel(entry.action)}</span><time dateTime={entry.created_at}>{new Date(entry.created_at).toLocaleString('es-MX', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit', fractionalSecondDigits: 3 })}</time>
                      {entry.version_number && entry.source !== 'initial' && <button className="history-change-button" onClick={() => handleShowChanges(entry)}><i className="snd__icono snd-document--view icono--24" aria-hidden="true"></i><span>{entry.history_version ? 'Ver cambios en el documento' : 'Ver versión guardada'}</span></button>}
                      {entry.version_number && entry.source !== 'initial' && !entry.history_version && <small className="history-pending">No hay datos de diferencias para resaltar en esta versión.</small>}
                    </li>)}</ol>
                    {audit.length > AUDIT_PAGE_SIZE && <nav className="audit-pagination" aria-label="Paginación del historial">
                      <button type="button" onClick={() => setAuditPage((page) => Math.max(1, page - 1))} disabled={auditPage === 1}><i class="snd__icono snd-arrow--left icono--24" aria-hidden="true"></i></button>
                      <span>Página {auditPage} de {auditPageCount} · {audit.length} cambios</span>
                      <button type="button" onClick={() => setAuditPage((page) => Math.min(auditPageCount, page + 1))} disabled={auditPage === auditPageCount}><i class="snd__icono snd-arrow--right icono--24" aria-hidden="true"></i></button>
                    </nav>}
                  </>}
                  {/* <details className="versions-panel"><summary>Versiones ({versions.length})</summary><ol>{versions.map((version) => <li key={version.version_number}><strong>v{version.version_number}</strong><span>{version.source === 'initial' ? 'Inicial' : version.source === 'close' ? 'Al cerrar' : 'Guardado'}</span><time>{new Date(version.created_at).toLocaleString('es-MX')}</time></li>)}</ol></details> */}
                </section>
              </>
            )}
          </aside>
        </div>

        {showCreateModal && (
          <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="create-modal-title">
            <form className="modal-container create-doc-modal" onSubmit={handleCreateDocumentSubmit}>
              <div className="modal-header">
                <h3 id="create-modal-title">Nuevo documento</h3>
                <p>Asigna un nombre y selecciona el formato del archivo a crear.</p>
              </div>

              <div className="create-doc-field">
                <label htmlFor="new-doc-title-input">Nombre del documento</label>
                <input
                  id="new-doc-title-input"
                  type="text"
                  className="create-doc-input"
                  value={newDocTitle}
                  onChange={(event) => {
                    setNewDocTitle(event.target.value)
                    if (createModalError) setCreateModalError('')
                  }}
                  placeholder="Ej. Informe trimestral"
                  maxLength={255}
                  autoFocus
                  disabled={creating}
                />
              </div>

              <div className="create-doc-field">
                <span className="create-doc-label">Tipo de documento</span>
                <div className="create-doc-types" role="radiogroup" aria-label="Tipo de documento">
                  {DOCUMENT_TYPES.map((item) => {
                    const selected = newDocType === item.value
                    return (
                      <button
                        key={item.value}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        className={`create-doc-type-option create-doc-type-option--${item.value}${selected ? ' is-selected' : ''}`}
                        onClick={() => setNewDocType(item.value)}
                        disabled={creating}
                      >
                        <span className={`document-card-icon document-card-icon--${item.value}`} aria-hidden="true">
                          <DocumentFileIcon fileType={item.value} />
                        </span>
                        <strong>{item.label}</strong>
                        <small>{item.description}</small>
                      </button>
                    )
                  })}
                </div>
              </div>

              {createModalError && (
                <div className="create-doc-error" role="alert">
                  {createModalError}
                </div>
              )}

              <div className="modal-actions">
                <button
                  type="button"
                  className="modal-btn modal-btn-cancel"
                  onClick={handleCloseCreateModal}
                  disabled={creating}
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="modal-btn modal-btn-create"
                  disabled={creating}
                >
                  {creating ? 'Creando…' : 'Crear documento'}
                </button>
              </div>
            </form>
          </div>
        )}

        {showRenameModal && (
          <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="rename-modal-title">
            <form className="modal-container rename-doc-modal" onSubmit={handleRenameDocumentSubmit}>
              <div className="modal-header">
                <h3 id="rename-modal-title">Renombrar documento</h3>
                <p>El nombre debe ser único entre los documentos disponibles.</p>
              </div>
              <div className="create-doc-field">
                <label htmlFor="rename-doc-title-input">Nombre del documento</label>
                <input
                  id="rename-doc-title-input"
                  type="text"
                  className="create-doc-input"
                  value={renameTitle}
                  onChange={(event) => {
                    setRenameTitle(event.target.value)
                    if (renameError) setRenameError('')
                  }}
                  maxLength={255}
                  autoFocus
                  disabled={renaming}
                />
              </div>
              {renameError && <div className="create-doc-error" role="alert">{renameError}</div>}
              <div className="modal-actions">
                <button type="button" className="modal-btn modal-btn-cancel" onClick={handleCloseRenameModal} disabled={renaming}>Cancelar</button>
                <button type="submit" className="modal-btn modal-btn-create" disabled={renaming}>{renaming ? 'Guardando…' : 'Aceptar'}</button>
              </div>
            </form>
          </div>
        )}

        <FooterGobMX />
      </main>
    </div>
  )
}

function resolveFileType(fileType) {
  const normalized = String(fileType || 'docx').toLowerCase().trim()
  if (normalized === 'xlsx' || normalized === 'pptx' || normalized === 'docx') return normalized
  return 'docx'
}

function DocumentFileIcon({ fileType }) {
  if (fileType === 'xlsx') {
    return (
      <svg viewBox="0 0 24 24">
        <path
          fill="currentColor"
          d="M19 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2zm-9 16H5v-4h5v4zm0-6H5V9h5v4zm0-6H5V5h5v2zm9 12h-7v-4h7v4zm0-6h-7V9h7v4zm0-6h-7V5h7v2z"
        />
      </svg>
    )
  }
  if (fileType === 'pptx') {
    return (
      <svg viewBox="0 0 24 24">
        <path
          fill="currentColor"
          d="M21 3H3a1 1 0 0 0-1 1v12a2 2 0 0 0 2 2h6v2H7v2h10v-2h-3v-2h6a2 2 0 0 0 2-2V4a1 1 0 0 0-1-1zm-1 13H4V5h16v11zM7 13h3V9H7v4zm4 0h6v-1.5h-6V13zm0-3h6V8.5h-6V10z"
        />
      </svg>
    )
  }
  return (
    <svg viewBox="0 0 24 24">
      <path
        fill="currentColor"
        d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6zm1 7V3.5L19.5 9H15zM8 13h8v1.5H8V13zm0 3h8v1.5H8V16zm0-6h5v1.5H8V10z"
      />
    </svg>
  )
}

function normalizeSearchText(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
}

function normalizeEditorTheme(theme) {
  const supportedThemes = new Set([
    'theme-light',
    'theme-modern-light',
    'theme-dark',
    'theme-classic-light',
    'theme-classic-dark',
    'theme-contrast-dark',
    'theme-gray',
  ])
  if (typeof theme === 'string' && supportedThemes.has(theme)) return theme

  const allValues = theme && typeof theme === 'object'
    ? Object.values(theme).map((item) => String(item || '').toLowerCase())
    : []
  const joined = typeof theme === 'string' ? theme.toLowerCase() : allValues.join(' ')

  if (joined.includes('theme-contrast-dark') || joined.includes('contrast') || joined.includes('contraste')) {
    return 'theme-contrast-dark'
  }
  if (joined.includes('theme-night') || joined.includes('theme-modern-dark') || ((joined.includes('modern') || joined.includes('moderno')) && (joined.includes('dark') || joined.includes('oscuro')))) {
    return 'theme-dark'
  }
  if (joined.includes('theme-classic-dark') || joined.includes('theme-dark') || (joined.includes('classic') && joined.includes('dark'))) {
    return 'theme-classic-dark'
  }
  if (joined.includes('theme-classic-light') || (joined.includes('classic') && joined.includes('light'))) {
    return 'theme-classic-light'
  }
  if (
    joined.includes('theme-white')
    || joined.includes('theme-modern-light')
    || joined.includes('theme-day')
    || ((joined.includes('modern') || joined.includes('moderno')) && (joined.includes('light') || joined.includes('claro')))
  ) {
    return 'theme-modern-light'
  }
  if (joined.includes('theme-gray') || joined.includes('gray') || joined.includes('grey') || joined.includes('gris')) {
    return 'theme-gray'
  }

  if (joined.includes('night')) return 'theme-dark'
  if (joined.includes('dark') || joined.includes('oscuro')) return 'theme-classic-dark'
  if (joined.includes('classic')) return 'theme-classic-light'
  return 'theme-light'
}

function auditSignature(entries, versions) {
  const auditPart = (entries || []).map((entry) => `${entry.id}:${entry.created_at}:${entry.version_number}:${entry.action}`).join('|')
  const versionPart = (versions || []).map((version) => `${version.version_number}:${version.created_at}:${version.source}`).join('|')
  return `${auditPart}||${versionPart}`
}

function auditLabel(action) {
  if (action === 'document_created') return 'creó el documento'
  if (action === 'Modificó el archivo') return action
  if (action === 'modification') return 'Modificó el archivo'
  return action
}

function loadOnlyOfficeApi(serverUrl) {
  if (window.DocsAPI) return Promise.resolve()
  const scriptUrl = `${serverUrl.replace(/\/$/, '')}/web-apps/apps/api/documents/api.js`
  return new Promise((resolve, reject) => {
    const existingScript = document.querySelector(`script[src="${scriptUrl}"]`)
    if (existingScript) {
      if (window.DocsAPI) return resolve()
      existingScript.addEventListener('load', resolve, { once: true })
      existingScript.addEventListener('error', () => reject(new Error('No se pudo cargar la API de ONLYOFFICE.')), { once: true })
      return undefined
    }
    const script = document.createElement('script')
    script.src = scriptUrl
    script.onload = resolve
    script.onerror = () => reject(new Error(`No se pudo cargar ${scriptUrl}`))
    document.body.appendChild(script)
    return undefined
  })
}
