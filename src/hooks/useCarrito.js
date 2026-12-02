import { useContext } from 'react';

import CarritoContext from '../context/CarritoContext';

/**
 * Hook global para gestionar la bolsa de compras, el Drawer lateral
 * y el estado compartido con la vista dedicada de Checkout.
 */
export default function useCarrito() {
  const contexto = useContext(CarritoContext);

  if (!contexto) {
    throw new Error('useCarrito debe utilizarse dentro de <CarritoProvider>.');
  }

  return contexto;
}
