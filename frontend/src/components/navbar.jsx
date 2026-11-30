import { useLocation, useNavigate } from 'react-router-dom'
import buenGobiernoLogo from '../assets/Buen_gobierno_colores.svg'

export default function NavbarGobMX() {
  const navigate = useNavigate()
  const location = useLocation()
  const isAuthenticated = Boolean(localStorage.getItem('token'))
  const isLoginPage = location.pathname === '/login' || location.pathname === '/'

  function handleSessionAction() {
    if (isAuthenticated) {
      localStorage.removeItem('token')
      localStorage.removeItem('user')
      navigate('/login', { replace: true })
      return
    }
    navigate('/login')
  }

  return (
    <section className="subheader">
      <div className="subheader__contenedor container">
        <img className="subheader__logo" src={buenGobiernoLogo} alt="Buen Gobierno" />
        <details className="mexico__details navHeader__details">
          <summary className="mexico__summary"><span className="mexico__span">Menú</span></summary>
        </details>
        {!isLoginPage && <div className="iniciarSesion">
          <a type="button" onClick={handleSessionAction} className="iniciarSesion__a cta session-button">
            <span className="iniciarSesion__txt">{isAuthenticated ? 'Cerrar sesión' : 'Iniciar sesión'}</span>
          </a>
        </div>}
      </div>
    </section>
  )
}
