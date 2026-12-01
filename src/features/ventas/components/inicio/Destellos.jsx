// Trazo de un destello de 4 puntas centrado en (0,0) con radio 1
const DESTELLO =
  'M0 -1 C0.1 -0.28 0.28 -0.1 1 0 C0.28 0.1 0.1 0.28 0 1 C-0.1 0.28 -0.28 0.1 -1 0 C-0.28 -0.1 -0.1 -0.28 0 -1 Z';

/**
 * Destellos de 4 puntas que titilan dentro de un <svg>.
 * Recibe una lista de { x, y, r } en las coordenadas del viewBox.
 * Capa externa: posición · capa media: animación (CSS) · trazo: tamaño.
 */
const Destellos = ({ lista, clase }) =>
  lista.map(({ x, y, r }, indice) => (
    <g key={`${clase}-${x}-${y}`} transform={`translate(${x} ${y})`}>
      <g
        className="hero-destello"
        style={{ '--retraso-destello': `${indice * 1.3}s` }}
      >
        <path className={clase} d={DESTELLO} transform={`scale(${r})`} />
      </g>
    </g>
  ));

export default Destellos;
