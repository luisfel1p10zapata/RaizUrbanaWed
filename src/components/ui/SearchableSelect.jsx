import { useState, useRef, useEffect, useMemo, useCallback, useId } from 'react';
import { ChevronDown, X } from 'lucide-react';

const ALTO_MAXIMO_LISTA = 220;
const ALTO_MINIMO_LISTA = 120;

const normalizar = (texto) => {
  if (!texto) return '';
  return String(texto)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');
};

/** Contenedor con scroll más cercano (p. ej. el cuerpo de un modal). */
function buscarContenedorConScroll(elemento) {
  let actual = elemento?.parentElement;

  while (actual && actual !== document.body) {
    const { overflowY } = window.getComputedStyle(actual);

    if (overflowY === 'auto' || overflowY === 'scroll' || overflowY === 'hidden') {
      return actual;
    }

    actual = actual.parentElement;
  }

  return null;
}

/**
 * Calcula si la lista cabe debajo del campo; si no, la abre hacia arriba
 * para que no quede recortada por el modal ni obligue a hacer scroll.
 */
function calcularPosicionLista(campo) {
  if (!campo) return { arriba: false, alto: ALTO_MAXIMO_LISTA };

  const rect = campo.getBoundingClientRect();
  const contenedor = buscarContenedorConScroll(campo);
  const limites = contenedor
    ? contenedor.getBoundingClientRect()
    : { top: 0, bottom: window.innerHeight };

  const limiteSuperior = Math.max(limites.top, 0);
  const limiteInferior = Math.min(limites.bottom, window.innerHeight);

  const espacioAbajo = limiteInferior - rect.bottom - 8;
  const espacioArriba = rect.top - limiteSuperior - 8;

  const arriba = espacioAbajo < ALTO_MAXIMO_LISTA && espacioArriba > espacioAbajo;
  const disponible = arriba ? espacioArriba : espacioAbajo;

  return {
    arriba,
    alto: Math.max(ALTO_MINIMO_LISTA, Math.min(ALTO_MAXIMO_LISTA, disponible)),
  };
}

export default function SearchableSelect({
  id,
  name,
  options = [],
  value = '',
  onChange,
  onBlur,
  placeholder = 'Seleccionar...',
  disabled = false,
  className = '',
  hasError = false,
  errorId,
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const [posicion, setPosicion] = useState({ arriba: false, alto: ALTO_MAXIMO_LISTA });

  const containerRef = useRef(null);
  const inputRef = useRef(null);
  const listRef = useRef(null);

  // Evita que el foco devuelto al campo (tras limpiar) vuelva a abrir la lista.
  const omitirAperturaRef = useRef(false);

  const idBase = useId();
  const idLista = `${id || idBase}-lista`;
  const idOpcion = (indice) => `${id || idBase}-opcion-${indice}`;

  // Normalizar opciones a { value, label, disabled }
  const normalizedOptions = useMemo(() => {
    return options.map((opt) => {
      if (typeof opt === 'object' && opt !== null) {
        return {
          value: opt.value ?? opt.id ?? opt.id_usuario ?? opt.id_producto_vari ?? opt.id_accion,
          label: opt.label ?? opt.nombre ?? opt.nombre_completo ?? String(opt.value),
          disabled: Boolean(opt.disabled),
        };
      }
      return { value: opt, label: String(opt), disabled: false };
    });
  }, [options]);

  const selectedOption = useMemo(() => {
    return normalizedOptions.find((opt) => String(opt.value) === String(value));
  }, [normalizedOptions, value]);

  // Filtrado insensible a mayúsculas y acentos
  const filteredOptions = useMemo(() => {
    const q = normalizar(searchTerm);
    if (!q) return normalizedOptions;
    return normalizedOptions.filter((opt) => normalizar(opt.label).includes(q));
  }, [normalizedOptions, searchTerm]);

  // Sincronizar texto cuando cambia la opción seleccionada
  useEffect(() => {
    if (!isOpen) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- sincroniza el texto visible con la opción seleccionada
      setSearchTerm(selectedOption ? selectedOption.label : '');
    }
  }, [selectedOption, isOpen]);

  const abrir = useCallback(() => {
    if (disabled) return;
    setPosicion(calcularPosicionLista(inputRef.current));
    setIsOpen(true);
  }, [disabled]);

  /** Cierra la lista y restaura el texto de la opción seleccionada. */
  const cerrar = useCallback(() => {
    setIsOpen(false);
    setHighlightedIndex(-1);
    setSearchTerm(selectedOption ? selectedOption.label : '');
  }, [selectedOption]);

  // Clic o toque fuera del selector: se escucha en fase de captura para que
  // funcione aunque un modal detenga la propagación de sus eventos.
  useEffect(() => {
    if (!isOpen) return undefined;

    const handlePointerOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        cerrar();
      }
    };

    document.addEventListener('pointerdown', handlePointerOutside, true);
    return () => document.removeEventListener('pointerdown', handlePointerOutside, true);
  }, [isOpen, cerrar]);

  // Mantener visible la opción resaltada al navegar con el teclado.
  useEffect(() => {
    if (!isOpen || highlightedIndex < 0) return;
    const opcion = listRef.current?.children[highlightedIndex];
    opcion?.scrollIntoView?.({ block: 'nearest' });
  }, [highlightedIndex, isOpen]);

  const selectOption = useCallback(
    (opt) => {
      if (opt.disabled) return;
      onChange && onChange(opt.value);
      setSearchTerm(opt.label);
      setIsOpen(false);
      setHighlightedIndex(-1);
      inputRef.current?.focus();
    },
    [onChange]
  );

  const handleKeyDown = (e) => {
    if (disabled) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!isOpen) {
        abrir();
        setHighlightedIndex(0);
      } else {
        setHighlightedIndex((prev) => {
          const next = prev + 1;
          return next >= filteredOptions.length ? 0 : next;
        });
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (!isOpen) {
        abrir();
        setHighlightedIndex(filteredOptions.length - 1);
      } else {
        setHighlightedIndex((prev) => {
          const next = prev - 1;
          return next < 0 ? filteredOptions.length - 1 : next;
        });
      }
    } else if (e.key === 'Enter') {
      if (isOpen && highlightedIndex >= 0 && highlightedIndex < filteredOptions.length) {
        e.preventDefault();
        selectOption(filteredOptions[highlightedIndex]);
      }
    } else if (e.key === 'Escape') {
      // Con la lista abierta, Escape solo cierra la lista (no el modal).
      if (isOpen) {
        e.preventDefault();
        e.stopPropagation();
        e.nativeEvent?.stopImmediatePropagation?.();
        cerrar();
      }
    } else if (e.key === 'Tab') {
      if (isOpen) cerrar();
    }
  };

  // Al salir del selector (Tab, clic en otro campo...) se cierra la lista y
  // se avisa al formulario para que muestre la validación del campo.
  const handleContainerBlur = (e) => {
    if (containerRef.current?.contains(e.relatedTarget)) return;
    if (isOpen) cerrar();
    if (onBlur) onBlur({ target: { id, name, value } });
  };

  const handleInputChange = (e) => {
    setSearchTerm(e.target.value);
    if (!isOpen) abrir();
    setHighlightedIndex(0);
  };

  const handleInputFocus = () => {
    if (omitirAperturaRef.current) {
      omitirAperturaRef.current = false;
      return;
    }

    if (!disabled && !isOpen) {
      abrir();
      setSearchTerm('');
    }
  };

  const handleInputClick = () => {
    if (!disabled && !isOpen) {
      abrir();
      setSearchTerm('');
    }
  };

  // Clic en la flecha o el borde del campo: alterna la lista sin perder el foco.
  const handleWrapMouseDown = (e) => {
    if (disabled || e.target === inputRef.current || e.target.closest('button')) return;

    e.preventDefault();

    if (document.activeElement !== inputRef.current) {
      inputRef.current?.focus();
    } else if (isOpen) {
      cerrar();
    } else {
      abrir();
      setSearchTerm('');
    }
  };

  const handleClear = (e) => {
    e.stopPropagation();
    onChange && onChange('');
    setSearchTerm('');
    setIsOpen(false);
    setHighlightedIndex(-1);

    if (document.activeElement !== inputRef.current) {
      omitirAperturaRef.current = true;
    }

    inputRef.current?.focus();
  };

  return (
    <div
      ref={containerRef}
      style={{ position: 'relative', width: '100%' }}
      className={`ru-searchable-select-container ${disabled ? 'is-disabled' : ''} ${
        isOpen ? 'is-open' : ''
      }`}
      onBlur={handleContainerBlur}
    >
      <div
        className="ru-form-input-wrap"
        style={{
          display: 'flex',
          alignItems: 'center',
          position: 'relative',
        }}
        onMouseDown={handleWrapMouseDown}
      >
        <input
          ref={inputRef}
          id={id}
          name={name}
          type="text"
          role="combobox"
          aria-expanded={isOpen}
          aria-controls={idLista}
          aria-autocomplete="list"
          aria-activedescendant={
            isOpen && highlightedIndex >= 0 && highlightedIndex < filteredOptions.length
              ? idOpcion(highlightedIndex)
              : undefined
          }
          aria-invalid={hasError}
          aria-describedby={errorId}
          autoComplete="off"
          disabled={disabled}
          placeholder={placeholder}
          value={searchTerm}
          onChange={handleInputChange}
          onFocus={handleInputFocus}
          onClick={handleInputClick}
          onKeyDown={handleKeyDown}
          className={`ru-form-input ${hasError ? 'is-invalid' : ''} ${className}`}
          style={{
            paddingRight: value ? '52px' : '32px',
            cursor: disabled ? 'not-allowed' : 'text',
          }}
        />

        <div
          style={{
            position: 'absolute',
            right: '8px',
            display: 'flex',
            alignItems: 'center',
            gap: '4px',
          }}
        >
          {value && !disabled && (
            <button
              type="button"
              onClick={handleClear}
              aria-label="Limpiar selección"
              style={{
                background: 'none',
                border: 'none',
                padding: '2px',
                cursor: 'pointer',
                color: '#94a3b8',
                display: 'flex',
                alignItems: 'center',
              }}
            >
              <X size={14} />
            </button>
          )}

          <ChevronDown
            size={16}
            style={{
              color: '#64748b',
              transform: isOpen ? 'rotate(180deg)' : 'none',
              transition: 'transform 0.15s ease',
              cursor: disabled ? 'not-allowed' : 'pointer',
            }}
            aria-hidden="true"
          />
        </div>
      </div>

      {/* Desplegable de opciones */}
      {isOpen && (
        <ul
          ref={listRef}
          id={idLista}
          role="listbox"
          // Evita que el campo pierda el foco al usar la barra de la lista.
          onMouseDown={(e) => e.preventDefault()}
          style={{
            position: 'absolute',
            ...(posicion.arriba
              ? { bottom: 'calc(100% + 4px)' }
              : { top: 'calc(100% + 4px)' }),
            left: 0,
            right: 0,
            maxHeight: `${posicion.alto}px`,
            overflowY: 'auto',
            overscrollBehavior: 'contain',
            background: 'var(--bg-card, #ffffff)',
            border: '1px solid var(--border-color, #cbd5e1)',
            borderRadius: '6px',
            boxShadow: '0 4px 12px rgba(0, 0, 0, 0.12)',
            zIndex: 1300,
            margin: 0,
            padding: '4px 0',
            listStyle: 'none',
          }}
        >
          {filteredOptions.length === 0 ? (
            <li
              style={{
                padding: '8px 12px',
                fontSize: '13px',
                color: '#64748b',
                fontStyle: 'italic',
                textAlign: 'center',
              }}
            >
              Sin resultados
            </li>
          ) : (
            filteredOptions.map((opt, idx) => {
              const isSelected = String(opt.value) === String(value);
              const isHighlighted = idx === highlightedIndex;

              return (
                <li
                  key={opt.value}
                  id={idOpcion(idx)}
                  role="option"
                  aria-selected={isSelected}
                  aria-disabled={opt.disabled}
                  onMouseDown={(e) => {
                    e.preventDefault(); // Evitar blur antes del click
                    selectOption(opt);
                  }}
                  onMouseEnter={() => setHighlightedIndex(idx)}
                  style={{
                    padding: '8px 12px',
                    fontSize: '13px',
                    cursor: opt.disabled ? 'not-allowed' : 'pointer',
                    opacity: opt.disabled ? 0.45 : 1,
                    background: isHighlighted
                      ? 'var(--hover-bg, #eff6ff)'
                      : isSelected
                      ? 'var(--selected-bg, #f1f5f9)'
                      : 'transparent',
                    color: opt.disabled
                      ? '#94a3b8'
                      : isSelected
                      ? '#2563eb'
                      : 'var(--text-primary, #0f172a)',
                    fontWeight: isSelected ? 600 : 400,
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '8px',
                  }}
                >
                  <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{opt.label}</span>
                  {isSelected && (
                    <span style={{ fontSize: '11px', color: '#2563eb' }}>✓</span>
                  )}
                </li>
              );
            })
          )}
        </ul>
      )}
    </div>
  );
}
