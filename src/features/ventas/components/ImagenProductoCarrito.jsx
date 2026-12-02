import { useState } from 'react';
import { Package } from 'lucide-react';

import { esUrlImagenValida } from '../utils/carritoStorage';

/**
 * Miniatura reutilizable de producto para el Drawer del carrito y la vista de Checkout.
 * Si la imagen no existe o falla al cargar, muestra el ícono de respaldo.
 */
export default function ImagenProductoCarrito({ src, alt, iconSize = 24 }) {
  const [fallo, setFallo] = useState(false);

  if (!src || !esUrlImagenValida(src) || fallo) {
    return <Package size={iconSize} strokeWidth={1.6} aria-hidden="true" />;
  }

  return (
    <img
      src={src}
      alt={alt}
      onError={() => setFallo(true)}
      style={{
        width: '100%',
        height: '100%',
        objectFit: 'cover',
        borderRadius: 'inherit',
        display: 'block',
      }}
    />
  );
}
