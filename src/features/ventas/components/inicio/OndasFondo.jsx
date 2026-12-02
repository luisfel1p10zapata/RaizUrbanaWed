/**
 * Ondas decorativas de fondo para las secciones de la landing
 * ("Nuestras categorías" y "Lo que vas a encontrar").
 * Onda grande en diagonal arriba a la izquierda, otra abajo a la derecha
 * y una sutil arriba a la derecha.
 *
 * Solo decoración: aria-hidden, sin eventos de puntero y detrás del contenido.
 * La sección que la usa lleva la clase .inicio-seccion--ondas.
 */
const OndasFondo = () => (
  <svg
    className="inicio-ondas-fondo"
    viewBox="0 0 1600 800"
    preserveAspectRatio="none"
    aria-hidden="true"
    focusable="false"
  >
    <g className="inicio-ondas-grupo inicio-ondas-grupo--izquierda">
      <path
        className="inicio-ondas-banda"
        d="M0 345 C 90 330 190 290 300 210 C 420 120 560 90 700 0 H 880 C 700 110 540 170 400 270 C 260 370 130 420 0 440 Z"
      />
      <path
        className="inicio-ondas-cuerpo"
        d="M0 0 H 700 C 560 90 420 120 300 210 C 190 290 90 330 0 345 Z"
      />
    </g>

    <g className="inicio-ondas-grupo inicio-ondas-grupo--derecha">
      <path
        className="inicio-ondas-banda"
        d="M1600 420 C 1450 470 1320 580 1220 800 H 1310 C 1390 650 1490 570 1600 530 Z"
      />
      <path
        className="inicio-ondas-cuerpo"
        d="M1600 530 C 1490 570 1390 650 1310 800 H 1600 Z"
      />
    </g>

    <path
      className="inicio-ondas-sutil"
      d="M1600 0 V 170 C 1510 140 1430 80 1370 0 Z"
    />
  </svg>
);

export default OndasFondo;
