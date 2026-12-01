import React, { useEffect, useMemo, useRef, useState } from "react";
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
  registrarProductoApi,
  actualizarProductoApi,
  eliminarProductoApi,
} from "../services/productoService";
import { listarProductoVariantesApi } from "../services/productoVarianteService";
import { listarInsumosApi } from "../services/insumoService";
import { subirImagen, CARPETAS_UPLOAD } from "../../../services/uploadService";

const TIPOS = [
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

const PRODUCTO_VACIO = {
  nombre: "",
  estado: "Activo",
  descripcion: "",
  tipo: "Camiseta",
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
  const [cargandoProductos, setCargandoProductos] = useState(true);
  const [errorCarga, setErrorCarga] = useState("");
  const [guardandoProducto, setGuardandoProducto] = useState(false);
  const [urlFoto, setUrlFoto] = useState("");
  const [alerta, setAlerta] = useState(null);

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

  const variantesDeProducto = (producto) =>
    variantesApi.filter(
      (v) =>
        String(v.producto || "")
          .trim()
          .toLocaleLowerCase("es") ===
        String(producto?.nombre || "")
          .trim()
          .toLocaleLowerCase("es")
    );

  useEffect(() => {
    let activo = true;
    listarProductosApi()
      .then((datos) => {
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
          setErrorCarga("");
        }
      })
      .catch((err) => {
        if (activo) {
          setErrorCarga(err.message || "No se pudieron cargar los productos.");
          setAlerta({
            type: "error",
            message: err.message || "No se pudieron cargar los productos.",
          });
        }
      })
      .finally(() => {
        if (activo) setCargandoProductos(false);
      });
    return () => {
      activo = false;
    };
  }, []);

  const [busqueda, setBusqueda] = useState("");
  const [filtroPublico, setFiltroPublico] = useState("");
  const [filtroEstado, setFiltroEstado] = useState("");
  const [pagina, setPagina] = useState(1);
  const tableSlotRef = useRef(null);

  const [modal, setModal] = useState(null);
  const [productoId, setProductoId] = useState(null);
  const [formProducto, setFormProducto] = useState(PRODUCTO_VACIO);
  const [registrarVarianteInicial, setRegistrarVarianteInicial] = useState(false);
  const [formVariante, setFormVariante] = useState(VARIANTE_VACIA);
  const [pasoRegistro, setPasoRegistro] = useState(1);

  const [fotosProducto, setFotosProducto] = useState([]);
  const [subiendoFotos, setSubiendoFotos] = useState(false);
  const [subiendoFotoVariante, setSubiendoFotoVariante] = useState(false);
  const archivoVarianteRef = useRef(null);

  const [insumos, setInsumos] = useState([]);
  const [catalogoInsumos, setCatalogoInsumos] = useState([]);
  const [cargandoInsumos, setCargandoInsumos] = useState(false);
  const [errorCatalogoInsumos, setErrorCatalogoInsumos] = useState("");

  useEffect(() => {
    if (modal !== "producto" || pasoRegistro !== 2 || !registrarVarianteInicial) {
      return;
    }
    let activo = true;
    const cargar = async () => {
      await Promise.resolve();
      if (!activo) return;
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
            estado: item.estado,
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
        if (activo) setCatalogoInsumos(catalogo);
      } catch (err) {
        if (activo) {
          setCatalogoInsumos([]);
          setErrorCatalogoInsumos(
            err.message || "No se pudieron cargar los insumos."
          );
        }
      } finally {
        if (activo) setCargandoInsumos(false);
      }
    };
    cargar();
    return () => {
      activo = false;
    };
  }, [modal, pasoRegistro, registrarVarianteInicial]);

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
    setError("");
    setFichaAbierta(null);
  };

  const reiniciarVariante = () => {
    setFormVariante({ ...VARIANTE_VACIA });
    setInsumos([]);
    setNombreInsumo("");
    setCantidadInsumo(1);
    setError("");
  };

  const abrirCrear = () => {
    setCamposTocados({});
    setProductoId(null);
    setFormProducto({ ...PRODUCTO_VACIO });
    setFotosProducto([]);
    setPasoRegistro(1);
    setRegistrarVarianteInicial(true);
    setUrlFoto("");
    reiniciarVariante();
    setModal("producto");
  };

  const abrirEditar = (p) => {
    setCamposTocados({});
    setProductoId(p.id);
    setFormProducto({
      nombre: p.nombre,
      estado: p.estado,
      descripcion: p.descripcion || "",
      tipo: p.tipo,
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
    setError("");
    setModal("producto");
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
    setError("");
    setPasoRegistro(2);
  };

  /* =========================================
     GUARDAR PRODUCTO
  ========================================= */
  const guardarProducto = async (e) => {
    e.preventDefault();
    if (guardandoProducto) return;
    if (pasoRegistro !== 2 && productoId === null) return;

    setCamposTocados((prev) => ({
      ...prev,
      nombre: true,
      fotos: true,
      precio: true,
      stock: true,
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

    if (
      registrarVarianteInicial &&
      productoId === null &&
      (errorPrecio || errorStock)
    ) {
      setError(errorPrecio || errorStock);
      return;
    }

    const ficha = insumos.map((i) => ({
      id: Number(i.id),
      cantidad: Number(i.cantidad),
    }));

    if (
      registrarVarianteInicial &&
      productoId === null &&
      ficha.some(
        (i) =>
          !Number.isInteger(i.id) ||
          i.id <= 0 ||
          !Number.isInteger(i.cantidad) ||
          i.cantidad <= 0
      )
    ) {
      setError(
        "Los insumos deben tener un ID real y una cantidad entera mayor que cero."
      );
      return;
    }

    const editando = productoId !== null;
    const datos = {
      nombre,
      tipo: formProducto.tipo,
      publico: formProducto.publico,
      descripcion: formProducto.descripcion.trim(),
      estado: formProducto.estado,
      fotos: fotosProducto,
      ...(registrarVarianteInicial && !editando
        ? {
            variante: {
              color: formVariante.color,
              talla: formVariante.talle,
              precio: Number(formVariante.precio),
              stock: Number(formVariante.stock) || 0,
              estado: formVariante.estado,
              ...(formVariante.foto ? { foto: formVariante.foto } : {}),
              insumos: ficha,
            },
          }
        : {}),
    };

    try {
      setGuardandoProducto(true);
      setError("");
      const creado = editando
        ? await actualizarProductoApi(productoId, datos)
        : await registrarProductoApi(datos);

      setProductos((prev) => {
        const sinDuplicado = prev.filter((p) => p.id !== creado.id);
        return [
          ...sinDuplicado,
          {
            ...creado,
            variantes: Array.isArray(creado.variantes) ? creado.variantes : [],
          },
        ];
      });
      setPagina(1);
      cerrar();

      try {
        const lista = await listarProductosApi();
        if (!Array.isArray(lista)) {
          throw new Error("Respuesta de listado inválida.");
        }
        setProductos(
          lista.map((p) => ({
            ...p,
            variantes: Array.isArray(p.variantes) ? p.variantes : [],
          }))
        );
        setErrorCarga("");
        setAlerta({
          type: "success",
          message: editando
            ? "Producto actualizado correctamente."
            : "Producto registrado correctamente.",
        });
      } catch (err) {
        setAlerta({
          type: "error",
          message: `Producto guardado, pero no se pudo actualizar el listado: ${err.message}`,
        });
      }
    } catch (err) {
      setError(err.message || "No se pudo registrar el producto.");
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
      setAlerta({
        type: "success",
        message: "Estado actualizado correctamente.",
      });
    } catch (err) {
      setAlerta({
        type: "error",
        message: err.message || "No se pudo actualizar el estado del producto.",
      });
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
        setAlerta({
          type: "success",
          message: "Producto eliminado correctamente.",
        });
      } catch (recargaError) {
        setAlerta({
          type: "error",
          message: `Se eliminó el producto, pero no se pudo actualizar el listado: ${recargaError.message}`,
        });
      }
    } catch (err) {
      setError(err.message || "No se pudo eliminar el producto.");
    } finally {
      setGuardandoProducto(false);
    }
  };

  /* =========================================
     VARIANTES
  ========================================= */
  const abrirVariantes = (p) => {
    setProductoId(p.id);
    setFichaAbierta(null);
    reiniciarVariante();
    setModal("variantes");
  };

  const agregarInsumo = () => {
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
    setInsumos((prev) => {
      const existente = prev.find((i) => i.id === idInsumo);
      if (existente) {
        return prev.map((i) =>
          i.id === idInsumo
            ? { ...i, cantidad: Number(i.cantidad) + cantidad }
            : i
        );
      }
      return [
        ...prev,
        { id: seleccionado.id, nombre: seleccionado.nombre, cantidad },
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
  }, [productos, variantesApi, busqueda, filtroPublico, filtroEstado]);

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
    [productos, variantesApi]
  );

  // Filas por página según el alto disponible (sin scroll en la tabla)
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
            <div
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "8px",
              }}
            >
              <ImagenProducto
                src={formVariante.foto}
                nombre="Vista previa variante"
                className="prod-ref-avatar"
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
     FICHA TÉCNICA
  ========================================= */
  const renderInsumos = () => (
    <>
      <div className="prod-section-divider">FICHA TÉCNICA · INSUMOS</div>
      <p className="prod-field-hint">
        Selecciona los insumos registrados que se necesitan para fabricar esta
        variante.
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
              <option key={item.id} value={String(item.id)}>
                {item.nombre}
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
              <th>CANTIDAD</th>
              <th style={{ width: "80px", textAlign: "center" }}>ACCIÓN</th>
            </tr>
          </thead>
          <tbody>
            {insumos.map((i) => (
              <tr key={i.id}>
                <td>{i.nombre}</td>
                <td>{i.cantidad}</td>
                <td style={{ textAlign: "center" }}>
                  <button
                    type="button"
                    className="prod-close-button"
                    style={{ color: "var(--prod-red-text)" }}
                    onClick={() =>
                      setInsumos((prev) => prev.filter((x) => x.id !== i.id))
                    }
                    aria-label={`Quitar ${i.nombre}`}
                  >
                    <Trash2 size={16} />
                  </button>
                </td>
              </tr>
            ))}
            {!insumos.length && (
              <tr>
                <td colSpan={3} className="prod-subtable-empty">
                  No hay insumos agregados.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </>
  );

  /* =========================================
     INTERFAZ PRINCIPAL (ESTRUCTURA INSUMOS)
  ========================================= */
  return (
    <div className="ru-root ru-list-view ru-list-page productos-page">
      {alerta && (
        <AppAlert
          key={`${alerta.type}-${alerta.message}`}
          type={alerta.type}
          message={alerta.message}
          duration={3000}
          onClose={() => setAlerta(null)}
        />
      )}

      <div className="ru-v-header">
        <div className="ru-v-header-info">
          <div className="ru-eyebrow">MÓDULO</div>
          <h1 className="ru-v-title">Gestión de Productos</h1>
          <p className="ru-v-subtitle">Administra los productos y sus variantes en el sistema.</p>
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
          REGISTRAR / EDITAR PRODUCTO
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
            productoId !== null
              ? "Editar Producto"
              : pasoRegistro === 1
                ? "Registrar Producto"
                : "Variantes del Producto"
          }
          descripcion={
            productoId === null ? `Paso ${pasoRegistro} de 2` : undefined
          }
          onClose={cerrar}
          footer={
            <>
              <button
                type="button"
                className="btn-cancel-custom"
                onClick={
                  pasoRegistro === 2 && productoId === null
                    ? () => {
                        setPasoRegistro(1);
                        setError("");
                      }
                    : cerrar
                }
              >
                {pasoRegistro === 2 && productoId === null
                  ? "Volver"
                  : "Cancelar"}
              </button>
              <button
                type={
                  pasoRegistro === 1 && productoId === null
                    ? "button"
                    : "submit"
                }
                form={
                  pasoRegistro === 2 || productoId !== null
                    ? "form-producto"
                    : undefined
                }
                className="btn-submit-custom"
                disabled={
                  guardandoProducto || subiendoFotos || subiendoFotoVariante
                }
                onClick={
                  pasoRegistro === 1 && productoId === null
                    ? siguientePaso
                    : undefined
                }
              >
                {subiendoFotos || subiendoFotoVariante
                  ? "Subiendo imagen..."
                  : productoId !== null
                    ? "Guardar cambios"
                    : pasoRegistro === 1
                      ? "Siguiente: variantes"
                      : guardandoProducto
                        ? "Registrando..."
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
                    {TIPOS.map((tipo) => (
                      <button
                        type="button"
                        key={tipo}
                        className={`prod-tipo-btn ${
                          formProducto.tipo === tipo ? "seleccionado" : ""
                        }`}
                        onClick={() =>
                          setFormProducto((prev) => ({
                            ...prev,
                            tipo,
                          }))
                        }
                      >
                        {tipo}
                      </button>
                    ))}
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
                    Configura color, talla, precio, estado e insumos de la
                    primera variante.
                  </p>

                  {productoId === null && (
                    <>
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
                          Registrar primera variante con este producto
                        </span>
                      </label>

                      {registrarVarianteInicial && (
                        <div className="prod-variante-inicial">
                          {renderCamposVariante()}
                          {renderInsumos()}
                        </div>
                      )}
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