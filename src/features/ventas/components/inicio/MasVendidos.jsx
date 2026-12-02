import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Eye,
  Loader2,
  Pause,
  Play,
  ShoppingBag,
} from 'lucide-react';

import useCarrito from '../../../../hooks/useCarrito';
import useIdioma from '../../../../hooks/useIdioma';
import AppAlert from '../../../../components/ui/AppAlert';
import { obtenerMasVendidos } from '../../services/masVendidosService';
import { esUrlImagenValida } from '../../utils/carritoStorage';
import { formatoPrecio, obtenerImagen } from '../../utils/productosCatalogo';
import { rellenarTexto } from '../../utils/rellenarTexto';
import Destellos from './Destellos';
import VistaRapidaProducto from './VistaRapidaProducto';

import './MasVendidos.css';

// Tiempo que se muestra el check "Agregado"
const DURACION_AGREGADO = 1500;

// Distancia mínima (px) para que un arrastre o swipe cambie de producto
const UMBRAL_DESLIZAR = 50;

const DESTELLOS_ESQUINA = [
  { x: 40, y: 40, r: 18 },
  { x: 92, y: 84, r: 10 },
];

const prefiereMovimientoReducido = () =>
  typeof window !== 'undefined' &&
  (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false);

/**
 * Sección "Lo más vendido" de la landing.
 * Texto + controles a la izquierda y un producto a la vez a la derecha,
 * en bucle y con avance automático cada 4.5 s.
 *
 * El avance automático lo marca la barra de progreso del indicador activo:
 * cuando su animación CSS termina (animationend) se pasa al siguiente producto.
 * Así, pausar la animación pausa también el avance, y con movimiento reducido
 * (sin animaciones) no hay autoplay.
 */
const MasVendidos = () => {
  const { t } = useIdioma();
  const { agregarProducto, abrirDrawer } = useCarrito();

  const refSeccion = useRef(null);
  const refDisparador = useRef(null);
  const refGesto = useRef(null);
  const refTemporizadores = useRef({});

  const [productos, setProductos] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState(false);
  const [intento, setIntento] = useState(0);

  // Carrusel
  const [activo, setActivo] = useState(0);
  const [previo, setPrevio] = useState(null);
  const [direccion, setDireccion] = useState('siguiente');
  // Cambia en cada interacción manual: reinicia la barra de progreso desde cero
  const [ciclo, setCiclo] = useState(0);
  const [anuncio, setAnuncio] = useState('');

  // Motivos de pausa
  const [pausadoUsuario, setPausadoUsuario] = useState(false);
  const [sobreCarrusel, setSobreCarrusel] = useState(false);
  const [conFoco, setConFoco] = useState(false);
  const [enPantalla, setEnPantalla] = useState(false);
  const [pestanaVisible, setPestanaVisible] = useState(
    () => typeof document === 'undefined' || !document.hidden
  );
  const [movimientoReducido, setMovimientoReducido] = useState(prefiereMovimientoReducido);

  // Vista rápida abierta: { producto, contenedor } (el modal se monta en la página de la landing)
  const [vistaRapida, setVistaRapida] = useState(null);
  // Estado del botón "Agregar" por producto: 'cargando' | 'agregado'
  const [estados, setEstados] = useState({});
  const [aviso, setAviso] = useState(null);

  const total = productos.length;

  const pausado =
    pausadoUsuario ||
    sobreCarrusel ||
    conFoco ||
    !enPantalla ||
    !pestanaVisible ||
    Boolean(vistaRapida);

  /* ---------------------------------------------------------
     Carga de productos (servicio público del catálogo)
  --------------------------------------------------------- */
  useEffect(() => {
    let vigente = true;

    obtenerMasVendidos()
      .then((lista) => {
        if (!vigente) return;
        setProductos(lista);
        setError(false);
      })
      .catch((err) => {
        console.error('No se pudieron cargar los productos más vendidos:', err);
        if (vigente) setError(true);
      })
      .finally(() => {
        if (vigente) setCargando(false);
      });

    return () => {
      vigente = false;
    };
  }, [intento]);

  /* ---------------------------------------------------------
     Pausas: fuera de pantalla, pestaña oculta y movimiento reducido
  --------------------------------------------------------- */
  useEffect(() => {
    const seccion = refSeccion.current;
    if (!seccion || typeof IntersectionObserver === 'undefined') return undefined;

    const observador = new IntersectionObserver(
      ([entrada]) => setEnPantalla(entrada.isIntersecting),
      { threshold: 0.25 }
    );
    observador.observe(seccion);

    return () => observador.disconnect();
  }, []);

  useEffect(() => {
    const alCambiarVisibilidad = () => setPestanaVisible(!document.hidden);
    document.addEventListener('visibilitychange', alCambiarVisibilidad);
    return () => document.removeEventListener('visibilitychange', alCambiarVisibilidad);
  }, []);

  useEffect(() => {
    const consulta = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (!consulta) return undefined;

    const alCambiar = (evento) => setMovimientoReducido(evento.matches);
    consulta.addEventListener('change', alCambiar);
    return () => consulta.removeEventListener('change', alCambiar);
  }, []);

  // Limpia los temporizadores del check "Agregado" al desmontar
  useEffect(() => {
    const temporizadores = refTemporizadores.current;
    return () => Object.values(temporizadores).forEach(window.clearTimeout);
  }, []);

  // Estable para que el temporizador de AppAlert no se reinicie en cada render
  const cerrarAviso = useCallback(() => setAviso(null), [setAviso]);

  const reintentar = () => {
    setCargando(true);
    setError(false);
    setIntento((valor) => valor + 1);
  };

  /* ---------------------------------------------------------
     Navegación del carrusel (siempre en bucle)
  --------------------------------------------------------- */
  const irA = (destino, sentido, manual = true) => {
    if (total === 0) return;

    const siguiente = ((destino % total) + total) % total;

    if (manual) {
      // Cualquier interacción manual reinicia el temporizador desde cero
      setCiclo((valor) => valor + 1);
    }

    if (siguiente === activo) return;

    setPrevio(activo);
    setDireccion(sentido);
    setActivo(siguiente);

    if (manual) {
      // Anuncio para lectores de pantalla solo en cambios manuales
      setAnuncio(
        `${rellenarTexto(t('masVendidos.productoDe'), {
          actual: siguiente + 1,
          total,
        })}: ${productos[siguiente]?.nombre ?? ''}`
      );
    }
  };

  const siguienteProducto = (manual = true) => irA(activo + 1, 'siguiente', manual);
  const productoAnterior = () => irA(activo - 1, 'anterior');
  const irAIndicador = (indice) => irA(indice, indice >= activo ? 'siguiente' : 'anterior');

  // La barra de progreso del indicador activo terminó: avance automático
  const alTerminarProgreso = (evento) => {
    if (evento.animationName !== 'mv-progreso') return;
    siguienteProducto(false);
  };

  const alTeclear = (evento) => {
    if (evento.key === 'ArrowRight') {
      evento.preventDefault();
      siguienteProducto();
    } else if (evento.key === 'ArrowLeft') {
      evento.preventDefault();
      productoAnterior();
    }
  };

  // Swipe (táctil) y arrastre (mouse) con umbral para no confundirlo con un clic
  const alPresionar = (evento) => {
    if (evento.pointerType === 'mouse' && evento.button !== 0) return;
    refGesto.current = { x: evento.clientX, y: evento.clientY };
  };

  const alSoltar = (evento) => {
    const gesto = refGesto.current;
    refGesto.current = null;
    if (!gesto) return;

    const dx = evento.clientX - gesto.x;
    const dy = evento.clientY - gesto.y;
    if (Math.abs(dx) < UMBRAL_DESLIZAR || Math.abs(dx) < Math.abs(dy)) return;

    if (dx < 0) siguienteProducto();
    else productoAnterior();

    // Evita que el clic que sigue al arrastre abra la vista rápida
    const escenario = evento.currentTarget;
    const bloquearClic = (eventoClic) => {
      eventoClic.stopPropagation();
      eventoClic.preventDefault();
    };
    escenario.addEventListener('click', bloquearClic, { capture: true, once: true });
    window.setTimeout(() => escenario.removeEventListener('click', bloquearClic, true), 0);
  };

  // El foco cuenta como pausa mientras está dentro del carrusel
  const alPerderFoco = (evento) => {
    if (!evento.currentTarget.contains(evento.relatedTarget)) setConFoco(false);
  };

  /* ---------------------------------------------------------
     Vista rápida y carrito
  --------------------------------------------------------- */
  const abrirVistaRapida = (producto, evento) => {
    refDisparador.current = evento?.currentTarget || document.activeElement;
    setVistaRapida({
      producto,
      contenedor: refSeccion.current?.closest('.inicio-page') || document.body,
    });
  };

  const cerrarVistaRapida = useCallback(() => {
    setVistaRapida(null);
    // El foco vuelve al elemento que abrió la vista rápida
    window.requestAnimationFrame(() => refDisparador.current?.focus());
  }, []);

  const cambiarEstado = (id, estado) => {
    setEstados((previos) => {
      const siguientes = { ...previos };
      if (estado) siguientes[id] = estado;
      else delete siguientes[id];
      return siguientes;
    });
  };

  // Misma información que envía el catálogo a agregarProducto
  const agregarAlCarrito = async (producto, variante, cantidad = 1) => {
    if (!variante || Number(variante.stock || 0) <= 0) {
      setAviso({
        tipo: 'warning',
        titulo: t('masVendidos.aviso.errorTitulo'),
        texto: t('masVendidos.aviso.agotadoTexto'),
      });
      return;
    }

    cambiarEstado(producto.id, 'cargando');

    const resultado = await agregarProducto({
      idProductoVari: Number(variante.id || 0),
      idProducto: Number(producto.id) || 0,
      nombre: producto.nombre,
      color: variante.color || 'Único',
      talla: variante.talla || 'Única',
      precio: Number(variante.precio ?? producto.precio) || 0,
      cantidad,
      stock: Number(variante.stock || 0),
      fotoProducto: esUrlImagenValida(variante.foto) ? variante.foto : obtenerImagen(producto),
    });

    if (!resultado?.ok) {
      cambiarEstado(producto.id, null);
      setAviso({
        tipo: 'error',
        titulo: resultado?.titulo || t('masVendidos.aviso.errorTitulo'),
        texto: resultado?.detalle || t('masVendidos.aviso.errorTexto'),
      });
      return;
    }

    cambiarEstado(producto.id, 'agregado');
    window.clearTimeout(refTemporizadores.current[producto.id]);
    refTemporizadores.current[producto.id] = window.setTimeout(
      () => cambiarEstado(producto.id, null),
      DURACION_AGREGADO
    );

    setAviso({
      tipo: 'success',
      titulo: t('masVendidos.aviso.agregadoTitulo'),
      texto: resultado.stockAlcanzado
        ? rellenarTexto(t('masVendidos.aviso.ajustadoTexto'), {
            nombre: producto.nombre,
            cantidad: resultado.cantidadFinal,
          })
        : rellenarTexto(t('masVendidos.aviso.agregadoTexto'), {
            nombre: producto.nombre,
            variante: [variante.color, variante.talla].filter(Boolean).join(' / '),
            cantidad: resultado.cantidadAgregada,
          }),
      accion: true,
    });
  };

  // "Agregar": directo si hay una sola variante; si hay varias, vista rápida para elegir
  const alPulsarAgregar = (producto, evento) => {
    if (producto.variantes.length === 1) {
      agregarAlCarrito(producto, producto.variantes[0], 1);
    } else {
      abrirVistaRapida(producto, evento);
    }
  };

  // Sin productos (y sin error ni carga): la sección no se muestra
  if (!cargando && !error && total === 0) return null;

  const siguienteVisible = total > 1 ? (activo + 1) % total : null;

  const claseSlide = (posicion) => {
    if (posicion === activo) return ' is-activa';
    if (posicion === previo) return ' is-saliendo';
    if (posicion === siguienteVisible) return ' is-siguiente';
    return '';
  };

  return (
    <section
      ref={refSeccion}
      className={`mv${pausado ? ' is-pausado' : ''}`}
      aria-labelledby="inicio-mas-vendidos-titulo"
    >
      {/* Destellos decorativos en las esquinas */}
      <svg className="mv-destellos mv-destellos--sup" viewBox="0 0 120 120" aria-hidden="true" focusable="false">
        <Destellos lista={DESTELLOS_ESQUINA} clase="mv-destello" />
      </svg>
      <svg className="mv-destellos mv-destellos--inf" viewBox="0 0 120 120" aria-hidden="true" focusable="false">
        <Destellos lista={DESTELLOS_ESQUINA} clase="mv-destello" />
      </svg>

      <div className="mv-contenido">
        {/* Texto */}
        <div className="mv-texto">
          <span className="inicio-etiqueta mv-revelar mv-revelar--1" data-revelar>
            {t('masVendidos.etiqueta')}
          </span>

          <h2
            id="inicio-mas-vendidos-titulo"
            className="mv-titulo mv-revelar mv-revelar--2"
            data-revelar
          >
            {t('masVendidos.tituloLinea1')} <em>{t('masVendidos.tituloDestacado')}</em>
          </h2>

          <span className="mv-divisor mv-revelar mv-revelar--3" data-revelar="linea" aria-hidden="true" />

          <p className="mv-parrafo mv-revelar mv-revelar--4" data-revelar>
            {t('masVendidos.texto')}
          </p>
        </div>

        {/* Controles: flechas, indicadores con progreso y pausa */}
        {!error && total > 0 && (
          <div className="mv-controles mv-revelar mv-revelar--5" data-revelar>
            <button
              type="button"
              className="mv-flecha"
              onClick={productoAnterior}
              aria-label={t('masVendidos.anterior')}
              aria-controls="mv-escenario"
            >
              <ArrowLeft size={20} aria-hidden="true" />
            </button>

            <div className="mv-indicadores" role="group" aria-label={t('masVendidos.carrusel')}>
              {productos.map((producto, posicion) => (
                <button
                  key={producto.id}
                  type="button"
                  className={`mv-punto${posicion === activo ? ' is-activo' : ''}`}
                  onClick={() => irAIndicador(posicion)}
                  aria-label={`${rellenarTexto(t('masVendidos.productoDe'), {
                    actual: posicion + 1,
                    total,
                  })}: ${producto.nombre}`}
                  aria-current={posicion === activo ? 'true' : undefined}
                >
                  <span className="mv-punto-pista" aria-hidden="true">
                    {posicion === activo && !movimientoReducido && (
                      <span
                        key={`${activo}-${ciclo}`}
                        className="mv-punto-progreso"
                        onAnimationEnd={alTerminarProgreso}
                      />
                    )}
                  </span>
                </button>
              ))}
            </div>

            <button
              type="button"
              className="mv-flecha"
              onClick={() => siguienteProducto()}
              aria-label={t('masVendidos.siguiente')}
              aria-controls="mv-escenario"
            >
              <ArrowRight size={20} aria-hidden="true" />
            </button>

            {/* Con movimiento reducido no hay avance automático: no se muestra la pausa */}
            {!movimientoReducido && (
              <button
                type="button"
                className="mv-pausa"
                onClick={() => setPausadoUsuario((valor) => !valor)}
                aria-label={pausadoUsuario ? t('masVendidos.reproducir') : t('masVendidos.pausar')}
                aria-pressed={pausadoUsuario}
              >
                {pausadoUsuario ? (
                  <Play size={16} aria-hidden="true" />
                ) : (
                  <Pause size={16} aria-hidden="true" />
                )}
              </button>
            )}
          </div>
        )}

        {/* Producto activo (uno a la vez) */}
        <div className="mv-carrusel" data-revelar>
          {/* Anuncio para lectores de pantalla (solo cambios manuales) */}
          <p className="inicio-solo-lectores" aria-live="polite">
            {anuncio}
          </p>

          {error ? (
            <div className="mv-error" role="alert">
              <p>{t('masVendidos.error')}</p>
              <button type="button" className="ru-boton ru-boton--oscuro" onClick={reintentar}>
                {t('masVendidos.reintentar')}
              </button>
            </div>
          ) : cargando ? (
            <div className="mv-escenario" aria-busy="true">
              <div className="mv-slide is-activa" aria-hidden="true">
                <div className="mv-tarjeta mv-esqueleto">
                  <span className="mv-esqueleto-imagen" />
                  <span className="mv-esqueleto-linea mv-esqueleto-linea--corta" />
                  <span className="mv-esqueleto-linea" />
                  <span className="mv-esqueleto-linea mv-esqueleto-linea--precio" />
                </div>
              </div>
            </div>
          ) : (
            <div
              id="mv-escenario"
              className={`mv-escenario mv-escenario--${direccion}`}
              role="region"
              aria-roledescription="carrusel"
              aria-label={t('masVendidos.carrusel')}
              tabIndex={0}
              onKeyDown={alTeclear}
              // Pausa con el mouse encima (en táctil no hay hover que pausar)
              onPointerEnter={(evento) => {
                if (evento.pointerType === 'mouse') setSobreCarrusel(true);
              }}
              onPointerLeave={(evento) => {
                if (evento.pointerType === 'mouse') setSobreCarrusel(false);
                refGesto.current = null;
              }}
              onFocus={() => setConFoco(true)}
              onBlur={alPerderFoco}
              onPointerDown={alPresionar}
              onPointerUp={alSoltar}
              onPointerCancel={() => {
                refGesto.current = null;
              }}
            >
              {productos.map((producto, posicion) => {
                const esActivo = posicion === activo;
                const agotado = producto.stockTotal <= 0;
                const estado = estados[producto.id];
                const IconoAgregar =
                  estado === 'cargando' ? Loader2 : estado === 'agregado' ? Check : ShoppingBag;

                return (
                  <div
                    key={producto.id}
                    className={`mv-slide${claseSlide(posicion)}`}
                    role="group"
                    aria-roledescription="diapositiva"
                    aria-label={rellenarTexto(t('masVendidos.productoDe'), {
                      actual: posicion + 1,
                      total,
                    })}
                    // Los productos ocultos no se anuncian ni reciben el foco
                    aria-hidden={!esActivo}
                    inert={!esActivo}
                  >
                    <article className={`mv-tarjeta${agotado ? ' is-agotado' : ''}`}>
                      <div className="mv-media">
                        <button
                          type="button"
                          className="mv-media-boton"
                          onClick={(evento) => abrirVistaRapida(producto, evento)}
                          aria-label={rellenarTexto(t('masVendidos.verDetalle'), {
                            nombre: producto.nombre,
                          })}
                          tabIndex={-1}
                        >
                          <img
                            className="mv-imagen"
                            src={obtenerImagen(producto)}
                            alt=""
                            loading={posicion === 0 ? 'eager' : 'lazy'}
                            decoding="async"
                            draggable="false"
                          />
                        </button>

                        <span className="mv-badge">
                          {t(`masVendidos.publicos.${producto.publicoNorm}`)} ·{' '}
                          {t(`masVendidos.grupos.${producto.grupoCategoria}`)}
                        </span>

                        {agotado && (
                          <span className="mv-badge mv-badge--agotado">
                            {t('masVendidos.agotado')}
                          </span>
                        )}
                      </div>

                      <div className="mv-info">
                        <div className="mv-info-texto">
                          <span className="mv-subcategoria">{producto.tipo}</span>
                          <h3 className="mv-nombre">
                            <button
                              type="button"
                              className="mv-nombre-boton"
                              onClick={(evento) => abrirVistaRapida(producto, evento)}
                            >
                              {producto.nombre}
                            </button>
                          </h3>
                          <p className="mv-precio">{formatoPrecio(producto.precio)}</p>
                        </div>

                        {/* Acciones siempre visibles: el producto activo es el protagonista */}
                        <div className="mv-acciones">
                          <button
                            type="button"
                            className="mv-accion"
                            onClick={(evento) => abrirVistaRapida(producto, evento)}
                            aria-label={rellenarTexto(t('masVendidos.verDetalle'), {
                              nombre: producto.nombre,
                            })}
                          >
                            <Eye size={17} aria-hidden="true" />
                            <span>{t('masVendidos.ver')}</span>
                          </button>

                          <button
                            type="button"
                            className={`mv-accion mv-accion--agregar${
                              estado === 'agregado' ? ' is-agregado' : ''
                            }`}
                            onClick={(evento) => alPulsarAgregar(producto, evento)}
                            disabled={agotado || estado === 'cargando'}
                            aria-label={
                              agotado
                                ? `${producto.nombre}: ${t('masVendidos.agotado')}`
                                : rellenarTexto(t('masVendidos.agregarAria'), {
                                    nombre: producto.nombre,
                                  })
                            }
                          >
                            <IconoAgregar
                              size={17}
                              aria-hidden="true"
                              className={estado === 'cargando' ? 'mv-girar' : undefined}
                            />
                            <span>
                              {estado === 'cargando'
                                ? t('masVendidos.agregando')
                                : estado === 'agregado'
                                  ? t('masVendidos.agregado')
                                  : t('masVendidos.agregarCarrito')}
                            </span>
                          </button>
                        </div>
                      </div>
                    </article>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {vistaRapida && (
        <VistaRapidaProducto
          key={vistaRapida.producto.id}
          producto={vistaRapida.producto}
          onCerrar={cerrarVistaRapida}
          onAgregar={agregarAlCarrito}
          estado={estados[vistaRapida.producto.id]}
          contenedor={vistaRapida.contenedor}
          t={t}
        />
      )}

      {aviso && (
        <AppAlert
          type={aviso.tipo}
          title={aviso.titulo}
          message={aviso.texto}
          onClose={cerrarAviso}
          action={
            aviso.accion
              ? {
                  label: t('masVendidos.aviso.verCarrito'),
                  onClick: () => {
                    setAviso(null);
                    abrirDrawer();
                  },
                }
              : null
          }
        />
      )}
    </section>
  );
};

export default MasVendidos;
