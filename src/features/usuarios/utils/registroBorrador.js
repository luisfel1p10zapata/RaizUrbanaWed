/**
 * Borrador temporal del registro mientras la persona consulta los términos.
 *
 * Se guarda SOLO en la memoria de JavaScript de esta pestaña (una variable del
 * módulo). No usa localStorage, sessionStorage, cookies ni la URL, así que la
 * contraseña nunca queda persistida en el navegador: al recargar la página o
 * cerrar la pestaña, el borrador desaparece.
 *
 * Flujo:
 * 1. Registro guarda el borrador justo antes de abrir los términos.
 * 2. Términos puede marcar la aceptación en el borrador.
 * 3. Registro lo restaura al volver y lo descarta de inmediato.
 */

let borrador = null;

export function guardarBorradorRegistro(datos) {
    borrador = { ...datos };
}

export function leerBorradorRegistro() {
    return borrador;
}

export function hayBorradorRegistro() {
    return borrador !== null;
}

export function marcarTerminosEnBorrador(aceptados) {
    if (!borrador) return;

    borrador = {
        ...borrador,
        terminosAceptados: Boolean(aceptados),
    };
}

export function descartarBorradorRegistro() {
    borrador = null;
}
