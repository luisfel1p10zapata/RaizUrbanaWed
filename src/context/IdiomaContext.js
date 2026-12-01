import { createContext } from 'react';

/**
 * Contexto del idioma de la parte pública (navbar y landing).
 * El valor lo entrega IdiomaProvider y se consume con el hook useIdioma.
 */
const IdiomaContext = createContext(null);

export default IdiomaContext;
