import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Calcula cuántas filas caben en la tabla (TableGlobal) según el alto disponible,
 * para que la vista de listado no tenga scroll y todas las filas midan lo mismo.
 * Es el mismo algoritmo que usan Roles, Ventas, Compras y Usuarios.
 *
 * Uso:
 *   const { tableSlotRef, pageSize } = useFilasTablaAdaptativa({
 *     maxFilas: 9,
 *     onCambioFilas: () => setPage(1),
 *     dependencias: [loading, items.length],
 *   });
 *   <div className="ru-v-table-slot" ref={tableSlotRef}> <TableGlobal ... /> </div>
 */
export default function useFilasTablaAdaptativa({
  maxFilas = 9,
  onCambioFilas,
  dependencias = [],
} = {}) {
  const tableSlotRef = useRef(null);
  const onCambioRef = useRef(onCambioFilas);

  useEffect(() => {
    onCambioRef.current = onCambioFilas;
  }, [onCambioFilas]);

  const calcularInicial = () => {
    if (typeof window === "undefined") return maxFilas;
    const w = window.innerWidth;
    const h = window.innerHeight;
    if (w <= 768) return 6;
    const rowH = h <= 780 ? 44 : 50;
    const overhead = h <= 780 ? 330 : 400;
    return Math.max(4, Math.min(maxFilas, Math.floor((h - overhead) / rowH)));
  };

  const [pageSize, setPageSize] = useState(calcularInicial);

  const actualizarFilas = useCallback((filas) => {
    setPageSize((prev) => {
      if (prev === filas) return prev;
      if (onCambioRef.current) onCambioRef.current(filas);
      return filas;
    });
  }, []);

  const recalcularFilas = useCallback(() => {
    const slot = tableSlotRef.current;
    if (!slot) return;

    if (window.innerWidth <= 768) {
      slot.style.removeProperty("--ru-row-h");
      actualizarFilas(6);
      return;
    }

    if (window.innerWidth <= 1024 || window.innerHeight < 620) {
      slot.style.removeProperty("--ru-row-h");
      actualizarFilas(Math.min(maxFilas, 8));
      return;
    }

    const slotHeight = Math.floor(slot.getBoundingClientRect().height);
    if (!slotHeight || slotHeight < 180) return;

    const cardEl = slot.querySelector(".produccion-table-card");
    const listHeadEl = slot.querySelector(".produccion-table-header");
    const theadEl = slot.querySelector("thead");
    const paginationEl = slot.querySelector(".produccion-pagination");
    const wrapperEl = slot.querySelector(".produccion-table-wrapper");
    const tableEl = slot.querySelector(".produccion-table");

    const cardStyle = cardEl ? window.getComputedStyle(cardEl) : null;
    const cardBorders = cardStyle
      ? Math.ceil(parseFloat(cardStyle.borderTopWidth) || 0) +
        Math.ceil(parseFloat(cardStyle.borderBottomWidth) || 0)
      : 2;
    const listHeadH = listHeadEl ? Math.ceil(listHeadEl.getBoundingClientRect().height) : 44;
    const theadH = theadEl ? Math.ceil(theadEl.getBoundingClientRect().height) : 38;
    const paginationH = paginationEl ? Math.ceil(paginationEl.getBoundingClientRect().height) : 50;

    const minRowH = window.innerHeight <= 780 ? 44 : 50;
    const availableBodyH = Math.floor(
      slotHeight - cardBorders - listHeadH - theadH - paginationH - 2
    );
    if (availableBodyH < 160) return;

    const filas = Math.max(4, Math.min(maxFilas, Math.floor(availableBodyH / minRowH)));
    let idealRowH = Math.max(42, Math.min(72, Math.floor(availableBodyH / filas)));

    slot.style.setProperty("--ru-row-h", `${idealRowH}px`);

    // Si por sub-píxeles o zoom la tabla excede el contenedor, se ajusta 1px a la vez
    if (wrapperEl && tableEl) {
      let guard = 0;
      while (
        guard < 16 &&
        idealRowH > 40 &&
        tableEl.getBoundingClientRect().height > wrapperEl.clientHeight + 0.5
      ) {
        idealRowH -= 1;
        slot.style.setProperty("--ru-row-h", `${idealRowH}px`);
        guard += 1;
      }
    }

    actualizarFilas(filas);
  }, [maxFilas, actualizarFilas]);

  // Recalcular cuando cambia el tamaño del contenedor o de la ventana
  useEffect(() => {
    const slot = tableSlotRef.current;
    if (!slot || typeof ResizeObserver === "undefined") return undefined;

    let timeoutId = null;
    const programar = (delay = 80) => {
      clearTimeout(timeoutId);
      timeoutId = setTimeout(recalcularFilas, delay);
    };

    const observer = new ResizeObserver(() => programar(80));
    observer.observe(slot);
    const onResize = () => programar(80);
    window.addEventListener("resize", onResize);
    programar(40);

    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => programar(30));
    }

    return () => {
      clearTimeout(timeoutId);
      observer.disconnect();
      window.removeEventListener("resize", onResize);
    };
  }, [recalcularFilas]);

  // Recalcular cuando cambian los datos mostrados (por ejemplo, al terminar de cargar)
  useEffect(() => {
    const id = requestAnimationFrame(recalcularFilas);
    return () => cancelAnimationFrame(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recalcularFilas, ...dependencias]);

  return { tableSlotRef, pageSize };
}
