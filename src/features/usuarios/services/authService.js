import { getApiBaseCandidates } from '../../../utils/apiClient';

const CLAVE_TOKEN = 'raiz_urbana_token';
export const EVENTO_SESION_ACTUALIZADA = 'raiz_urbana_sesion_actualizada';

function notificarCambioSesion() {
    if (typeof window === 'undefined') return;
    window.dispatchEvent(new Event(EVENTO_SESION_ACTUALIZADA));
}

async function solicitar(ruta, opciones = {}) {
    const candidates = getApiBaseCandidates('auth');

    for (let i = 0; i < candidates.length; i += 1) {
        let respuesta;

        try {
            respuesta = await fetch(`${candidates[i]}${ruta}`, {
                ...opciones,
                headers: {
                    'Content-Type': 'application/json',
                    ...opciones.headers,
                },
            });
        } catch {
            continue;
        }

        if ([502, 503, 504].includes(respuesta.status)) {
            continue;
        }

        if (respuesta.status === 204) {
            return null;
        }

        const datos = await respuesta.json().catch(() => null);

        if (!respuesta.ok) {
            let mensaje = 'No fue posible completar la solicitud.';
            if (typeof datos?.detail === 'string') {
                mensaje = datos.detail;
            } else if (Array.isArray(datos?.detail)) {
                mensaje = datos.detail
                    .map((d) =>
                        String(d.msg || 'Dato inválido').replace(/^Value error,\s*/i, '')
                    )
                    .join('. ');
            }

            const error = new Error(mensaje);
            error.status = respuesta.status;

            throw error;
        }

        return datos;
    }

    throw new Error(
        'No fue posible conectar con el servidor.'
    );
}

export function obtenerToken() {
    return sessionStorage.getItem(CLAVE_TOKEN);
}

export function guardarToken(token) {
    sessionStorage.setItem(CLAVE_TOKEN, token);
    notificarCambioSesion();
}

export function eliminarToken() {
    sessionStorage.removeItem(CLAVE_TOKEN);
    notificarCambioSesion();
}

export async function iniciarSesion(correo, password) {
    const datos = await solicitar('/login', {
        method: 'POST',
        body: JSON.stringify({
            correo: correo.trim(),
            password,
        }),
    });

    if (!datos?.token || !datos?.usuario) {
        throw new Error(
            'El servidor no devolvió una sesión válida.'
        );
    }

    guardarToken(datos.token);

    return datos.usuario;
}

export async function consultarSesion() {
    const token = obtenerToken();

    if (!token) {
        return null;
    }

    try {
        return await solicitar('/sesion', {
            headers: {
                Authorization: `Bearer ${token}`,
            },
        });
    } catch (error) {
        if (error.status === 401) {
            eliminarToken();
            return null;
        }

        throw error;
    }
}

export async function cerrarSesion() {
    const token = obtenerToken();

    if (!token) {
        return;
    }

    try {
        await solicitar('/logout', {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${token}`,
            },
        });
    } finally {
        eliminarToken();
    }
}

export function esUsuarioAdministrativo(usuario) {
    if (!usuario) return false;
    if (usuario.id_empleado) return true;
    const rol = String(usuario.rol || '').trim().toLowerCase();
    return Boolean(rol) && rol !== 'cliente';
}

export function tienePermisoUsuario(usuario, permiso) {
    if (!permiso) return true;
    const permisos = usuario?.permisos;
    if (!Array.isArray(permisos)) return false;
    return permisos.includes('Acceso Total') || permisos.includes(permiso);
}

export async function obtenerPerfil() {
    const token = obtenerToken();
    if (!token) {
        const error = new Error('Debes iniciar sesión.');
        error.status = 401;
        throw error;
    }
    return solicitar('/perfil', {
        headers: { Authorization: `Bearer ${token}` },
    });
}

export async function actualizarPerfil(datos) {
    const token = obtenerToken();
    if (!token) {
        const error = new Error('Debes iniciar sesión.');
        error.status = 401;
        throw error;
    }
    return solicitar('/perfil', {
        method: 'PUT',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify(datos),
    });
}

export async function cambiarContrasena(contrasenaActual, contrasenaNueva) {
    const token = obtenerToken();
    if (!token) {
        const error = new Error('Debes iniciar sesión.');
        error.status = 401;
        throw error;
    }
    return solicitar('/perfil/cambiar-contrasena', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ contrasenaActual, contrasenaNueva }),
    });
}

export async function restablecerContrasena(token, password) {
    return solicitar('/restablecer-contrasena', {
        method: 'POST',
        body: JSON.stringify({ token, password }),
    });
}

export async function validarTokenActivacionCuenta(token) {
    return solicitar(`/activar/${encodeURIComponent(token)}`);
}

export async function activarCuentaConToken(token, password) {
    return solicitar('/activar', {
        method: 'POST',
        body: JSON.stringify({ token, password }),
    });
}