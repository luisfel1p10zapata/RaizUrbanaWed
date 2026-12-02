import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Mail,
  ArrowLeft,
  ArrowRight,
  AlertCircle,
  CheckCircle2,
  LoaderCircle,
} from 'lucide-react';

import InterruptorTema from '../../../components/ui/InterruptorTema';
import LogoRaizUrbana from '../../../components/ui/LogoRaizUrbana';
import { apiRequest } from '../../../utils/apiClient';
import './recuperarcontraseña.css';

export default function RecuperarContrasena() {
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  /*
   * El tema se aplica con CSS a partir de <html data-theme>, que escribe
   * useTheme a través de InterruptorTema (igual que inicio de sesión).
   */

  // Se conserva la lógica original de recuperación.
  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setMessage('');
    setLoading(true);

    try {
      const data = await apiRequest('auth', '/recuperar-contrasena', {
        method: 'POST',
        body: JSON.stringify({ correo: email }),
      });

      setMessage(
        data?.message ||
        'Se ha enviado un enlace de recuperación a tu correo electrónico.'
      );
    } catch (err) {
      setError(
        err.message || 'Error al conectar con el servidor de Python.'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="ru-recovery">
      {/* Mismas fotos que inicio de sesión; ambas montadas para cruzarlas sin parpadeo */}
      <div className="ru-recovery__background" aria-hidden="true">
        <div className="ru-recovery__photo ru-recovery__photo--claro" />
        <div className="ru-recovery__photo ru-recovery__photo--oscuro" />
      </div>

      <section
        className="ru-recovery__layout"
        aria-label="Recuperación de contraseña"
      >
        <aside className="ru-recovery__visual">
          <div className="ru-recovery__topbar">
            <Link
              to="/inicio"
              className="ru-recovery__brand"
              aria-label="Ir al inicio de Raíz Urbana"
            >
              <span>RAÍZ URBANA</span>
              <span className="ru-recovery__brand-line" aria-hidden="true" />
            </Link>

            <div className="ru-recovery__theme">
              <InterruptorTema />
            </div>
          </div>

          <div className="ru-recovery__hero">
            <h1>
              Recupera tu acceso,
              <br />
              <em>sigue tu estilo.</em>
            </h1>

            <span className="ru-recovery__hero-line" aria-hidden="true" />

            <p>
              Te ayudamos a volver a tu cuenta de Raíz Urbana
              de forma segura.
            </p>
          </div>
        </aside>

        <div className="ru-recovery__panel">
          <div className="ru-recovery__card">
            <div className="ru-recovery__logo-row">
              <span className="ru-recovery__logo-line" aria-hidden="true" />

              <Link
                to="/inicio"
                className="ru-recovery__logo"
                aria-label="Ir al inicio de Raíz Urbana"
                title="Ir al inicio"
              >
                <LogoRaizUrbana alt="" />
              </Link>

              <span className="ru-recovery__logo-line" aria-hidden="true" />
            </div>

            <header className="ru-recovery__heading">
              <h2>Recuperar contraseña</h2>

              <p>
                Te enviaremos un enlace para restablecer
                tu contraseña.
              </p>
            </header>

            {error && (
              <div
                className="ru-recovery__alert ru-recovery__alert--error"
                role="alert"
              >
                <AlertCircle size={18} aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}

            {message && (
              <div
                className="ru-recovery__alert ru-recovery__alert--success"
                role="status"
              >
                <CheckCircle2 size={18} aria-hidden="true" />
                <span>{message}</span>
              </div>
            )}

            <form
              onSubmit={handleSubmit}
              className="ru-recovery__form"
              aria-busy={loading}
            >
              <div className="ru-recovery__field">
                <label htmlFor="ru-recovery-email">
                  <Mail size={18} aria-hidden="true" />
                  <span>Correo electrónico</span>
                </label>

                <input
                  id="ru-recovery-email"
                  name="email"
                  type="email"
                  placeholder="tu@correo.com"
                  autoComplete="email"
                  autoCapitalize="none"
                  spellCheck={false}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>

              <button
                type="submit"
                className="ru-recovery__submit"
                disabled={loading}
              >
                <span>
                  {loading
                    ? 'Enviando...'
                    : 'Enviar enlace de recuperación'}
                </span>

                {loading ? (
                  <LoaderCircle
                    className="ru-recovery__spinner"
                    size={18}
                    aria-hidden="true"
                  />
                ) : (
                  <ArrowRight size={18} aria-hidden="true" />
                )}
              </button>
            </form>

            <Link
              to="/cuenta/inicio-sesion"
              className="ru-recovery__login-link"
            >
              <ArrowLeft size={16} aria-hidden="true" />
              <span>Volver al inicio de sesión</span>
            </Link>
          </div>
        </div>
      </section>
    </main>
  );
}
