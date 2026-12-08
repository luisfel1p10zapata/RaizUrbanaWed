import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Calcula cuántas filas de TableGlobal caben en el contenedor de la tabla
 * (slot) sin generar scroll, igual que en Ventas, Compras y Producción.
 *
 * - Escritorio / laptop (> 768px): mide el alto del slot, resta encabezado,
 *   thead y paginación de la tabla y fija la altura uniforme --ru-row-h.
 * - Tablet / móvil (≤ 768px): modo tarjeta con un número fijo de registros.
 *
 * @param {React.RefObject<HTMLElement>} slotRef  Contenedor flexible de la tabla.
 * @param {object}   opciones
 * @param {number}   opciones.max            Máximo de filas por página.
 * @param {number}   opciones.movil          Filas por página en tablet / móvil.
 * @param {Function} opciones.alCambiar      Se llama cuando cambia la cantidad (p. ej. volver a la página 1).
 * @param {*}        opciones.recalcularCon  Valor que, al cambiar, obliga a recalcular (p. ej. cantidad de registros).
 */
const BREAKPOINT_TARJETAS = 768;
const BREAKPOINT_SCROLL_COMPACTO = 1024;
const ALTURA_MIN_FIJA = 620;
const MIN_FILAS = 4;

const calcularFilasIniciales = (max, movil) => {
  if (typeof window === 'undefined') return max;
  const w = window.innerWidth;
  const h = window.innerHeight;
  if (w <= BREAKPOINT_TARJETAS) return movil;
  if (w <= BREAKPOINT_SCROLL_COMPACTO || h < ALTURA_MIN_FIJA) {
    return Math.min(max, 8);
  }
  const rowH = h <= 780 ? 44 : 50;
  const overhead = h <= 780 ? 316 : 408;
  return Math.max(MIN_FILAS, Math.min(max, Math.floor((h - overhead) / rowH)));
};

export default function useFilasPorPagina(
  slotRef,
  { max = 9, movil = 6, alCambiar, recalcularCon } = {}
) {
  const [filas, setFilas] = useState(() => calcularFilasIniciales(max, movil));
  const filasRef = useRef(filas);
  const alCambiarRef = useRef(alCambiar);

  useEffect(() => {
    alCambiarRef.current = alCambiar;
  }, [alCambiar]);

  const aplicar = useCallback((nuevas) => {
    if (filasRef.current === nuevas) return;
    filasRef.current = nuevas;
    setFilas(nuevas);
    if (alCambiarRef.current) alCambiarRef.current(nuevas);
  }, []);

  const recalcular = useCallback(() => {
    const slot = slotRef.current;
    if (!slot || typeof window === 'undefined') return;

    if (window.innerWidth <= BREAKPOINT_TARJETAS) {
      slot.style.removeProperty('--ru-row-h');
      aplicar(movil);
      return;
    }

    if (
      window.innerWidth <= BREAKPOINT_SCROLL_COMPACTO ||
      window.innerHeight < ALTURA_MIN_FIJA
    ) {
      slot.style.removeProperty('--ru-row-h');
      aplicar(Math.min(max, 8));
      return;
    }

    const slotHeight = Math.floor(slot.getBoundingClientRect().height);
    if (!slotHeight || slotHeight < 180) return;

    const cardEl = slot.querySelector('.produccion-table-card');
    const headEl = slot.querySelector('.produccion-table-header');
    const theadEl = slot.querySelector('thead');
    const paginationEl = slot.querySelector('.produccion-pagination');
    const wrapperEl = slot.querySelector('.produccion-table-wrapper');
    const tableEl = slot.querySelector('.produccion-table');

    const cardStyle = cardEl ? window.getComputedStyle(cardEl) : null;
    const cardBorders = cardStyle
      ? Math.ceil(parseFloat(cardStyle.borderTopWidth) || 0) +
        Math.ceil(parseFloat(cardStyle.borderBottomWidth) || 0)
      : 2;
    const headH = headEl ? Math.ceil(headEl.getBoundingClientRect().height) : 44;
    const theadH = theadEl ? Math.ceil(theadEl.getBoundingClientRect().height) : 38;
    const paginationH = paginationEl ? Math.ceil(paginationEl.getBoundingClientRect().height) : 48;

    const minRowH = window.innerHeight <= 780 ? 44 : 50;
    const availableBodyH = Math.floor(slotHeight - cardBorders - headH - theadH - paginationH - 2);
    if (availableBodyH < 160) return;

    const nuevas = Math.max(MIN_FILAS, Math.min(max, Math.floor(availableBodyH / minRowH)));
    let idealRowH = Math.max(42, Math.min(72, Math.floor(availableBodyH / nuevas)));
    slot.style.setProperty('--ru-row-h', `${idealRowH}px`);

    // Ajuste fino por sub-píxeles o zoom: reducir 1px hasta que la tabla quepa.
    if (wrapperEl && tableEl) {
      let guard = 0;
      while (
        guard < 16 &&
        idealRowH > 40 &&
        tableEl.getBoundingClientRect().height > wrapperEl.clientHeight + 0.5
      ) {
        idealRowH -= 1;
        slot.style.setProperty('--ru-row-h', `${idealRowH}px`);
        guard += 1;
      }
    }

    aplicar(nuevas);
  }, [slotRef, max, movil, aplicar]);

  useEffect(() => {
    const slot = slotRef.current;
    if (!slot || typeof ResizeObserver === 'undefined') return undefined;

    let timeoutId = null;
    const programar = (delay = 80) => {
      clearTimeout(timeoutId);
      timeoutId = setTimeout(recalcular, delay);
    };

    const observer = new ResizeObserver(() => programar(80));
    observer.observe(slot);
    const onResize = () => programar(80);
    window.addEventListener('resize', onResize);
    programar(40);

    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => programar(30));
    }

    return () => {
      clearTimeout(timeoutId);
      observer.disconnect();
      window.removeEventListener('resize', onResize);
    };
  }, [slotRef, recalcular]);

  useEffect(() => {
    const id = requestAnimationFrame(recalcular);
    return () => cancelAnimationFrame(id);
  }, [recalcular, recalcularCon]);

  return filas;
}
