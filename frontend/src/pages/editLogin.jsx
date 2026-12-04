import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import HeaderGobMX from '../components/HeaderGobMx'
import NavbarGobMX from '../components/navbar'
import FooterGobMX from '../components/footer'
import { login } from '../services/authService'
import '../App.css'

export default function EditLogin() {
  const navigate = useNavigate()
  const [correo, setCorreo] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  async function handleSubmit(event) {
    event.preventDefault()
    setError('')
    setSubmitting(true)
    try {
      const result = await login(correo.trim(), password)
      localStorage.setItem('token', result.token)
      localStorage.setItem('user', JSON.stringify(result.user))
      navigate('/admin', { replace: true, state: { user: result.user } })
    } catch (cause) {
      setError(cause.message || 'No se pudo iniciar sesión.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="login-page">
      <HeaderGobMX />
      <NavbarGobMX />
      <main className="login-container">
        <section className="login-card">
          <h1>Acceso al editor</h1>
          <p>Ingresa con tu cuenta para colaborar en documentos.</p>
          {error && <div className="login-error-alert" role="alert">{error}</div>}
          <form onSubmit={handleSubmit} className="login-form">
            <label htmlFor="correo">Correo electrónico</label>
            <input id="correo" name="correo" type="email" autoComplete="username" required value={correo} onChange={(event) => setCorreo(event.target.value)} />
            <label htmlFor="password">Contraseña</label>
            <div className="password-input-wrapper">
              <input id="password" name="password" type={showPassword ? 'text' : 'password'} autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} />
              <button
                type="button"
                className="password-visibility-button"
                onClick={() => setShowPassword((visible) => !visible)}
                aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                aria-pressed={showPassword}
              >
                <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                  {showPassword ? (
                    <>
                      <path d="M3 3l18 18M10.6 10.6a2 2 0 0 0 2.8 2.8M9.9 5.2A10.8 10.8 0 0 1 12 5c5.2 0 9 5.5 9 7s-1.1 3-3.1 4.6M6.2 6.2C4.1 7.7 3 10.3 3 12c0 1.5 3.8 7 9 7 1.1 0 2.1-.2 3-.6" />
                    </>
                  ) : (
                    <path d="M3 12s3.8-7 9-7 9 5.5 9 7-3.8 7-9 7-9-5.5-9-7Z M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z" />
                  )}
                </svg>
              </button>
            </div>
            <button type="submit" disabled={submitting}>{submitting ? 'Validando…' : 'Iniciar sesión'}</button>
          </form>
        </section>
      </main>
      <FooterGobMX />
    </div>
  )
}
