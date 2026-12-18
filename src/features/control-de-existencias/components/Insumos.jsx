import { useEffect, useMemo, useRef, useState } from 'react';
import {
  consultarSesion,
  obtenerToken,
  tienePermisoUsuario,
} from '../../usuarios/services/authService';

import {
  AlertTriangle,
  Boxes,
  CheckCircle2,
  Eye,
  ImagePlus,
  CircleMinus,
  Lock,
  Pencil,
  Plus,
  Tag,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';

import TableGlobal from '../../../components/ui/TableGlobal';
import KpiGlobal from '../../../components/ui/KpiGlobal';
import AppAlert from '../../../components/ui/AppAlert';
import FiltrarBuscarGlobal from '../../../components/ui/FiltrarBuscarGlobal';
import SearchableSelect from '../../../components/ui/SearchableSelect';

import '../../../styles/kpiglobal.css';

import {
  subirImagen,
  CARPETAS_UPLOAD,
} from '../../../services/uploadService';

import {
  listarInsumosApi,
  obtenerInsumoApi,
  registrarInsumoApi,
  actualizarInsumoApi,
  asignarCategoriaInsumoApi,
  cambiarEstadoInsumoApi,
  eliminarInsumoApi,
} from '../services/insumoService';
import { listarCategoriasInsumosApi } from '../services/categoriaInsumoService';
import {
  buscarDuplicadoPorNombre,
  limpiarEspacios,
  validarNombreConLetra,
} from '../validations/insumosValidations';

import FormularioBajaInsumo from './FormularioBajaInsumo';

import './Insumos.css';

const API_INSUMOS = 'http://127.0.0.1:8000/api/insumos';

const FILAS_POR_PAGINA = 5;

const SIN_CATEGORIA = '__sin_categoria__';
const TEXTO_SIN_CATEGORIA = 'Sin categoría de insumo';

const CONDICIONES_STOCK = [
  { valor: 'agotado', etiqueta: 'Agotado (0)' },
  { valor: 'bajo', etiqueta: 'Stock bajo (≤ mínimo)' },
  { valor: 'normal', etiqueta: 'Stock normal' },
  { valor: 'sobre', etiqueta: 'Sobre el máximo' },
];

const crearFormularioVacio = () => ({
  nombre: '',
  idCategoriaInsumo: '',
  idMaterial: '',
  idTamano: '',
  precioUnitario: '',
  stock: '',
  stockMinimo: '0',
  stockMaximo: '',
  fotoInsumo: '',
});

async function solicitarCatalogo(ruta, opciones = {}) {
  let respuesta;

  try {
    respuesta = await fetch(`${API_INSUMOS}${ruta}`, {
      ...opciones,
      headers: {
        'Content-Type': 'application/json',

        ...(obtenerToken()
          ? { Authorization: `Bearer ${obtenerToken()}` }
          : {}),

        ...opciones.headers,
      },
    });
  } catch {
    throw new Error(
      'No se pudo conectar con el backend. Verifica que esté encendido.'
    );
  }

  if (!respuesta.ok) {
    let mensaje =
      `No se pudo completar la operación. Código: ${respuesta.status}.`;

    try {
      const error = await respuesta.json();

      if (typeof error.detail === 'string') {
        mensaje = error.detail;
      } else if (Array.isArray(error.detail)) {
        mensaje = error.detail
          .map((detalle) =>
            String(detalle.msg || 'Dato inválido').replace(/^Value error,\s*/i, '')
          )
          .join('. ');
      }
    } catch {
      // Se conserva el mensaje general.
    }

    throw new Error(mensaje);
  }

  if (respuesta.status === 204) {
    return null;
  }

  return respuesta.json();
}

function normalizarInsumo(insumo) {
  return {
    id: insumo.idInsumo ?? insumo.id_insumo,
    nombre: insumo.nombre ?? '',
    estado: insumo.estado ?? '',

    idCategoriaInsumo:
      insumo.idCategoriaInsumo ?? insumo.id_categoria_insumo ?? null,

    nombreCategoriaInsumo:
      insumo.nombreCategoriaInsumo ?? insumo.nombre_categoria_insumo ?? null,

    idMaterial: insumo.idMaterial ?? insumo.id_material,
    nombreMaterial: insumo.nombreMaterial ?? insumo.nombre_material ?? null,

    idTamano: insumo.idTamano ?? insumo.id_tamano,
    nombreTamano: insumo.nombreTamano ?? insumo.nombre_tamano ?? null,

    precioUnitario:
      insumo.precioUnitario ?? insumo.precio_unitario ?? '',

    stock: insumo.stock ?? 0,

    stockMinimo: insumo.stockMinimo ?? insumo.stock_minimo ?? 0,

    stockMaximo: insumo.stockMaximo ?? insumo.stock_maximo ?? null,

    fotoInsumo: insumo.fotoInsumo ?? insumo.foto_insumo ?? '',
  };
}

function normalizarMaterial(material) {
  return {
    id: material.idMaterial ?? material.id_material,
    nombre: material.nombre,
    estado: material.estado,
  };
}

function normalizarTamano(tamano) {
  return {
    id: tamano.idTamano ?? tamano.id_tamano,
    nombre: tamano.nombre,
    estado: tamano.estado,
  };
}

function normalizarCategoria(categoria) {
  return {
    id: categoria.id_categoria_insumo ?? categoria.idCategoriaInsumo,
    nombre: categoria.nombre ?? '',
    estado: categoria.estado ?? 'Activo',
  };
}

function esEnteroNoNegativo(valor) {
  return (
    valor !== '' &&
    Number.isInteger(Number(valor)) &&
    Number(valor) >= 0
  );
}

/** Condición de stock usada por el filtro (categorías excluyentes). */
function condicionStock(insumo) {
  const stock = Number(insumo.stock);
  const minimo = Number(insumo.stockMinimo);
  const maximo =
    insumo.stockMaximo === null || insumo.stockMaximo === undefined
      ? null
      : Number(insumo.stockMaximo);

  if (stock === 0) return 'agotado';
  if (stock <= minimo) return 'bajo';
  if (maximo !== null && stock > maximo) return 'sobre';
  return 'normal';
}

/** Validación del registro: todos los campos. */
function validarRegistro(formulario) {
  const errores = {};

  const errorNombre = validarNombreConLetra(formulario.nombre, {
    min: 2,
    max: 60,
    etiqueta: 'El nombre',
  });

  if (errorNombre) errores.nombre = errorNombre;

  if (!formulario.idCategoriaInsumo) {
    errores.idCategoriaInsumo = 'Selecciona una categoría de insumo.';
  }

  if (!formulario.idMaterial) {
    errores.idMaterial = 'Selecciona un material.';
  }

  if (!formulario.idTamano) {
    errores.idTamano = 'Selecciona un tamaño.';
  }

  if (
    formulario.precioUnitario === '' ||
    !Number.isFinite(Number(formulario.precioUnitario)) ||
    Number(formulario.precioUnitario) < 0
  ) {
    errores.precioUnitario = 'Ingresa un costo válido mayor o igual a cero.';
  }

  if (!esEnteroNoNegativo(formulario.stock)) {
    errores.stock = 'Ingresa una cantidad entera mayor o igual a cero.';
  }

  if (!esEnteroNoNegativo(formulario.stockMinimo)) {
    errores.stockMinimo = 'Ingresa un stock mínimo entero mayor o igual a cero.';
  }

  if (formulario.stockMaximo !== '') {
    const maximo = Number(formulario.stockMaximo);

    if (!Number.isInteger(maximo) || maximo < 0) {
      errores.stockMaximo =
        'El stock máximo debe ser un entero mayor o igual a cero.';
    } else if (
      esEnteroNoNegativo(formulario.stockMinimo) &&
      maximo < Number(formulario.stockMinimo)
    ) {
      errores.stockMaximo = 'El máximo no puede ser menor que el mínimo.';
    } else if (
      esEnteroNoNegativo(formulario.stock) &&
      maximo < Number(formulario.stock)
    ) {
      errores.stockMaximo = 'El máximo no puede ser menor que el stock inicial.';
    }
  }

  if (formulario.fotoInsumo.trim().length > 255) {
    errores.fotoInsumo = 'La ruta no puede superar 255 caracteres.';
  }

  return errores;
}

/** Validación de la edición: solo stock mínimo e imagen. */
function validarEdicion(formulario, insumo) {
  const errores = {};

  if (!esEnteroNoNegativo(formulario.stockMinimo)) {
    errores.stockMinimo = 'Ingresa un stock mínimo entero mayor o igual a cero.';
  } else if (
    insumo?.stockMaximo !== null &&
    insumo?.stockMaximo !== undefined &&
    Number(formulario.stockMinimo) > Number(insumo.stockMaximo)
  ) {
    errores.stockMinimo =
      `El stock mínimo no puede superar el stock máximo (${insumo.stockMaximo}).`;
  }

  if (formulario.fotoInsumo.trim().length > 255) {
    errores.fotoInsumo = 'La ruta no puede superar 255 caracteres.';
  }

  return errores;
}

function formatearCosto(valor) {
  const numero = Number(valor);

  if (!Number.isFinite(numero)) {
    return 'No disponible';
  }

  return new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency: 'COP',
  }).format(numero);
}

function ImagenInsumo({ src, nombre, className }) {
  const [error, setError] = useState(false);

  if (!src || error) {
    return (
      <div className={className} aria-label="Imagen no disponible">
        <Boxes size={22} />
      </div>
    );
  }

  return (
    <div className={className}>
      <img src={src} alt={nombre || ''} onError={() => setError(true)} />
    </div>
  );
}

function Modal({ titulo, subtitulo, onClose, children, className = '' }) {
  return (
    <div className="ins-modal-overlay" onMouseDown={onClose}>
      <div
        className={`ins-modal ins-form-modal-custom ${className}`}
        role="dialog"
        aria-modal="true"
        aria-label={titulo}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="ins-modal-header">
          <div>
            {subtitulo && <span className="ins-modal-eyebrow">{subtitulo}</span>}
            <h2 className="ins-modal-title">{titulo}</h2>
          </div>

          <button
            type="button"
            className="ins-close-button"
            aria-label="Cerrar ventana"
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </div>

        {children}
      </div>
    </div>
  );
}

function CampoError({ mensaje, id }) {
  if (!mensaje) return null;

  return (
    <small id={id} className="ins-field-error" role="alert">
      {mensaje}
    </small>
  );
}

/** Fila de solo lectura para las vistas de consulta y edición. */
function FilaDato({ etiqueta, children }) {
  return (
    <div className="ins-view-row">
      <span className="lbl">{etiqueta}</span>
      <span className="val">{children}</span>
    </div>
  );
}

function ChipCategoria({ insumo }) {
  if (!insumo.idCategoriaInsumo) {
    return (
      <span className="ins-chip-cat ins-chip-cat--sin" title="Registro anterior sin categoría de insumo">
        {TEXTO_SIN_CATEGORIA}
      </span>
    );
  }

  return (
    <span className="ins-chip-cat">
      {insumo.nombreCategoriaInsumo || `Categoría #${insumo.idCategoriaInsumo}`}
    </span>
  );
}

export default function Insumos() {
  const [insumos, setInsumos] = useState([]);
  const [materiales, setMateriales] = useState([]);
  const [tamanos, setTamanos] = useState([]);
  const [categorias, setCategorias] = useState([]);
  const [puedeDarDeBaja, setPuedeDarDeBaja] = useState(false);

  const [busqueda, setBusqueda] = useState('');
  const [filtroEstado, setFiltroEstado] = useState('');
  const [filtroCategoria, setFiltroCategoria] = useState('');
  const [filtroMaterial, setFiltroMaterial] = useState('');
  const [filtroTamano, setFiltroTamano] = useState('');
  const [filtroStock, setFiltroStock] = useState('');
  const [pagina, setPagina] = useState(1);

  // registro | editar | consulta | eliminar | baja | asignarCategoria
  const [modal, setModal] = useState(null);
  const [seleccionado, setSeleccionado] = useState(null);

  const [formulario, setFormulario] = useState(crearFormularioVacio);

  const [tocados, setTocados] = useState({});
  const [intentoGuardar, setIntentoGuardar] = useState(false);
  const [errorFormulario, setErrorFormulario] = useState('');
  const [alerta, setAlerta] = useState(null);

  const [nuevoCatalogo, setNuevoCatalogo] = useState(null);
  const [nombreCatalogo, setNombreCatalogo] = useState('');
  const [errorCatalogo, setErrorCatalogo] = useState('');

  const [categoriaAsignar, setCategoriaAsignar] = useState('');

  const [cargando, setCargando] = useState(true);
  const [procesando, setProcesando] = useState(false);
  const [subiendoFoto, setSubiendoFoto] = useState(false);

  const archivoFotoRef = useRef(null);

  const cambiarCampo = (campo, valor) => {
    setFormulario((actual) => ({ ...actual, [campo]: valor }));
    setTocados((actual) => ({ ...actual, [campo]: true }));
    setErrorFormulario('');
  };

  const manejarSubidaFotoInsumo = async (event) => {
    const archivo = event.target.files?.[0];

    event.target.value = '';

    if (!archivo) return;

    try {
      setSubiendoFoto(true);
      setErrorFormulario('');

      const resultado = await subirImagen(archivo, CARPETAS_UPLOAD.INSUMOS);

      cambiarCampo('fotoInsumo', resultado.url);
    } catch (error) {
      setErrorFormulario(error.message || 'No se pudo subir la imagen del insumo.');
    } finally {
      setSubiendoFoto(false);
    }
  };

  useEffect(() => {
    let activo = true;

    Promise.all([
      listarInsumosApi(),
      solicitarCatalogo('/materiales'),
      solicitarCatalogo('/tamanos'),
    ])
      .then(([listaInsumos, listaMateriales, listaTamanos]) => {
        if (!activo) return;

        if (
          !Array.isArray(listaInsumos) ||
          !Array.isArray(listaMateriales) ||
          !Array.isArray(listaTamanos)
        ) {
          throw new Error('El servidor devolvió una respuesta inesperada.');
        }

        setInsumos(listaInsumos.map(normalizarInsumo));
        setMateriales(listaMateriales.map(normalizarMaterial));
        setTamanos(listaTamanos.map(normalizarTamano));
      })
      .catch((error) => {
        if (!activo) return;

        setAlerta({
          type: 'error',
          message: error.message || 'No se pudieron cargar los datos.',
        });
      })
      .finally(() => {
        if (activo) setCargando(false);
      });

    // Las categorías se cargan aparte: si fallan, la tabla sigue funcionando.
    listarCategoriasInsumosApi()
      .then((lista) => {
        if (activo && Array.isArray(lista)) {
          setCategorias(lista.map(normalizarCategoria));
        }
      })
      .catch((error) => {
        if (!activo) return;

        setAlerta({
          type: 'error',
          message:
            error.message || 'No se pudieron cargar las categorías de insumo.',
        });
      });

    // «Dar de baja» solo se muestra con el permiso de Bajas Insumos.
    // El backend vuelve a validarlo al registrar.
    consultarSesion()
      .then((usuario) => {
        if (activo) {
          setPuedeDarDeBaja(tienePermisoUsuario(usuario, 'Bajas Insumos'));
        }
      })
      .catch(() => {
        if (activo) setPuedeDarDeBaja(false);
      });

    return () => {
      activo = false;
    };
  }, []);

  const actualizarLista = async () => {
    const lista = await listarInsumosApi();

    if (!Array.isArray(lista)) {
      throw new Error('El servidor no devolvió una lista válida.');
    }

    setInsumos(lista.map(normalizarInsumo));
  };

  const categoriasActivas = useMemo(
    () => categorias.filter((item) => item.estado === 'Activo'),
    [categorias]
  );

  const nombreCategoria = (insumo) =>
    insumo.idCategoriaInsumo
      ? insumo.nombreCategoriaInsumo ||
        categorias.find((item) => String(item.id) === String(insumo.idCategoriaInsumo))
          ?.nombre ||
        `Categoría #${insumo.idCategoriaInsumo}`
      : TEXTO_SIN_CATEGORIA;

  const nombreMaterial = (insumo) =>
    insumo.nombreMaterial ||
    materiales.find((item) => String(item.id) === String(insumo.idMaterial))?.nombre ||
    `Material #${insumo.idMaterial}`;

  const nombreTamano = (insumo) =>
    insumo.nombreTamano ||
    tamanos.find((item) => String(item.id) === String(insumo.idTamano))?.nombre ||
    `Tamaño #${insumo.idTamano}`;

  // Opciones de filtro a partir de los insumos registrados (incluye inactivos).
  const opcionesFiltro = useMemo(() => {
    const unicos = (lista) =>
      [...new Map(lista.map((item) => [String(item.id), item])).values()].sort(
        (a, b) => a.nombre.localeCompare(b.nombre, 'es', { sensitivity: 'base' })
      );

    return {
      categorias: unicos(
        insumos
          .filter((item) => item.idCategoriaInsumo)
          .map((item) => ({
            id: item.idCategoriaInsumo,
            nombre:
              item.nombreCategoriaInsumo || `Categoría #${item.idCategoriaInsumo}`,
          }))
      ),
      hayInsumosSinCategoria: insumos.some((item) => !item.idCategoriaInsumo),
      materiales: unicos(
        insumos.map((item) => ({
          id: item.idMaterial,
          nombre: item.nombreMaterial || `Material #${item.idMaterial}`,
        }))
      ),
      tamanos: unicos(
        insumos.map((item) => ({
          id: item.idTamano,
          nombre: item.nombreTamano || `Tamaño #${item.idTamano}`,
        }))
      ),
    };
  }, [insumos]);

  const insumosFiltrados = useMemo(() => {
    const texto = busqueda.trim().toLowerCase();

    return insumos.filter((insumo) => {
      if (filtroEstado && insumo.estado !== filtroEstado) return false;

      if (filtroCategoria === SIN_CATEGORIA && insumo.idCategoriaInsumo) return false;
      if (
        filtroCategoria &&
        filtroCategoria !== SIN_CATEGORIA &&
        String(insumo.idCategoriaInsumo) !== filtroCategoria
      ) {
        return false;
      }

      if (filtroMaterial && String(insumo.idMaterial) !== filtroMaterial) return false;
      if (filtroTamano && String(insumo.idTamano) !== filtroTamano) return false;
      if (filtroStock && condicionStock(insumo) !== filtroStock) return false;

      if (!texto) return true;

      return [
        insumo.id,
        insumo.nombre,
        insumo.idCategoriaInsumo
          ? insumo.nombreCategoriaInsumo
          : TEXTO_SIN_CATEGORIA,
        insumo.nombreMaterial,
        insumo.nombreTamano,
      ]
        .join(' ')
        .toLowerCase()
        .includes(texto);
    });
  }, [
    insumos,
    busqueda,
    filtroEstado,
    filtroCategoria,
    filtroMaterial,
    filtroTamano,
    filtroStock,
  ]);

  const hayFiltros =
    filtroEstado || filtroCategoria || filtroMaterial || filtroTamano || filtroStock;

  const limpiarFiltros = () => {
    setFiltroEstado('');
    setFiltroCategoria('');
    setFiltroMaterial('');
    setFiltroTamano('');
    setFiltroStock('');
    setPagina(1);
  };

  const totalPaginas = Math.max(1, Math.ceil(insumosFiltrados.length / FILAS_POR_PAGINA));
  const paginaActual = Math.min(pagina, totalPaginas);
  const inicio = (paginaActual - 1) * FILAS_POR_PAGINA;
  const insumosPaginados = insumosFiltrados.slice(inicio, inicio + FILAS_POR_PAGINA);

  const indicadores = [
    {
      title: 'Total insumos',
      value: insumos.length,
      label: 'Registrados en el sistema',
      icon: <Boxes size={22} />,
    },
    {
      title: 'Activos',
      value: insumos.filter((item) => item.estado === 'Activo').length,
      label: 'Disponibles para uso',
      icon: <CheckCircle2 size={22} />,
    },
    {
      title: 'Stock bajo',
      value: insumos.filter(
        (item) =>
          item.estado === 'Activo' &&
          Number(item.stock) <= Number(item.stockMinimo)
      ).length,
      label: 'Requieren revisión',
      icon: <AlertTriangle size={22} />,
    },
    {
      title: 'Inactivos',
      value: insumos.filter((item) => item.estado === 'Inactivo').length,
      label: 'Fuera de uso',
      icon: <XCircle size={22} />,
    },
  ];

  const editando = modal === 'editar';

  const errores = editando
    ? validarEdicion(formulario, seleccionado)
    : validarRegistro(formulario);

  const mostrarError = (campo) =>
    tocados[campo] || intentoGuardar ? errores[campo] : '';

  const marcarTocado = (campo) =>
    setTocados((actual) => ({ ...actual, [campo]: true }));

  const abrirRegistro = () => {
    setSeleccionado(null);
    setFormulario(crearFormularioVacio());
    setTocados({});
    setIntentoGuardar(false);
    setErrorFormulario('');
    setNuevoCatalogo(null);
    setModal('registro');
  };

  const cerrarModal = () => {
    if (procesando || subiendoFoto) return;

    setModal(null);
    setErrorFormulario('');
    setNuevoCatalogo(null);
    setErrorCatalogo('');
  };

  const consultarInsumo = async (id, destino) => {
    try {
      setProcesando(true);

      const insumo = normalizarInsumo(await obtenerInsumoApi(id));

      setSeleccionado(insumo);

      if (destino === 'editar') {
        // Solo stock mínimo e imagen son editables.
        setFormulario({
          ...crearFormularioVacio(),
          stockMinimo: String(insumo.stockMinimo),
          fotoInsumo: insumo.fotoInsumo || '',
        });
      }

      setTocados({});
      setIntentoGuardar(false);
      setErrorFormulario('');
      setNuevoCatalogo(null);
      setModal(destino);
    } catch (error) {
      setAlerta({
        type: 'error',
        message: error.message || 'No se pudo consultar el insumo.',
      });
    } finally {
      setProcesando(false);
    }
  };

  const guardarInsumo = async (event) => {
    event.preventDefault();
    setIntentoGuardar(true);

    if (procesando || Object.keys(errores).length > 0) return;

    let datos;

    if (editando) {
      const fotoNueva = formulario.fotoInsumo.trim() || null;
      const sinCambios =
        Number(formulario.stockMinimo) === Number(seleccionado.stockMinimo) &&
        (fotoNueva || '') === (seleccionado.fotoInsumo || '');

      if (sinCambios) {
        setErrorFormulario('No hay cambios para guardar.');
        return;
      }

      // El backend rechaza cualquier otro campo en esta operación.
      datos = {
        stockMinimo: Number(formulario.stockMinimo),
        fotoInsumo: fotoNueva,
      };
    } else {
      datos = {
        nombre: limpiarEspacios(formulario.nombre),
        idCategoriaInsumo: Number(formulario.idCategoriaInsumo),
        idMaterial: Number(formulario.idMaterial),
        idTamano: Number(formulario.idTamano),
        precioUnitario: formulario.precioUnitario,
        stock: Number(formulario.stock),
        stockMinimo: Number(formulario.stockMinimo),
        stockMaximo:
          formulario.stockMaximo === '' ? null : Number(formulario.stockMaximo),
        fotoInsumo: formulario.fotoInsumo.trim() || null,
      };
    }

    try {
      setProcesando(true);
      setErrorFormulario('');

      if (editando) {
        await actualizarInsumoApi(seleccionado.id, datos);
      } else {
        await registrarInsumoApi(datos);
      }

      setModal(null);
      setPagina(1);

      try {
        await actualizarLista();

        setAlerta({
          type: editando ? 'info' : 'success',
          message: editando
            ? 'Insumo actualizado correctamente.'
            : 'Insumo registrado correctamente.',
        });
      } catch {
        setAlerta({
          type: 'error',
          message:
            'Se guardó el insumo, pero no se pudo actualizar la lista. Recarga la página.',
        });
      }
    } catch (error) {
      setErrorFormulario(error.message || 'No se pudo guardar el insumo.');
    } finally {
      setProcesando(false);
    }
  };

  const crearCatalogo = async () => {
    const esMaterial = nuevoCatalogo === 'material';
    const lista = esMaterial ? materiales : tamanos;
    const nombre = limpiarEspacios(nombreCatalogo);

    const errorNombre = validarNombreConLetra(nombre, {
      min: esMaterial ? 2 : 1,
      max: 60,
      etiqueta: esMaterial ? 'El material' : 'El tamaño',
    });

    if (errorNombre) {
      setErrorCatalogo(
        esMaterial
          ? errorNombre
          : `${errorNombre} Incluye la unidad o descripción, por ejemplo «10 mm» o «Mediano».`
      );
      return;
    }

    // Si ya existe (sin importar mayúsculas ni tildes), se selecciona.
    const existente = buscarDuplicadoPorNombre(lista, nombre);

    if (existente) {
      cambiarCampo(esMaterial ? 'idMaterial' : 'idTamano', String(existente.id));
      setNuevoCatalogo(null);
      setNombreCatalogo('');
      setAlerta({
        type: 'info',
        message: `«${existente.nombre}» ya existía y quedó seleccionado.`,
      });
      return;
    }

    try {
      setProcesando(true);
      setErrorCatalogo('');

      const respuesta = await solicitarCatalogo(
        esMaterial ? '/materiales' : '/tamanos',
        {
          method: 'POST',
          body: JSON.stringify({ nombre }),
        }
      );

      if (esMaterial) {
        const creado = normalizarMaterial(respuesta);
        setMateriales((actual) => [...actual, creado]);
        cambiarCampo('idMaterial', String(creado.id));
      } else {
        const creado = normalizarTamano(respuesta);
        setTamanos((actual) => [...actual, creado]);
        cambiarCampo('idTamano', String(creado.id));
      }

      setNuevoCatalogo(null);
      setNombreCatalogo('');

      setAlerta({
        type: 'success',
        message: esMaterial
          ? 'Material registrado correctamente.'
          : 'Tamaño registrado correctamente.',
      });
    } catch (error) {
      setErrorCatalogo(error.message || 'No se pudo guardar.');
    } finally {
      setProcesando(false);
    }
  };

  const cambiarEstado = async (insumo) => {
    try {
      setProcesando(true);

      const estado = insumo.estado === 'Activo' ? 'Inactivo' : 'Activo';

      await cambiarEstadoInsumoApi(insumo.id, estado);

      try {
        await actualizarLista();

        setAlerta({
          type: 'warning',
          message: 'Estado actualizado correctamente.',
        });
      } catch {
        setAlerta({
          type: 'error',
          message:
            'Se cambió el estado, pero no se pudo actualizar la lista. Recarga la página.',
        });
      }
    } catch (error) {
      setAlerta({
        type: 'error',
        message: error.message || 'No se pudo cambiar el estado.',
      });
    } finally {
      setProcesando(false);
    }
  };

  const confirmarEliminacion = async () => {
    if (!seleccionado || procesando) return;

    try {
      setProcesando(true);
      setErrorFormulario('');

      await eliminarInsumoApi(seleccionado.id);

      setModal(null);

      try {
        await actualizarLista();

        setAlerta({
          type: 'error',
          title: 'Eliminado',
          message: 'Insumo eliminado correctamente.',
        });
      } catch {
        setAlerta({
          type: 'error',
          message:
            'Se eliminó el insumo, pero no se pudo actualizar la lista. Recarga la página.',
        });
      }
    } catch (error) {
      setErrorFormulario(error.message || 'No se pudo eliminar el insumo.');
    } finally {
      setProcesando(false);
    }
  };

  const abrirAsignarCategoria = (insumo) => {
    setSeleccionado(insumo);
    setCategoriaAsignar('');
    setErrorFormulario('');
    setIntentoGuardar(false);
    setModal('asignarCategoria');
  };

  const confirmarAsignarCategoria = async () => {
    setIntentoGuardar(true);

    if (!seleccionado || !categoriaAsignar || procesando) return;

    try {
      setProcesando(true);
      setErrorFormulario('');

      await asignarCategoriaInsumoApi(seleccionado.id, Number(categoriaAsignar));

      setModal(null);

      try {
        await actualizarLista();
        setAlerta({
          type: 'success',
          message: 'Categoría de insumo asignada correctamente.',
        });
      } catch {
        setAlerta({
          type: 'error',
          message:
            'Se asignó la categoría, pero no se pudo actualizar la lista. Recarga la página.',
        });
      }
    } catch (error) {
      setErrorFormulario(error.message || 'No se pudo asignar la categoría.');
    } finally {
      setProcesando(false);
    }
  };

  const abrirBaja = (insumo) => {
    setSeleccionado(insumo);
    setModal('baja');
  };

  const manejarBajaRegistrada = async (resultado) => {
    setModal(null);

    // Se refleja de inmediato el stock que devolvió la base de datos.
    if (Number.isFinite(Number(resultado?.stockResultante))) {
      setInsumos((actual) =>
        actual.map((item) =>
          String(item.id) === String(resultado.idInsumo)
            ? { ...item, stock: Number(resultado.stockResultante) }
            : item
        )
      );
    }

    try {
      await actualizarLista();
    } catch {
      // Se conserva el stock actualizado localmente.
    }

    setAlerta({
      type: 'success',
      message:
        `Baja registrada: ${resultado.cantidad} unidad(es) de «${resultado.nombreInsumo}». ` +
        `Stock actual: ${resultado.stockResultante}.`,
    });
  };

  const motivoBajaDeshabilitada = (insumo) => {
    if (insumo.estado !== 'Activo') return 'El insumo está inactivo';
    if (Number(insumo.stock) <= 0) return 'Sin stock disponible';
    return '';
  };

  const columnas = [
    {
      header: 'ID',
      render: (insumo) => `#${insumo.id}`,
    },
    {
      header: 'Insumo',
      render: (insumo) => (
        <div className="ins-ref-item-cell">
          <ImagenInsumo
            key={`${insumo.id}-${insumo.fotoInsumo}`}
            src={insumo.fotoInsumo}
            nombre={insumo.nombre}
            className="ins-ref-avatar"
          />

          <div className="ins-ref-item-info">
            <strong>{insumo.nombre}</strong>
          </div>
        </div>
      ),
    },
    {
      header: 'Categoría',
      render: (insumo) => (
        <div className="ins-cat-cell">
          <ChipCategoria insumo={insumo} />

          {!insumo.idCategoriaInsumo && (
            <button
              type="button"
              className="ins-asignar-cat"
              disabled={procesando}
              onClick={() => abrirAsignarCategoria(insumo)}
              title="Asignar categoría de insumo a este registro anterior"
            >
              <Tag size={12} />
              Asignar
            </button>
          )}
        </div>
      ),
    },
    {
      header: 'Material / tamaño',
      render: (insumo) => (
        <div className="ins-ref-mat-size">
          <span>{nombreMaterial(insumo)}</span>
          <span className="size-chip">{nombreTamano(insumo)}</span>
        </div>
      ),
    },
    {
      header: 'Stock actual',
      render: (insumo) => (
        <span
          className={`stock-text ${
            Number(insumo.stock) <= Number(insumo.stockMinimo) ? 'low' : 'ok'
          }`}
        >
          {insumo.stock}
        </span>
      ),
    },
    {
      header: 'Stock mínimo',
      render: (insumo) => insumo.stockMinimo,
    },
    {
      header: 'Costo',
      render: (insumo) => (
        <div className="price-cell">
          <strong>{formatearCosto(insumo.precioUnitario)}</strong>
        </div>
      ),
    },
    {
      header: 'Estado',
      render: (insumo) => (
        <button
          type="button"
          className="ins-status-toggle"
          title="Cambiar estado"
          disabled={procesando}
          onClick={() => cambiarEstado(insumo)}
        >
          <span
            className={`ins-status-pill ${
              insumo.estado === 'Activo' ? 'active' : 'inactive'
            }`}
          >
            <span className="ins-status-dot" />
            {insumo.estado}
          </span>
        </button>
      ),
    },
    {
      header: 'Acciones',
      render: (insumo) => {
        const motivoNoBaja = motivoBajaDeshabilitada(insumo);

        return (
          <div className="ins-ref-actions">
            <button
              type="button"
              className="btn-icon view"
              title="Consultar"
              aria-label={`Consultar ${insumo.nombre}`}
              disabled={procesando}
              onClick={() => consultarInsumo(insumo.id, 'consulta')}
            >
              <Eye size={16} />
            </button>

            <button
              type="button"
              className="btn-icon edit"
              title="Editar imagen y stock mínimo"
              aria-label={`Editar ${insumo.nombre}`}
              disabled={procesando}
              onClick={() => consultarInsumo(insumo.id, 'editar')}
            >
              <Pencil size={16} />
            </button>

            {puedeDarDeBaja && (
              <button
                type="button"
                className="btn-icon baja"
                title={motivoNoBaja ? `Dar de baja (${motivoNoBaja})` : 'Dar de baja'}
                aria-label="Dar de baja"
                disabled={procesando || Boolean(motivoNoBaja)}
                onClick={() => abrirBaja(insumo)}
              >
                <CircleMinus size={16} aria-hidden="true" />
              </button>
            )}

            <button
              type="button"
              className="btn-icon delete"
              title="Eliminar"
              aria-label={`Eliminar ${insumo.nombre}`}
              disabled={procesando}
              onClick={() => {
                setSeleccionado(insumo);
                setErrorFormulario('');
                setModal('eliminar');
              }}
            >
              <Trash2 size={16} />
            </button>
          </div>
        );
      },
    },
  ];

  const filtroSelect = (id, etiqueta, valor, alCambiar, opciones, textoTodos) => (
    <div className="ru-filter-group">
      <label className="ru-filter-label" htmlFor={id}>
        {etiqueta}:
      </label>

      <select
        id={id}
        className="ru-filter-select"
        value={valor}
        onChange={(event) => {
          alCambiar(event.target.value);
          setPagina(1);
        }}
      >
        <option value="">{textoTodos}</option>
        {opciones.map((opcion) => (
          <option key={opcion.valor} value={opcion.valor}>
            {opcion.etiqueta}
          </option>
        ))}
      </select>
    </div>
  );

  // Imagen del insumo: solo se sube desde el equipo. La URL resultante se
  // guarda internamente en fotoInsumo, igual que antes.
  const bloqueFoto = (
    <div className="ins-field-group full">
      <span className="ins-field-label" id="ins-foto-etiqueta">
        Imagen del insumo
      </span>

      <input
        ref={archivoFotoRef}
        type="file"
        accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
        onChange={manejarSubidaFotoInsumo}
        aria-labelledby="ins-foto-etiqueta"
        tabIndex={-1}
        style={{ display: 'none' }}
      />

      <div className="ins-foto-panel" aria-labelledby="ins-foto-etiqueta" role="group">
        <ImagenInsumo
          key={formulario.fotoInsumo || 'sin-foto'}
          src={formulario.fotoInsumo.trim()}
          nombre={seleccionado?.nombre || formulario.nombre || 'Vista previa'}
          className="ins-foto-miniatura"
        />

        <div className="ins-foto-info">
          <div className="ins-foto-acciones">
            <button
              type="button"
              className="btn-cancel-custom ins-foto-boton"
              disabled={subiendoFoto || procesando}
              onClick={() => archivoFotoRef.current?.click()}
            >
              <ImagePlus size={15} aria-hidden="true" />
              <span>
                {subiendoFoto
                  ? 'Subiendo imagen...'
                  : formulario.fotoInsumo.trim()
                    ? 'Cambiar imagen'
                    : 'Subir desde equipo'}
              </span>
            </button>

            {formulario.fotoInsumo.trim() && (
              <button
                type="button"
                className="btn-cancel-custom ins-foto-quitar"
                disabled={subiendoFoto || procesando}
                onClick={() => cambiarCampo('fotoInsumo', '')}
                aria-label="Quitar imagen del insumo"
                title="Quitar imagen"
              >
                <X size={14} aria-hidden="true" />
                <span>Quitar</span>
              </button>
            )}
          </div>

          <small className="ins-field-hint">
            {formulario.fotoInsumo.trim()
              ? 'Imagen cargada. Puedes cambiarla o quitarla.'
              : 'Opcional. Formatos JPG, PNG o WEBP.'}
          </small>
        </div>
      </div>

      <CampoError mensaje={mostrarError('fotoInsumo')} />
    </div>
  );

  const selectorCatalogo = (tipo) => {
    const esMaterial = tipo === 'material';
    const campo = esMaterial ? 'idMaterial' : 'idTamano';
    const lista = esMaterial ? materiales : tamanos;
    const id = esMaterial ? 'ins-material' : 'ins-tamano';

    return (
      <div className="ins-field-group">
        <label htmlFor={id}>{esMaterial ? 'Material *' : 'Tamaño *'}</label>

        <div className="ins-select-create">
          <SearchableSelect
            id={id}
            options={lista.map((item) => ({
              value: String(item.id),
              label: item.nombre,
            }))}
            value={formulario[campo]}
            onChange={(valor) => cambiarCampo(campo, valor ? String(valor) : '')}
            onBlur={() => marcarTocado(campo)}
            placeholder={esMaterial ? 'Escribe para buscar un material' : 'Escribe para buscar un tamaño'}
            hasError={Boolean(mostrarError(campo))}
            errorId={`${id}-error`}
            disabled={procesando}
          />

          <button
            type="button"
            className="ins-add-catalog"
            aria-label={esMaterial ? 'Crear material' : 'Crear tamaño'}
            title={esMaterial ? 'Registrar un material nuevo' : 'Registrar un tamaño nuevo'}
            onClick={() => {
              setNuevoCatalogo(tipo);
              setNombreCatalogo('');
              setErrorCatalogo('');
            }}
          >
            <Plus size={18} />
          </button>
        </div>

        <CampoError id={`${id}-error`} mensaje={mostrarError(campo)} />
      </div>
    );
  };

  // Aviso en tiempo real si el material o tamaño que se escribe ya existe.
  const catalogoExistente =
    nuevoCatalogo &&
    buscarDuplicadoPorNombre(
      nuevoCatalogo === 'material' ? materiales : tamanos,
      nombreCatalogo
    );

  return (
    <div className="ru-root ru-list-view ru-list-page insumos-page ins-gestion-page">
      {alerta && (
        <AppAlert
          key={`${alerta.type}-${alerta.message}`}
          type={alerta.type}
          title={alerta.title}
          message={alerta.message}
          duration={3000}
          onClose={() => setAlerta(null)}
        />
      )}

      <div className="ru-v-header">
        <div className="ru-v-header-info">
          <div className="ru-eyebrow">MÓDULO</div>
          <h1 className="ru-v-title">Gestión de Insumos</h1>
        </div>
      </div>

      <KpiGlobal kpis={indicadores} />

      <FiltrarBuscarGlobal
        searchPlaceholder="Buscar por nombre, ID, categoría, material o tamaño..."
        searchValue={busqueda}
        onSearchChange={(valor) => {
          setBusqueda(valor);
          setPagina(1);
        }}
        action={
          <button
            type="button"
            className="btn btn-primary"
            onClick={abrirRegistro}
            disabled={cargando}
          >
            <Plus size={16} />
            <span>REGISTRAR INSUMO</span>
          </button>
        }
        filters={
          <>
            {filtroSelect(
              'ins-filtro-estado',
              'Estado',
              filtroEstado,
              setFiltroEstado,
              [
                { valor: 'Activo', etiqueta: 'Activo' },
                { valor: 'Inactivo', etiqueta: 'Inactivo' },
              ],
              'Todos'
            )}

            {filtroSelect(
              'ins-filtro-categoria',
              'Categoría',
              filtroCategoria,
              setFiltroCategoria,
              [
                ...opcionesFiltro.categorias.map((item) => ({
                  valor: String(item.id),
                  etiqueta: item.nombre,
                })),
                ...(opcionesFiltro.hayInsumosSinCategoria
                  ? [{ valor: SIN_CATEGORIA, etiqueta: TEXTO_SIN_CATEGORIA }]
                  : []),
              ],
              'Todas'
            )}

            {filtroSelect(
              'ins-filtro-material',
              'Material',
              filtroMaterial,
              setFiltroMaterial,
              opcionesFiltro.materiales.map((item) => ({
                valor: String(item.id),
                etiqueta: item.nombre,
              })),
              'Todos'
            )}

            {filtroSelect(
              'ins-filtro-tamano',
              'Tamaño',
              filtroTamano,
              setFiltroTamano,
              opcionesFiltro.tamanos.map((item) => ({
                valor: String(item.id),
                etiqueta: item.nombre,
              })),
              'Todos'
            )}

            {filtroSelect(
              'ins-filtro-stock',
              'Stock',
              filtroStock,
              setFiltroStock,
              CONDICIONES_STOCK,
              'Cualquiera'
            )}

            {hayFiltros && (
              <button type="button" className="ru-clear-filters" onClick={limpiarFiltros}>
                Limpiar filtros
              </button>
            )}
          </>
        }
      />

      <div className="ru-v-table-slot">
        <TableGlobal
          title="Listado de Insumos"
          totalCount={insumosFiltrados.length}
          pageInfoTop={`Página ${paginaActual} de ${totalPaginas}`}
          columns={columnas}
          data={insumosPaginados}
          currentPage={paginaActual}
          totalPages={totalPaginas}
          onPageChange={setPagina}
          paginationText={`Mostrando ${
            insumosFiltrados.length ? inicio + 1 : 0
          }-${Math.min(inicio + FILAS_POR_PAGINA, insumosFiltrados.length)} de ${
            insumosFiltrados.length
          } registros`}
          emptyMessage={
            cargando
              ? 'Cargando insumos...'
              : insumos.length === 0
                ? 'Aún no hay insumos registrados.'
                : 'No se encontraron insumos con esa búsqueda o filtros.'
          }
        />
      </div>

      {modal === 'registro' && (
        <Modal
          titulo="Registrar Insumo"
          subtitulo="NUEVO INSUMO"
          onClose={cerrarModal}
          className="ins-modal-formulario"
        >
          <form onSubmit={guardarInsumo} noValidate>
            <div className="ins-form-body-custom">
              <div className="ins-section-divider">Información del insumo</div>

              <div className="ins-form-grid">
              <div className="ins-field-group">
                <label htmlFor="ins-nombre">Nombre *</label>

                <input
                  id="ins-nombre"
                  maxLength={60}
                  value={formulario.nombre}
                  placeholder="Ejemplo: Balín 10 mm"
                  onChange={(event) => cambiarCampo('nombre', event.target.value)}
                  onBlur={() => marcarTocado('nombre')}
                  aria-invalid={Boolean(mostrarError('nombre'))}
                />

                {mostrarError('nombre') ? (
                  <CampoError mensaje={mostrarError('nombre')} />
                ) : (
                  <small className="ins-field-hint">
                    Al menos una letra; puede incluir números.
                  </small>
                )}
              </div>

              <div className="ins-field-group">
                <label htmlFor="ins-categoria">Categoría de insumo *</label>

                <SearchableSelect
                  id="ins-categoria"
                  options={categoriasActivas.map((item) => ({
                    value: String(item.id),
                    label: item.nombre,
                  }))}
                  value={formulario.idCategoriaInsumo}
                  onChange={(valor) =>
                    cambiarCampo('idCategoriaInsumo', valor ? String(valor) : '')
                  }
                  onBlur={() => marcarTocado('idCategoriaInsumo')}
                  placeholder="Escribe para buscar una categoría"
                  hasError={Boolean(mostrarError('idCategoriaInsumo'))}
                  errorId="ins-categoria-error"
                  disabled={procesando}
                />

                <CampoError
                  id="ins-categoria-error"
                  mensaje={mostrarError('idCategoriaInsumo')}
                />

                {categoriasActivas.length === 0 && (
                  <small className="ins-field-hint">
                    No hay categorías de insumo activas. Regístralas en{' '}
                    <a href="/inventario/categoria-insumos">Categorías de insumos</a>.
                  </small>
                )}
              </div>

              {selectorCatalogo('material')}
              {selectorCatalogo('tamano')}

              {nuevoCatalogo && (
                <div className="ins-inline-create full">
                  <label htmlFor="ins-nuevo-catalogo">
                    {nuevoCatalogo === 'material' ? 'Nuevo material' : 'Nuevo tamaño'}
                  </label>

                  <div className="ins-select-create">
                    <input
                      id="ins-nuevo-catalogo"
                      value={nombreCatalogo}
                      maxLength={60}
                      placeholder={
                        nuevoCatalogo === 'material'
                          ? 'Ejemplo: Acero inoxidable'
                          : 'Ejemplo: 10 mm'
                      }
                      onChange={(event) => {
                        setNombreCatalogo(event.target.value);
                        setErrorCatalogo('');
                      }}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') {
                          event.preventDefault();
                          crearCatalogo();
                        }
                      }}
                    />

                    <button
                      type="button"
                      className="ins-secondary-button"
                      disabled={procesando}
                      onClick={crearCatalogo}
                    >
                      {catalogoExistente ? 'Seleccionar' : 'Guardar'}
                    </button>

                    <button
                      type="button"
                      className="ins-close-button"
                      aria-label="Cancelar creación"
                      disabled={procesando}
                      onClick={() => setNuevoCatalogo(null)}
                    >
                      <X size={18} />
                    </button>
                  </div>

                  {catalogoExistente && !errorCatalogo && (
                    <small className="ins-field-hint">
                      Ya existe «{catalogoExistente.nombre}»: se seleccionará en vez de
                      crear un duplicado.
                    </small>
                  )}

                  <CampoError mensaje={errorCatalogo} />
                </div>
              )}
              </div>

              <div className="ins-section-divider">Costo e inventario</div>

              <div className="ins-form-grid ins-form-grid--4">
                <div className="ins-field-group">
                  <label htmlFor="ins-precio">Costo *</label>

                  <input
                    id="ins-precio"
                    type="number"
                    min="0"
                    step="0.01"
                    inputMode="decimal"
                    placeholder="0"
                    value={formulario.precioUnitario}
                    onChange={(event) => cambiarCampo('precioUnitario', event.target.value)}
                    onBlur={() => marcarTocado('precioUnitario')}
                    aria-invalid={Boolean(mostrarError('precioUnitario'))}
                  />

                  <CampoError mensaje={mostrarError('precioUnitario')} />
                </div>

                <div className="ins-field-group">
                  <label htmlFor="ins-stock">Stock inicial *</label>

                  <input
                    id="ins-stock"
                    type="number"
                    min="0"
                    step="1"
                    inputMode="numeric"
                    placeholder="0"
                    value={formulario.stock}
                    onChange={(event) => cambiarCampo('stock', event.target.value)}
                    onBlur={() => marcarTocado('stock')}
                    aria-invalid={Boolean(mostrarError('stock'))}
                  />

                  <CampoError mensaje={mostrarError('stock')} />
                </div>

                <div className="ins-field-group">
                  <label htmlFor="ins-stock-minimo">Stock mínimo *</label>

                  <input
                    id="ins-stock-minimo"
                    type="number"
                    min="0"
                    step="1"
                    value={formulario.stockMinimo}
                    onChange={(event) => cambiarCampo('stockMinimo', event.target.value)}
                    onBlur={() => marcarTocado('stockMinimo')}
                    aria-invalid={Boolean(mostrarError('stockMinimo'))}
                  />

                  <CampoError mensaje={mostrarError('stockMinimo')} />
                </div>

                <div className="ins-field-group">
                  <label htmlFor="ins-stock-maximo">Stock máximo</label>

                  <input
                    id="ins-stock-maximo"
                    type="number"
                    min="0"
                    step="1"
                    inputMode="numeric"
                    placeholder="Sin límite"
                    value={formulario.stockMaximo}
                    onChange={(event) => cambiarCampo('stockMaximo', event.target.value)}
                    onBlur={() => marcarTocado('stockMaximo')}
                    aria-invalid={Boolean(mostrarError('stockMaximo'))}
                  />

                  <CampoError mensaje={mostrarError('stockMaximo')} />
                </div>
              </div>

              {bloqueFoto}

              {errorFormulario && (
                <p className="ins-form-error" role="alert">
                  {errorFormulario}
                </p>
              )}
            </div>

            <div className="ins-custom-modal-footer">
              <button
                type="button"
                className="btn-cancel-custom"
                onClick={cerrarModal}
                disabled={procesando || subiendoFoto}
              >
                Cancelar
              </button>

              <button
                type="submit"
                className="btn-submit-custom"
                disabled={procesando || subiendoFoto}
              >
                {subiendoFoto
                  ? 'Subiendo imagen...'
                  : procesando
                    ? 'Guardando...'
                    : 'Registrar'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {modal === 'editar' && seleccionado && (
        <Modal
          titulo="Editar Insumo"
          subtitulo={`EDITAR · INSUMO #${seleccionado.id}`}
          onClose={cerrarModal}
          className="ins-modal-formulario"
        >
          <form onSubmit={guardarInsumo} noValidate>
            <div className="ins-form-body-custom">
              <p className="ins-solo-lectura-aviso">
                <Lock size={14} aria-hidden="true" />
                Solo se pueden modificar la imagen y el stock mínimo. Los demás
                datos se muestran como referencia.
              </p>

              <div className="ins-view-details-table ins-view-details-table--grid">
                <FilaDato etiqueta="Nombre">{seleccionado.nombre}</FilaDato>
                <FilaDato etiqueta="Categoría">
                  <ChipCategoria insumo={seleccionado} />
                </FilaDato>
                <FilaDato etiqueta="Material">{nombreMaterial(seleccionado)}</FilaDato>
                <FilaDato etiqueta="Tamaño">{nombreTamano(seleccionado)}</FilaDato>
                <FilaDato etiqueta="Costo">
                  {formatearCosto(seleccionado.precioUnitario)}
                </FilaDato>
                <FilaDato etiqueta="Stock actual">{seleccionado.stock}</FilaDato>
                <FilaDato etiqueta="Stock máximo">
                  {seleccionado.stockMaximo ?? 'Sin límite'}
                </FilaDato>
              </div>

              <div className="ins-section-divider">Datos editables</div>

              <div className="ins-form-grid ins-form-grid--edicion">
              <div className="ins-field-group">
                <label htmlFor="ins-stock-minimo">Stock mínimo *</label>

                <input
                  id="ins-stock-minimo"
                  type="number"
                  min="0"
                  step="1"
                  max={seleccionado.stockMaximo ?? undefined}
                  value={formulario.stockMinimo}
                  onChange={(event) => cambiarCampo('stockMinimo', event.target.value)}
                  onBlur={() => marcarTocado('stockMinimo')}
                  aria-invalid={Boolean(mostrarError('stockMinimo'))}
                />

                <CampoError mensaje={mostrarError('stockMinimo')} />
              </div>

              {bloqueFoto}
              </div>

              {errorFormulario && (
                <p className="ins-form-error" role="alert">
                  {errorFormulario}
                </p>
              )}
            </div>

            <div className="ins-custom-modal-footer">
              <button
                type="button"
                className="btn-cancel-custom"
                onClick={cerrarModal}
                disabled={procesando || subiendoFoto}
              >
                Cancelar
              </button>

              <button
                type="submit"
                className="btn-submit-custom"
                disabled={procesando || subiendoFoto}
              >
                {subiendoFoto
                  ? 'Subiendo imagen...'
                  : procesando
                    ? 'Guardando...'
                    : 'Guardar cambios'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {modal === 'consulta' && seleccionado && (
        <Modal
          titulo="Consultar Insumo"
          subtitulo={`INSUMO #${seleccionado.id}`}
          onClose={cerrarModal}
        >
          <div className="ins-form-body-custom">
            <div className="ins-view-hero-card ins-view-hero-card--lectura">
              <ImagenInsumo
                key={`${seleccionado.id}-${seleccionado.fotoInsumo}`}
                src={seleccionado.fotoInsumo}
                nombre={seleccionado.nombre}
                className="ins-view-avatar"
              />

              <div className="ins-view-hero-details">
                <h3>{seleccionado.nombre}</h3>
                <p>
                  {nombreCategoria(seleccionado)}
                  {' · '}
                  {seleccionado.estado}
                </p>
              </div>
            </div>

            <div className="ins-view-details-table">
              <FilaDato etiqueta="Categoría de insumo">
                <ChipCategoria insumo={seleccionado} />
              </FilaDato>
              <FilaDato etiqueta="Material">{nombreMaterial(seleccionado)}</FilaDato>
              <FilaDato etiqueta="Tamaño">{nombreTamano(seleccionado)}</FilaDato>
              <FilaDato etiqueta="Costo">
                {formatearCosto(seleccionado.precioUnitario)}
              </FilaDato>
              <FilaDato etiqueta="Stock actual">{seleccionado.stock}</FilaDato>
              <FilaDato etiqueta="Stock mínimo">{seleccionado.stockMinimo}</FilaDato>
              <FilaDato etiqueta="Stock máximo">
                {seleccionado.stockMaximo ?? 'Sin límite'}
              </FilaDato>
            </div>
          </div>

          <div className="ins-custom-modal-footer">
            <button type="button" className="btn-cancel-custom" onClick={cerrarModal}>
              Cerrar
            </button>
          </div>
        </Modal>
      )}

      {modal === 'asignarCategoria' && seleccionado && (
        <Modal
          titulo="Asignar categoría de insumo"
          subtitulo={`REGISTRO ANTERIOR · INSUMO #${seleccionado.id}`}
          onClose={cerrarModal}
          className="ins-modal-angosto"
        >
          <div className="ins-form-body-custom">
            <p className="ins-solo-lectura-aviso">
              <Lock size={14} aria-hidden="true" />
              «{seleccionado.nombre}» se registró antes de las categorías de
              insumo. La categoría solo se puede asignar una vez y no cambia
              ningún otro dato del insumo.
            </p>

            <div className="ins-field-group full">
              <label htmlFor="ins-asignar-categoria">Categoría de insumo *</label>

              <SearchableSelect
                id="ins-asignar-categoria"
                options={categoriasActivas.map((item) => ({
                  value: String(item.id),
                  label: item.nombre,
                }))}
                value={categoriaAsignar}
                onChange={(valor) => {
                  setCategoriaAsignar(valor ? String(valor) : '');
                  setErrorFormulario('');
                }}
                placeholder="Escribe para buscar una categoría"
                hasError={intentoGuardar && !categoriaAsignar}
                disabled={procesando}
              />

              <CampoError
                mensaje={
                  intentoGuardar && !categoriaAsignar
                    ? 'Selecciona una categoría de insumo.'
                    : ''
                }
              />

              {categoriasActivas.length === 0 && (
                <small className="ins-field-hint">
                  No hay categorías de insumo activas. Regístralas en{' '}
                  <a href="/inventario/categoria-insumos">Categorías de insumos</a>.
                </small>
              )}
            </div>

            {errorFormulario && (
              <p className="ins-form-error" role="alert">
                {errorFormulario}
              </p>
            )}
          </div>

          <div className="ins-custom-modal-footer">
            <button
              type="button"
              className="btn-cancel-custom"
              onClick={cerrarModal}
              disabled={procesando}
            >
              Cancelar
            </button>

            <button
              type="button"
              className="btn-submit-custom"
              onClick={confirmarAsignarCategoria}
              disabled={procesando}
            >
              {procesando ? 'Guardando...' : 'Asignar categoría'}
            </button>
          </div>
        </Modal>
      )}

      {modal === 'baja' && seleccionado && (
        <FormularioBajaInsumo
          insumos={insumos}
          idInsumoInicial={seleccionado.id}
          bloquearInsumo
          onCerrar={() => setModal(null)}
          onRegistrada={manejarBajaRegistrada}
        />
      )}

      {modal === 'eliminar' && seleccionado && (
        <Modal titulo="Eliminar Insumo" subtitulo="CONFIRMACIÓN" onClose={cerrarModal}>
          <div className="ins-delete-content">
            <div className="ins-delete-icon">
              <Trash2 size={22} />
            </div>

            <h3>¿Está seguro?</h3>

            <p>
              Se intentará eliminar el insumo <strong>{seleccionado.nombre}</strong>.
              Si tiene stock o registros relacionados, puedes dejarlo inactivo.
            </p>

            {errorFormulario && (
              <p className="ins-form-error" role="alert">
                {errorFormulario}
              </p>
            )}
          </div>

          <div className="ins-custom-modal-footer">
            <button
              type="button"
              className="btn-cancel-custom"
              onClick={cerrarModal}
              disabled={procesando}
            >
              Cancelar
            </button>

            <button
              type="button"
              className="ins-danger-button"
              onClick={confirmarEliminacion}
              disabled={procesando}
            >
              {procesando ? 'Eliminando...' : 'Eliminar'}
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
