import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  Bell,
  CheckCheck,
  History,
  CreditCard,
  Factory,
  Inbox,
  PackageCheck,
  ShoppingBag,
  X,
} from 'lucide-react';

import AppAlert from '../ui/AppAlert';
import {
  marcarNotificacionLeida,
  marcarTodasNotificacionesLeidas,
  obtenerNotificaciones,
} from '../../services/notificacionesService';
import { obtenerToken } from '../../features/usuarios/services/authService';
import './NotificacionesBell.css';

const POLL_INTERVAL_MS = 20000;
const LIMITE_LEIDAS = 100;

const TIPO_META = {
  venta_nueva: {
    label: 'Venta nueva',
    icon: ShoppingBag,
    tone: 'success',
  },
  venta_sin_stock: {
    label: 'Urgente: venta sin stock',
    icon: AlertTriangle,
    tone: 'danger',
  },
  // Tipo antiguo: ya no se generan (una venta solo existe si está pagada)
  pago_pendiente: {
    label: 'Pago pendiente',
    icon: CreditCard,
    tone: 'warning',
  },
  asignacion_produccion: {
    label: 'Producción',
    icon: Factory,
    tone: 'info',
  },
  estado_pedido: {
    label: 'Estado de pedido',
    icon: PackageCheck,
    tone: 'success',
  },
  stock_bajo: {
    label: 'Stock bajo',
    icon: AlertTriangle,
    tone: 'danger',
  },
  stockminimo: {
    label: 'Stock bajo',
    icon: AlertTriangle,
    tone: 'danger',
  },
};

function normalizarTexto(valor) {
  return String(valor || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function esRolCliente(currentUser) {
  return normalizarTexto(currentUser?.rol) === 'cliente';
}

function formatearTiempoRelativo(fechaIso) {
  if (!fechaIso) return '';
  const fecha = new Date(fechaIso);
  if (Number.isNaN(fecha.getTime())) return '';

  const diffSeg = Math.max(0, Math.floor((Date.now() - fecha.getTime()) / 1000));
  if (diffSeg < 60) return 'Hace unos segundos';
  const diffMin = Math.floor(diffSeg / 60);
  if (diffMin < 60) return `Hace ${diffMin} min`;
  const diffHoras = Math.floor(diffMin / 60);
  if (diffHoras < 24) return `Hace ${diffHoras} h`;
  const diffDias = Math.floor(diffHoras / 24);
  if (diffDias === 1) return 'Ayer';
  if (diffDias < 7) return `Hace ${diffDias} días`;

  return new Intl.DateTimeFormat('es-CO', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(fecha);
}

function tienePermiso(permisos, objetivo) {
  if (!Array.isArray(permisos)) return false;
  const objNorm = normalizarTexto(objetivo);
  return permisos.some((p) => {
    const pNorm = normalizarTexto(p);
    return pNorm === objNorm || pNorm === 'acceso total';
  });
}

function notificacionPermitidaParaUsuario(notif, currentUser) {
  const tipo = normalizarTexto(notif?.tipo);
  if (!tipo) return false;

  if (tipo === 'estado_pedido') {
    return true;
  }

  if (esRolCliente(currentUser)) {
    return false;
  }

  const permisos = currentUser?.permisos || [];
  const mensaje = normalizarTexto(notif?.mensaje);

  if (tipo === 'venta_nueva' || tipo === 'venta_sin_stock' || tipo === 'pago_pendiente') {
    return tienePermiso(permisos, 'Ventas');
  }

  if (tipo === 'asignacion_produccion') {
    return (
      tienePermiso(permisos, 'Orden de Produccion') ||
      tienePermiso(permisos, 'Produccion')
    );
  }

  if (tipo === 'stock_bajo' || tipo === 'stockminimo') {
    if (tipo === 'stockminimo' || mensaje.includes('insumo')) {
      return (
        tienePermiso(permisos, 'Insumos') ||
        tienePermiso(permisos, 'Control de Existencias') ||
        tienePermiso(permisos, 'Inventario')
      );
    }
    if (mensaje.includes('producto')) {
      return (
        tienePermiso(permisos, 'Productos') ||
        tienePermiso(permisos, 'Producto Variante') ||
        tienePermiso(permisos, 'Control de Existencias') ||
        tienePermiso(permisos, 'Inventario')
      );
    }
    return (
      tienePermiso(permisos, 'Productos') ||
      tienePermiso(permisos, 'Insumos') ||
      tienePermiso(permisos, 'Control de Existencias') ||
      tienePermiso(permisos, 'Inventario')
    );
  }

  return tienePermiso(permisos, 'Notificaciones');
}

function obtenerSubtituloNotificaciones(currentUser) {
  if (esRolCliente(currentUser)) {
    return 'Revisa las actualizaciones recientes de tus pedidos';
  }

  const permisos = currentUser?.permisos || [];
  const areas = [];

  if (tienePermiso(permisos, 'Ventas')) areas.push('ventas');
  if (
    tienePermiso(permisos, 'Orden de Produccion') ||
    tienePermiso(permisos, 'Produccion')
  ) {
    areas.push('producción');
  }
  areas.push('pedidos');
  if (
    tienePermiso(permisos, 'Productos') ||
    tienePermiso(permisos, 'Insumos') ||
    tienePermiso(permisos, 'Control de Existencias') ||
    tienePermiso(permisos, 'Inventario')
  ) {
    areas.push('inventario');
  }

  if (areas.length <= 1) {
    return 'Revisa tus alertas y actualizaciones recientes';
  }

  const ultima = areas.pop();
  const conector = ultima.startsWith('i') ? ' e ' : ' y ';
  return `Revisa alertas recientes de ${areas.join(', ')}${conector}${ultima}`;
}

function resolverRutaDestino(notif, currentUser, pathname) {
  if (!notificacionPermitidaParaUsuario(notif, currentUser)) {
    return null;
  }

  const permisos = currentUser?.permisos || [];
  const tipo = normalizarTexto(notif?.tipo);
  const mensaje = normalizarTexto(notif?.mensaje);

  if (tipo === 'venta_nueva' || tipo === 'venta_sin_stock' || tipo === 'pago_pendiente') {
    return tienePermiso(permisos, 'Ventas') ? '/ventas' : null;
  }

  if (tipo === 'asignacion_produccion') {
    return tienePermiso(permisos, 'Orden de Produccion') ||
      tienePermiso(permisos, 'Produccion')
      ? '/procesos/produccion'
      : null;
  }

  if (tipo === 'stock_bajo' || tipo === 'stockminimo') {
    if (
      (tipo === 'stockminimo' || mensaje.includes('insumo')) &&
      tienePermiso(permisos, 'Insumos')
    ) {
      return '/inventario/insumos';
    }
    if (tienePermiso(permisos, 'Productos')) {
      return '/productos';
    }
    if (tienePermiso(permisos, 'Insumos')) {
      return '/inventario/insumos';
    }
    return null;
  }

  if (tipo === 'estado_pedido') {
    if (esRolCliente(currentUser)) {
      return '/cuenta/perfil';
    }
    const enPortalCliente = pathname === '/inicio' || pathname.startsWith('/cuenta');
    if (!enPortalCliente && tienePermiso(permisos, 'Ventas')) {
      return '/ventas';
    }
    return '/cuenta/perfil';
  }

  return null;
}

function obtenerMaxIdNoLeida(lista) {
  return lista.reduce((maxId, item) => {
    if (!item.leida && Number(item.id) > maxId) {
      return Number(item.id);
    }
    return maxId;
  }, 0);
}

function construirMensajeAlerta(total) {
  return total === 1
    ? 'Tienes 1 notificación pendiente por revisar.'
    : `Tienes ${total} notificaciones pendientes por revisar.`;
}

export default function NotificacionesBell({
  variant = 'navbar',
  collapsed = false,
  currentUser = null,
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const inFlightRef = useRef(false);
  const inicializadoRef = useRef(false);
  const ultimoIdAlertadoRef = useRef(0);
  const ultimoTotalRef = useRef(0);

  const [open, setOpen] = useState(false);
  const [items, setItems] = useState([]);
  const [totalNoLeidas, setTotalNoLeidas] = useState(0);
  const [cargando, setCargando] = useState(false);
  const [marcandoTodas, setMarcandoTodas] = useState(false);
  const [error, setError] = useState('');
  const [alertaPendiente, setAlertaPendiente] = useState(null);
  // Vista del modal: 'nuevas' (sin leer) o 'leidas' (historial del mes)
  const [vista, setVista] = useState('nuevas');
  const [itemsLeidos, setItemsLeidos] = useState([]);
  const [totalLeidas, setTotalLeidas] = useState(0);
  const [cargandoLeidas, setCargandoLeidas] = useState(false);
  const [errorLeidas, setErrorLeidas] = useState('');

  const userId = currentUser?.id ?? currentUser?.idUsuario ?? null;
  const autenticado = Boolean(currentUser && obtenerToken());
  const modalAbierto = autenticado && open;

  const cerrarAlerta = useCallback(() => {
    setAlertaPendiente(null);
  }, []);

  const evaluarAlertaPendiente = useCallback((res) => {
    const noLeidas = Number(res.totalNoLeidas || 0);
    const maxIdNoLeida = obtenerMaxIdNoLeida(res.items || []);

    if (noLeidas <= 0) {
      ultimoTotalRef.current = 0;
      inicializadoRef.current = true;
      return;
    }

    const esPrimeraCarga = !inicializadoRef.current;
    const llegaronNuevas =
      maxIdNoLeida > ultimoIdAlertadoRef.current ||
      noLeidas > ultimoTotalRef.current;

    if (esPrimeraCarga || llegaronNuevas) {
      setAlertaPendiente({
        key: `${Date.now()}-${noLeidas}-${maxIdNoLeida}`,
        message: construirMensajeAlerta(noLeidas),
      });
    }

    inicializadoRef.current = true;
    ultimoIdAlertadoRef.current = Math.max(ultimoIdAlertadoRef.current, maxIdNoLeida);
    ultimoTotalRef.current = noLeidas;
  }, []);

  const filtrarRespuesta = useCallback(
    (res) => {
      const listaOriginal = Array.isArray(res?.items) ? res.items : [];
      const filtradas = listaOriginal.filter((item) =>
        notificacionPermitidaParaUsuario(item, currentUser)
      );
      const descartadasNoLeidas = listaOriginal.filter(
        (item) => !item.leida && !notificacionPermitidaParaUsuario(item, currentUser)
      ).length;
      const totalSeguro =
        filtradas.length === listaOriginal.length
          ? Number(res?.totalNoLeidas || 0)
          : Math.max(0, Number(res?.totalNoLeidas || 0) - descartadasNoLeidas);

      return {
        items: filtradas,
        totalNoLeidas: totalSeguro,
        totalLeidas: Number(res?.totalLeidas || 0),
      };
    },
    [currentUser]
  );

  const cargarNotificaciones = useCallback(
    async ({ silencioso = true } = {}) => {
      if (!autenticado || inFlightRef.current) return;
      inFlightRef.current = true;
      if (!silencioso) setCargando(true);

      try {
        const res = filtrarRespuesta(
          await obtenerNotificaciones({ limite: 30, offset: 0, estado: 'no_leidas' })
        );
        setItems(res.items);
        setTotalNoLeidas(res.totalNoLeidas);
        setTotalLeidas(res.totalLeidas);
        setError('');
        evaluarAlertaPendiente(res);
      } catch (err) {
        const msg = String(err?.message || '');
        if (!silencioso) {
          setError(
            msg.includes('401') || msg.toLowerCase().includes('sesión')
              ? 'Tu sesión expiró. Inicia sesión nuevamente.'
              : 'No se pudieron cargar las notificaciones.'
          );
        }
      } finally {
        inFlightRef.current = false;
        if (!silencioso) setCargando(false);
      }
    },
    [autenticado, evaluarAlertaPendiente, filtrarRespuesta]
  );

  // Carga inicial + polling cada 20 segundos (pausado cuando la pestaña está oculta)
  useEffect(() => {
    if (!autenticado) {
      return undefined;
    }

    let activo = true;
    inicializadoRef.current = false;
    ultimoIdAlertadoRef.current = 0;
    ultimoTotalRef.current = 0;

    const sincronizar = async () => {
      if (inFlightRef.current) return;
      inFlightRef.current = true;

      try {
        const res = filtrarRespuesta(
          await obtenerNotificaciones({ limite: 30, offset: 0, estado: 'no_leidas' })
        );
        if (!activo) return;
        setItems(res.items);
        setTotalNoLeidas(res.totalNoLeidas);
        setTotalLeidas(res.totalLeidas);
        setError('');
        evaluarAlertaPendiente(res);
      } catch {
        // Ignorar fallos transitorios durante polling en segundo plano
      } finally {
        inFlightRef.current = false;
      }
    };

    void sincronizar();

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void sincronizar();
      }
    }, POLL_INTERVAL_MS);

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void sincronizar();
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      activo = false;
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [autenticado, userId, evaluarAlertaPendiente, filtrarRespuesta]);

  // Cierre con Escape y bloqueo de scroll del fondo mientras el modal esté abierto
  useEffect(() => {
    if (!modalAbierto) return undefined;

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [modalAbierto]);

  if (!autenticado) {
    return null;
  }

  const handleToggle = () => {
    const nextOpen = !open;
    if (nextOpen) {
      setAlertaPendiente(null);
      setVista('nuevas');
      cargarNotificaciones({ silencioso: items.length > 0 });
    }
    setOpen(nextOpen);
  };

  // Historial de mensajes leídos (se vacía automáticamente al iniciar cada mes)
  const abrirLeidas = async () => {
    setVista('leidas');
    setCargandoLeidas(true);
    setErrorLeidas('');
    try {
      const res = filtrarRespuesta(
        await obtenerNotificaciones({ limite: LIMITE_LEIDAS, offset: 0, estado: 'leidas' })
      );
      setItemsLeidos(res.items);
      setTotalLeidas(res.totalLeidas);
    } catch {
      setErrorLeidas('No se pudieron cargar los mensajes leídos.');
    } finally {
      setCargandoLeidas(false);
    }
  };

  const handleClickNotificacion = async (notif) => {
    if (!notif.leida) {
      // Al leerla pasa al historial de mensajes leídos
      setItems((prev) => prev.filter((item) => item.id !== notif.id));
      setTotalLeidas((prev) => prev + 1);
      setTotalNoLeidas((prev) => {
        const next = Math.max(0, prev - 1);
        ultimoTotalRef.current = next;
        return next;
      });

      try {
        await marcarNotificacionLeida(notif.id);
      } catch {
        cargarNotificaciones({ silencioso: true });
      }
    }

    setOpen(false);
    const destino = resolverRutaDestino(notif, currentUser, location.pathname);
    if (destino && destino !== location.pathname) {
      navigate(destino);
    }
  };

  const handleMarcarTodas = async () => {
    if (marcandoTodas || totalNoLeidas === 0) return;

    setMarcandoTodas(true);
    setTotalLeidas((prev) => prev + items.length);
    setItems([]);
    setTotalNoLeidas(0);
    ultimoTotalRef.current = 0;

    try {
      await marcarTodasNotificacionesLeidas();
    } catch {
      cargarNotificaciones({ silencioso: true });
    } finally {
      setMarcandoTodas(false);
    }
  };

  const badgeText = totalNoLeidas > 99 ? '99+' : String(totalNoLeidas);
  const enLeidas = vista === 'leidas';
  const listaVista = enLeidas ? itemsLeidos : items;
  const cargandoVista = enLeidas ? cargandoLeidas : cargando;
  const errorVista = enLeidas ? errorLeidas : error;

  return (
    <>
      {variant === 'sidebar' ? (
        <button
          type="button"
          className={`admin-sidebar-bottom-item ru-notif-trigger-sidebar ${modalAbierto ? 'is-open' : ''}`}
          onClick={handleToggle}
          aria-label={`Notificaciones${totalNoLeidas > 0 ? ` (${totalNoLeidas} sin leer)` : ''}`}
          aria-expanded={modalAbierto}
          aria-haspopup="dialog"
          title={
            totalNoLeidas > 0
              ? `Notificaciones (${totalNoLeidas} sin leer)`
              : 'Notificaciones'
          }
        >
          <span className="ru-notif-icon-wrap">
            <Bell size={18} />
            {totalNoLeidas > 0 && (
              <span className="ru-notif-badge" aria-hidden="true">
                {badgeText}
              </span>
            )}
          </span>

          {!collapsed && (
            <span className="ru-notif-sidebar-label">
              <span>Notificaciones</span>
              {totalNoLeidas > 0 && (
                <span className="ru-notif-pill-count">{badgeText}</span>
              )}
            </span>
          )}
        </button>
      ) : (
        <button
          type="button"
          className={`ru-notif-trigger-navbar ${modalAbierto ? 'is-open' : ''}`}
          onClick={handleToggle}
          aria-label={`Notificaciones${totalNoLeidas > 0 ? ` (${totalNoLeidas} sin leer)` : ''}`}
          aria-expanded={modalAbierto}
          aria-haspopup="dialog"
          title={
            totalNoLeidas > 0
              ? `Notificaciones (${totalNoLeidas} sin leer)`
              : 'Notificaciones'
          }
        >
          <span className="ru-notif-icon-wrap">
            <Bell size={19} />
            {totalNoLeidas > 0 && (
              <span className="ru-notif-badge" aria-hidden="true">
                {badgeText}
              </span>
            )}
          </span>
        </button>
      )}

      {alertaPendiente &&
        !modalAbierto &&
        createPortal(
          <AppAlert
            key={alertaPendiente.key}
            type="info"
            title="Notificaciones por revisar"
            message={alertaPendiente.message}
            onClose={cerrarAlerta}
            duration={5200}
          />,
          document.body
        )}

      {modalAbierto &&
        createPortal(
          <div
            className="ru-notif-modal-overlay"
            onClick={(event) => {
              if (event.target === event.currentTarget) {
                setOpen(false);
              }
            }}
          >
            <div
              className="ru-notif-modal"
              role="dialog"
              aria-modal="true"
              aria-label="Centro de notificaciones"
            >
              <div className="ru-notif-header">
                <div className="ru-notif-header-title">
                  <span className="ru-notif-header-icon" aria-hidden="true">
                    {enLeidas ? <History size={20} /> : <Bell size={20} />}
                  </span>
                  <div className="ru-notif-header-copy">
                    <div className="ru-notif-header-line">
                      <h3>{enLeidas ? 'Mensajes leídos' : 'Centro de Notificaciones'}</h3>
                      {!enLeidas && totalNoLeidas > 0 && (
                        <span className="ru-notif-header-badge">
                          {totalNoLeidas} nueva{totalNoLeidas === 1 ? '' : 's'}
                        </span>
                      )}
                    </div>
                    <p className="ru-notif-header-subtitle">
                      {enLeidas
                        ? 'Se eliminan automáticamente al iniciar cada mes'
                        : obtenerSubtituloNotificaciones(currentUser)}
                    </p>
                  </div>
                </div>

                <div className="ru-notif-header-actions">
                  {enLeidas ? (
                    <button
                      type="button"
                      className="ru-notif-mark-all"
                      onClick={() => setVista('nuevas')}
                      title="Volver a las notificaciones nuevas"
                    >
                      <ArrowLeft size={15} />
                      <span>Volver</span>
                    </button>
                  ) : (
                    <>
                      {totalNoLeidas > 0 && (
                        <button
                          type="button"
                          className="ru-notif-mark-all"
                          onClick={handleMarcarTodas}
                          disabled={marcandoTodas}
                          title="Marcar todas como leídas"
                        >
                          <CheckCheck size={15} />
                          <span>
                            {marcandoTodas ? 'Marcando...' : 'Marcar todas'}
                          </span>
                        </button>
                      )}

                      <button
                        type="button"
                        className="ru-notif-mark-all ru-notif-read-btn"
                        onClick={abrirLeidas}
                        title="Ver los mensajes que ya leíste este mes"
                      >
                        <History size={15} />
                        <span>Mensajes leídos</span>
                        {totalLeidas > 0 && (
                          <span className="ru-notif-read-count">
                            {totalLeidas > 99 ? '99+' : totalLeidas}
                          </span>
                        )}
                      </button>
                    </>
                  )}

                  <button
                    type="button"
                    className="ru-notif-close"
                    onClick={() => setOpen(false)}
                    aria-label="Cerrar notificaciones"
                  >
                    <X size={18} />
                  </button>
                </div>
              </div>

              <div className="ru-notif-body">
                {cargandoVista ? (
                  <div className="ru-notif-empty" role="status">
                    {enLeidas ? 'Cargando mensajes leídos...' : 'Cargando notificaciones...'}
                  </div>
                ) : errorVista ? (
                  <div className="ru-notif-empty ru-notif-error" role="alert">
                    {errorVista}
                  </div>
                ) : listaVista.length === 0 ? (
                  <div className="ru-notif-empty">
                    <Inbox size={34} />
                    <strong>
                      {enLeidas ? 'No hay mensajes leídos este mes' : 'No tienes notificaciones nuevas'}
                    </strong>
                    <span>
                      {enLeidas
                        ? 'Los mensajes que marques como leídos aparecerán aquí hasta fin de mes.'
                        : 'Cuando ocurran novedades relevantes aparecerán aquí.'}
                    </span>
                  </div>
                ) : (
                  <ul className="ru-notif-list">
                    {listaVista.map((notif) => {
                      const meta = TIPO_META[normalizarTexto(notif.tipo)] || {
                        label: 'Aviso',
                        icon: Bell,
                        tone: 'neutral',
                      };
                      const IconoTipo = meta.icon;

                      return (
                        <li key={notif.id}>
                          <button
                            type="button"
                            className={`ru-notif-item ${!notif.leida ? 'unread' : ''}`}
                            onClick={() => handleClickNotificacion(notif)}
                          >
                            <span className={`ru-notif-type-icon tone-${meta.tone}`}>
                              <IconoTipo size={18} />
                            </span>

                            <span className="ru-notif-item-content">
                              <span className="ru-notif-item-top">
                                <span className={`ru-notif-type-tag tone-${meta.tone}`}>
                                  {meta.label}
                                </span>
                                <span className="ru-notif-time">
                                  {formatearTiempoRelativo(notif.fecha)}
                                </span>
                              </span>

                              <span className="ru-notif-message">
                                {notif.mensaje}
                              </span>

                              {enLeidas && notif.fechaLectura && (
                                <span className="ru-notif-read-at">
                                  <CheckCheck size={12} /> Leída {formatearTiempoRelativo(notif.fechaLectura).toLowerCase()}
                                </span>
                              )}
                            </span>

                            {!notif.leida && (
                              <span
                                className="ru-notif-unread-dot"
                                aria-label="No leída"
                              />
                            )}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>

              <div className="ru-notif-footer">
                <span className="ru-notif-footer-summary">
                  {enLeidas
                    ? `${totalLeidas} mensaje${totalLeidas === 1 ? '' : 's'} leído${totalLeidas === 1 ? '' : 's'} este mes`
                    : totalNoLeidas > 0
                      ? `${totalNoLeidas} sin leer`
                      : 'Estás al día'}
                </span>

                <button
                  type="button"
                  className="ru-notif-footer-btn"
                  onClick={() => setOpen(false)}
                >
                  Cerrar
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
