import { useEffect, useId, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronDown, LogOut, User } from 'lucide-react';

import '../../styles/MenuPerfil.css';

/**
 * Menú de perfil: avatar con la inicial del correo, una etiqueta (p. ej. "Admin")
 * y una flecha. Al abrirlo muestra "Mi perfil" y "Salir".
 * Se usa en la barra superior del panel y en la navbar de la tienda.
 *
 * Accesibilidad: aria-haspopup / aria-expanded en el botón, role="menu" en la lista,
 * flechas arriba/abajo, Inicio/Fin, Escape y Tab para moverse o cerrar.
 *
 * @param {object}   usuario       Usuario de consultarSesion() (usa correo y nombres).
 * @param {string}   etiqueta      Texto junto al avatar.
 * @param {object}   textos        { miPerfil, salir, cerrando, menu }.
 * @param {Function} onSalir       Lógica de cierre de sesión existente.
 * @param {boolean}  cerrando      true mientras se cierra la sesión.
 * @param {string}   rutaPerfil    Ruta de la vista de perfil existente.
 * @param {string}   className     Clases extra según el contenedor.
 */
const MenuPerfil = ({
    usuario,
    etiqueta,
    textos,
    onSalir,
    cerrando = false,
    rutaPerfil = '/cuenta/perfil',
    className = '',
}) => {
    const navigate = useNavigate();
    const [abierto, setAbierto] = useState(false);

    const refContenedor = useRef(null);
    const refBoton = useRef(null);
    const refOpciones = useRef([]);
    const idMenu = useId();

    const correo = usuario?.correo || '';
    const inicial = (correo || usuario?.nombres || '?').trim().charAt(0).toUpperCase();

    const enfocarOpcion = (indice) => {
        const opciones = refOpciones.current.filter(Boolean);
        if (!opciones.length) return;
        const total = opciones.length;
        opciones[((indice % total) + total) % total].focus();
    };

    const cerrar = ({ devolverFoco = false } = {}) => {
        setAbierto(false);
        if (devolverFoco) refBoton.current?.focus();
    };

    // Se cierra al hacer clic fuera del menú
    useEffect(() => {
        if (!abierto) return undefined;

        const alHacerClic = (evento) => {
            if (!refContenedor.current?.contains(evento.target)) {
                setAbierto(false);
            }
        };

        document.addEventListener('pointerdown', alHacerClic);
        return () => document.removeEventListener('pointerdown', alHacerClic);
    }, [abierto]);

    const alTeclearBoton = (evento) => {
        if (evento.key === 'ArrowDown' || evento.key === 'ArrowUp') {
            evento.preventDefault();
            setAbierto(true);
            const destino = evento.key === 'ArrowDown' ? 0 : -1;
            // Espera a que el menú se pinte antes de mover el foco
            requestAnimationFrame(() => enfocarOpcion(destino));
        } else if (evento.key === 'Escape' && abierto) {
            evento.preventDefault();
            cerrar();
        }
    };

    const alTeclearMenu = (evento) => {
        const opciones = refOpciones.current.filter(Boolean);
        const actual = opciones.indexOf(document.activeElement);

        switch (evento.key) {
            case 'ArrowDown':
                evento.preventDefault();
                enfocarOpcion(actual + 1);
                break;
            case 'ArrowUp':
                evento.preventDefault();
                enfocarOpcion(actual - 1);
                break;
            case 'Home':
                evento.preventDefault();
                enfocarOpcion(0);
                break;
            case 'End':
                evento.preventDefault();
                enfocarOpcion(-1);
                break;
            case 'Escape':
                evento.preventDefault();
                cerrar({ devolverFoco: true });
                break;
            case 'Tab':
                cerrar();
                break;
            default:
                break;
        }
    };

    const irAPerfil = () => {
        cerrar();
        navigate(rutaPerfil);
    };

    const salir = () => {
        cerrar();
        onSalir?.();
    };

    return (
        <div
            ref={refContenedor}
            className={`ru-menu-perfil ${abierto ? 'is-open' : ''} ${className}`.trim()}
        >
            <button
                ref={refBoton}
                type="button"
                className="ru-menu-perfil-boton"
                aria-haspopup="menu"
                aria-expanded={abierto}
                aria-controls={idMenu}
                aria-label={`${textos.menu}: ${correo || etiqueta}`}
                title={correo || undefined}
                onClick={() => setAbierto((valor) => !valor)}
                onKeyDown={alTeclearBoton}
            >
                <span className="ru-menu-perfil-avatar" aria-hidden="true">
                    {inicial}
                </span>

                <span className="ru-menu-perfil-etiqueta">{etiqueta}</span>

                <ChevronDown size={16} aria-hidden="true" className="ru-menu-perfil-flecha" />
            </button>

            <div
                id={idMenu}
                role="menu"
                aria-label={textos.menu}
                className="ru-menu-perfil-lista"
                // Cerrado queda con visibility: hidden (fuera del orden de tabulación)
                aria-hidden={!abierto}
                onKeyDown={alTeclearMenu}
            >
                {correo && (
                    <p className="ru-menu-perfil-correo" role="presentation">
                        {correo}
                    </p>
                )}

                <button
                    ref={(nodo) => { refOpciones.current[0] = nodo; }}
                    type="button"
                    role="menuitem"
                    className="ru-menu-perfil-opcion"
                    onClick={irAPerfil}
                >
                    <User size={17} aria-hidden="true" />
                    <span>{textos.miPerfil}</span>
                </button>

                <button
                    ref={(nodo) => { refOpciones.current[1] = nodo; }}
                    type="button"
                    role="menuitem"
                    className="ru-menu-perfil-opcion ru-menu-perfil-opcion--salir"
                    onClick={salir}
                    disabled={cerrando}
                >
                    <LogOut size={17} aria-hidden="true" />
                    <span>{cerrando ? textos.cerrando : textos.salir}</span>
                </button>
            </div>
        </div>
    );
};

export default MenuPerfil;
