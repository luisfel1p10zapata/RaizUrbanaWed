import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Eye,
  FileText,
  ImagePlus,
  Layers,
  Package,
  Pencil,
  Plus,
  Trash2,
  X,
  XCircle,
  ZoomIn,
  ZoomOut,
} from "lucide-react";

import TableGlobal from "../../../components/ui/TableGlobal";
import KpiGlobal from "../../../components/ui/KpiGlobal";
import AppAlert from "../../../components/ui/AppAlert";
import FiltrarBuscarGlobal from "../../../components/ui/FiltrarBuscarGlobal";
import useFilasPorPagina from "../../../components/hooks/useFilasPorPagina";

import "../../../styles/kpiglobal.css";
import "./Productos.css";

import {
  listarProductosApi,
  listarSubcategoriasProductoApi,
  registrarProductoApi,
  actualizarProductoApi,
  eliminarProductoApi,
  registrarVarianteProductoApi,
  descontarStockInsumoApi,
} from "../services/productoService";
import { listarProductoVariantesApi } from "../services/productoVarianteService";
import { listarInsumosApi } from "../services/insumoService";
import { subirImagen, CARPETAS_UPLOAD } from "../../../services/uploadService";

const TIPOS_RESPALDO = [
  "Camiseta",
  "Chaqueta",
  "Pantalón",
  "Vestido",
  "Conjunto",
  "Abrigo",
  "Bolso",
  "Bufanda",
  "Cinturón",
  "Zapato",
  "Accesorio",
];

const SUBCATEGORIAS_ACCESORIOS = new Set([
  "accesorio",
  "accesorios",
  "bolso",
  "bolsos",
  "bufanda",
  "bufandas",
  "cinturon",
  "cinturones",
  "collar",
  "collares",
  "pulsera",
  "pulseras",
  "anillo",
  "anillos",
  "gorra",
  "gorras",
  "sombrero",
  "sombreros",
  "gafas",
  "reloj",
  "relojes",
  "cartera",
  "carteras",
  "billetera",
  "billeteras",
]);

const normalizarTexto = (valor) =>
  String(valor ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();

const inferirGrupoProducto = (tipoNombre, categoriaPadre = "") => {
  const catNorm = normalizarTexto(categoriaPadre);
  if (catNorm.includes("accesorio")) return "Accesorios";
  if (catNorm.includes("ropa") || catNorm.includes("prenda")) return "Ropa";

  const tipoNorm = normalizarTexto(tipoNombre);
  if (
    SUBCATEGORIAS_ACCESORIOS.has(tipoNorm) ||
    tipoNorm.includes("accesorio")
  ) {
    return "Accesorios";
  }
  return "Ropa";
};

const PUBLICOS = [
  { nombre: "Hombre" },
  { nombre: "Mujer" },
  { nombre: "Niño" },
  { nombre: "Niña" },
  { nombre: "Unisex" },
];

const COLORES = [
  "Negro",
  "Blanco",
  "Rojo",
  "Azul",
  "Verde",
  "Gris",
  "Beige",
  "Marrón",
  "Dorado",
  "Plateado",
];

const TALLAS = [
  "Única",
  "Ajustable",
  "XS",
  "S",
  "M",
  "L",
  "XL",
  "XXL",
  "METRO",
];

const TIPOS_ABASTECIMIENTO = [
  {
    valor: "reventa",
    etiqueta: "Reventa",
    detalle: "Comprado a proveedor",
  },
  {
    valor: "fabricado",
    etiqueta: "Fabricado",
    detalle: "Producción propia",
  },
];

const PRODUCTO_VACIO = {
  nombre: "",
  estado: "Activo",
  tipo_abastecimiento: "reventa",
  descripcion: "",
  grupoTipo: "Ropa",
  tipo: "Camiseta",
  id_subcategoria: null,
  publico: "Hombre",
  foto: "",
};

const VARIANTE_VACIA = {
  color: "Negro",
  talle: "M",
  precio: "",
  stock: 0,
  estado: "Activo",
  foto: "",
};

const precioNumerico = (valor) => {
  if (typeof valor === "number") return valor;
  return Number(String(valor ?? "").replace(/[^\d]/g, "")) || 0;
};

const formatoPrecio = (valor) =>
  new Intl.NumberFormat("es-CO", {
    style: "currency",
    currency: "COP",
    maximumFractionDigits: 0,
  }).format(precioNumerico(valor));

/* =========================================
   COMPONENTE IMAGEN DE PRODUCTO
========================================= */
function ImagenProducto({ src, nombre, className }) {
  const [error, setError] = useState(false);

  if (!src || error) {
    return (
      <div className={className} aria-label="Imagen no disponible">
        <Package size={20} />
      </div>
    );
  }

  return (
    <div className={className}>
      <img src={src} alt={nombre || ""} onError={() => setError(true)} />
    </div>
  );
}

/* =========================================
   COMPONENTE MODAL (ESTÉTICA INSUMOS)
========================================= */
function Modal({
  titulo,
  etiqueta,
  descripcion,
  onClose,
  children,
  footer,
  grande = false,
  registro = false,
  consulta = false,
}) {
  useEffect(() => {
    const anterior = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const tecla = (e) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", tecla);
    return () => {
      document.body.style.overflow = anterior;
      document.removeEventListener("keydown", tecla);
    };
  }, [onClose]);

  return createPortal(
    <div
      className="prod-modal-overlay"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        className={[
          "prod-modal",
          "prod-form-modal-custom",
          grande ? "prod-modal-grande" : "",
          registro ? "prod-modal-registro" : "",
          consulta ? "prod-modal-consulta" : "",
        ]
          .filter(Boolean)
          .join(" ")}
        role="dialog"
        aria-modal="true"
        aria-label={titulo}
      >
        <div className="prod-modal-header">
          <div>
            {etiqueta && (
              <span className="prod-modal-eyebrow">{etiqueta}</span>
            )}
            <h2 className="prod-modal-title">{titulo}</h2>
            {descripcion && (
              <p className="prod-modal-subtitle">{descripcion}</p>
            )}
          </div>
          <button
            type="button"
            className="prod-close-button"
            onClick={onClose}
            aria-label="Cerrar"
          >
            <X size={18} />
          </button>
        </div>

        {children}

        {footer && (
          <div className="prod-custom-modal-footer">{footer}</div>
        )}
      </div>
    </div>,
    document.body
  );
}

/* =========================================
   COMPONENTE PRINCIPAL
========================================= */
export default function Productos() {
  const [productos, setProductos] = useState([]);
  const [subcategoriasApi, setSubcategoriasApi] = useState([]);
  const [cargandoProductos, setCargandoProductos] = useState(true);
  const [errorCarga, setErrorCarga] = useState("");
  const [guardandoProducto, setGuardandoProducto] = useState(false);
  const [urlFoto, setUrlFoto] = useState("");
  const [alerta, setAlerta] = useState(null);
  const alertaIdRef = useRef(0);

  const notificar = useCallback((type, message) => {
    alertaIdRef.current += 1;
    setAlerta({ type, message, id: alertaIdRef.current });
  }, []);

  const [variantesApi, setVariantesApi] = useState([]);
  const [cargandoVariantes, setCargandoVariantes] = useState(true);
  const [errorVariantes, setErrorVariantes] = useState("");

  useEffect(() => {
    let activo = true;
    listarProductoVariantesApi()
      .then((datos) => {
        if (!Array.isArray(datos)) {
          throw new Error("La API no devolvió una lista válida de variantes.");
        }
        if (activo) {
          setVariantesApi(
            datos.map((v) => ({
              ...v,
              talle: v.talle || v.talla || "",
              insumos: Array.isArray(v.insumos) ? v.insumos : [],
            }))
          );
          setErrorVariantes("");
        }
      })
      .catch((err) => {
        if (activo) {
          setErrorVariantes(err.message || "No se pudieron cargar las variantes.");
        }
      })
      .finally(() => {
        if (activo) setCargandoVariantes(false);
      });
    return () => {
      activo = false;
    };
  }, []);

  const variantesDeProducto = useCallback(
    (producto) =>
      variantesApi.filter(
        (v) =>
          String(v.producto || "")
            .trim()
            .toLocaleLowerCase("es") ===
          String(producto?.nombre || "")
            .trim()
            .toLocaleLowerCase("es")
      ),
    [variantesApi]
  );

  useEffect(() => {
    let activo = true;
    Promise.all([listarProductosApi(), listarSubcategoriasProductoApi()])
      .then(([datos, subs]) => {
        if (!Array.isArray(datos)) {
          throw new Error("La API no devolvió una lista válida de productos.");
        }
        if (activo) {
          setProductos(
            datos.map((p) => ({
              ...p,
              variantes: Array.isArray(p.variantes) ? p.variantes : [],
            }))
          );
          if (Array.isArray(subs) && subs.length > 0) {
            setSubcategoriasApi(
              subs.filter(
                (s) =>
                  ![false, "Inactivo", "inactivo", "INACTIVO", 0].includes(
                    s.estado
                  )
              )
            );
          }
          setErrorCarga("");
        }
      })
      .catch((err) => {
        if (activo) {
          setErrorCarga(err.message || "No se pudieron cargar los productos.");
          notificar(
            "error",
            err.message || "No se pudieron cargar los productos."
          );
        }
      })
      .finally(() => {
        if (activo) setCargandoProductos(false);
      });
    return () => {
      activo = false;
    };
  }, [notificar]);

  const catalogoSubcategorias = useMemo(() => {
    const mapa = new Map();

    subcategoriasApi.forEach((s) => {
      const clave = normalizarTexto(s.nombre);
      if (!clave) return;
      mapa.set(clave, {
        id: s.id,
        nombre: s.nombre,
        grupo: inferirGrupoProducto(s.nombre, s.categoria),
      });
    });

    productos.forEach((p) => {
      const nombre = String(p.tipo || "").trim();
      const clave = normalizarTexto(nombre);
      if (!clave || mapa.has(clave)) return;
      mapa.set(clave, {
        id: p.id_subcategoria ?? null,
        nombre,
        grupo: inferirGrupoProducto(nombre, p.categoria || ""),
      });
    });

    if (mapa.size === 0) {
      TIPOS_RESPALDO.forEach((nombre) => {
        mapa.set(normalizarTexto(nombre), {
          id: null,
          nombre,
          grupo: inferirGrupoProducto(nombre),
        });
      });
    }

    return Array.from(mapa.values());
  }, [subcategoriasApi, productos]);

  const [busqueda, setBusqueda] = useState("");
  const [filtroPublico, setFiltroPublico] = useState("");
  const [filtroEstado, setFiltroEstado] = useState("");
  const [pagina, setPagina] = useState(1);
  const tableSlotRef = useRef(null);

  const [modal, setModal] = useState(null);
  const [productoId, setProductoId] = useState(null);
  const [formProducto, setFormProducto] = useState(PRODUCTO_VACIO);
  const [registrarVarianteInicial, setRegistrarVarianteInicial] = useState(true);
  const [formVariante, setFormVariante] = useState(VARIANTE_VACIA);
  const [variantesNuevas, setVariantesNuevas] = useState([]);
  const [pasoRegistro, setPasoRegistro] = useState(1);

  const [fotosProducto, setFotosProducto] = useState([]);
  const [subiendoFotos, setSubiendoFotos] = useState(false);
  const [subiendoFotoVariante, setSubiendoFotoVariante] = useState(false);
  const archivoVarianteRef = useRef(null);

  const [insumos, setInsumos] = useState([]);
  const [catalogoInsumos, setCatalogoInsumos] = useState([]);
  const [cargandoInsumos, setCargandoInsumos] = useState(false);
  const [errorCatalogoInsumos, setErrorCatalogoInsumos] = useState("");

  // Determina si el producto actual es Accesorios o Ropa
  const esAccesorioSeleccionado = useMemo(() => {
    if (formProducto.grupoTipo === "Accesorios") return true;
    const sub = catalogoSubcategorias.find(
      (s) => normalizarTexto(s.nombre) === normalizarTexto(formProducto.tipo)
    );
    return sub
      ? sub.grupo === "Accesorios"
      : inferirGrupoProducto(formProducto.tipo) === "Accesorios";
  }, [formProducto.grupoTipo, formProducto.tipo, catalogoSubcategorias]);

  const subcategoriasFiltradas = useMemo(() => {
    const porGrupo = catalogoSubcategorias.filter(
      (s) => s.grupo === formProducto.grupoTipo
    );
    return porGrupo.length > 0 ? porGrupo : catalogoSubcategorias;
  }, [catalogoSubcategorias, formProducto.grupoTipo]);

  const cargarCatalogoInsumos = useCallback(async () => {
    setCargandoInsumos(true);
    setErrorCatalogoInsumos("");
    try {
      const respuesta = await listarInsumosApi();
      const lista = Array.isArray(respuesta)
        ? respuesta
        : [
            respuesta?.items,
            respuesta?.insumos,
            respuesta?.data,
            respuesta?.resultados,
            respuesta?.registros,
          ].find(Array.isArray);
      if (!Array.isArray(lista)) {
        throw new Error("La API de insumos no devolvió un listado válido.");
      }
      const catalogo = lista
        .map((item) => ({
          id: Number(item.id_insumo ?? item.idInsumo ?? item.id),
          nombre: String(
            item.nombre ?? item.nombre_insumo ?? item.nombreInsumo ?? ""
          ).trim(),
          stock: Number(
            item.stock ??
              item.cantidad ??
              item.cantidad_disponible ??
              item.cantidadDisponible ??
              item.existencias ??
              0
          ),
          estado: item.estado ?? "Activo",
          raw: item,
        }))
        .filter(
          (item) =>
            Number.isInteger(item.id) &&
            item.id > 0 &&
            item.nombre &&
            ![false, "Inactivo", "inactivo", "INACTIVO", 0].includes(
              item.estado
            )
        );
      setCatalogoInsumos(catalogo);
      return catalogo;
    } catch (err) {
      setCatalogoInsumos([]);
      setErrorCatalogoInsumos(
        err.message || "No se pudieron cargar los insumos."
      );
      return [];
    } finally {
      setCargandoInsumos(false);
    }
  }, []);

  // Cargar insumos en el Paso 2 cuando el tipo es Accesorios
  useEffect(() => {
    if (modal !== "producto" || pasoRegistro !== 2 || !esAccesorioSeleccionado) {
      return;
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- carga asíncrona de insumos al entrar al paso 2
    cargarCatalogoInsumos();
  }, [modal, pasoRegistro, esAccesorioSeleccionado, cargarCatalogoInsumos]);

  const [nombreInsumo, setNombreInsumo] = useState("");
  const [cantidadInsumo, setCantidadInsumo] = useState(1);
  const [fichaAbierta, setFichaAbierta] = useState(null);
  const [error, setError] = useState("");
  const [camposTocados, setCamposTocados] = useState({});
  const [estadosGuardando, setEstadosGuardando] = useState([]);

  const tocarCampo = (campo) =>
    setCamposTocados((prev) => ({ ...prev, [campo]: true }));

  const errorNombre = (() => {
    const nombre = formProducto.nombre.trim();
    if (!nombre) return "El nombre del producto es obligatorio.";
    if (nombre.length < 2) return "El nombre debe tener al menos 2 caracteres.";
    if (nombre.length > 100) return "El nombre no puede superar 100 caracteres.";
    if (!/^[\p{L}\p{N} .,'’()\-/]+$/u.test(nombre)) {
      return "El nombre contiene caracteres no permitidos.";
    }
    if (
      productos.some(
        (p) =>
          p.id !== productoId &&
          p.nombre?.trim().toLocaleLowerCase("es") ===
            nombre.toLocaleLowerCase("es")
      )
    ) {
      return "Ya existe un producto con ese nombre.";
    }
    return "";
  })();

  const errorFotos =
    fotosProducto.length < 1
      ? "Agrega al menos una fotografía."
      : fotosProducto.length > 6
        ? "Se permiten máximo 6 fotografías."
        : fotosProducto.some((f) => !/^https?:\/\//i.test(f) || f.length > 2048)
          ? "Todas las fotografías deben tener una URL pública válida."
          : "";

  const errorPrecio =
    formVariante.precio === ""
      ? "El precio es obligatorio."
      : !Number.isFinite(Number(formVariante.precio)) ||
          Number(formVariante.precio) <= 0
        ? "El precio debe ser mayor que cero."
        : "";

  const errorStock =
    formVariante.stock === "" ||
    !Number.isInteger(Number(formVariante.stock)) ||
    Number(formVariante.stock) < 0
      ? "El stock debe ser un número entero igual o mayor que cero."
      : "";

  const errorCantidad =
    !Number.isInteger(Number(cantidadInsumo)) || Number(cantidadInsumo) <= 0
      ? "La cantidad debe ser un entero mayor que cero."
      : "";

  const errorUrl =
    urlFoto.trim() &&
    (!/^https?:\/\/[^\s]+$/i.test(urlFoto.trim()) ||
      urlFoto.trim().length > 2048)
      ? "Introduce una URL pública válida (máximo 2048 caracteres)."
      : "";

  const archivoRef = useRef(null);
  const productoBase = productos.find((p) => p.id === productoId);
  const productoActual = productoBase
    ? { ...productoBase, variantes: variantesDeProducto(productoBase) }
    : null;

  const [fotoActiva, setFotoActiva] = useState(0);
  const [zoomFoto, setZoomFoto] = useState(false);
  const [fotoFallida, setFotoFallida] = useState(false);
  const inicioArrastre = useRef(null);

  const normalizarFoto = (foto) => {
    if (typeof foto === "string") return foto.trim();
    if (foto && typeof foto === "object") {
      return String(
        foto.url ?? foto.url_foto ?? foto.foto ?? foto.ruta ?? foto.imagen ?? ""
      ).trim();
    }
    return "";
  };

  const fotosDetalle = productoActual
    ? [
        ...new Set(
          [
            ...(Array.isArray(productoActual.fotos) ? productoActual.fotos : []),
            productoActual.foto,
          ]
            .map(normalizarFoto)
            .filter(Boolean)
        ),
      ]
    : [];

  const cambiarFoto = (desplazamiento) => {
    if (!fotosDetalle.length) return;
    setFotoActiva(
      (actual) =>
        (actual + desplazamiento + fotosDetalle.length) % fotosDetalle.length
    );
    setZoomFoto(false);
    setFotoFallida(false);
  };

  const abrirDetalle = (p) => {
    setProductoId(p.id);
    setFotoActiva(0);
    setZoomFoto(false);
    setFotoFallida(false);
    setModal("ver");
  };

  const iniciarArrastreFoto = (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    inicioArrastre.current = { x: e.clientX, y: e.clientY };
  };

  const terminarArrastreFoto = (e) => {
    const inicio = inicioArrastre.current;
    inicioArrastre.current = null;
    if (!inicio || fotosDetalle.length < 2) return;
    const deltaX = e.clientX - inicio.x;
    const deltaY = e.clientY - inicio.y;
    if (Math.abs(deltaX) >= 45 && Math.abs(deltaX) > Math.abs(deltaY)) {
      cambiarFoto(deltaX < 0 ? 1 : -1);
    }
  };

  const cerrar = () => {
    setModal(null);
    setCamposTocados({});
    setPasoRegistro(1);
    setProductoId(null);
    setVariantesNuevas([]);
    setError("");
    setFichaAbierta(null);
  };

  const reiniciarFormularioVariante = () => {
    setFormVariante({ ...VARIANTE_VACIA });
    setInsumos([]);
    setNombreInsumo("");
    setCantidadInsumo(1);
    setCamposTocados((prev) => ({
      ...prev,
      precio: false,
      stock: false,
      cantidad: false,
    }));
    setError("");
  };

  const abrirCrear = () => {
    setCamposTocados({});
    setProductoId(null);
    const primerasRopa = catalogoSubcategorias.filter((s) => s.grupo === "Ropa");
    const inicial =
      primerasRopa[0] ||
      catalogoSubcategorias[0] || {
        id: null,
        nombre: "Camiseta",
        grupo: "Ropa",
      };

    setFormProducto({
      ...PRODUCTO_VACIO,
      grupoTipo: inicial.grupo,
      tipo: inicial.nombre,
      id_subcategoria: inicial.id,
      tipo_abastecimiento:
        inicial.grupo === "Accesorios" ? "fabricado" : "reventa",
    });
    setFotosProducto([]);
    setPasoRegistro(1);
    setRegistrarVarianteInicial(true);
    setVariantesNuevas([]);
    setUrlFoto("");
    reiniciarFormularioVariante();
    setModal("producto");
  };

  const abrirEditar = (p) => {
    setCamposTocados({});
    setProductoId(p.id);
    const subMatch = catalogoSubcategorias.find(
      (s) => normalizarTexto(s.nombre) === normalizarTexto(p.tipo)
    );
    const grupo = subMatch ? subMatch.grupo : inferirGrupoProducto(p.tipo);

    setFormProducto({
      nombre: p.nombre,
      estado: p.estado,
      tipo_abastecimiento:
        p.tipoAbastecimiento ||
        p.tipo_abastecimiento ||
        (grupo === "Accesorios" ? "fabricado" : "reventa"),
      descripcion: p.descripcion || "",
      grupoTipo: grupo,
      tipo: subMatch ? subMatch.nombre : p.tipo,
      id_subcategoria: subMatch?.id ?? p.id_subcategoria ?? null,
      publico: p.publico,
      foto: p.foto || "",
    });
    const galeria =
      Array.isArray(p.fotos) && p.fotos.length
        ? p.fotos
        : p.foto
          ? [p.foto]
          : [];
    setFotosProducto(galeria);
    setUrlFoto("");
    setPasoRegistro(1);
    setRegistrarVarianteInicial(false);
    setVariantesNuevas([]);
    reiniciarFormularioVariante();
    setModal("producto");
  };

  const seleccionarGrupoProducto = (grupo) => {
    const candidatos = catalogoSubcategorias.filter((s) => s.grupo === grupo);
    const elegido = candidatos[0];

    setFormProducto((prev) => ({
      ...prev,
      grupoTipo: grupo,
      tipo: elegido ? elegido.nombre : prev.tipo,
      id_subcategoria: elegido ? elegido.id : prev.id_subcategoria,
      ...(productoId === null
        ? {
            tipo_abastecimiento:
              grupo === "Accesorios" ? "fabricado" : "reventa",
          }
        : {}),
    }));

    // Si cambia a Ropa, se limpian inmediatamente las fichas técnicas de insumos
    if (grupo !== "Accesorios") {
      setInsumos([]);
      setNombreInsumo("");
      setCantidadInsumo(1);
      setVariantesNuevas((prev) =>
        prev.map((v) => ({ ...v, insumos: [] }))
      );
    }
    setError("");
  };

  /* =========================================
     FOTOGRAFÍA (Subida real a Supabase Storage)
  ========================================= */
  const cargarFoto = async (e) => {
    const archivos = Array.from(e.target.files || []);
    e.target.value = "";
    if (!archivos.length) return;
    if (fotosProducto.length + archivos.length > 6) {
      setError("Puedes seleccionar máximo 6 fotografías por producto.");
      return;
    }
    try {
      setSubiendoFotos(true);
      setError("");
      const subidas = await Promise.all(
        archivos.map((archivo) =>
          subirImagen(archivo, CARPETAS_UPLOAD.PRODUCTOS)
        )
      );
      const nuevasUrls = subidas.map((res) => res.url).filter(Boolean);
      setFotosProducto((prev) => [...prev, ...nuevasUrls].slice(0, 6));
    } catch (err) {
      setError(err.message || "No se pudieron subir las imágenes a Storage.");
    } finally {
      setSubiendoFotos(false);
    }
  };

  const cargarFotoVariante = async (e) => {
    const archivo = e.target.files?.[0];
    e.target.value = "";
    if (!archivo) return;
    try {
      setSubiendoFotoVariante(true);
      setError("");
      const res = await subirImagen(archivo, CARPETAS_UPLOAD.VARIANTES);
      setFormVariante((prev) => ({ ...prev, foto: res.url }));
    } catch (err) {
      setError(err.message || "No se pudo subir la imagen de la variante.");
    } finally {
      setSubiendoFotoVariante(false);
    }
  };

  const quitarFoto = (indice) => {
    tocarCampo("fotos");
    setFotosProducto((prev) => prev.filter((_, i) => i !== indice));
    setError("");
  };

  /* =========================================
     CÁLCULO Y VALIDACIÓN DE CONSUMO DE INSUMOS
  ========================================= */
  const calcularConsumoInsumos = useCallback(
    (listaVariantes) => {
      const mapaConsumo = new Map();
      if (!esAccesorioSeleccionado) return mapaConsumo;

      listaVariantes.forEach((v) => {
        const stockVar = Number(v.stock);
        const multiplicador =
          Number.isInteger(stockVar) && stockVar > 0 ? stockVar : 1;
        const fichaVar = Array.isArray(v.insumos) ? v.insumos : [];

        fichaVar.forEach((item) => {
          const id = Number(item.id);
          const totalItem = Number(item.cantidad) * multiplicador;
          const prev = mapaConsumo.get(id) || {
            id,
            nombre: item.nombre || `Insumo #${id}`,
            cantidadTotal: 0,
          };
          prev.cantidadTotal += totalItem;
          mapaConsumo.set(id, prev);
        });
      });

      return mapaConsumo;
    },
    [esAccesorioSeleccionado]
  );

  const validarStockGlobalInsumos = useCallback(
    (listaVariantes, catalogoActual = catalogoInsumos) => {
      if (!esAccesorioSeleccionado) return "";
      const consumoTotal = calcularConsumoInsumos(listaVariantes);

      for (const [, req] of consumoTotal.entries()) {
        const insumoCatalogo = catalogoActual.find(
          (c) => Number(c.id) === Number(req.id)
        );
        if (!insumoCatalogo) {
          return `El insumo "${req.nombre}" no existe o está inactivo en inventario.`;
        }
        const disponible = Number(insumoCatalogo.stock ?? 0);
        if (disponible <= 0) {
          return `Sin stock disponible para "${insumoCatalogo.nombre}" (disponible: 0). No se puede registrar el accesorio.`;
        }
        if (req.cantidadTotal > disponible) {
          return `Stock insuficiente de "${insumoCatalogo.nombre}": se requieren ${req.cantidadTotal} unidad(es) en total y solo hay ${disponible} disponibles.`;
        }
      }
      return "";
    },
    [esAccesorioSeleccionado, calcularConsumoInsumos, catalogoInsumos]
  );

  const siguientePaso = (e) => {
    e.preventDefault();
    setCamposTocados((prev) => ({ ...prev, nombre: true, fotos: true }));
    if (errorNombre) {
      setError(errorNombre);
      return;
    }
    if (errorFotos) {
      setError(errorFotos);
      return;
    }
    if (!formProducto.tipo) {
      setError("Debes seleccionar una subcategoría o tipo de producto.");
      return;
    }
    setError("");
    setPasoRegistro(2);
  };

  /* =========================================
     AGREGAR VARIANTE A LA LISTA DEL PASO 2
  ========================================= */
  const construirVarianteActual = () => {
    const fichaLimpia = esAccesorioSeleccionado
      ? insumos.map((i) => ({
          id: Number(i.id),
          nombre: i.nombre,
          cantidad: Number(i.cantidad),
        }))
      : [];

    return {
      tempId: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      color: formVariante.color,
      talla: formVariante.talle,
      talle: formVariante.talle,
      precio: Number(formVariante.precio),
      stock: Number(formVariante.stock) || 0,
      estado: formVariante.estado,
      ...(formVariante.foto ? { foto: formVariante.foto } : {}),
      insumos: fichaLimpia,
    };
  };

  const agregarOtraVariante = () => {
    setCamposTocados((prev) => ({
      ...prev,
      precio: true,
      stock: true,
    }));

    if (errorPrecio || errorStock) {
      setError(errorPrecio || errorStock);
      return;
    }

    const duplicada = variantesNuevas.some(
      (v) =>
        v.color === formVariante.color &&
        (v.talla || v.talle) === formVariante.talle
    );
    if (duplicada) {
      setError(
        `Ya agregaste una variante con color ${formVariante.color} y talla ${formVariante.talle}.`
      );
      return;
    }

    const nuevaVariante = construirVarianteActual();
    const listaTentativa = [...variantesNuevas, nuevaVariante];

    if (esAccesorioSeleccionado) {
      const errStock = validarStockGlobalInsumos(listaTentativa);
      if (errStock) {
        setError(errStock);
        notificar("error", errStock);
        return;
      }
    }

    setVariantesNuevas(listaTentativa);
    reiniciarFormularioVariante();
  };

  /* =========================================
     GUARDAR PRODUCTO (REGISTRAR Y EDITAR)
  ========================================= */
  const guardarProducto = async (e) => {
    e.preventDefault();
    if (guardandoProducto) return;
    if (pasoRegistro !== 2) return;

    setCamposTocados((prev) => ({
      ...prev,
      nombre: true,
      fotos: true,
    }));

    if (errorFotos) {
      setError(errorFotos);
      return;
    }

    const nombre = formProducto.nombre.trim();
    if (errorNombre) {
      setError(errorNombre);
      return;
    }

    if (
      fotosProducto.some(
        (f) =>
          (!f.startsWith("https://") && !f.startsWith("http://")) ||
          f.length > 2048
      )
    ) {
      setError(
        "Espera a que finalice la subida o ingresa URLs públicas válidas de las imágenes."
      );
      return;
    }

    // Reunir todas las variantes nuevas a registrar (las ya añadidas + la que esté diligenciada en el form)
    let variantesFinales = [...variantesNuevas];
    const hayFormDiligenciado =
      registrarVarianteInicial &&
      (formVariante.precio !== "" ||
        Number(formVariante.stock) > 0 ||
        (esAccesorioSeleccionado && insumos.length > 0));

    if (hayFormDiligenciado) {
      setCamposTocados((prev) => ({ ...prev, precio: true, stock: true }));
      if (errorPrecio || errorStock) {
        setError(errorPrecio || errorStock);
        return;
      }
      const actual = construirVarianteActual();
      const yaExisteEnLista = variantesFinales.some(
        (v) =>
          v.color === actual.color &&
          (v.talla || v.talle) === (actual.talla || actual.talle)
      );
      if (yaExisteEnLista) {
        setError(
          `Ya agregaste una variante con color ${actual.color} y talla ${actual.talla}.`
        );
        return;
      }
      variantesFinales.push(actual);
    }

    // Validar stock total de insumos si es Accesorio
    let catalogoFresco = catalogoInsumos;
    const consumoTotal = calcularConsumoInsumos(variantesFinales);

    if (esAccesorioSeleccionado && consumoTotal.size > 0) {
      catalogoFresco = await cargarCatalogoInsumos();
      const errStockInsumos = validarStockGlobalInsumos(
        variantesFinales,
        catalogoFresco
      );
      if (errStockInsumos) {
        setError(errStockInsumos);
        notificar("error", errStockInsumos);
        return;
      }
    }

    const subSeleccionada = catalogoSubcategorias.find(
      (s) => normalizarTexto(s.nombre) === normalizarTexto(formProducto.tipo)
    );
    const idSubcategoriaValido =
      formProducto.id_subcategoria ?? subSeleccionada?.id ?? null;

    const editando = productoId !== null;
    const primeraVariante =
      !editando && variantesFinales.length > 0 ? variantesFinales[0] : null;
    const variantesExtra = editando
      ? variantesFinales
      : variantesFinales.slice(1);

    const formatearVariantePayload = (v, incluirProductoRef = false) => {
      const fichaPayload = esAccesorioSeleccionado
        ? (v.insumos || []).map((i) => ({
            id: Number(i.id),
            cantidad: Number(i.cantidad),
          }))
        : [];
      return {
        ...(incluirProductoRef
          ? { id_producto: Number(productoId), producto: nombre }
          : {}),
        color: v.color,
        talla: v.talla || v.talle,
        precio: Number(v.precio),
        stock: Number(v.stock) || 0,
        estado: v.estado,
        ...(v.foto ? { foto: v.foto } : {}),
        insumos: fichaPayload,
      };
    };

    const datos = {
      nombre,
      tipo: subSeleccionada?.nombre || formProducto.tipo,
      ...(idSubcategoriaValido
        ? { id_subcategoria: idSubcategoriaValido }
        : {}),
      publico: formProducto.publico,
      descripcion: formProducto.descripcion.trim(),
      estado: formProducto.estado,
      tipo_abastecimiento: formProducto.tipo_abastecimiento || "reventa",
      fotos: fotosProducto,
      ...(primeraVariante
        ? { variante: formatearVariantePayload(primeraVariante, false) }
        : {}),
    };

    try {
      setGuardandoProducto(true);
      setError("");
      const guardado = editando
        ? await actualizarProductoApi(productoId, datos)
        : await registrarProductoApi(datos);

      const idProductoFinal = guardado?.id ?? productoId;

      // Registrar las variantes adicionales (o nuevas en edición)
      if (variantesExtra.length > 0 && idProductoFinal) {
        for (const vExtra of variantesExtra) {
          const payloadVar = {
            ...formatearVariantePayload(vExtra, false),
            id_producto: Number(idProductoFinal),
            producto: nombre,
          };
          await registrarVarianteProductoApi(payloadVar);
        }
      }

      // Descontar en Insumos las cantidades usadas por todas las variantes de Accesorios
      if (esAccesorioSeleccionado && consumoTotal.size > 0) {
        for (const [idIns, req] of consumoTotal.entries()) {
          const insumoCat = catalogoFresco.find(
            (c) => Number(c.id) === Number(idIns)
          );
          if (insumoCat) {
            await descontarStockInsumoApi(insumoCat, req.cantidadTotal);
          }
        }
      }

      setProductos((prev) => {
        const sinDuplicado = prev.filter((p) => p.id !== guardado.id);
        return [
          ...sinDuplicado,
          {
            ...guardado,
            variantes: Array.isArray(guardado.variantes)
              ? guardado.variantes
              : [],
          },
        ];
      });
      setPagina(1);
      cerrar();

      try {
        const [lista, listaVar] = await Promise.all([
          listarProductosApi(),
          listarProductoVariantesApi().catch(() => null),
        ]);
        if (!Array.isArray(lista)) {
          throw new Error("Respuesta de listado inválida.");
        }
        setProductos(
          lista.map((p) => ({
            ...p,
            variantes: Array.isArray(p.variantes) ? p.variantes : [],
          }))
        );
        if (Array.isArray(listaVar)) {
          setVariantesApi(
            listaVar.map((v) => ({
              ...v,
              talle: v.talle || v.talla || "",
              insumos: Array.isArray(v.insumos) ? v.insumos : [],
            }))
          );
        }
        setErrorCarga("");
        notificar(
          "success",
          editando
            ? esAccesorioSeleccionado && consumoTotal.size > 0
              ? "Producto actualizado e insumos descontados correctamente."
              : "Producto actualizado correctamente."
            : esAccesorioSeleccionado && consumoTotal.size > 0
              ? "Accesorio registrado y stock de insumos descontado correctamente."
              : "Producto registrado correctamente."
        );
      } catch (err) {
        notificar(
          "error",
          `Producto guardado, pero no se pudo actualizar el listado: ${err.message}`
        );
      }
    } catch (err) {
      const msg = err.message || "No se pudo guardar el producto.";
      setError(msg);
      notificar("error", msg);
    } finally {
      setGuardandoProducto(false);
    }
  };

  const cambiarEstadoProducto = async (producto) => {
    if (estadosGuardando.includes(producto.id)) return;
    const nuevoEstado = producto.estado === "Activo" ? "Inactivo" : "Activo";
    setEstadosGuardando((prev) => [...prev, producto.id]);

    try {
      const actualizado = await actualizarProductoApi(producto.id, {
        estado: nuevoEstado,
      });
      if (!actualizado || actualizado.estado !== nuevoEstado) {
        throw new Error("El backend no confirmó el nuevo estado.");
      }
      setProductos((prev) =>
        prev.map((p) =>
          p.id === producto.id
            ? {
                ...p,
                ...actualizado,
                variantes: Array.isArray(actualizado.variantes)
                  ? actualizado.variantes
                  : p.variantes,
              }
            : p
        )
      );
      notificar("success", "Estado actualizado correctamente.");
    } catch (err) {
      notificar(
        "error",
        err.message || "No se pudo actualizar el estado del producto."
      );
    } finally {
      setEstadosGuardando((prev) => prev.filter((id) => id !== producto.id));
    }
  };

  const eliminarProducto = async () => {
    if (productoId == null || guardandoProducto) return;
    const idEliminar = productoId;
    try {
      setGuardandoProducto(true);
      setError("");
      await eliminarProductoApi(idEliminar);
      setProductos((prev) =>
        prev.filter((p) => String(p.id) !== String(idEliminar))
      );
      cerrar();

      try {
        const lista = await listarProductosApi();
        if (!Array.isArray(lista)) throw new Error("Listado inválido.");
        setProductos(
          lista.map((p) => ({
            ...p,
            variantes: Array.isArray(p.variantes) ? p.variantes : [],
          }))
        );
        setErrorCarga("");
        notificar("success", "Producto eliminado correctamente.");
      } catch (recargaError) {
        notificar(
          "error",
          `Se eliminó el producto, pero no se pudo actualizar el listado: ${recargaError.message}`
        );
      }
    } catch (err) {
      setError(err.message || "No se pudo eliminar el producto.");
    } finally {
      setGuardandoProducto(false);
    }
  };

  /* =========================================
     VARIANTES Y AGREGAR INSUMO A FICHA TÉCNICA
  ========================================= */
  const abrirVariantes = (p) => {
    setProductoId(p.id);
    setFichaAbierta(null);
    reiniciarFormularioVariante();
    setModal("variantes");
  };

  const agregarInsumo = () => {
    if (!esAccesorioSeleccionado) return;
    const idInsumo = Number(nombreInsumo);
    const cantidad = Number(cantidadInsumo);
    const seleccionado = catalogoInsumos.find((i) => i.id === idInsumo);
    if (!seleccionado) {
      setError("Selecciona un insumo registrado en la lista.");
      return;
    }
    tocarCampo("cantidad");
    if (!Number.isInteger(cantidad) || cantidad <= 0) {
      setError("La cantidad debe ser un número entero mayor que cero.");
      return;
    }

    const existente = insumos.find((i) => i.id === idInsumo);
    const cantidadAcumulada =
      (existente ? Number(existente.cantidad) : 0) + cantidad;

    const stockVarActual = Number(formVariante.stock);
    const multActual =
      Number.isInteger(stockVarActual) && stockVarActual > 0
        ? stockVarActual
        : 1;

    // Sumar lo que ya consumen las variantes agregadas previamente de ese mismo insumo
    const consumoPrevio = calcularConsumoInsumos(variantesNuevas).get(idInsumo)
      ?.cantidadTotal || 0;
    const totalRequerido = consumoPrevio + cantidadAcumulada * multActual;
    const stockDisponible = Number(seleccionado.stock ?? 0);

    if (stockDisponible <= 0) {
      const msg = `El insumo "${seleccionado.nombre}" no tiene stock disponible (0 unidades).`;
      setError(msg);
      notificar("error", msg);
      return;
    }

    if (totalRequerido > stockDisponible) {
      const msg = `Stock insuficiente para "${seleccionado.nombre}": se requieren ${totalRequerido} unidad(es) y solo hay ${stockDisponible} disponible(s).`;
      setError(msg);
      notificar("error", msg);
      return;
    }

    setInsumos((prev) => {
      if (existente) {
        return prev.map((i) =>
          i.id === idInsumo
            ? {
                ...i,
                cantidad: cantidadAcumulada,
                stockDisponible,
              }
            : i
        );
      }
      return [
        ...prev,
        {
          id: seleccionado.id,
          nombre: seleccionado.nombre,
          cantidad,
          stockDisponible,
        },
      ];
    });
    setNombreInsumo("");
    setCantidadInsumo(1);
    setError("");
  };

  /* =========================================
     FILTROS, KPIS Y PAGINACIÓN
  ========================================= */
  const normalizarBusqueda = (valor) =>
    String(valor ?? "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLocaleLowerCase("es")
      .trim();

  const filtrados = useMemo(() => {
    const termino = normalizarBusqueda(busqueda);
    return productos.filter((p) => {
      const numeroVariantes = variantesDeProducto(p).length;
      const camposBuscables = [
        p.id,
        `#${p.id}`,
        p.nombre,
        p.tipo,
        p.publico,
        p.estado,
        p.descripcion,
        String(numeroVariantes),
        `${numeroVariantes} variante${numeroVariantes === 1 ? "" : "s"}`,
      ];
      const coincideBusqueda =
        !termino ||
        camposBuscables.some((campo) =>
          normalizarBusqueda(campo).includes(termino)
        );
      return (
        coincideBusqueda &&
        (!filtroPublico || p.publico === filtroPublico) &&
        (!filtroEstado || p.estado === filtroEstado)
      );
    });
  }, [productos, variantesDeProducto, busqueda, filtroPublico, filtroEstado]);

  const indicadores = useMemo(
    () => [
      {
        title: "Total productos",
        value: productos.length,
        label: "Registrados en el catálogo",
        icon: <Package size={22} />,
      },
      {
        title: "Activos",
        value: productos.filter((item) => item.estado === "Activo").length,
        label: "Disponibles en catálogo",
        icon: <CheckCircle2 size={22} />,
      },
      {
        title: "Con variantes",
        value: productos.filter(
          (item) => variantesDeProducto(item).length > 0
        ).length,
        label: "Tienen tallas o colores",
        icon: <Layers size={22} />,
      },
      {
        title: "Inactivos",
        value: productos.filter((item) => item.estado === "Inactivo").length,
        label: "Fuera de catálogo",
        icon: <XCircle size={22} />,
      },
    ],
    [productos, variantesDeProducto]
  );

  const porPagina = useFilasPorPagina(tableSlotRef, {
    alCambiar: () => setPagina(1),
    recalcularCon: filtrados.length,
  });
  const totalPaginas = Math.max(1, Math.ceil(filtrados.length / porPagina));
  const paginaActual = Math.min(pagina, totalPaginas);
  const inicio = (paginaActual - 1) * porPagina;
  const visibles = filtrados.slice(inicio, inicio + porPagina);

  /* =========================================
     COLUMNAS DE TABLEGLOBAL (IGUAL A INSUMOS)
  ========================================= */
  const columnas = [
    {
      header: "ID",
      render: (p) => `#${p.id}`,
    },
    {
      header: "Producto",
      render: (p) => (
        <div className="prod-ref-item-cell">
          <ImagenProducto
            key={`${p.id}-${p.foto}`}
            src={p.foto}
            nombre={p.nombre}
            className="prod-ref-avatar"
          />
          <div className="prod-ref-item-info">
            <strong>{p.nombre}</strong>
          </div>
        </div>
      ),
    },
    {
      header: "Tipo",
      render: (p) => <span className="prod-chip-cat">{p.tipo}</span>,
    },
    {
      header: "Público",
      render: (p) => p.publico,
    },
    {
      header: "Variantes",
      render: (p) => {
        const cantidad = variantesDeProducto(p).length;
        return (
          <button
            type="button"
            className="prod-variantes-btn"
            onClick={() => abrirVariantes(p)}
          >
            <Layers size={14} />
            <span>
              {cantidad} {cantidad === 1 ? "variante" : "variantes"}
            </span>
          </button>
        );
      },
    },
    {
      header: "Estado",
      render: (p) => {
        const guardandoEstado = estadosGuardando.includes(p.id);
        return (
          <button
            type="button"
            className="prod-status-toggle"
            title={`Cambiar a ${p.estado === "Activo" ? "Inactivo" : "Activo"}`}
            disabled={guardandoEstado}
            onClick={() => cambiarEstadoProducto(p)}
          >
            <span
              className={`prod-status-pill ${
                p.estado === "Activo" ? "active" : "inactive"
              }`}
            >
              <span className="prod-status-dot" />
              {guardandoEstado ? "Guardando..." : p.estado}
            </span>
          </button>
        );
      },
    },
    {
      header: "Acciones",
      render: (p) => (
        <div className="prod-ref-actions">
          <button
            type="button"
            className="btn-icon view"
            title="Consultar"
            aria-label={`Consultar ${p.nombre}`}
            onClick={() => abrirDetalle(p)}
          >
            <Eye size={16} />
          </button>
          <button
            type="button"
            className="btn-icon edit"
            title="Editar"
            aria-label={`Editar ${p.nombre}`}
            onClick={() => abrirEditar(p)}
          >
            <Pencil size={16} />
          </button>
          <button
            type="button"
            className="btn-icon delete"
            title="Eliminar"
            aria-label={`Eliminar ${p.nombre}`}
            onClick={() => {
              setProductoId(p.id);
              setError("");
              setModal("eliminar");
            }}
          >
            <Trash2 size={16} />
          </button>
        </div>
      ),
    },
  ];

  /* =========================================
     CAMPOS DE VARIANTE
  ========================================= */
  const renderCamposVariante = () => (
    <div className="prod-campos-grid">
      <div className="prod-field-group">
        <label>COLOR</label>
        <select
          value={formVariante.color}
          onChange={(e) =>
            setFormVariante((prev) => ({
              ...prev,
              color: e.target.value,
            }))
          }
        >
          {COLORES.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </div>

      <div className="prod-field-group">
        <label>TALLA</label>
        <select
          value={formVariante.talle}
          onChange={(e) =>
            setFormVariante((prev) => ({
              ...prev,
              talle: e.target.value,
            }))
          }
        >
          {TALLAS.map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
      </div>

      <div className="prod-field-group">
        <label>PRECIO (COP) *</label>
        <input
          type="number"
          min="1"
          placeholder="45000"
          value={formVariante.precio}
          onBlur={() => tocarCampo("precio")}
          onChange={(e) => {
            tocarCampo("precio");
            setFormVariante((prev) => ({ ...prev, precio: e.target.value }));
          }}
        />
        {camposTocados.precio && errorPrecio && (
          <small className="prod-field-error" role="alert">
            {errorPrecio}
          </small>
        )}
      </div>

      <div className="prod-field-group">
        <label>ESTADO</label>
        <select
          value={formVariante.estado}
          onChange={(e) =>
            setFormVariante((prev) => ({
              ...prev,
              estado: e.target.value,
            }))
          }
        >
          <option>Activo</option>
          <option>Inactivo</option>
        </select>
      </div>

      <div className="prod-field-group">
        <label>STOCK *</label>
        <input
          type="number"
          min="0"
          step="1"
          value={formVariante.stock}
          onBlur={() => tocarCampo("stock")}
          onChange={(e) => {
            tocarCampo("stock");
            setFormVariante((prev) => ({ ...prev, stock: e.target.value }));
          }}
        />
        {camposTocados.stock && errorStock && (
          <small className="prod-field-error" role="alert">
            {errorStock}
          </small>
        )}
      </div>

      <div className="prod-field-group">
        <label>FOTO DE VARIANTE (OPCIONAL)</label>
        <input
          ref={archivoVarianteRef}
          type="file"
          accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
          onChange={cargarFotoVariante}
          style={{ display: "none" }}
        />
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "10px",
            flexWrap: "wrap",
          }}
        >
          <button
            type="button"
            className="btn-cancel-custom"
            disabled={subiendoFotoVariante}
            onClick={() => archivoVarianteRef.current?.click()}
            style={{ padding: "10px 14px", fontSize: "13px" }}
          >
            <ImagePlus size={15} />
            <span>
              {subiendoFotoVariante
                ? "Subiendo imagen..."
                : "Subir foto de variante"}
            </span>
          </button>

          {formVariante.foto && (
            <div className="prod-variante-foto-preview">
              <ImagenProducto
                src={formVariante.foto}
                nombre="Vista previa variante"
                className="prod-variante-foto-thumb"
              />
              <button
                type="button"
                className="btn-cancel-custom"
                onClick={() =>
                  setFormVariante((prev) => ({ ...prev, foto: "" }))
                }
                aria-label="Quitar foto de variante"
                style={{ padding: "6px 8px" }}
              >
                <X size={14} />
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );

  /* =========================================
     FICHA TÉCNICA (SOLO EN VARIANTES Y SOLO SI ES ACCESORIOS)
  ========================================= */
  const renderInsumos = () => {
    if (!esAccesorioSeleccionado) return null;

    const stockVarActual = Number(formVariante.stock);
    const unidadesFabricar =
      Number.isInteger(stockVarActual) && stockVarActual > 0
        ? stockVarActual
        : 1;

    return (
      <>
        <div className="prod-section-divider">FICHA TÉCNICA · INSUMOS</div>
        <p className="prod-field-hint">
          Selecciona los insumos registrados que se necesitan para fabricar esta
          variante de accesorio. Se descontarán automáticamente del inventario de
          insumos
          {unidadesFabricar > 1
            ? ` (calculado para ${unidadesFabricar} unidades en stock).`
            : "."}
        </p>

        <div className="prod-insumos-row">
          <div className="prod-field-group">
            <label>INSUMO</label>
            <select
              value={nombreInsumo}
              onChange={(e) => {
                setNombreInsumo(e.target.value);
                setError("");
              }}
              disabled={cargandoInsumos || catalogoInsumos.length === 0}
            >
              <option value="">
                {cargandoInsumos
                  ? "Cargando insumos..."
                  : "Selecciona un insumo"}
              </option>
              {catalogoInsumos.map((item) => (
                <option
                  key={item.id}
                  value={String(item.id)}
                  disabled={Number(item.stock ?? 0) <= 0}
                >
                  {item.nombre} (Stock: {item.stock})
                </option>
              ))}
            </select>
          </div>

          <div className="prod-field-group">
            <label>CANTIDAD</label>
            <input
              type="number"
              min="1"
              step="1"
              value={cantidadInsumo}
              onChange={(e) => {
                tocarCampo("cantidad");
                setCantidadInsumo(e.target.value);
              }}
            />
            {camposTocados.cantidad && errorCantidad && (
              <small className="prod-field-error" role="alert">
                {errorCantidad}
              </small>
            )}
          </div>

          <button
            type="button"
            className="btn-submit-custom"
            onClick={agregarInsumo}
            disabled={cargandoInsumos || catalogoInsumos.length === 0}
            style={{ height: "44px" }}
          >
            <Plus size={15} />
            <span>Agregar</span>
          </button>
        </div>

        {errorCatalogoInsumos && (
          <p className="prod-form-error" role="alert">
            {errorCatalogoInsumos}
          </p>
        )}

        {!cargandoInsumos &&
          !errorCatalogoInsumos &&
          catalogoInsumos.length === 0 && (
            <p className="prod-field-hint">
              No hay insumos disponibles. Registra primero los insumos en su
              módulo.
            </p>
          )}

        <div className="prod-subtable-wrap">
          <table className="prod-subtable">
            <thead>
              <tr>
                <th>INSUMO</th>
                <th>CANT. / UNIDAD</th>
                <th>TOTAL A DESCONTAR</th>
                <th>STOCK DISP.</th>
                <th style={{ width: "80px", textAlign: "center" }}>ACCIÓN</th>
              </tr>
            </thead>
            <tbody>
              {insumos.map((i) => {
                const catItem = catalogoInsumos.find(
                  (c) => Number(c.id) === Number(i.id)
                );
                const stockActual = Number(
                  catItem?.stock ?? i.stockDisponible ?? 0
                );
                const totalDescontar = Number(i.cantidad) * unidadesFabricar;
                const sinSuficiente = totalDescontar > stockActual;

                return (
                  <tr key={i.id}>
                    <td>{i.nombre}</td>
                    <td>{i.cantidad}</td>
                    <td>
                      <strong
                        style={
                          sinSuficiente
                            ? { color: "var(--prod-red-text)" }
                            : undefined
                        }
                      >
                        {totalDescontar}
                      </strong>
                    </td>
                    <td>{stockActual}</td>
                    <td style={{ textAlign: "center" }}>
                      <button
                        type="button"
                        className="prod-close-button"
                        style={{ color: "var(--prod-red-text)" }}
                        onClick={() =>
                          setInsumos((prev) =>
                            prev.filter((x) => x.id !== i.id)
                          )
                        }
                        aria-label={`Quitar ${i.nombre}`}
                      >
                        <Trash2 size={16} />
                      </button>
                    </td>
                  </tr>
                );
              })}
              {!insumos.length && (
                <tr>
                  <td colSpan={5} className="prod-subtable-empty">
                    No hay insumos agregados.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </>
    );
  };

  /* =========================================
     INTERFAZ PRINCIPAL (ESTRUCTURA INSUMOS)
  ========================================= */
  return (
    <div className="ru-root ru-list-view ru-list-page productos-page">
      {alerta && (
        <AppAlert
          key={alerta.id || `${alerta.type}-${alerta.message}`}
          type={alerta.type}
          message={alerta.message}
          duration={3500}
          onClose={() => setAlerta(null)}
        />
      )}

      <div className="ru-v-header">
        <div className="ru-v-header-info">
          <div className="ru-eyebrow">MÓDULO</div>
          <h1 className="ru-v-title">Gestión de Productos</h1>
        </div>
      </div>

      <KpiGlobal kpis={indicadores} />

      <FiltrarBuscarGlobal
        searchPlaceholder="Buscar por ID, producto, tipo, público, variantes o estado..."
        searchValue={busqueda}
        onSearchChange={(valor) => {
          setBusqueda(valor);
          setPagina(1);
        }}
        action={
          <button
            type="button"
            className="btn btn-primary"
            onClick={abrirCrear}
            disabled={cargandoProductos}
          >
            <Plus size={16} />
            <span>REGISTRAR PRODUCTO</span>
          </button>
        }
        filters={
          <div className="prod-filtros-barra">
            <div className="prod-filtro-grupo">
              <label htmlFor="prod-filtro-publico">Público:</label>
              <select
                id="prod-filtro-publico"
                value={filtroPublico}
                onChange={(event) => {
                  setFiltroPublico(event.target.value);
                  setPagina(1);
                }}
              >
                <option value="">Todos los públicos</option>
                {PUBLICOS.map((p) => (
                  <option key={p.nombre} value={p.nombre}>
                    {p.nombre}
                  </option>
                ))}
              </select>
            </div>

            <div className="prod-filtro-grupo">
              <label htmlFor="prod-filtro-estado">Estado:</label>
              <select
                id="prod-filtro-estado"
                value={filtroEstado}
                onChange={(event) => {
                  setFiltroEstado(event.target.value);
                  setPagina(1);
                }}
              >
                <option value="">Todos los estados</option>
                <option value="Activo">Activo</option>
                <option value="Inactivo">Inactivo</option>
              </select>
            </div>

            {(filtroPublico || filtroEstado) && (
              <button
                type="button"
                className="prod-limpiar-filtros"
                onClick={() => {
                  setFiltroPublico("");
                  setFiltroEstado("");
                  setPagina(1);
                }}
              >
                Limpiar filtros
              </button>
            )}
          </div>
        }
      />

      {errorCarga && (
        <p className="prod-form-error" role="alert">
          {errorCarga}
        </p>
      )}

      <div className="ru-v-table-slot" ref={tableSlotRef}>
        <TableGlobal
          title="Listado de Productos"
          totalCount={filtrados.length}
          pageInfoTop={`Página ${paginaActual} de ${totalPaginas}`}
          columns={columnas}
          data={visibles}
          currentPage={paginaActual}
          totalPages={totalPaginas}
          onPageChange={setPagina}
          paginationText={`Mostrando ${
            filtrados.length ? inicio + 1 : 0
          }-${Math.min(inicio + porPagina, filtrados.length)} de ${
            filtrados.length
          } registros`}
          emptyMessage={
            cargandoProductos
              ? "Cargando productos..."
              : "No se encontraron productos."
          }
        />
      </div>

      {/* =====================================
          REGISTRAR / EDITAR PRODUCTO (MISMO FLUJO EN AMBOS)
      ===================================== */}
      {modal === "producto" && (
        <Modal
          grande
          registro
          etiqueta={
            productoId !== null
              ? `EDITAR · PRODUCTO #${productoId}`
              : "NUEVO PRODUCTO"
          }
          titulo={
            pasoRegistro === 1
              ? productoId !== null
                ? "Editar Producto"
                : "Registrar Producto"
              : "Variantes del Producto"
          }
          descripcion={`Paso ${pasoRegistro} de 2`}
          onClose={cerrar}
          footer={
            <>
              <button
                type="button"
                className="btn-cancel-custom"
                onClick={
                  pasoRegistro === 2
                    ? () => {
                        setPasoRegistro(1);
                        setError("");
                      }
                    : cerrar
                }
              >
                {pasoRegistro === 2 ? "Volver" : "Cancelar"}
              </button>
              <button
                type={pasoRegistro === 1 ? "button" : "submit"}
                form={pasoRegistro === 2 ? "form-producto" : undefined}
                className="btn-submit-custom"
                disabled={
                  guardandoProducto || subiendoFotos || subiendoFotoVariante
                }
                onClick={pasoRegistro === 1 ? siguientePaso : undefined}
              >
                {subiendoFotos || subiendoFotoVariante
                  ? "Subiendo imagen..."
                  : pasoRegistro === 1
                    ? "Siguiente: variantes"
                    : guardandoProducto
                      ? productoId !== null
                        ? "Guardando cambios..."
                        : "Registrando..."
                      : productoId !== null
                        ? "Guardar cambios"
                        : "Registrar producto"}
              </button>
            </>
          }
        >
          <form id="form-producto" onSubmit={guardarProducto} noValidate>
            <div className="prod-form-body-custom">
              {pasoRegistro === 1 && (
                <>
                  <div className="prod-section-divider">
                    Información básica
                  </div>

                  <div className="prod-field-group full">
                    <label htmlFor="prod-nombre">Nombre del producto *</label>
                    <input
                      id="prod-nombre"
                      required
                      placeholder="Ej: Chaqueta Premium Cuero..."
                      value={formProducto.nombre}
                      onBlur={() => tocarCampo("nombre")}
                      onChange={(e) => {
                        tocarCampo("nombre");
                        setFormProducto((prev) => ({
                          ...prev,
                          nombre: e.target.value,
                        }));
                      }}
                    />
                    {camposTocados.nombre && errorNombre && (
                      <small className="prod-field-error" role="alert">
                        {errorNombre}
                      </small>
                    )}
                  </div>

                  <div className="prod-field-group full">
                    <label>Estado</label>
                    <div className="prod-estado-opciones">
                      {["Activo", "Inactivo"].map((estado) => (
                        <button
                          type="button"
                          key={estado}
                          className={`prod-estado-opcion ${
                            formProducto.estado === estado ? "activo" : ""
                          }`}
                          onClick={() =>
                            setFormProducto((prev) => ({
                              ...prev,
                              estado,
                            }))
                          }
                        >
                          <span className="prod-estado-opcion-info">
                            <span
                              className={`prod-punto ${
                                estado === "Activo" ? "verde" : "rojo"
                              }`}
                            />
                            {estado}
                          </span>
                          {formProducto.estado === estado && (
                            <CheckCircle2 size={16} />
                          )}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="prod-field-group full">
                    <label htmlFor="prod-descripcion">Descripción</label>
                    <textarea
                      id="prod-descripcion"
                      rows={3}
                      placeholder="Describe el producto..."
                      value={formProducto.descripcion}
                      onChange={(e) =>
                        setFormProducto((prev) => ({
                          ...prev,
                          descripcion: e.target.value,
                        }))
                      }
                    />
                  </div>

                  <div className="prod-section-divider">Tipo de producto</div>
                  <div className="prod-tipos-grid">
                    {["Ropa", "Accesorios"].map((grupo) => (
                      <button
                        type="button"
                        key={grupo}
                        className={`prod-tipo-btn ${
                          formProducto.grupoTipo === grupo ? "seleccionado" : ""
                        }`}
                        onClick={() => seleccionarGrupoProducto(grupo)}
                      >
                        {grupo}
                      </button>
                    ))}
                  </div>

                  <div className="prod-field-group full">
                    <label>Subcategoría registrada *</label>
                    <div className="prod-tipos-grid">
                      {subcategoriasFiltradas.map((sub) => (
                        <button
                          type="button"
                          key={sub.id ?? sub.nombre}
                          className={`prod-tipo-btn ${
                            normalizarTexto(formProducto.tipo) ===
                            normalizarTexto(sub.nombre)
                              ? "seleccionado"
                              : ""
                          }`}
                          onClick={() => {
                            setFormProducto((prev) => ({
                              ...prev,
                              tipo: sub.nombre,
                              id_subcategoria: sub.id,
                            }));
                            setError("");
                          }}
                        >
                          {sub.nombre}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="prod-field-group full">
                    <label>Tipo de abastecimiento *</label>
                    <div className="prod-estado-opciones">
                      {TIPOS_ABASTECIMIENTO.map((opcion) => {
                        const activo =
                          (formProducto.tipo_abastecimiento || "reventa") ===
                          opcion.valor;
                        return (
                          <button
                            type="button"
                            key={opcion.valor}
                            className={`prod-estado-opcion ${
                              activo ? "activo" : ""
                            }`}
                            onClick={() =>
                              setFormProducto((prev) => ({
                                ...prev,
                                tipo_abastecimiento: opcion.valor,
                              }))
                            }
                          >
                            <span className="prod-estado-opcion-info">
                              <span>
                                {opcion.etiqueta}
                                <small
                                  style={{
                                    display: "block",
                                    fontWeight: 400,
                                    fontSize: "11px",
                                    opacity: 0.78,
                                  }}
                                >
                                  {opcion.detalle}
                                </small>
                              </span>
                            </span>
                            {activo && <CheckCircle2 size={16} />}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="prod-section-divider">Público objetivo</div>
                  <div className="prod-publicos-grid">
                    {PUBLICOS.map((p) => (
                      <button
                        type="button"
                        key={p.nombre}
                        className={`prod-publico-card ${
                          formProducto.publico === p.nombre
                            ? "seleccionado"
                            : ""
                        }`}
                        onClick={() =>
                          setFormProducto((prev) => ({
                            ...prev,
                            publico: p.nombre,
                          }))
                        }
                      >
                        <span className="prod-publico-nombre">
                          {p.nombre}
                        </span>
                        {formProducto.publico === p.nombre && (
                          <CheckCircle2 size={16} />
                        )}
                      </button>
                    ))}
                  </div>

                  <div className="prod-section-divider">
                    Fotos del producto
                  </div>
                  <div className="prod-field-group full">
                    <label>
                      Fotografías del producto (mínimo 1 · máximo 6) *
                    </label>
                    <input
                      ref={archivoRef}
                      type="file"
                      accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                      multiple
                      onChange={(e) => {
                        tocarCampo("fotos");
                        cargarFoto(e);
                      }}
                      style={{ display: "none" }}
                    />
                    {fotosProducto.length < 6 && (
                      <button
                        type="button"
                        className="prod-foto-upload"
                        disabled={subiendoFotos}
                        onClick={() => archivoRef.current?.click()}
                      >
                        <ImagePlus size={26} />
                        <span>
                          {subiendoFotos
                            ? "Subiendo fotografías..."
                            : "Haz clic para seleccionar fotografías"}
                        </span>
                        <small className="prod-field-hint">
                          {fotosProducto.length} de 6 fotografías · JPG, PNG o
                          WEBP (máx. 5 MB)
                        </small>
                      </button>
                    )}

                    {!!fotosProducto.length && (
                      <div className="prod-galeria-grid">
                        {fotosProducto.map((foto, indice) => (
                          <div className="prod-galeria-item" key={indice}>
                            <img
                              src={foto}
                              alt={`Fotografía ${indice + 1}`}
                            />
                            {indice === 0 && (
                              <span className="prod-galeria-principal">
                                Principal
                              </span>
                            )}
                            <button
                              type="button"
                              className="prod-galeria-quitar"
                              onClick={() => quitarFoto(indice)}
                              aria-label={`Quitar fotografía ${indice + 1}`}
                            >
                              <X size={15} />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}

                    {camposTocados.fotos && errorFotos && (
                      <small className="prod-field-error" role="alert">
                        {errorFotos}
                      </small>
                    )}

                    <div className="prod-field-group full">
                      <label htmlFor="prod-url-foto">
                        URL pública de una foto ya subida
                      </label>
                      <div className="prod-url-row">
                        <input
                          id="prod-url-foto"
                          type="url"
                          placeholder="https://..."
                          value={urlFoto}
                          onChange={(e) => {
                            tocarCampo("url");
                            setUrlFoto(e.target.value);
                          }}
                        />
                        <button
                          type="button"
                          className="btn-cancel-custom"
                          onClick={() => {
                            const url = urlFoto.trim();
                            if (
                              (!url.startsWith("https://") &&
                                !url.startsWith("http://")) ||
                              url.length > 2048
                            ) {
                              setError(
                                "Introduce una URL pública válida de máximo 2048 caracteres."
                              );
                              return;
                            }
                            if (fotosProducto.length >= 6) {
                              setError("Máximo 6 fotografías.");
                              return;
                            }
                            setFotosProducto((prev) => [...prev, url]);
                            setUrlFoto("");
                            setError("");
                          }}
                        >
                          Agregar URL
                        </button>
                      </div>
                      {camposTocados.url && errorUrl && (
                        <small className="prod-field-error" role="alert">
                          {errorUrl}
                        </small>
                      )}
                    </div>

                    <p className="prod-field-hint">
                      La primera imagen será la portada. Las fotos seleccionadas
                      desde tu equipo se suben automáticamente a Supabase
                      Storage y solo se guarda su URL pública.
                    </p>
                  </div>
                </>
              )}

              {pasoRegistro === 2 && (
                <>
                  <div className="prod-section-divider">
                    Variantes del producto
                  </div>
                  <p className="prod-field-hint">
                    {esAccesorioSeleccionado
                      ? "Configura color, talla, precio, estado y la ficha técnica de insumos por cada variante de accesorio."
                      : "Configura color, talla, precio, stock y estado de las variantes de ropa."}
                  </p>

                  {/* Variantes ya registradas en BD si estamos editando */}
                  {productoId !== null &&
                    productoActual &&
                    (productoActual.variantes || []).length > 0 && (
                      <>
                        <div className="prod-section-divider">
                          Variantes ya registradas
                        </div>
                        <div className="prod-subtable-wrap">
                          <table className="prod-subtable">
                            <thead>
                              <tr>
                                <th>COLOR</th>
                                <th>TALLA</th>
                                <th>PRECIO</th>
                                <th>STOCK</th>
                                <th>ESTADO</th>
                              </tr>
                            </thead>
                            <tbody>
                              {productoActual.variantes.map((v) => (
                                <tr key={v.id}>
                                  <td>{v.color}</td>
                                  <td>{v.talle}</td>
                                  <td>
                                    <strong>{formatoPrecio(v.precio)}</strong>
                                  </td>
                                  <td>{v.stock ?? 0}</td>
                                  <td>
                                    <span
                                      className={`prod-status-pill ${
                                        v.estado === "Activo"
                                          ? "active"
                                          : "inactive"
                                      }`}
                                    >
                                      <span className="prod-status-dot" />
                                      {v.estado}
                                    </span>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </>
                    )}

                  <label className="prod-variante-checkbox">
                    <input
                      type="checkbox"
                      checked={registrarVarianteInicial}
                      onChange={(e) => {
                        setRegistrarVarianteInicial(e.target.checked);
                        setError("");
                      }}
                    />
                    <span>
                      {productoId !== null
                        ? "Agregar nuevas variantes a este producto"
                        : "Registrar variantes con este producto"}
                    </span>
                  </label>

                  {registrarVarianteInicial && (
                    <div className="prod-variante-inicial">
                      {renderCamposVariante()}
                      {esAccesorioSeleccionado && renderInsumos()}

                      <div
                        style={{
                          display: "flex",
                          justifyContent: "flex-end",
                          marginTop: "4px",
                        }}
                      >
                        <button
                          type="button"
                          className="btn-submit-custom"
                          onClick={agregarOtraVariante}
                        >
                          <Plus size={16} />
                          <span>Registrar otra variante</span>
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Tabla de variantes acumuladas para guardar */}
                  {variantesNuevas.length > 0 && (
                    <>
                      <div className="prod-section-divider">
                        Variantes listas para registrar ({variantesNuevas.length})
                      </div>
                      <div className="prod-subtable-wrap">
                        <table className="prod-subtable">
                          <thead>
                            <tr>
                              <th>COLOR</th>
                              <th>TALLA</th>
                              <th>PRECIO</th>
                              <th>STOCK</th>
                              <th>ESTADO</th>
                              {esAccesorioSeleccionado && <th>INSUMOS</th>}
                              <th style={{ width: "80px", textAlign: "center" }}>
                                ACCIÓN
                              </th>
                            </tr>
                          </thead>
                          <tbody>
                            {variantesNuevas.map((v) => (
                              <tr key={v.tempId}>
                                <td>{v.color}</td>
                                <td>{v.talla}</td>
                                <td>
                                  <strong>{formatoPrecio(v.precio)}</strong>
                                </td>
                                <td>{v.stock}</td>
                                <td>
                                  <span
                                    className={`prod-status-pill ${
                                      v.estado === "Activo"
                                        ? "active"
                                        : "inactive"
                                    }`}
                                  >
                                    <span className="prod-status-dot" />
                                    {v.estado}
                                  </span>
                                </td>
                                {esAccesorioSeleccionado && (
                                  <td>
                                    {(v.insumos || []).length > 0
                                      ? v.insumos
                                          .map(
                                            (i) => `${i.nombre} (x${i.cantidad})`
                                          )
                                          .join(", ")
                                      : "Sin insumos"}
                                  </td>
                                )}
                                <td style={{ textAlign: "center" }}>
                                  <button
                                    type="button"
                                    className="prod-close-button"
                                    style={{ color: "var(--prod-red-text)" }}
                                    onClick={() =>
                                      setVariantesNuevas((prev) =>
                                        prev.filter(
                                          (item) => item.tempId !== v.tempId
                                        )
                                      )
                                    }
                                    aria-label="Quitar variante"
                                  >
                                    <Trash2 size={16} />
                                  </button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </>
                  )}
                </>
              )}

              {error && (
                <p className="prod-form-error" role="alert">
                  {error}
                </p>
              )}
            </div>
          </form>
        </Modal>
      )}

      {/* =====================================
          CONSULTAR PRODUCTO
      ===================================== */}
      {modal === "ver" && productoActual && (
        <Modal
          grande
          consulta
          titulo="Consultar Producto"
          etiqueta={`PRODUCTO #${productoActual.id}`}
          onClose={cerrar}
          footer={
            <>
              <button
                type="button"
                className="btn-cancel-custom"
                onClick={cerrar}
              >
                Cerrar
              </button>
              <button
                type="button"
                className="btn-submit-custom"
                onClick={() => abrirEditar(productoActual)}
              >
                Editar
              </button>
            </>
          }
        >
          <div className="prod-form-body-custom">
            <div className="prod-vista-producto">
              <div className="prod-vista-galeria">
                <div
                  className={`prod-vista-imagen ${
                    zoomFoto ? "prod-vista-imagen-zoom" : ""
                  }`}
                  onPointerDown={iniciarArrastreFoto}
                  onPointerUp={terminarArrastreFoto}
                  onPointerCancel={() => {
                    inicioArrastre.current = null;
                  }}
                  onDragStart={(e) => e.preventDefault()}
                  aria-label="Galería de fotografías del producto"
                >
                  {fotosDetalle.length > 0 && !fotoFallida ? (
                    <img
                      src={
                        fotosDetalle[
                          Math.min(fotoActiva, fotosDetalle.length - 1)
                        ]
                      }
                      alt={`${productoActual.nombre} - fotografía ${
                        fotoActiva + 1
                      }`}
                      draggable={false}
                      onError={() => setFotoFallida(true)}
                      onDoubleClick={() => setZoomFoto((actual) => !actual)}
                    />
                  ) : (
                    <div className="prod-vista-sin-foto">
                      <Package size={40} />
                      <strong>
                        {fotoFallida
                          ? "No se pudo cargar la fotografía"
                          : "Sin fotografía disponible"}
                      </strong>
                    </div>
                  )}

                  {fotosDetalle.length > 1 && (
                    <>
                      <button
                        type="button"
                        className="prod-vista-flecha prod-vista-flecha-izq"
                        onPointerDown={(e) => e.stopPropagation()}
                        onPointerUp={(e) => e.stopPropagation()}
                        onClick={() => cambiarFoto(-1)}
                        aria-label="Fotografía anterior"
                      >
                        <ChevronLeft size={18} />
                      </button>
                      <button
                        type="button"
                        className="prod-vista-flecha prod-vista-flecha-der"
                        onPointerDown={(e) => e.stopPropagation()}
                        onPointerUp={(e) => e.stopPropagation()}
                        onClick={() => cambiarFoto(1)}
                        aria-label="Fotografía siguiente"
                      >
                        <ChevronRight size={18} />
                      </button>
                      <span className="prod-vista-contador">
                        {fotoActiva + 1} / {fotosDetalle.length}
                      </span>
                    </>
                  )}

                  {fotosDetalle.length > 0 && (
                    <button
                      type="button"
                      className="prod-vista-zoom-btn"
                      onPointerDown={(e) => e.stopPropagation()}
                      onPointerUp={(e) => e.stopPropagation()}
                      onClick={() => setZoomFoto((actual) => !actual)}
                      title={zoomFoto ? "Quitar zoom" : "Ampliar imagen"}
                      aria-label={zoomFoto ? "Quitar zoom" : "Ampliar imagen"}
                    >
                      {zoomFoto ? <ZoomOut size={16} /> : <ZoomIn size={16} />}
                    </button>
                  )}
                </div>

                {fotosDetalle.length > 1 && (
                  <div
                    className="prod-vista-miniaturas"
                    aria-label="Seleccionar fotografía"
                  >
                    {fotosDetalle.map((foto, indice) => (
                      <button
                        key={`${foto}-${indice}`}
                        type="button"
                        className={`prod-vista-miniatura ${
                          fotoActiva === indice ? "seleccionada" : ""
                        }`}
                        onClick={() => {
                          setFotoActiva(indice);
                          setZoomFoto(false);
                          setFotoFallida(false);
                        }}
                        aria-label={`Ver fotografía ${indice + 1}`}
                        aria-pressed={fotoActiva === indice}
                      >
                        <img
                          src={foto}
                          alt=""
                          draggable={false}
                          onError={(e) => {
                            e.currentTarget.style.opacity = "0.2";
                          }}
                        />
                      </button>
                    ))}
                  </div>
                )}

                {fotosDetalle.length > 1 && (
                  <p className="prod-vista-ayuda">
                    Arrastra la imagen o elige una miniatura.
                  </p>
                )}
              </div>

              <div className="prod-vista-informacion">
                <div className="prod-view-hero-card">
                  <div>
                    <h3>{productoActual.nombre}</h3>
                    <p>
                      {productoActual.tipo || "Sin especificar"} ·{" "}
                      {productoActual.publico || "Sin especificar"}
                    </p>
                  </div>
                  <span
                    className={`prod-status-pill ${
                      productoActual.estado === "Activo" ? "active" : "inactive"
                    }`}
                  >
                    <span className="prod-status-dot" />
                    {productoActual.estado}
                  </span>
                </div>

                <div className="prod-view-details-table">
                  <div className="prod-view-row">
                    <span className="lbl">Tipo de producto</span>
                    <span className="val">
                      {productoActual.tipo || "Sin especificar"}
                    </span>
                  </div>

                  <div className="prod-view-row">
                    <span className="lbl">Abastecimiento</span>
                    <span className="val">
                      {(productoActual.tipoAbastecimiento ||
                        productoActual.tipo_abastecimiento) === "fabricado"
                        ? "Fabricado (producción propia)"
                        : "Reventa (compra a proveedor)"}
                    </span>
                  </div>

                  <div className="prod-view-row">
                    <span className="lbl">Público objetivo</span>
                    <span className="val">
                      {productoActual.publico || "Sin especificar"}
                    </span>
                  </div>

                  <div className="prod-view-row">
                    <span className="lbl">Variantes registradas</span>
                    <span className="val">
                      {variantesDeProducto(productoActual).length}
                    </span>
                  </div>

                  <div className="prod-view-row">
                    <span className="lbl">Fotografías</span>
                    <span className="val">{fotosDetalle.length}</span>
                  </div>

                  <div className="prod-view-row">
                    <span className="lbl">Descripción</span>
                    <span className="val">
                      {productoActual.descripcion ||
                        "Sin descripción registrada."}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  className="btn-cancel-custom"
                  onClick={() => abrirVariantes(productoActual)}
                  style={{ width: "100%" }}
                >
                  <Layers size={16} />
                  <span>Ver variantes del producto</span>
                </button>
              </div>
            </div>
          </div>
        </Modal>
      )}

      {/* =====================================
          ELIMINAR PRODUCTO (ESTÉTICA INSUMOS)
      ===================================== */}
      {modal === "eliminar" &&
        productoActual &&
        createPortal(
          <div
            className="prod-delete-overlay"
            onMouseDown={(e) => {
              if (e.target === e.currentTarget && !guardandoProducto) cerrar();
            }}
          >
            <div
              className="prod-delete-modal"
              role="alertdialog"
              aria-modal="true"
              aria-labelledby="prod-eliminar-titulo"
              aria-describedby="prod-eliminar-descripcion"
            >
              <div className="prod-modal-header">
                <div>
                  <span className="prod-modal-eyebrow">CONFIRMACIÓN</span>
                  <h2 id="prod-eliminar-titulo" className="prod-modal-title">
                    Eliminar Producto
                  </h2>
                </div>
                <button
                  type="button"
                  className="prod-close-button"
                  aria-label="Cerrar ventana"
                  disabled={guardandoProducto}
                  onClick={cerrar}
                >
                  <X size={18} />
                </button>
              </div>

              <div className="prod-delete-content">
                <div className="prod-delete-icon">
                  <Trash2 size={22} />
                </div>
                <h3>¿Está seguro?</h3>
                <p id="prod-eliminar-descripcion">
                  Se intentará eliminar el producto{" "}
                  <strong>{productoActual.nombre}</strong>. Si tiene variantes o
                  registros relacionados, puedes dejarlo inactivo.
                </p>

                {error && (
                  <p className="prod-form-error" role="alert">
                    {error}
                  </p>
                )}
              </div>

              <div className="prod-custom-modal-footer">
                <button
                  type="button"
                  className="btn-cancel-custom"
                  disabled={guardandoProducto}
                  onClick={cerrar}
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  className="prod-danger-button"
                  disabled={guardandoProducto}
                  onClick={eliminarProducto}
                >
                  {guardandoProducto ? "Eliminando..." : "Eliminar"}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* =====================================
          GESTIONAR VARIANTES
      ===================================== */}
      {modal === "variantes" && productoActual && (
        <Modal
          grande
          etiqueta={`VARIANTES · PRODUCTO #${productoActual.id}`}
          titulo={productoActual.nombre}
          descripcion="Consulta colores, tallas, precios y ficha técnica desde la API"
          onClose={cerrar}
          footer={
            <button
              type="button"
              className="btn-cancel-custom"
              onClick={cerrar}
            >
              Cerrar
            </button>
          }
        >
          <div className="prod-form-body-custom">
            <div className="prod-section-divider">Variantes registradas</div>

            <div className="prod-subtable-wrap">
              <table className="prod-subtable">
                <thead>
                  <tr>
                    <th>COLOR</th>
                    <th>TALLA</th>
                    <th>PRECIO</th>
                    <th>ESTADO</th>
                    <th>FICHA</th>
                    <th>ACCIONES</th>
                  </tr>
                </thead>
                <tbody>
                  {(productoActual.variantes || []).map((v) => (
                    <React.Fragment key={v.id}>
                      <tr>
                        <td>{v.color}</td>
                        <td>{v.talle}</td>
                        <td>
                          <strong>{formatoPrecio(v.precio)}</strong>
                        </td>
                        <td>
                          <span
                            className={`prod-status-pill ${
                              v.estado === "Activo" ? "active" : "inactive"
                            }`}
                          >
                            <span className="prod-status-dot" />
                            {v.estado}
                          </span>
                        </td>
                        <td>
                          <button
                            type="button"
                            className="btn-cancel-custom"
                            style={{ padding: "5px 10px", fontSize: "12px" }}
                            onClick={() =>
                              setFichaAbierta(
                                fichaAbierta === v.id ? null : v.id
                              )
                            }
                          >
                            <FileText size={14} />
                            <span>{(v.insumos || []).length}</span>
                          </button>
                        </td>
                        <td>
                          <span className="prod-field-hint">Solo consulta</span>
                        </td>
                      </tr>

                      {fichaAbierta === v.id && (
                        <tr>
                          <td colSpan={6}>
                            <div className="prod-ficha-expandida">
                              <strong>
                                Ficha técnica · {v.color} / {v.talle}
                              </strong>
                              {(v.insumos || []).length ? (
                                <div className="prod-subtable-wrap">
                                  <table className="prod-subtable">
                                    <thead>
                                      <tr>
                                        <th>INSUMO</th>
                                        <th>CANTIDAD</th>
                                      </tr>
                                    </thead>
                                    <tbody>
                                      {v.insumos.map((i) => (
                                        <tr key={i.id}>
                                          <td>{i.nombre}</td>
                                          <td>{i.cantidad}</td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                </div>
                              ) : (
                                <p className="prod-field-hint">
                                  Esta variante no tiene insumos registrados.
                                </p>
                              )}
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  ))}

                  {!(productoActual.variantes || []).length && (
                    <tr>
                      <td colSpan={6} className="prod-subtable-empty">
                        {cargandoVariantes
                          ? "Cargando variantes desde la API..."
                          : "No hay variantes registradas para este producto en la API."}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {errorVariantes && (
              <p className="prod-form-error" role="alert">
                {errorVariantes}
              </p>
            )}

            <p className="prod-field-hint">
              Las variantes se consultan desde la API. Su gestión individual se
              realiza desde los endpoints de variantes.
            </p>
          </div>
        </Modal>
      )}
    </div>
  );
}