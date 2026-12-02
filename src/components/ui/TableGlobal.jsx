import 'react';
import '../../styles/tableglobal.css';

/* Ventana de hasta 5 páginas numeradas alrededor de la página actual */
const getVisiblePages = (current, total) => {
  if (total <= 5) return Array.from({ length: total }, (_, i) => i + 1);
  let start = Math.max(1, current - 2);
  const end = Math.min(total, start + 4);
  if (end - start < 4) start = Math.max(1, end - 4);
  return Array.from({ length: end - start + 1 }, (_, i) => start + i);
};

/* Etiqueta usada en el modo tarjeta (tablet / móvil) */
const getColumnLabel = (col) => {
  if (typeof col.label === 'string') return col.label;
  if (typeof col.header === 'string') return col.header;
  return undefined;
};

export default function TableGlobal({
  title = "Listado",
  totalCount = 0,
  pageInfoTop = "Página 1 de 1",
  headerActions = null,
  columns = [],
  data = [],
  paginationText = "Mostrando 0-0 de 0 registros",
  currentPage = 1,
  totalPages = 1,
  onPageChange,
  emptyMessage = "No hay registros disponibles.",
}) {
  const handlePageClick = (page) => {
    if (onPageChange && page >= 1 && page <= totalPages && page !== currentPage) {
      onPageChange(page);
    }
  };

  const visiblePages = getVisiblePages(currentPage, Math.max(1, totalPages));

  return (
    <div className="produccion-table-card">
      <div className="produccion-table-header">
        <div className="produccion-table-title">
          <svg fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 10h16M4 14h16M4 18h16"></path>
          </svg>
          <span>{title}</span>
          {totalCount > 0 && (
            <span className="produccion-table-count">{totalCount}</span>
          )}
        </div>
        <div className="produccion-table-header-right">
          {headerActions && (
            <div className="produccion-table-header-actions">{headerActions}</div>
          )}
          <div className="produccion-table-page">
            {pageInfoTop}
          </div>
        </div>
      </div>


      <div className="produccion-table-wrapper">
        <table className="produccion-table">
          <thead>
            <tr>
              {columns.map((col, index) => (
                <th
                  key={index}
                  className={col.className || undefined}
                  style={col.width ? { width: col.width } : undefined}
                >
                  {col.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.length > 0 ? (
              data.map((row, rowIndex) => (
                <tr key={row.id || rowIndex}>
                  {columns.map((col, colIndex) => (
                    <td
                      key={colIndex}
                      className={col.className || undefined}
                      data-label={getColumnLabel(col)}
                    >
                      {col.render ? col.render(row) : row[col.accessor]}
                    </td>
                  ))}
                </tr>
              ))
            ) : (
              <tr className="produccion-empty-tr">
                <td colSpan={columns.length} className="produccion-table-empty">
                  {emptyMessage}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>


      <div className="produccion-pagination">
        <p className="produccion-pagination-info">{paginationText}</p>
        <div className="produccion-pagination-controls">
          <button type="button" className="produccion-pagination-button" onClick={() => handlePageClick(1)} disabled={currentPage === 1} aria-label="Primera página">&laquo;</button>
          <button type="button" className="produccion-pagination-button" onClick={() => handlePageClick(currentPage - 1)} disabled={currentPage === 1} aria-label="Página anterior">&lsaquo;</button>
          {visiblePages.map((page) => (
            <button
              key={page}
              type="button"
              className={`produccion-pagination-button${page === currentPage ? ' active' : ''}`}
              onClick={() => handlePageClick(page)}
              aria-current={page === currentPage ? 'page' : undefined}
            >
              {page}
            </button>
          ))}
          <button type="button" className="produccion-pagination-button" onClick={() => handlePageClick(currentPage + 1)} disabled={currentPage >= totalPages} aria-label="Página siguiente">&rsaquo;</button>
          <button type="button" className="produccion-pagination-button" onClick={() => handlePageClick(totalPages)} disabled={currentPage >= totalPages} aria-label="Última página">&raquo;</button>
        </div>
      </div>
    </div>
  );
}
