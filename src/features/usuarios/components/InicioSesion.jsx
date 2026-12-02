import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';

import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Eye,
  EyeOff,
  Gem,
  LoaderCircle,
  Lock,
  Mail,
  Shirt,
  ShoppingBag,
  Sparkles,
} from 'lucide-react';

import InterruptorTema from '../../../components/ui/InterruptorTema';
import LogoRaizUrbana from '../../../components/ui/LogoRaizUrbana';
import { iniciarSesion } from '../services/authService';
import {
  consumirRetornoAuth,
  esRutaCheckout,
  esRutaInternaSegura,
  guardarRetornoAuth,
  leerCarritoLocal,
  limpiarRetornoAuth,
  obtenerRetornoAuth,
  sincronizarCarritoLocalConServidor,
} from '../../ventas/utils/carritoStorage';

import './iniciosesion.css';

export default function InicioSesion() {
  const [showPassword, setShowPassword] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const navigate = useNavigate();
  const location = useLocation();

  /*
   * El tema se aplica con CSS a partir de <html data-theme>, que es lo que
   * escribe useTheme (a través de InterruptorTema). Así el logo y la imagen
   * de fondo cambian al instante, igual que en la landing.
   */

  const destinoDesdeState = esRutaInternaSegura(location.state?.desde)
    ? location.state.desde
    : '';
  const destinoRetorno = destinoDesdeState || obtenerRetornoAuth();
  const vieneDelCarrito =
    esRutaCheckout(destinoRetorno) ||
    Boolean(location.state?.motivoCarrito);
  const cantidadCarritoLocal = leerCarritoLocal().reduce(
    (acc, item) => acc + Number(item.cantidad || 0),
    0
  );

  useEffect(() => {
    if (destinoDesdeState) {
      guardarRetornoAuth(destinoDesdeState);
    }
  }, [destinoDesdeState]);

  const handleSubmit = async (event) => {
    event.preventDefault();

    if (loading) return;

    setError('');
    setLoading(true);

    try {
      const usuario = await iniciarSesion(email, password);

      // Fusionar de inmediato el carrito del visitante con el carrito en BD respetando stock
      const resultadoSync = await sincronizarCarritoLocalConServidor().catch(
        () => null
      );

      const rutaGuardada = consumirRetornoAuth();
      const rutaDestino = destinoDesdeState || rutaGuardada;

      if (rutaDestino && esRutaInternaSegura(rutaDestino)) {
        const estadoNavegacion = esRutaCheckout(rutaDestino)
          ? {
              abrirCheckout: true,
              resumenSync: resultadoSync
                ? {
                    ajustadosPorStock: resultadoSync.ajustadosPorStock || [],
                    agotados: resultadoSync.agotados || [],
                  }
                : null,
            }
          : undefined;
        navigate(rutaDestino, { replace: true, state: estadoNavegacion });
        return;
      }

      const esAdministrativo =
        usuario.rol === 'Administrador' ||
        usuario.rol === 'Empleado';

      const tieneDashboard =
        Array.isArray(usuario.permisos) &&
        usuario.permisos.includes('Dashboard');

      if (esAdministrativo && tieneDashboard) {
        navigate('/dashboard', { replace: true });
      } else {
        navigate('/inicio', { replace: true });
      }
    } catch (err) {
      setError(
        err.message ||
        'No se pudo iniciar sesión. Inténtalo nuevamente.'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="ru-login">
      {/* Las dos fotos se montan siempre: ambas se precargan y el cambio
          de tema solo cruza su opacidad, sin parpadeos */}
      <div className="ru-login__background" aria-hidden="true">
        <div className="ru-login__photo ru-login__photo--claro" />
        <div className="ru-login__photo ru-login__photo--oscuro" />
      </div>
      <div className="ru-login__corner ru-login__corner--top" aria-hidden="true" />
      <div className="ru-login__corner ru-login__corner--bottom" aria-hidden="true" />

      <section
        className="ru-login__layout"
        aria-label="Acceso a Raíz Urbana"
      >
        <aside className="ru-login__visual">
          <div className="ru-login__topbar">
            <Link
              to="/inicio"
              className="ru-login__brand"
              aria-label="Ir al inicio de Raíz Urbana"
              onClick={() => limpiarRetornoAuth()}
            >
              <span>RAÍZ URBANA</span>
              <span className="ru-login__brand-line" aria-hidden="true" />
            </Link>

            <div className="ru-login__theme">
              <InterruptorTema />
            </div>
          </div>

          <div className="ru-login__hero">
            <h1>
              Viste tu esencia,
              <br />
              <em>expresa tu estilo.</em>
            </h1>

            <span className="ru-login__hero-line" aria-hidden="true" />

            <div className="ru-login__categories">
              <div className="ru-login__category">
                <Shirt size={30} strokeWidth={1.25} aria-hidden="true" />
                <span>Ropa</span>
              </div>

              <div className="ru-login__category">
                <Gem size={30} strokeWidth={1.25} aria-hidden="true" />
                <span>Accesorios</span>
              </div>

              <div className="ru-login__category">
                <Sparkles size={30} strokeWidth={1.25} aria-hidden="true" />
                <span>Estilo urbano</span>
              </div>
            </div>
          </div>
        </aside>

        <div className="ru-login__panel">
          <div className="ru-login__card">
            <div className="ru-login__card-content">
              <div className="ru-login__logo-row">
                <span className="ru-login__logo-line" aria-hidden="true" />

                <Link
                  to="/inicio"
                  className="ru-login__logo"
                  aria-label="Ir al inicio de Raíz Urbana"
                  title="Ir al inicio"
                  onClick={() => limpiarRetornoAuth()}
                >
                  <LogoRaizUrbana alt="" />
                </Link>

                <span className="ru-login__logo-line" aria-hidden="true" />
              </div>

              <header className="ru-login__heading">
                <h2>Bienvenido de nuevo</h2>
                <p>Inicia sesión y descubre tu estilo</p>
              </header>

              {vieneDelCarrito && (
                <div
                  role="status"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '10px',
                    padding: '12px 14px',
                    marginBottom: '16px',
                    borderRadius: '10px',
                    border: '1px solid var(--ru-border)',
                    background: 'var(--ru-input)',
                    color: 'var(--ru-ink)',
                    fontSize: '13px',
                    lineHeight: 1.45,
                  }}
                >
                  <ShoppingBag size={18} style={{ flexShrink: 0 }} aria-hidden="true" />
                  <span>
                    {cantidadCarritoLocal > 0
                      ? `Inicia sesión o regístrate para finalizar tu compra. Conservaremos ${cantidadCarritoLocal} producto${cantidadCarritoLocal !== 1 ? 's' : ''} de tu carrito.`
                      : 'Inicia sesión o regístrate para finalizar tu compra. Tus productos del carrito se conservarán.'}
                  </span>
                </div>
              )}

              {error && (
                <div
                  id="ru-login-error"
                  className="ru-login__error"
                  role="alert"
                >
                  <AlertCircle size={18} aria-hidden="true" />
                  <span>{error}</span>
                </div>
              )}

              <form
                className="ru-login__form"
                onSubmit={handleSubmit}
                aria-busy={loading}
                aria-describedby={error ? 'ru-login-error' : undefined}
              >
                <div className="ru-login__field">
                  <label htmlFor="ru-login-email">
                    <Mail size={18} aria-hidden="true" />
                    <span>Correo electrónico</span>
                  </label>

                  <input
                    id="ru-login-email"
                    name="email"
                    type="email"
                    placeholder="ejemplo@correo.com"
                    autoComplete="username"
                    autoCapitalize="none"
                    spellCheck={false}
                    value={email}
                    onChange={(event) => {
                      setEmail(event.target.value);
                      setError('');
                    }}
                    required
                  />
                </div>

                <div className="ru-login__field">
                  <label htmlFor="ru-login-password">
                    <Lock size={18} aria-hidden="true" />
                    <span>Contraseña</span>
                  </label>

                  <div className="ru-login__password-wrap">
                    <input
                      id="ru-login-password"
                      name="password"
                      type={showPassword ? 'text' : 'password'}
                      placeholder="Ingresa tu contraseña"
                      autoComplete="current-password"
                      value={password}
                      onChange={(event) => {
                        setPassword(event.target.value);
                        setError('');
                      }}
                      required
                    />

                    <button
                      type="button"
                      className="ru-login__toggle"
                      onClick={() => setShowPassword((value) => !value)}
                      aria-label={
                        showPassword
                          ? 'Ocultar contraseña'
                          : 'Mostrar contraseña'
                      }
                      aria-pressed={showPassword}
                      aria-controls="ru-login-password"
                    >
                      {showPassword ? (
                        <EyeOff size={20} aria-hidden="true" />
                      ) : (
                        <Eye size={20} aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </div>

                <div className="ru-login__options">
                  <Link to="/cuenta/recuperar-contrasena">
                    ¿Olvidaste tu contraseña?
                  </Link>
                </div>

                <button
                  type="submit"
                  className="ru-login__submit"
                  disabled={loading}
                >
                  <span>
                    {loading ? 'Iniciando sesión...' : 'Iniciar sesión'}
                  </span>

                  {loading ? (
                    <LoaderCircle
                      className="ru-login__spinner"
                      size={20}
                      aria-hidden="true"
                    />
                  ) : (
                    <ArrowRight size={20} aria-hidden="true" />
                  )}
                </button>
              </form>

              <p className="ru-login__register">
                ¿No tienes una cuenta?{' '}
                <Link
                  to="/cuenta/registro"
                  state={
                    destinoRetorno
                      ? { desde: destinoRetorno, motivoCarrito: vieneDelCarrito }
                      : undefined
                  }
                >
                  Regístrate
                </Link>
              </p>

              <Link
                className="ru-login__back"
                to="/inicio"
                onClick={() => limpiarRetornoAuth()}
              >
                <ArrowLeft size={16} aria-hidden="true" />
                <span>Volver al inicio</span>
              </Link>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}