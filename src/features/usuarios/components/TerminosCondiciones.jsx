import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, Check, Info } from 'lucide-react';

import InterruptorTema from '../../../components/ui/InterruptorTema';
import LogoRaizUrbana from '../../../components/ui/LogoRaizUrbana';
import {
    descartarBorradorRegistro,
    hayBorradorRegistro,
    leerBorradorRegistro,
    marcarTerminosEnBorrador,
} from '../utils/registroBorrador';

import './terminoscondiciones.css';

/*
 * Texto en revisión (versión registrada en el backend: "borrador-1").
 * No incluye razón social, NIT, datos de contacto, plazos, garantías ni
 * cobros porque aún no están definidos; se remite a las políticas que
 * Raíz Urbana publique.
 */
const SECCIONES = [
    {
        id: 'presentacion',
        titulo: 'Presentación y alcance',
        parrafos: [
            'Raíz Urbana es la tienda en línea de una marca de moda urbana de Medellín que ofrece ropa, bolsos, tenis y accesorios, algunos de ellos elaborados a mano.',
            'Estos términos y condiciones regulan el acceso y el uso de la plataforma, la creación de cuentas y la realización de pedidos a través de ella. Al crear una cuenta o utilizar la plataforma, la persona declara que los ha leído y que los acepta.',
        ],
    },
    {
        id: 'cuenta',
        titulo: 'Registro y cuenta',
        parrafos: [
            'Para usar algunas funciones es necesario crear una cuenta. La persona usuaria debe suministrar información verdadera, completa y actualizada, y corregirla cuando cambie.',
            'La cuenta es personal. Cada persona es responsable de mantener la confidencialidad de su contraseña y de las actividades realizadas con su cuenta, y debe informar a Raíz Urbana cualquier uso no autorizado del que tenga conocimiento.',
            'Raíz Urbana podrá suspender o desactivar cuentas cuando se detecte información falsa, un uso contrario a estos términos o un riesgo para la seguridad de la plataforma o de otras personas.',
        ],
    },
    {
        id: 'uso',
        titulo: 'Uso adecuado de la plataforma',
        parrafos: [
            'La plataforma debe utilizarse de manera lícita, respetuosa y conforme a su finalidad. No está permitido:',
        ],
        lista: [
            'Suplantar a otra persona o registrar datos de terceros sin autorización.',
            'Intentar acceder a cuentas, información o secciones para las que no se tienen permisos.',
            'Interferir con el funcionamiento de la plataforma, introducir código malicioso o hacer un uso automatizado que la afecte.',
            'Utilizar la plataforma para fines fraudulentos o contrarios a la ley.',
        ],
    },
    {
        id: 'responsabilidades',
        titulo: 'Responsabilidades de las personas usuarias',
        parrafos: [
            'Cada persona es responsable de la veracidad de los datos que registra, en especial los de contacto y entrega, ya que se usan para gestionar sus pedidos y comunicarse con ella.',
            'También es responsable de revisar la información de los productos y el resumen de su pedido antes de confirmarlo, y de hacer un uso adecuado de los medios de pago.',
        ],
    },
    {
        id: 'productos',
        titulo: 'Productos, disponibilidad y precios',
        parrafos: [
            'Raíz Urbana procura que la información de los productos (descripción, tallas, colores, imágenes y precios) sea clara y esté actualizada. Los colores pueden verse ligeramente distintos según la pantalla de cada dispositivo, y las piezas elaboradas a mano pueden presentar pequeñas variaciones propias de su fabricación.',
            'Los productos están sujetos a disponibilidad. El precio aplicable es el que se informa en la plataforma al momento de confirmar el pedido.',
        ],
    },
    {
        id: 'compras',
        titulo: 'Pedidos, compras y pagos',
        parrafos: [
            'Antes de completar una compra, la plataforma muestra un resumen con los productos, cantidades y valores, para que la persona pueda revisarlo y confirmarlo.',
            'Los pagos se realizan a través de los medios habilitados en la plataforma. Cuando un pago es procesado por una entidad o pasarela externa, esta puede aplicar sus propias condiciones y medidas de seguridad.',
            'Un pedido puede no completarse, por ejemplo, si el pago no es aprobado o si el producto deja de estar disponible. En ese caso, Raíz Urbana informará a la persona por los medios de contacto registrados.',
        ],
    },
    {
        id: 'devoluciones',
        titulo: 'Cambios, devoluciones y atención',
        parrafos: [
            'Las solicitudes de cambio o devolución se atenderán de acuerdo con la política de cambios y devoluciones que publique Raíz Urbana y con la normativa de protección al consumidor aplicable en Colombia.',
            'Para cualquier consulta, solicitud o inconformidad, la persona puede comunicarse con Raíz Urbana a través de los canales de atención que se informen en la plataforma.',
        ],
    },
    {
        id: 'datos',
        titulo: 'Tratamiento de datos personales',
        parrafos: [
            'La información suministrada se utiliza para crear y administrar la cuenta, gestionar pedidos, pagos, cambios y devoluciones, atender solicitudes y enviar comunicaciones relacionadas con el uso de la plataforma.',
            'El tratamiento de los datos personales se rige por la normativa colombiana de protección de datos (Ley 1581 de 2012 y sus normas reglamentarias) y por la política de tratamiento de datos que Raíz Urbana publique, donde se informarán las finalidades, los derechos de las personas titulares —como conocer, actualizar, rectificar y solicitar la supresión de sus datos— y los canales para ejercerlos.',
        ],
    },
    {
        id: 'propiedad',
        titulo: 'Propiedad del contenido',
        parrafos: [
            'La marca Raíz Urbana, el logotipo, las fotografías, los textos, los diseños y demás contenidos de la plataforma pertenecen a Raíz Urbana o se usan con autorización de sus titulares.',
            'No está permitido copiar, reproducir, distribuir o modificar estos contenidos con fines comerciales sin autorización previa.',
        ],
    },
    {
        id: 'disponibilidad',
        titulo: 'Disponibilidad de la plataforma',
        parrafos: [
            'Raíz Urbana procura mantener la plataforma disponible y funcionando correctamente. Sin embargo, puede presentar interrupciones temporales por mantenimiento, actualizaciones o causas ajenas a su control.',
        ],
    },
    {
        id: 'actualizacion',
        titulo: 'Actualización de los términos',
        parrafos: [
            'Estos términos pueden actualizarse para reflejar cambios en la plataforma, en la operación de la tienda o en la normativa aplicable. La versión vigente estará siempre disponible para consulta en esta página.',
            'Cuando los cambios sean relevantes, se informará a las personas usuarias y, si corresponde, se solicitará una nueva aceptación.',
        ],
    },
];

export default function TerminosCondiciones() {
    const location = useLocation();
    const navigate = useNavigate();

    // Solo hay acciones de aceptación si se llegó desde un registro en curso.
    // Abierta desde cualquier otra parte, la vista funciona como siempre.
    const [desdeRegistro] = useState(
        () =>
            Boolean(location.state?.desdeRegistro) &&
            hayBorradorRegistro()
    );

    // Si la persona sale de los términos hacia otra página (no al registro),
    // el borrador en memoria se descarta para no conservar datos de más.
    useEffect(() => {
        return () => {
            const ruta = window.location.pathname;

            if (
                !ruta.startsWith('/cuenta/registro') &&
                !ruta.startsWith('/terminos-y-condiciones')
            ) {
                descartarBorradorRegistro();
            }
        };
    }, []);

    const volverAlRegistro = (aceptar) => {
        if (aceptar) {
            marcarTerminosEnBorrador(true);
        }

        // Volver a la misma entrada del historial conserva el estado de
        // navegación original del registro (por ejemplo, el retorno al carrito)
        if (window.history.state?.idx > 0) {
            navigate(-1);
            return;
        }

        navigate('/cuenta/registro', {
            state: leerBorradorRegistro()?.estadoNavegacion ?? undefined,
        });
    };

    const enlaceRegistro = (claseExtra = '') =>
        desdeRegistro ? (
            <button
                type="button"
                className={`ru-terms__back ${claseExtra}`.trim()}
                onClick={() => volverAlRegistro(false)}
            >
                <ArrowLeft size={16} aria-hidden="true" />
                <span>Volver al registro</span>
            </button>
        ) : (
            <Link
                to="/cuenta/registro"
                className={`ru-terms__back ${claseExtra}`.trim()}
            >
                <ArrowLeft size={16} aria-hidden="true" />
                <span>Volver al registro</span>
            </Link>
        );

    return (
        <main
            className={`ru-terms${desdeRegistro ? ' ru-terms--desde-registro' : ''}`}
        >
            {/* Mismas fotos que inicio de sesión, fijas mientras se lee */}
            <div className="ru-terms__background" aria-hidden="true">
                <div className="ru-terms__photo ru-terms__photo--claro" />
                <div className="ru-terms__photo ru-terms__photo--oscuro" />
            </div>

            <header className="ru-terms__topbar">
                <Link
                    to="/inicio"
                    className="ru-terms__logo"
                    aria-label="Ir al inicio de Raíz Urbana"
                    title="Ir al inicio"
                >
                    <LogoRaizUrbana alt="" />
                </Link>

                <div className="ru-terms__theme">
                    <InterruptorTema />
                </div>
            </header>

            <div className="ru-terms__container">
                <article
                    className="ru-terms__card"
                    aria-labelledby="ru-terms-titulo"
                >
                    {enlaceRegistro()}

                    <header className="ru-terms__header">
                        <span className="ru-terms__eyebrow">
                            RAÍZ URBANA
                        </span>

                        <h1 id="ru-terms-titulo">
                            Términos y condiciones
                        </h1>

                        <p className="ru-terms__intro">
                            Consulta las condiciones de uso de la
                            plataforma antes de crear tu cuenta o
                            realizar una compra.
                        </p>

                        <p className="ru-terms__draft" role="note">
                            <Info size={16} aria-hidden="true" />
                            <span>
                                Documento en revisión. Este texto es una
                                versión preliminar y puede ajustarse antes
                                de su publicación definitiva.
                            </span>
                        </p>
                    </header>

                    <nav
                        className="ru-terms__toc"
                        aria-label="Contenido de los términos"
                    >
                        <h2>Contenido</h2>

                        <ol>
                            {SECCIONES.map((seccion) => (
                                <li key={seccion.id}>
                                    <a href={`#${seccion.id}`}>
                                        {seccion.titulo}
                                    </a>
                                </li>
                            ))}
                        </ol>
                    </nav>

                    <div className="ru-terms__body">
                        {SECCIONES.map((seccion, indice) => (
                            <section
                                key={seccion.id}
                                id={seccion.id}
                                className="ru-terms__section"
                                aria-labelledby={`${seccion.id}-titulo`}
                            >
                                <h2 id={`${seccion.id}-titulo`}>
                                    <span aria-hidden="true">
                                        {String(indice + 1).padStart(2, '0')}
                                    </span>
                                    {seccion.titulo}
                                </h2>

                                {seccion.parrafos.map((parrafo) => (
                                    <p key={parrafo.slice(0, 40)}>
                                        {parrafo}
                                    </p>
                                ))}

                                {seccion.lista && (
                                    <ul>
                                        {seccion.lista.map((item) => (
                                            <li key={item}>{item}</li>
                                        ))}
                                    </ul>
                                )}
                            </section>
                        ))}
                    </div>

                    <footer className="ru-terms__footer">
                        <p>
                            ¿Tienes dudas sobre estos términos? Escríbenos
                            por los canales de atención que se informan
                            en la plataforma.
                        </p>

                        {enlaceRegistro('ru-terms__back--footer')}
                    </footer>
                </article>
            </div>

            {/* Acciones al llegar desde el registro: aceptar o volver sin aceptar.
                No envían el registro; solo regresan al formulario. */}
            {desdeRegistro && (
                <div
                    className="ru-terms__accept-bar"
                    role="region"
                    aria-label="Aceptación de los términos"
                >
                    <p>
                        Al aceptar volverás a tu registro con tus datos
                        y la casilla de términos marcada.
                    </p>

                    <div className="ru-terms__accept-actions">
                        <button
                            type="button"
                            className="ru-terms__secondary"
                            onClick={() => volverAlRegistro(false)}
                        >
                            Volver sin aceptar
                        </button>

                        <button
                            type="button"
                            className="ru-terms__primary"
                            onClick={() => volverAlRegistro(true)}
                        >
                            <Check size={17} aria-hidden="true" />
                            Acepto y vuelvo al registro
                        </button>
                    </div>
                </div>
            )}
        </main>
    );
}
