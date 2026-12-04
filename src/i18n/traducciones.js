/**
 * Textos de la navbar pública y de la landing de Inicio en español e inglés.
 * Español ('es') es el idioma por defecto y el respaldo cuando falta una clave.
 */

export const IDIOMAS_DISPONIBLES = ['es', 'en'];
export const IDIOMA_POR_DEFECTO = 'es';

export const traducciones = {
  es: {
    navbar: {
      inicio: 'Inicio',
      colecciones: 'Colecciones',
      irAInicio: 'Ir al inicio de Raíz Urbana',
      navegacionPrincipal: 'Navegación principal',
      activarModoOscuro: 'Activar modo oscuro',
      activarModoClaro: 'Activar modo claro',
      modoOscuro: 'Modo oscuro',
      idioma: 'Idioma',
      cambiarAEspanol: 'Cambiar a español',
      cambiarAIngles: 'Cambiar a inglés',
      carrito: 'Carrito',
      irAlCarrito: 'Ir al carrito de compras',
      cargandoCuenta: 'Cargando cuenta...',
      iniciarSesion: 'Iniciar sesión',
      registrarse: 'Registrarse',
      miPerfil: 'Mi perfil',
      panelAdministracion: 'Panel de administración',
      cerrarSesion: 'Cerrar sesión',
      salir: 'Salir',
      cerrandoSesion: 'Cerrando sesión...',
      menuPerfil: 'Menú de perfil',
      abrirMenu: 'Abrir menú',
      cerrarMenu: 'Cerrar menú',
      errorSesion: 'No fue posible comprobar tu sesión.',
      errorCierre:
        'Se cerró la sesión en este navegador, pero no se pudo confirmar el cierre en el servidor.',
    },

    hero: {
      tituloLinea1: 'Viste tu',
      tituloLinea2: 'identidad.',
      subtitulo:
        'Ropa, tenis, bolsos y accesorios diseñados para quienes saben lo que quieren. Moda urbana con carácter propio.',
      verColeccion: 'VER COLECCIÓN',
      miCarrito: 'MI CARRITO',
      verColeccionAria: 'Ver la colección en el catálogo',
      miCarritoAria: 'Ir a mi carrito de compras',
      tarjetas: {
        proposito: {
          titulo: 'Moda urbana con propósito',
          texto: 'Expresa tu estilo en cada detalle.',
        },
        comunidad: {
          titulo: 'Miles de clientes confían en nosotros',
          texto: 'Sé parte de nuestra comunidad.',
        },
        calidad: {
          titulo: 'Calidad que se nota',
          texto: 'Diseñada para durar.',
        },
        estilo: {
          titulo: 'Estilo en cada colección',
          texto: 'Siempre a la moda.',
        },
      },
    },

    quienesSomos: {
      etiqueta: 'QUIÉNES SOMOS',
      tituloLinea1: 'Moda urbana nacida en',
      tituloDestacado: 'Medellín',
      altModelo:
        'Modelo de Raíz Urbana sentada en el piso con buzo negro, jeans y tenis blancos',
      parrafo1:
        'Raíz Urbana es un negocio de moda urbana de Medellín que, desde 2020, selecciona ropa, tenis y bolsos con carácter propio y elabora a mano accesorios únicos.',
      parrafo2:
        'Te atendemos de forma cercana por WhatsApp, Instagram y en persona, y ahora también desde nuestra tienda en línea.',
      tarjetas: {
        proposito: {
          titulo: 'Moda con propósito',
          texto: 'Ropa y accesorios únicos',
        },
        calidad: {
          titulo: 'Calidad garantizada',
          texto: 'En cada detalle',
        },
        cercania: {
          titulo: 'Cercanía contigo',
          texto: 'Siempre en línea y en persona',
        },
      },
    },

    lineas: {
      etiqueta: 'DOS LÍNEAS DE PRODUCTO',
      titulo: 'Lo que vas a encontrar',
      explorar: 'Explorar',
      seleccionada: {
        titulo: 'Moda seleccionada',
        texto:
          'Ropa, tenis y bolsos escogidos uno a uno por su estilo, con variedad de tallas y colores.',
        etiquetas: ['Ropa', 'Tenis', 'Bolsos'],
        altImagen: 'Sudaderas en tonos negro, beige y lila colgadas en un perchero',
      },
      hechoAMano: {
        titulo: 'Hecho a mano',
        texto:
          'Accesorios únicos elaborados artesanalmente. Cada pieza tiene su propio carácter.',
        etiquetas: ['Accesorios', 'Piezas únicas'],
        altImagen: 'Pulseras artesanales de perlas y cuentas lila en un exhibidor',
      },
    },

    masVendidos: {
      etiqueta: 'LO MÁS VENDIDO',
      tituloLinea1: 'Favoritos de',
      tituloDestacado: 'nuestra comunidad',
      texto:
        'Las piezas que más eligen nuestros clientes: ropa con carácter y accesorios que completan tu estilo. Míralas de cerca y agrégalas a tu carrito sin salir de aquí.',
      carrusel: 'Productos más vendidos',
      anterior: 'Producto anterior',
      siguiente: 'Producto siguiente',
      productoDe: 'Producto {actual} de {total}',
      ver: 'Ver',
      verDetalle: 'Ver detalle de {nombre}',
      agregarCarrito: 'Agregar al carrito',
      agregarAria: 'Agregar {nombre} al carrito',
      pausar: 'Pausar el avance automático',
      reproducir: 'Reanudar el avance automático',
      agregando: 'Agregando…',
      agregado: 'Agregado',
      agotado: 'Agotado',
      error: 'No pudimos cargar los productos más vendidos. Intenta de nuevo en unos minutos.',
      reintentar: 'Reintentar',
      publicos: { Hombre: 'Hombre', Mujer: 'Mujer', Niño: 'Niño', Niña: 'Niña', Unisex: 'Unisex' },
      grupos: { ROPA: 'Ropa', ACCESORIO: 'Accesorio' },
      modal: {
        cerrar: 'Cerrar vista rápida',
        imagen: 'Imagen {numero} de {nombre}',
        color: 'Color',
        talla: 'Talla',
        cantidad: 'Cantidad',
        menos: 'Disminuir cantidad',
        mas: 'Aumentar cantidad',
        disponibles: '{stock} disponibles',
        agregarCarrito: 'Agregar al carrito',
        verCatalogo: 'Ver en el catálogo',
      },
      aviso: {
        agregadoTitulo: '¡Añadido al carrito!',
        agregadoTexto: '{nombre} · {variante} (x{cantidad})',
        ajustadoTexto: '{nombre} · Se ajustó al stock máximo disponible ({cantidad} und.)',
        verCarrito: 'Ver carrito',
        errorTitulo: 'No se pudo agregar',
        errorTexto: 'Verifica el inventario disponible e inténtalo de nuevo.',
        agotadoTexto: 'Este producto está agotado por ahora.',
      },
    },

    comoComprar: {
      etiqueta: 'CÓMO COMPRAR',
      titulo: 'Comprar es así de fácil',
      nota: 'Puedes agregar productos al carrito libremente; solo te pediremos iniciar sesión al confirmar tu compra.',
      pasos: [
        {
          titulo: 'Explora el catálogo',
          texto: 'Encuentra la prenda o el accesorio que va con tu estilo.',
          alt: 'Mujer revisando el catálogo en su celular junto a un perchero con ropa',
        },
        {
          titulo: 'Agrega al carrito',
          texto: 'Elige talla y color, y guarda tus productos en el carrito.',
          alt: 'Prendas dobladas, gorra y gafas junto a una bolsa de compra',
        },
        {
          titulo: 'Paga de forma segura',
          texto: 'Confirma tu compra con un método de pago seguro.',
          alt: 'Persona pagando con tarjeta desde el celular frente a un portátil',
        },
        {
          titulo: 'Recibe tu pedido',
          texto: 'Te avisamos cómo va tu pedido hasta que llegue a tus manos.',
          alt: 'Caja de pedido de Raíz Urbana abierta con un suéter y una tarjeta de agradecimiento',
        },
      ],
      paso: 'Paso',
    },

    categorias: {
      etiqueta: 'LO QUE ENCONTRARÁS',
      titulo: 'Nuestras categorías',
      verTodo: 'Ver todo el catálogo',
      verTodoAria: 'Ver todo el catálogo de productos',
      badge: 'COLECCIÓN',
      verColeccion: 'Ver colección',
      items: {
        ropa: 'Ropa',
        tenis: 'Tenis',
        bolsos: 'Bolsos',
        accesorios: 'Accesorios',
      },
    },

    porQue: {
      etiqueta: 'POR QUÉ ELEGIRNOS',
      tituloLinea1: 'Lo que nos hace',
      tituloDestacado: 'diferentes',
      texto: 'En Raíz Urbana combinamos estilo, calidad y compromiso para ofrecerte una experiencia única.',
      altModelo: 'Modelo sentada con buzo negro y jeans anchos, apoyando el rostro en la mano',
      items: [
        {
          titulo: 'Calidad',
          texto: 'Elegimos prendas y materiales pensados para durar.',
        },
        {
          titulo: 'Diseño propio',
          texto: 'Nuestros accesorios se diseñan y elaboran a mano, pieza por pieza.',
        },
        {
          titulo: 'Atención cercana',
          texto: 'Te acompañamos antes, durante y después de tu compra.',
        },
        {
          titulo: 'Compra segura',
          texto: 'Pagos protegidos y seguimiento del estado de tu pedido.',
        },
      ],
    },

    licencias: {
      etiqueta: 'CUMPLIMIENTO',
      titulo: 'Licencias de software',
      subtitulo: 'Sistema web Raíz Urbana · Ficha 3228140 (SENA Centro de Servicios y Gestión Empresarial) · Inventario de licencias de software y cumplimiento',
      resumen: 'Resumen de licencias',
      total: 'Total de licencias',
      vigentes: 'Vigentes',
      pendientes: 'Pendientes o por confirmar',
      listado: 'Inventario de licencias',
      tipo: 'Tipo de licencia',
      estado: 'Estado',
      derechos: 'Derechos y alcance',
      restricciones: 'Restricciones y obligaciones',
      nota: 'Las licencias open source se usan conforme a sus términos; los avisos de copyright y licencia de cada componente se conservan en la distribución del software.',
    },
    footer: {
      descripcion: 'Moda contemporánea que refleja tu esencia y estilo personal.',
      navegacion: 'NAVEGACIÓN',
      inicio: 'Inicio',
      catalogo: 'Catálogo',
      carrito: 'Carrito',
      licencias: 'Licencias',
      contacto: 'CONTACTO',
      siguenos: 'SÍGUENOS',
      derechos: '© 2026 Raíz Urbana. Todos los derechos reservados.',
      politicaPrivacidad: 'Política de Privacidad',
      terminosUso: 'Términos de Uso',
    },
  },

  en: {
    navbar: {
      inicio: 'Home',
      colecciones: 'Collections',
      irAInicio: 'Go to Raíz Urbana home',
      navegacionPrincipal: 'Main navigation',
      activarModoOscuro: 'Turn on dark mode',
      activarModoClaro: 'Turn on light mode',
      modoOscuro: 'Dark mode',
      idioma: 'Language',
      cambiarAEspanol: 'Switch to Spanish',
      cambiarAIngles: 'Switch to English',
      carrito: 'Cart',
      irAlCarrito: 'Go to shopping cart',
      cargandoCuenta: 'Loading account...',
      iniciarSesion: 'Log in',
      registrarse: 'Sign up',
      miPerfil: 'My profile',
      panelAdministracion: 'Admin panel',
      cerrarSesion: 'Log out',
      salir: 'Log out',
      cerrandoSesion: 'Logging out...',
      menuPerfil: 'Profile menu',
      abrirMenu: 'Open menu',
      cerrarMenu: 'Close menu',
      errorSesion: 'We could not check your session.',
      errorCierre:
        'You were logged out in this browser, but the server could not confirm it.',
    },

    hero: {
      tituloLinea1: 'Wear your',
      tituloLinea2: 'identity.',
      subtitulo:
        'Clothes, sneakers, bags and accessories designed for people who know what they want. Urban fashion with its own character.',
      verColeccion: 'VIEW COLLECTION',
      miCarrito: 'MY CART',
      verColeccionAria: 'View the collection in the catalog',
      miCarritoAria: 'Go to my shopping cart',
      tarjetas: {
        proposito: {
          titulo: 'Urban fashion with purpose',
          texto: 'Express your style in every detail.',
        },
        comunidad: {
          titulo: 'Thousands of customers trust us',
          texto: 'Be part of our community.',
        },
        calidad: {
          titulo: 'Quality you can see',
          texto: 'Made to last.',
        },
        estilo: {
          titulo: 'Style in every collection',
          texto: 'Always in fashion.',
        },
      },
    },

    quienesSomos: {
      etiqueta: 'ABOUT US',
      tituloLinea1: 'Urban fashion born in',
      tituloDestacado: 'Medellín',
      altModelo:
        'Raíz Urbana model sitting on the floor in a black sweatshirt, jeans and white sneakers',
      parrafo1:
        'Raíz Urbana is an urban fashion business from Medellín that, since 2020, has been selecting clothes, sneakers and bags with their own character and handcrafting unique accessories.',
      parrafo2:
        'We serve you personally through WhatsApp, Instagram and in person, and now through our online store too.',
      tarjetas: {
        proposito: {
          titulo: 'Fashion with purpose',
          texto: 'Unique clothing and accessories',
        },
        calidad: {
          titulo: 'Guaranteed quality',
          texto: 'In every detail',
        },
        cercania: {
          titulo: 'Close to you',
          texto: 'Always online and in person',
        },
      },
    },

    lineas: {
      etiqueta: 'TWO PRODUCT LINES',
      titulo: 'What you will find',
      explorar: 'Explore',
      seleccionada: {
        titulo: 'Curated fashion',
        texto:
          'Clothes, sneakers and bags chosen one by one for their style, in a variety of sizes and colors.',
        etiquetas: ['Clothes', 'Sneakers', 'Bags'],
        altImagen: 'Black, beige and lilac hoodies hanging on a clothing rack',
      },
      hechoAMano: {
        titulo: 'Handmade',
        texto: 'Unique handcrafted accessories. Every piece has its own character.',
        etiquetas: ['Accessories', 'One-of-a-kind'],
        altImagen: 'Handcrafted pearl and lilac bead bracelets on a display stand',
      },
    },

    masVendidos: {
      etiqueta: 'BEST SELLERS',
      tituloLinea1: 'Favorites of',
      tituloDestacado: 'our community',
      texto:
        'The pieces our customers choose the most: clothing with character and accessories that complete your style. Take a closer look and add them to your cart without leaving this page.',
      carrusel: 'Best-selling products',
      anterior: 'Previous product',
      siguiente: 'Next product',
      productoDe: 'Product {actual} of {total}',
      ver: 'View',
      verDetalle: 'View details of {nombre}',
      agregarCarrito: 'Add to cart',
      agregarAria: 'Add {nombre} to cart',
      pausar: 'Pause autoplay',
      reproducir: 'Resume autoplay',
      agregando: 'Adding…',
      agregado: 'Added',
      agotado: 'Sold out',
      error: 'We could not load the best-selling products. Please try again in a few minutes.',
      reintentar: 'Try again',
      publicos: { Hombre: 'Men', Mujer: 'Women', Niño: 'Boys', Niña: 'Girls', Unisex: 'Unisex' },
      grupos: { ROPA: 'Clothing', ACCESORIO: 'Accessory' },
      modal: {
        cerrar: 'Close quick view',
        imagen: 'Image {numero} of {nombre}',
        color: 'Color',
        talla: 'Size',
        cantidad: 'Quantity',
        menos: 'Decrease quantity',
        mas: 'Increase quantity',
        disponibles: '{stock} available',
        agregarCarrito: 'Add to cart',
        verCatalogo: 'View in catalog',
      },
      aviso: {
        agregadoTitulo: 'Added to cart!',
        agregadoTexto: '{nombre} · {variante} (x{cantidad})',
        ajustadoTexto: '{nombre} · Adjusted to the maximum stock available ({cantidad} units)',
        verCarrito: 'View cart',
        errorTitulo: 'Could not add it',
        errorTexto: 'Check the available stock and try again.',
        agotadoTexto: 'This product is sold out for now.',
      },
    },

    comoComprar: {
      etiqueta: 'HOW TO BUY',
      titulo: 'Shopping is this easy',
      nota: 'You can add products to your cart freely; we will only ask you to log in when confirming your purchase.',
      pasos: [
        {
          titulo: 'Browse the catalog',
          texto: 'Find the piece or accessory that matches your style.',
          alt: 'Woman browsing the catalog on her phone next to a clothing rack',
        },
        {
          titulo: 'Add to cart',
          texto: 'Choose size and color, and save your products in the cart.',
          alt: 'Folded clothes, a cap and sunglasses next to a shopping bag',
        },
        {
          titulo: 'Pay securely',
          texto: 'Confirm your purchase with a secure payment method.',
          alt: 'Person paying with a card on their phone in front of a laptop',
        },
        {
          titulo: 'Get your order',
          texto: 'We keep you posted on your order until it reaches you.',
          alt: 'Open Raíz Urbana order box with a sweater and a thank-you card',
        },
      ],
      paso: 'Step',
    },

    categorias: {
      etiqueta: 'WHAT YOU WILL FIND',
      titulo: 'Our categories',
      verTodo: 'View the full catalog',
      verTodoAria: 'View the full product catalog',
      badge: 'COLLECTION',
      verColeccion: 'View collection',
      items: {
        ropa: 'Clothing',
        tenis: 'Sneakers',
        bolsos: 'Bags',
        accesorios: 'Accessories',
      },
    },

    porQue: {
      etiqueta: 'WHY CHOOSE US',
      tituloLinea1: 'What makes us',
      tituloDestacado: 'different',
      texto: 'At Raíz Urbana we combine style, quality and commitment to offer you a unique experience.',
      altModelo: 'Seated model in a black hoodie and wide jeans, resting her face on her hand',
      items: [
        {
          titulo: 'Quality',
          texto: 'We choose clothes and materials made to last.',
        },
        {
          titulo: 'Our own design',
          texto: 'Our accessories are designed and handmade, piece by piece.',
        },
        {
          titulo: 'Personal service',
          texto: 'We are with you before, during and after your purchase.',
        },
        {
          titulo: 'Secure shopping',
          texto: 'Protected payments and tracking of your order status.',
        },
      ],
    },

    licencias: {
      etiqueta: 'COMPLIANCE',
      titulo: 'Software licenses',
      subtitulo: 'Raíz Urbana web system · Training group 3228140 (SENA Centro de Servicios y Gestión Empresarial) · Software license inventory and compliance',
      resumen: 'License summary',
      total: 'Total licenses',
      vigentes: 'Active',
      pendientes: 'Pending or to be confirmed',
      listado: 'License inventory',
      tipo: 'License type',
      estado: 'Status',
      derechos: 'Rights and scope',
      restricciones: 'Restrictions and obligations',
      nota: 'Open source licenses are used in accordance with their terms; the copyright and license notices of each component are kept in the software distribution.',
    },
    footer: {
      descripcion: 'Contemporary fashion that reflects your essence and personal style.',
      navegacion: 'NAVIGATION',
      inicio: 'Home',
      catalogo: 'Catalog',
      carrito: 'Cart',
      licencias: 'Licenses',
      contacto: 'CONTACT',
      siguenos: 'FOLLOW US',
      derechos: '© 2026 Raíz Urbana. All rights reserved.',
      politicaPrivacidad: 'Privacy Policy',
      terminosUso: 'Terms of Use',
    },
  },
};
