import { useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown, X } from "lucide-react";

const fmtCop = (v) => {
  if (v === null || v === undefined || Number.isNaN(Number(v))) return "Sin dato";
  return `$${Math.round(Number(v)).toLocaleString("es-CO")}`;
};

const fmtPct = (v) => {
  if (v === null || v === undefined || Number.isNaN(Number(v))) return "Sin dato";
  return `${Number(v).toFixed(1).replace(".", ",")} %`;
};

const fmtNum = (v) => {
  if (v === null || v === undefined || Number.isNaN(Number(v))) return "—";
  return Number(v).toLocaleString("es-CO");
};

function formatearCelda(valor, tipo) {
  if (valor === null || valor === undefined || valor === "") return "—";
  if (tipo === "moneda") return fmtCop(valor);
  if (tipo === "porcentaje") return fmtPct(valor);
  if (tipo === "numero") return fmtNum(valor);
  if (tipo === "badge") {
    return <span className="ru-dash-table-badge">{String(valor)}</span>;
  }
  return String(valor);
}

/**
 * Modal reutilizable con tabla ordenable al hacer clic en encabezados.
 */
export default function DashboardModalDetalle({
  abierto,
  titulo,
  subtitulo,
  nota,
  columnas = [],
  filas = [],
  onClose,
}) {
  const [sortState, setSortState] = useState({ titulo: "", col: null, dir: "desc" });

  const sortCol = sortState.titulo === titulo ? sortState.col : null;
  const sortDir = sortState.titulo === titulo ? sortState.dir : "desc";

  useEffect(() => {
    if (!abierto) return undefined;
    const onKeyDown = (e) => {
      if (e.key === "Escape") onClose?.();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [abierto, onClose]);

  const filasOrdenadas = useMemo(() => {
    if (!sortCol) return filas;
    const colDef = columnas.find((c) => c.key === sortCol);
    const esNumerica = colDef && ["moneda", "numero", "porcentaje"].includes(colDef.tipo);

    return [...filas].sort((a, b) => {
      const va = a?.[sortCol];
      const vb = b?.[sortCol];
      if (va === null || va === undefined) return 1;
      if (vb === null || vb === undefined) return -1;

      if (esNumerica) {
        const diff = Number(va) - Number(vb);
        return sortDir === "asc" ? diff : -diff;
      }
      const cmp = String(va).localeCompare(String(vb), "es-CO", { numeric: true, sensitivity: "base" });
      return sortDir === "asc" ? cmp : -cmp;
    });
  }, [filas, sortCol, sortDir, columnas]);

  if (!abierto) return null;

  const toggleSort = (key) => {
    if (sortCol === key) {
      setSortState({ titulo, col: key, dir: sortDir === "asc" ? "desc" : "asc" });
    } else {
      setSortState({ titulo, col: key, dir: "desc" });
    }
  };

  return (
    <div
      className="ru-modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={titulo}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div className="ru-modal-card">
        <div className="ru-modal-header">
          <div>
            <h3 className="ru-modal-title">{titulo}</h3>
            {subtitulo && <p className="ru-modal-subtitle">{subtitulo}</p>}
          </div>
          <button
            type="button"
            className="ru-modal-close"
            onClick={onClose}
            aria-label="Cerrar detalle"
          >
            <X size={18} />
          </button>
        </div>

        {nota && <div className="ru-modal-note">{nota}</div>}

        <div className="ru-modal-body">
          {filasOrdenadas.length === 0 ? (
            <div className="ru-dash-empty-state">
              No hay registros detallados para mostrar en este periodo.
            </div>
          ) : (
            <div className="ru-modal-table-wrap">
              <table className="ru-modal-table">
                <thead>
                  <tr>
                    {columnas.map((col) => {
                      const isNumeric = ["moneda", "numero", "porcentaje"].includes(col.tipo);
                      const active = sortCol === col.key;
                      return (
                        <th
                          key={col.key}
                          className={isNumeric ? "is-num" : ""}
                        >
                          <button
                            type="button"
                            className={`ru-sort-btn ${active ? "is-active" : ""}`}
                            onClick={() => toggleSort(col.key)}
                          >
                            <span>{col.label}</span>
                            {active ? (
                              sortDir === "asc" ? <ArrowUp size={13} /> : <ArrowDown size={13} />
                            ) : (
                              <ArrowUpDown size={13} className="ru-sort-idle" />
                            )}
                          </button>
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody>
                  {filasOrdenadas.map((fila, idx) => (
                    <tr key={fila.id ?? fila.codigo ?? idx}>
                      {columnas.map((col) => {
                        const isNumeric = ["moneda", "numero", "porcentaje"].includes(col.tipo);
                        const val = fila?.[col.key];
                        const isNegative =
                          isNumeric && typeof val === "number" && val < 0;
                        return (
                          <td
                            key={col.key}
                            className={`${isNumeric ? "is-num" : ""} ${isNegative ? "is-neg" : ""}`}
                          >
                            {formatearCelda(val, col.tipo)}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="ru-modal-footer">
          <span className="ru-modal-count">
            {filasOrdenadas.length} registro{filasOrdenadas.length === 1 ? "" : "s"}
          </span>
          <button type="button" className="ru-btn-secondary" onClick={onClose}>
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
}
