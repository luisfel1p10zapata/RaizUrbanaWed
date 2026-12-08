import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';

import {
  AlertCircle,
  ArrowLeft,
  Check,
  ChevronDown,
  Edit,
  Info,
  LoaderCircle,
  Lock,
  LogOut,
  Mail,
  MapPin,
  Package,
  Phone,
  ShieldCheck,
  ShoppingBag,
  User,
  UserCheck,
  X,
} from 'lucide-react';

import AppAlert from '../../../components/ui/AppAlert';
import CambiarContrasena from './CambiarContrasena';

import {
  actualizarPerfil,
  cerrarSesion,
  esUsuarioAdministrativo,
  obtenerPerfil,
} from '../services/authService';
import { obtenerMisPedidos } from '../../ventas/services/ventasService';
import { formatoMoneda } from '../../../data/dataVentas';

import './perfil.css';

function obtenerIniciales(nombre) {
  return nombre
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((parte) => parte[0])
    .join('')
    .toUpperCase();
}

function validarFormulario(formulario, esEmpleado) {
  const errores = {};

  const campos = [
    ['nombres', 'Los nombres son obligatorios.'],
    ['apellidos', 'Los apellidos son obligatorios.'],
    ['telefono', 'El teléfono es obligatorio.'],
  ];

  if (!esEmpleado) {
    campos.push(['direccion', 'La dirección es obligatoria.']);
  }

  campos.forEach(([campo, mensaje]) => {
    if (!formulario[campo].trim()) {
      errores[campo] = mensaje;
    }
  });

  if (!esEmpleado && !formulario.genero) {
    errores.genero = 'Selecciona un género.';
  }

  return errores;
}

export default function Perfil() {
  const navigate = useNavigate();

  const [perfil, setPerfil] = useState(null);

  const [formulario, setFormulario] = useState({
    nombres: '',
    apellidos: '',
    telefono: '',
    direccion: '',
    genero: '',
  });

  const [editando, setEditando] = useState(false);
  const [tocados, setTocados] = useState({});

  const [intentoGuardar, setIntentoGuardar] =
    useState(false);

  const [cargando, setCargando] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const [cerrando, setCerrando] = useState(false);

  const [error, setError] = useState('');
  const [mensaje, setMensaje] = useState('');
  const [pedidos, setPedidos] = useState([]);
  const [cargandoPedidos, setCargandoPedidos] = useState(true);

  useEffect(() => {
    let activo = true;

    obtenerPerfil()
      .then((datos) => {
        if (!activo) return;

        setPerfil(datos);
      })
      .catch((err) => {
        if (!activo) return;

        if (err.status === 401) {
          navigate('/cuenta/inicio-sesion', {
            replace: true,
          });

          return;
        }

        setError(
          err.message ||
          'No fue posible cargar tu perfil.'
        );
      })
      .finally(() => {
        if (activo) {
          setCargando(false);
        }
      });

    obtenerMisPedidos({ page: 1, pageSize: 10 })
      .then((res) => {
        if (!activo) return;
        setPedidos(Array.isArray(res?.items) ? res.items : []);
      })
      .catch(() => {
        if (!activo) return;
        setPedidos([]);
      })
      .finally(() => {
        if (activo) {
          setCargandoPedidos(false);
        }
      });

    return () => {
      activo = false;
    };
  }, [navigate]);

  const esEmpleadoPerfil =
    perfil?.tipo_perfil === 'empleado' ||
    (Boolean(perfil?.id_empleado) && perfil?.rol !== 'Cliente');

  const errores = validarFormulario(formulario, esEmpleadoPerfil);

  const mostrarError = (campo) =>
    tocados[campo] || intentoGuardar
      ? errores[campo]
      : '';

  const cambiarCampo = (event) => {
    const { name, value } = event.target;

    setFormulario((actual) => ({
      ...actual,
      [name]: value,
    }));

    setTocados((actual) => ({
      ...actual,
      [name]: true,
    }));

    setError('');
    setMensaje('');
  };

  const comenzarEdicion = () => {
    if (!perfil) return;

    setFormulario({
      nombres: perfil.nombres || '',
      apellidos: perfil.apellidos || '',
      telefono: perfil.telefono || '',
      direccion: perfil.direccion || '',
      genero: perfil.genero || '',
    });

    setTocados({});
    setIntentoGuardar(false);
    setError('');
    setMensaje('');
    setEditando(true);
  };

  const cancelarEdicion = () => {
    if (guardando) return;

    setEditando(false);
    setError('');
    setTocados({});
    setIntentoGuardar(false);
  };

  const guardarCambios = async (event) => {
    event.preventDefault();

    if (guardando) return;

    setIntentoGuardar(true);
    setError('');
    setMensaje('');

    if (Object.keys(errores).length > 0) {
      return;
    }

    setGuardando(true);

    try {
      const payload = {
        nombres: formulario.nombres.trim(),
        apellidos: formulario.apellidos.trim(),
        telefono: formulario.telefono.trim(),
        direccion: formulario.direccion.trim(),
      };
      if (!esEmpleadoPerfil || formulario.genero) {
        payload.genero = formulario.genero || null;
      }

      const datos = await actualizarPerfil(payload);

      setPerfil(datos);
      setEditando(false);

      setMensaje(
        'Tus datos se actualizaron correctamente.'
      );
    } catch (err) {
      if (err.status === 401) {
        navigate('/cuenta/inicio-sesion', {
          replace: true,
        });

        return;
      }

      setError(
        err.message ||
        'No fue posible actualizar tu perfil.'
      );
    } finally {
      setGuardando(false);
    }
  };

  const handleLogout = async () => {
    if (cerrando) return;

    setCerrando(true);
    setError('');

    try {
      await cerrarSesion();

      navigate('/cuenta/inicio-sesion', {
        replace: true,
      });
    } catch {
      setError(
        'Se cerró la sesión en este navegador, pero no se pudo confirmar el cierre en el servidor.'
      );

      setPerfil(null);
    } finally {
      setCerrando(false);
    }
  };

  if (cargando) {
    return (
      <div className="profile-page-container">
        <div className="profile-state-card" role="status">
          <LoaderCircle
            className="profile-spinner"
            size={26}
            aria-hidden="true"
          />
          <p>Cargando tu perfil...</p>
        </div>
      </div>
    );
  }

  if (!perfil) {
    return (
      <div className="profile-page-container">
        <div className="profile-state-card profile-state-card--error">
          <AlertCircle size={26} aria-hidden="true" />

          <p role="alert">
            {error ||
              'No fue posible cargar tu perfil.'}
          </p>

          <Link
            to="/cuenta/inicio-sesion"
            className="profile-state-link"
          >
            Ir al inicio de sesión
          </Link>
        </div>
      </div>
    );
  }

  const nombreCompleto =
    `${perfil.nombres || ''} ${perfil.apellidos || ''}`.trim();

  const volverA = esUsuarioAdministrativo(perfil)
    ? '/dashboard'
    : '/inicio';

  // Datos que se muestran en modo lectura (solo presentación)
  const datosPersonales = [
    { Icono: User, etiqueta: 'Nombre completo', valor: nombreCompleto },
    { Icono: Mail, etiqueta: 'Correo electrónico', valor: perfil.correo },
    { Icono: Phone, etiqueta: 'Teléfono', valor: perfil.telefono || '—' },
    esEmpleadoPerfil
      ? { Icono: UserCheck, etiqueta: 'Cargo', valor: perfil.cargo || perfil.rol || '—' }
      : { Icono: UserCheck, etiqueta: 'Género', valor: perfil.genero || '—' },
    { Icono: MapPin, etiqueta: 'Dirección', valor: perfil.direccion || '—', completo: true },
  ];

  const datosCuenta = [
    { Icono: ShieldCheck, etiqueta: 'Rol', valor: perfil.rol },
    { Icono: Info, etiqueta: 'Estado de la cuenta', valor: perfil.estado, estado: true },
  ];

  const errorCampo = (campo) =>
    mostrarError(campo) ? (
      <small
        id={`perfil-${campo}-error`}
        className="profile-field-error"
      >
        <AlertCircle size={13} aria-hidden="true" />
        <span>{mostrarError(campo)}</span>
      </small>
    ) : null;

  const describir = (campo) =>
    mostrarError(campo) ? `perfil-${campo}-error` : undefined;

  return (
    <div className="profile-page-container">
      {error && (
        <AppAlert
          key={`error-${error}`}
          type="error"
          message={error}
          duration={3000}
          onClose={() => setError('')}
        />
      )}

      {mensaje && (
        <AppAlert
          key={`success-${mensaje}`}
          type="success"
          message={mensaje}
          duration={3000}
          onClose={() => setMensaje('')}
        />
      )}

      <div className="profile-shell">
        <div className="profile-main">
          <nav className="profile-topline" aria-label="Navegación del perfil">
            <Link
              to={volverA}
              className="profile-back-link"
            >
              <ArrowLeft size={15} aria-hidden="true" />

              <span>
                {volverA === '/dashboard'
                  ? 'Volver al Dashboard'
                  : 'Volver al inicio'}
              </span>
            </Link>

            <span className="profile-topline__crumb" aria-hidden="true">
              Mi cuenta
            </span>
          </nav>

          {/* Identidad, datos de la cuenta y cierre de sesión */}
          <header className="profile-hero">
            <div className="profile-hero__identity">
              <div
                className="profile-avatar-circle"
                aria-hidden="true"
              >
                {obtenerIniciales(nombreCompleto) || 'U'}
              </div>

              <div className="profile-user-info-main">
                <span className="profile-subtitle-tag">
                  Mi cuenta
                </span>

                <h1 className="profile-user-name">
                  {nombreCompleto}
                </h1>

                <span className="profile-user-email">
                  {perfil.correo}
                </span>
              </div>
            </div>

            <section
              className="profile-hero__account"
              aria-labelledby="perfil-cuenta-titulo"
            >
              <h2
                id="perfil-cuenta-titulo"
                className="profile-visually-hidden"
              >
                Datos de la cuenta
              </h2>

              <dl className="profile-stats">
                {datosCuenta.map(({ Icono, etiqueta, valor, estado }) => (
                  <div key={etiqueta} className="profile-stat">
                    <dt>
                      <Icono size={14} aria-hidden="true" />
                      {etiqueta}
                    </dt>

                    <dd className={estado ? 'profile-stat__estado' : undefined}>
                      {estado && (
                        <span className="profile-badge-dot" aria-hidden="true" />
                      )}
                      {valor}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>

            <button
              type="button"
              onClick={handleLogout}
              className="profile-logout-btn"
              disabled={cerrando}
            >
              {cerrando ? (
                <LoaderCircle
                  className="profile-spinner"
                  size={16}
                  aria-hidden="true"
                />
              ) : (
                <LogOut size={16} aria-hidden="true" />
              )}

              {cerrando
                ? 'Cerrando sesión...'
                : 'Cerrar sesión'}
            </button>
          </header>

          {/* Información personal: lectura y edición */}
          <section
            className="profile-details-card"
            aria-labelledby="perfil-info-titulo"
          >
            <div className="profile-details-header">
              <div className="profile-details-heading">
                <span className="profile-card-icon" aria-hidden="true">
                  <User size={18} />
                </span>

                <div>
                  <h2
                    id="perfil-info-titulo"
                    className="profile-details-title"
                  >
                    Información personal
                  </h2>

                  <p className="profile-details-desc">
                    {editando
                      ? 'Actualiza tus datos y guarda los cambios.'
                      : 'Datos asociados a tu cuenta de Raíz Urbana.'}
                  </p>
                </div>
              </div>

              {!editando && (
                <button
                  type="button"
                  className="profile-edit-btn"
                  onClick={comenzarEdicion}
                >
                  <Edit size={15} aria-hidden="true" />
                  Editar
                </button>
              )}
            </div>

            {editando ? (
              <form
                className="profile-edit-form"
                onSubmit={guardarCambios}
                onBlurCapture={(event) => {
                  const campo = event.target.name;

                  if (campo) {
                    setTocados((actual) => ({
                      ...actual,
                      [campo]: true,
                    }));
                  }
                }}
                aria-busy={guardando}
                noValidate
              >
                <div className="profile-edit-field">
                  <label htmlFor="perfil-nombres">
                    Nombres *
                  </label>

                  <input
                    id="perfil-nombres"
                    name="nombres"
                    value={formulario.nombres}
                    onChange={cambiarCampo}
                    maxLength={80}
                    autoComplete="given-name"
                    aria-invalid={Boolean(
                      mostrarError('nombres')
                    )}
                    aria-describedby={describir('nombres')}
                    required
                  />

                  {errorCampo('nombres')}
                </div>

                <div className="profile-edit-field">
                  <label htmlFor="perfil-apellidos">
                    Apellidos *
                  </label>

                  <input
                    id="perfil-apellidos"
                    name="apellidos"
                    value={formulario.apellidos}
                    onChange={cambiarCampo}
                    maxLength={80}
                    autoComplete="family-name"
                    aria-invalid={Boolean(
                      mostrarError('apellidos')
                    )}
                    aria-describedby={describir('apellidos')}
                    required
                  />

                  {errorCampo('apellidos')}
                </div>

                <div className="profile-edit-field">
                  <label htmlFor="perfil-telefono">
                    Teléfono *
                  </label>

                  <input
                    id="perfil-telefono"
                    name="telefono"
                    type="tel"
                    value={formulario.telefono}
                    onChange={cambiarCampo}
                    maxLength={20}
                    autoComplete="tel"
                    aria-invalid={Boolean(
                      mostrarError('telefono')
                    )}
                    aria-describedby={describir('telefono')}
                    required
                  />

                  {errorCampo('telefono')}
                </div>

                {!esEmpleadoPerfil && (
                  <div className="profile-edit-field">
                    <label htmlFor="perfil-genero">
                      Género *
                    </label>

                    <div className="profile-select-wrap">
                      <select
                        id="perfil-genero"
                        name="genero"
                        value={formulario.genero}
                        onChange={cambiarCampo}
                        aria-invalid={Boolean(
                          mostrarError('genero')
                        )}
                        aria-describedby={describir('genero')}
                        required
                      >
                        <option value="">
                          Seleccionar
                        </option>

                        <option value="Masculino">
                          Masculino
                        </option>

                        <option value="Femenino">
                          Femenino
                        </option>

                        <option value="Otro">
                          Otro
                        </option>
                      </select>

                      <ChevronDown
                        className="profile-select-chevron"
                        size={16}
                        aria-hidden="true"
                      />
                    </div>

                    {errorCampo('genero')}
                  </div>
                )}

                <div className="profile-edit-field profile-edit-field--full">
                  <label htmlFor="perfil-direccion">
                    {esEmpleadoPerfil ? 'Dirección' : 'Dirección *'}
                  </label>

                  <input
                    id="perfil-direccion"
                    name="direccion"
                    value={formulario.direccion}
                    onChange={cambiarCampo}
                    maxLength={100}
                    autoComplete="street-address"
                    aria-invalid={Boolean(
                      mostrarError('direccion')
                    )}
                    aria-describedby={describir('direccion')}
                    required={!esEmpleadoPerfil}
                  />

                  {errorCampo('direccion')}
                </div>

                <div className="profile-edit-footer">
                  <p className="profile-edit-note">
                    <Lock size={14} aria-hidden="true" />
                    <span>
                      El correo, el rol y el estado de la cuenta
                      no se modifican desde este formulario.
                    </span>
                  </p>

                  <div className="profile-edit-actions">
                    <button
                      type="button"
                      className="profile-cancel-btn"
                      onClick={cancelarEdicion}
                      disabled={guardando}
                    >
                      <X size={15} aria-hidden="true" />
                      Cancelar
                    </button>

                    <button
                      type="submit"
                      className="profile-save-btn"
                      disabled={guardando}
                    >
                      {guardando ? (
                        <LoaderCircle
                          className="profile-spinner"
                          size={16}
                          aria-hidden="true"
                        />
                      ) : (
                        <Check size={16} aria-hidden="true" />
                      )}

                      {guardando
                        ? 'Guardando...'
                        : 'Guardar cambios'}
                    </button>
                  </div>
                </div>
              </form>
            ) : (
              <dl className="profile-info-list">
                {datosPersonales.map(
                  ({ Icono, etiqueta, valor, completo }) => (
                    <div
                      key={etiqueta}
                      className={`profile-info-item${completo ? ' profile-info-item--full' : ''}`}
                    >
                      <div
                        className="profile-info-icon-box"
                        aria-hidden="true"
                      >
                        <Icono size={17} />
                      </div>

                      <div className="profile-info-text">
                        <dt className="profile-info-label">
                          {etiqueta}
                        </dt>

                        <dd className="profile-info-value">
                          {valor}
                        </dd>
                      </div>
                    </div>
                  )
                )}
              </dl>
            )}
          </section>

          {/* Mis pedidos */}
          <section
            className="profile-details-card"
            aria-labelledby="perfil-pedidos-titulo"
          >
            <div className="profile-details-header">
              <div className="profile-details-heading">
                <span className="profile-card-icon" aria-hidden="true">
                  <ShoppingBag size={18} />
                </span>

                <div>
                  <h2
                    id="perfil-pedidos-titulo"
                    className="profile-details-title"
                  >
                    Mis pedidos
                  </h2>

                  <p className="profile-details-desc">
                    Historial de compras realizadas con tu cuenta en Raíz Urbana.
                  </p>
                </div>
              </div>
            </div>

            {cargandoPedidos ? (
              <div className="profile-orders-empty">
                <LoaderCircle className="profile-spinner" size={18} aria-hidden="true" />
                <span>Cargando tus pedidos...</span>
              </div>
            ) : pedidos.length === 0 ? (
              <div className="profile-orders-empty">
                <Package size={20} aria-hidden="true" />
                <span>Aún no tienes pedidos registrados con esta cuenta.</span>
              </div>
            ) : (
              <div className="profile-orders-list">
                {pedidos.map((pedido) => (
                  <article key={pedido.id} className="profile-order-card">
                    <div className="profile-order-top">
                      <div>
                        <strong className="profile-order-code">
                          Pedido #{pedido.codigo}
                        </strong>
                        <span className="profile-order-date">
                          {pedido.fecha} · {pedido.metodoPago}
                        </span>
                      </div>

                      <div className="profile-order-badges">
                        <span className={`profile-order-status profile-order-status--${String(pedido.estadoVenta || '').toLowerCase()}`}>
                          {pedido.estadoVenta}
                        </span>
                        <strong className="profile-order-total">
                          {formatoMoneda(pedido.total)}
                        </strong>
                      </div>
                    </div>

                    {Array.isArray(pedido.items) && pedido.items.length > 0 && (
                      <ul className="profile-order-items">
                        {pedido.items.map((it, idx) => (
                          <li key={it.idDetVenta ?? idx}>
                            <span>
                              {it.producto?.nombre} ({it.talla}, {it.color}) × {it.cantidad}
                            </span>
                            <strong>{formatoMoneda(it.subtotal)}</strong>
                          </li>
                        ))}
                      </ul>
                    )}
                  </article>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Seguridad: componente existente CambiarContrasena */}
        <aside className="profile-security-column">
          <CambiarContrasena />
        </aside>
      </div>
    </div>
  );
}
