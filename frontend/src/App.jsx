import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import EditLogin from './pages/editLogin'
import EditDocumento from './pages/editDocumento'

function RequireSession({ children }) {
  return localStorage.getItem('token') ? children : <Navigate to="/login" replace />
}

function GuestOnly({ children }) {
  return localStorage.getItem('token') ? <Navigate to="/admin" replace /> : children
}

function App() {
  return (
    <BrowserRouter basename={import.meta.env.BASE_URL === '/' ? undefined : import.meta.env.BASE_URL.replace(/\/$/, '')}>
      <Routes>
        <Route path="/login" element={<GuestOnly><EditLogin /></GuestOnly>} />
        <Route path="/" element={<GuestOnly><EditLogin /></GuestOnly>} />
        <Route path="/admin" element={<RequireSession><EditDocumento /></RequireSession>} />
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    </BrowserRouter>
  )
}

export default App
