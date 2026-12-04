import { useState, useEffect } from 'react';

const useTheme = () => {
    const [theme, setTheme] = useState(
        localStorage.getItem('theme') || 'light'
    );

    useEffect(() => {
        const raiz = document.documentElement;

        // El panel administrativo fija el modo claro mientras está abierto
        // (atributo data-tema-fijo): no se cambia el tema visible, pero la
        // preferencia de la landing se sigue guardando.
        if (!raiz.hasAttribute('data-tema-fijo')) {
            raiz.setAttribute('data-theme', theme);
        }

        localStorage.setItem('theme', theme);
    }, [theme]);

    const toggleTheme = () =>
        setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));

    return { theme, toggleTheme };
};

export default useTheme;