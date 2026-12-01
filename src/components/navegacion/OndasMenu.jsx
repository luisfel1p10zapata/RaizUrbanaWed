/**
 * Ondas decorativas de la parte inferior del menú lateral.
 * Mismos tonos que las ondas de la landing (malva, rosa palo y azul noche).
 * Solo decoración: aria-hidden, sin eventos de puntero y detrás de las opciones.
 */
const OndasMenu = () => (
    <svg
        className="admin-sidebar-ondas"
        viewBox="0 0 260 160"
        preserveAspectRatio="none"
        aria-hidden="true"
        focusable="false"
    >
        <path
            className="admin-sidebar-onda admin-sidebar-onda--1"
            d="M-24 60 C 40 26 96 92 158 64 S 240 28 284 50 V160 H-24 Z"
        />
        <path
            className="admin-sidebar-onda admin-sidebar-onda--2"
            d="M-24 96 C 50 68 112 124 176 98 S 240 74 284 90 V160 H-24 Z"
        />
        <path
            className="admin-sidebar-onda admin-sidebar-onda--3"
            d="M-24 128 C 46 108 120 150 186 128 S 244 112 284 120 V160 H-24 Z"
        />
    </svg>
);

export default OndasMenu;
