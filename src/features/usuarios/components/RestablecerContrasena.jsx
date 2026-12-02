import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';

import {
    AlertCircle,
    ArrowLeft,
    ArrowRight,
    Check,
    CheckCircle2,
    Eye,
    EyeOff,
    LoaderCircle,
    Lock,
} from 'lucide-react';

import InterruptorTema from '../../../components/ui/InterruptorTema';
import LogoRaizUrbana from '../../../components/ui/LogoRaizUrbana';
import './recuperarcontraseña.css';

const API_URL =
    'http://localhost:8000/api/auth/restablecer-contrasena';

function tieneCaracterEspecial(valor) {
    return [...valor].some((caracter) => {
        const codigo = caracter.charCodeAt(0);

        return (
            (codigo >= 33 && codigo <= 47) ||
            (codigo >= 58 && codigo <= 64) ||
            (codigo >= 91 && codigo <= 96) ||
            (codigo >= 123 && codigo <= 126)
        );
    });
}

function obtenerRequisitos(password) {
    return [
        {
            id: 'longitud',
            texto: 'Mínimo 8 caracteres',
            cumplido: [...password].length >= 8,
        },
        {
            id: 'mayuscula',
            texto: 'Una letra mayúscula',
            cumplido: /[A-Z]/.test(password),
        },
        {
            id: 'minuscula',
            texto: 'Una letra minúscula',
            cumplido: /[a-z]/.test(password),
        },
        {
            id: 'numero',
            texto: 'Un número',
            cumplido: /[0-9]/.test(password),
        },
        {
            id: 'especial',
            texto: 'Un carácter especial',
            cumplido: tieneCaracterEspecial(password),
        },
        {
            id: 'bytes',
            texto: 'Máximo 72 bytes',
            cumplido:
                new TextEncoder().encode(password).length <= 72,
        },
    ];
}

function obtenerErrorRespuesta(data) {
    if (typeof data?.detail === 'string') {
        return data.detail;
    }

    if (Array.isArray(data?.detail)) {
        return data.detail
            .map((detalle) =>
                String(detalle.msg || 'Dato inválido')
                    .replace(/^Value error,\s*/i, '')
            )
            .join('. ');
    }

    return 'No se pudo cambiar la contraseña.';
}

// Frases cortas para indicar qué requisito falta (solo presentación)
const PENDIENTE_PASSWORD = {
    longitud: 'mínimo 8 caracteres',
    mayuscula: 'una mayúscula',
    minuscula: 'una minúscula',
    numero: 'un número',
    especial: 'un carácter especial',
    bytes: 'no superar 72 bytes',
};

// Porcentaje calculado con las mismas reglas de obtenerRequisitos
function obtenerNivelPassword(password, requisitos) {
    const cumplidos = requisitos.filter(
        (requisito) => requisito.cumplido
    ).length;

    const porcentaje = password
        ? Math.round((cumplidos / requisitos.length) * 100)
        : 0;

    const pendientes = requisitos.filter(
        (requisito) => !requisito.cumplido
    );

    if (!password) {
        return {
            porcentaje,
            nivel: 'vacio',
            texto: 'Escribe una contraseña para ver cuánto cumple.',
        };
    }

    if (pendientes.length === 0) {
        return {
            porcentaje,
            nivel: 'completa',
            texto: 'La contraseña cumple todos los requisitos.',
        };
    }

    return {
        porcentaje,
        nivel: porcentaje < 50 ? 'baja' : 'media',
        texto: `Falta: ${pendientes
            .map((requisito) => PENDIENTE_PASSWORD[requisito.id])
            .join(', ')}.`,
    };
}

export default function RestablecerContrasena() {
    const [searchParams] = useSearchParams();
    const token = searchParams.get('token') || '';

    const [password, setPassword] = useState('');
    const [confirmacion, setConfirmacion] = useState('');

    const [mostrarPassword, setMostrarPassword] =
        useState(false);

    const [mostrarConfirmacion, setMostrarConfirmacion] =
        useState(false);

    const [confirmacionTocada, setConfirmacionTocada] =
        useState(false);

    const [intentoGuardar, setIntentoGuardar] =
        useState(false);

    const [error, setError] = useState('');
    const [mensaje, setMensaje] = useState('');
    const [loading, setLoading] = useState(false);

    /*
     * El tema se aplica con CSS a partir de <html data-theme>, que escribe
     * useTheme a través de InterruptorTema (igual que inicio de sesión).
     */

    const requisitos = obtenerRequisitos(password);

    const passwordValida = requisitos.every(
        (requisito) => requisito.cumplido
    );

    const contrasenasCoinciden =
        password !== '' && password === confirmacion;

    const mostrarErrorConfirmacion =
        (confirmacionTocada || intentoGuardar) &&
        !contrasenasCoinciden;

    const nivelPassword = obtenerNivelPassword(
        password,
        requisitos
    );

    const handleSubmit = async (event) => {
        event.preventDefault();

        if (loading || mensaje) return;

        setError('');
        setIntentoGuardar(true);

        if (!token) {
            setError(
                'El enlace no contiene un código de recuperación. Solicita uno nuevo.'
            );
            return;
        }

        if (!passwordValida) {
            setError(
                'La contraseña debe cumplir todos los requisitos de seguridad.'
            );
            return;
        }

        if (!contrasenasCoinciden) {
            setError('Las contraseñas no coinciden.');
            return;
        }

        setLoading(true);

        try {
            const response = await fetch(API_URL, {
                method: 'POST',

                headers: {
                    'Content-Type': 'application/json',
                },

                body: JSON.stringify({
                    token,
                    password,
                }),
            });

            const data = await response
                .json()
                .catch(() => null);

            if (!response.ok) {
                throw new Error(obtenerErrorRespuesta(data));
            }

            setPassword('');
            setConfirmacion('');

            setMensaje(
                'Tu contraseña fue actualizada. Ya puedes iniciar sesión.'
            );
        } catch (err) {
            setError(
                err instanceof TypeError
                    ? 'No fue posible conectar con el servidor.'
                    : err.message ||
                    'No se pudo cambiar la contraseña.'
            );
        } finally {
            setLoading(false);
        }
    };

    return (
        <main className="ru-recovery">
            {/* Mismas fotos que inicio de sesión; ambas montadas para cruzarlas sin parpadeo */}
            <div className="ru-recovery__background" aria-hidden="true">
                <div className="ru-recovery__photo ru-recovery__photo--claro" />
                <div className="ru-recovery__photo ru-recovery__photo--oscuro" />
            </div>

            <section
                className="ru-recovery__layout"
                aria-label="Restablecer contraseña"
            >
                <aside className="ru-recovery__visual">
                    <div className="ru-recovery__topbar">
                        <Link
                            to="/inicio"
                            className="ru-recovery__brand"
                            aria-label="Ir al inicio de Raíz Urbana"
                        >
                            <span>RAÍZ URBANA</span>
                            <span className="ru-recovery__brand-line" aria-hidden="true" />
                        </Link>

                        <div className="ru-recovery__theme">
                            <InterruptorTema />
                        </div>
                    </div>

                    <div className="ru-recovery__hero">
                        <h1>
                            Una nueva clave,
                            <br />
                            <em>el mismo estilo.</em>
                        </h1>

                        <span className="ru-recovery__hero-line" aria-hidden="true" />

                        <p>
                            Recupera el acceso a tu cuenta y continúa
                            disfrutando de Raíz Urbana.
                        </p>
                    </div>
                </aside>

                <div className="ru-recovery__panel">
                    <div className="ru-recovery__card">
                        <div className="ru-recovery__logo-row">
                            <span className="ru-recovery__logo-line" aria-hidden="true" />

                            <Link
                                to="/inicio"
                                className="ru-recovery__logo"
                                aria-label="Ir al inicio de Raíz Urbana"
                                title="Ir al inicio"
                            >
                                <LogoRaizUrbana alt="" />
                            </Link>

                            <span className="ru-recovery__logo-line" aria-hidden="true" />
                        </div>

                        <header className="ru-recovery__heading">
                            <h2>Crear nueva contraseña</h2>

                            <p>
                                Escribe una contraseña nueva para tu cuenta.
                            </p>
                        </header>

                        {!token && (
                            <div
                                className="ru-recovery__alert ru-recovery__alert--error"
                                role="alert"
                            >
                                <AlertCircle size={18} aria-hidden="true" />

                                <span>
                                    Este enlace no contiene un código de
                                    recuperación. Solicita uno nuevo.
                                </span>
                            </div>
                        )}

                        {error && (
                            <div
                                className="ru-recovery__alert ru-recovery__alert--error"
                                role="alert"
                            >
                                <AlertCircle size={18} aria-hidden="true" />
                                <span>{error}</span>
                            </div>
                        )}

                        {mensaje && (
                            <div
                                className="ru-recovery__alert ru-recovery__alert--success"
                                role="status"
                            >
                                <CheckCircle2 size={18} aria-hidden="true" />
                                <span>{mensaje}</span>
                            </div>
                        )}

                        {!mensaje && (
                            <form
                                onSubmit={handleSubmit}
                                className="ru-recovery__form"
                                aria-busy={loading}
                                noValidate
                            >
                                <div className="ru-recovery__field">
                                    <label htmlFor="ru-new-password">
                                        <Lock size={18} aria-hidden="true" />
                                        <span>Nueva contraseña *</span>
                                    </label>

                                    <div className="ru-recovery__password-wrap">
                                        <input
                                            id="ru-new-password"
                                            type={mostrarPassword ? 'text' : 'password'}
                                            placeholder="Crea tu nueva contraseña"
                                            autoComplete="new-password"
                                            value={password}
                                            onChange={(event) => {
                                                setPassword(event.target.value);
                                                setError('');
                                            }}
                                            aria-describedby="ru-password-requisitos"
                                            aria-invalid={
                                                intentoGuardar && !passwordValida
                                            }
                                            required
                                        />

                                        <button
                                            type="button"
                                            className="ru-recovery__password-toggle"
                                            onClick={() =>
                                                setMostrarPassword((actual) => !actual)
                                            }
                                            aria-label={
                                                mostrarPassword
                                                    ? 'Ocultar contraseña'
                                                    : 'Mostrar contraseña'
                                            }
                                            aria-pressed={mostrarPassword}
                                            aria-controls="ru-new-password"
                                        >
                                            {mostrarPassword ? (
                                                <EyeOff size={18} aria-hidden="true" />
                                            ) : (
                                                <Eye size={18} aria-hidden="true" />
                                            )}
                                        </button>
                                    </div>

                                    {/* Barra calculada con las reglas de obtenerRequisitos */}
                                    <div
                                        className={`ru-recovery__meter ru-recovery__meter--${nivelPassword.nivel}`}
                                    >
                                        <div className="ru-recovery__meter-head">
                                            <span>Requisitos de seguridad</span>
                                            <strong aria-hidden="true">
                                                {nivelPassword.porcentaje}%
                                            </strong>
                                        </div>

                                        <div
                                            className="ru-recovery__meter-track"
                                            role="progressbar"
                                            aria-label="Requisitos de la contraseña cumplidos"
                                            aria-valuemin={0}
                                            aria-valuemax={100}
                                            aria-valuenow={nivelPassword.porcentaje}
                                            aria-valuetext={`${nivelPassword.porcentaje} %`}
                                        >
                                            <span
                                                className="ru-recovery__meter-fill"
                                                style={{ width: `${nivelPassword.porcentaje}%` }}
                                            />
                                        </div>

                                        <p
                                            id="ru-password-requisitos"
                                            className="ru-recovery__meter-text"
                                        >
                                            {nivelPassword.nivel === 'completa' && (
                                                <Check size={14} aria-hidden="true" />
                                            )}
                                            <span>{nivelPassword.texto}</span>
                                        </p>
                                    </div>
                                </div>

                                <div className="ru-recovery__field">
                                    <label htmlFor="ru-confirm-password">
                                        <Lock size={18} aria-hidden="true" />
                                        <span>Confirmar contraseña *</span>
                                    </label>

                                    <div className="ru-recovery__password-wrap">
                                        <input
                                            id="ru-confirm-password"
                                            type={
                                                mostrarConfirmacion
                                                    ? 'text'
                                                    : 'password'
                                            }
                                            placeholder="Repite la contraseña"
                                            autoComplete="new-password"
                                            value={confirmacion}
                                            onChange={(event) => {
                                                setConfirmacion(event.target.value);
                                                setConfirmacionTocada(true);
                                                setError('');
                                            }}
                                            onBlur={() =>
                                                setConfirmacionTocada(true)
                                            }
                                            aria-invalid={mostrarErrorConfirmacion}
                                            aria-describedby={
                                                mostrarErrorConfirmacion
                                                    ? 'ru-confirm-error'
                                                    : undefined
                                            }
                                            required
                                        />

                                        <button
                                            type="button"
                                            className="ru-recovery__password-toggle"
                                            onClick={() =>
                                                setMostrarConfirmacion(
                                                    (actual) => !actual
                                                )
                                            }
                                            aria-label={
                                                mostrarConfirmacion
                                                    ? 'Ocultar confirmación'
                                                    : 'Mostrar confirmación'
                                            }
                                            aria-pressed={mostrarConfirmacion}
                                            aria-controls="ru-confirm-password"
                                        >
                                            {mostrarConfirmacion ? (
                                                <EyeOff size={18} aria-hidden="true" />
                                            ) : (
                                                <Eye size={18} aria-hidden="true" />
                                            )}
                                        </button>
                                    </div>

                                    {mostrarErrorConfirmacion && (
                                        <small
                                            id="ru-confirm-error"
                                            className="ru-recovery__field-error"
                                            role="alert"
                                        >
                                            <AlertCircle size={13} aria-hidden="true" />
                                            <span>
                                                {confirmacion
                                                    ? 'Las contraseñas no coinciden.'
                                                    : 'Debes confirmar la contraseña.'}
                                            </span>
                                        </small>
                                    )}
                                </div>

                                <button
                                    type="submit"
                                    className="ru-recovery__submit"
                                    disabled={loading || !token}
                                >
                                    <span>
                                        {loading
                                            ? 'Guardando...'
                                            : 'Guardar contraseña'}
                                    </span>

                                    {loading ? (
                                        <LoaderCircle
                                            className="ru-recovery__spinner"
                                            size={18}
                                            aria-hidden="true"
                                        />
                                    ) : (
                                        <ArrowRight size={18} aria-hidden="true" />
                                    )}
                                </button>
                            </form>
                        )}

                        <Link
                            to={
                                !token
                                    ? '/cuenta/recuperar-contrasena'
                                    : '/cuenta/inicio-sesion'
                            }
                            className="ru-recovery__login-link"
                        >
                            <ArrowLeft size={16} aria-hidden="true" />

                            <span>
                                {!token
                                    ? 'Solicitar un enlace nuevo'
                                    : 'Volver al inicio de sesión'}
                            </span>
                        </Link>
                    </div>
                </div>
            </section>
        </main>
    );
}
