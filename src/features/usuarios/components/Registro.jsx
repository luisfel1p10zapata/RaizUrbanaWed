import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';

import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  CreditCard,
  Eye,
  EyeOff,
  FileText,
  LoaderCircle,
  Lock,
  Mail,
  MapPin,
  PencilLine,
  Phone,
  ShoppingBag,
  User,
  Users,
} from 'lucide-react';

import InterruptorTema from '../../../components/ui/InterruptorTema';
import LogoRaizUrbana from '../../../components/ui/LogoRaizUrbana';
import { apiRequest } from '../../../utils/apiClient';
import { iniciarSesion } from '../services/authService';
import {
  consumirRetornoAuth,
  esRutaCheckout,
  esRutaInternaSegura,
  guardarRetornoAuth,
  leerCarritoLocal,
  limpiarRetornoAuth,
  obtenerRetornoAuth,
  sincronizarCarritoLocalConServidor,
} from '../../ventas/utils/carritoStorage';

import {
  getDocumentoConfig,
  formatearEntradaDocumento,
  validarNumeroDocumento,
} from '../utils/documentoValidation';
import {
  descartarBorradorRegistro,
  guardarBorradorRegistro,
  leerBorradorRegistro,
} from '../utils/registroBorrador';

import './registro.css';

const FORMULARIO_INICIAL = {
  nombres: '',
  apellidos: '',
  id_TipoDoc: '',
  numeroDoc: '',
  email: '',
  password: '',
  confirmarPassword: '',
  telefono: '',
  direccion: '',
  genero: '',
};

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

function obtenerRequisitosPassword(password) {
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

function validarFormulario(datos, terminosAceptados) {
  const errores = {};

  if (!datos.nombres.trim()) {
    errores.nombres = 'Los nombres son obligatorios.';
  }

  if (!datos.apellidos.trim()) {
    errores.apellidos = 'Los apellidos son obligatorios.';
  }

  if (!datos.id_TipoDoc) {
    errores.id_TipoDoc =
      'Selecciona un tipo de documento.';
  }

  if (!datos.numeroDoc.trim()) {
    errores.numeroDoc =
      'El número de documento es obligatorio.';
  } else if (!datos.id_TipoDoc) {
    errores.numeroDoc =
      'Selecciona primero un tipo de documento.';
  } else {
    const errorDocumento = validarNumeroDocumento(
      datos.id_TipoDoc,
      datos.numeroDoc
    );

    if (errorDocumento) {
      errores.numeroDoc = errorDocumento;
    }
  }

  const correo = datos.email.trim();

  if (!correo) {
    errores.email =
      'El correo electrónico es obligatorio.';
  } else if (
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo)
  ) {
    errores.email =
      'Ingresa un correo electrónico válido.';
  }

  const requisitos = obtenerRequisitosPassword(
    datos.password
  );

  if (!datos.password) {
    errores.password = 'La contraseña es obligatoria.';
  } else if (
    !requisitos.every((requisito) => requisito.cumplido)
  ) {
    errores.password =
      'La contraseña debe cumplir todos los requisitos.';
  }

  if (!datos.confirmarPassword) {
    errores.confirmarPassword =
      'Debes confirmar la contraseña.';
  } else if (
    datos.confirmarPassword !== datos.password
  ) {
    errores.confirmarPassword =
      'Las contraseñas no coinciden.';
  }

  if (!datos.telefono.trim()) {
    errores.telefono = 'El teléfono es obligatorio.';
  }

  if (!datos.genero) {
    errores.genero = 'Selecciona un género.';
  }

  if (!datos.direccion.trim()) {
    errores.direccion = 'La dirección es obligatoria.';
  }

  if (!terminosAceptados) {
    errores.terminos =
      'Debes aceptar los términos y condiciones.';
  }

  return errores;
}

/* =========================================
   PRESENTACIÓN POR PASOS
   Solo organiza visualmente los campos existentes.
   ========================================= */

const PASOS = [
  {
    titulo: 'Datos personales',
    descripcion: 'Cuéntanos quién eres.',
    campos: ['nombres', 'apellidos', 'id_TipoDoc', 'numeroDoc'],
  },
  {
    titulo: 'Contacto',
    descripcion: 'Así podremos comunicarnos contigo.',
    campos: ['email', 'telefono', 'genero', 'direccion'],
  },
  {
    titulo: 'Seguridad',
    descripcion: 'Protege tu cuenta con una contraseña segura.',
    campos: ['password', 'confirmarPassword'],
  },
  {
    titulo: 'Confirmación',
    descripcion: 'Revisa tus datos antes de crear la cuenta.',
    campos: ['terminos'],
  },
];

const ULTIMO_PASO = PASOS.length - 1;

const OPCIONES_TIPO_DOC = [
  { valor: 'CC', texto: 'Cédula de Ciudadanía (CC)' },
  { valor: 'CE', texto: 'Cédula de Extranjería (CE)' },
  { valor: 'Pasaporte', texto: 'Pasaporte' },
  { valor: 'TI', texto: 'Tarjeta de Identidad (TI)' },
];

const OPCIONES_GENERO = ['Masculino', 'Femenino', 'Otro'];

// Frases cortas para indicar qué requisito de la contraseña falta
const PENDIENTE_PASSWORD = {
  longitud: 'mínimo 8 caracteres',
  mayuscula: 'una mayúscula',
  minuscula: 'una minúscula',
  numero: 'un número',
  especial: 'un carácter especial',
  bytes: 'no superar 72 bytes',
};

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

  let nivel = 'vacio';
  let texto =
    'Escribe una contraseña para ver cuánto cumple.';

  if (password && pendientes.length === 0) {
    nivel = 'completa';
    texto = 'La contraseña cumple todos los requisitos.';
  } else if (password) {
    nivel = porcentaje < 50 ? 'baja' : 'media';
    texto = `Falta: ${pendientes
      .map((requisito) => PENDIENTE_PASSWORD[requisito.id])
      .join(', ')}.`;
  }

  return { porcentaje, nivel, texto };
}

function MensajeCampo({ id, mensaje }) {
  if (!mensaje) return null;

  return (
    <small
      id={id}
      className="ru-register__field-error"
      role="alert"
    >
      <AlertCircle size={13} aria-hidden="true" />
      <span>{mensaje}</span>
    </small>
  );
}

export default function Registro() {
  // Si la persona vuelve de los términos, se restaura lo que había diligenciado
  // (el borrador vive solo en memoria; ver utils/registroBorrador.js)
  const [borradorInicial] = useState(() => leerBorradorRegistro());

  const [formData, setFormData] = useState(
    () => borradorInicial?.formData ?? FORMULARIO_INICIAL
  );

  const [camposRevisados, setCamposRevisados] =
    useState(() => borradorInicial?.camposRevisados ?? {});

  const [intentoRegistro, setIntentoRegistro] =
    useState(() => borradorInicial?.intentoRegistro ?? false);

  const [showPassword, setShowPassword] =
    useState(false);

  const [
    showConfirmPassword,
    setShowConfirmPassword,
  ] = useState(false);

  const [terminosAceptados, setTerminosAceptados] =
    useState(() => borradorInicial?.terminosAceptados ?? false);

  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [loading, setLoading] = useState(false);

  // Estado visual: paso actual y sentido de la animación
  const [paso, setPaso] = useState(() => borradorInicial?.paso ?? 0);
  const [sentido, setSentido] = useState('adelante');
  const tituloPasoRef = useRef(null);
  const pasoAnterior = useRef(borradorInicial?.paso ?? 0);

  // El borrador ya se usó para el estado inicial: se borra de la memoria
  useEffect(() => {
    descartarBorradorRegistro();
  }, []);

  const navigate = useNavigate();
  const location = useLocation();

  const destinoDesdeState = esRutaInternaSegura(location.state?.desde)
    ? location.state.desde
    : '';
  const destinoRetorno = destinoDesdeState || obtenerRetornoAuth();
  const vieneDelCarrito =
    esRutaCheckout(destinoRetorno) ||
    Boolean(location.state?.motivoCarrito);
  const cantidadCarritoLocal = leerCarritoLocal().reduce(
    (acc, item) => acc + Number(item.cantidad || 0),
    0
  );

  useEffect(() => {
    if (destinoDesdeState) {
      guardarRetornoAuth(destinoDesdeState);
    }
  }, [destinoDesdeState]);

  const docConfig = getDocumentoConfig(
    formData.id_TipoDoc
  );

  const requisitosPassword =
    obtenerRequisitosPassword(formData.password);

  const nivelPassword = obtenerNivelPassword(
    formData.password,
    requisitosPassword
  );

  const errores = validarFormulario(
    formData,
    terminosAceptados
  );

  const mostrarError = (campo) =>
    camposRevisados[campo] || intentoRegistro
      ? errores[campo] || ''
      : '';

  const marcarCampo = (campo) => {
    if (!campo) return;

    setCamposRevisados((actual) => ({
      ...actual,
      [campo]: true,
    }));
  };

  const handleChange = (event) => {
    const { name, value } = event.target;

    setError('');
    marcarCampo(name);

    if (name === 'id_TipoDoc') {
      const numeroFormateado =
        formatearEntradaDocumento(
          value,
          formData.numeroDoc
        );

      setFormData((actual) => ({
        ...actual,
        id_TipoDoc: value,
        numeroDoc: numeroFormateado,
      }));

      if (formData.numeroDoc) {
        marcarCampo('numeroDoc');
      }

      return;
    }

    if (name === 'numeroDoc') {
      const numeroFormateado =
        formatearEntradaDocumento(
          formData.id_TipoDoc,
          value
        );

      setFormData((actual) => ({
        ...actual,
        numeroDoc: numeroFormateado,
      }));

      return;
    }

    setFormData((actual) => ({
      ...actual,
      [name]: value,
    }));
  };

  const handleBlur = (event) => {
    marcarCampo(event.target.name);
  };

  const handleSubmit = async (event) => {
    event.preventDefault();

    if (loading || successMsg) return;

    setError('');
    setSuccessMsg('');
    setIntentoRegistro(true);

    if (Object.keys(errores).length > 0) {
      setError(
        'Revisa los campos indicados antes de continuar.'
      );
      return;
    }

    setLoading(true);

    try {
      await apiRequest('auth', '/register', {
        method: 'POST',
        body: JSON.stringify({
          terminosAceptados,
          nombres: formData.nombres.trim(),
          apellidos: formData.apellidos.trim(),
          id_TipoDoc: formData.id_TipoDoc,
          numeroDoc: formData.numeroDoc.trim(),
          email: formData.email.trim(),
          password: formData.password,
          telefono: formData.telefono.trim(),
          direccion: formData.direccion.trim(),
          genero: formData.genero,
        }),
      });

      const rutaPendiente = destinoDesdeState || obtenerRetornoAuth();
      const tieneCarritoLocal = leerCarritoLocal().length > 0;

      // Si viene del carrito o tenía productos guardados como visitante, iniciar sesión automáticamente,
      // fusionar su carrito respetando el stock y volver directo al checkout.
      if (vieneDelCarrito || esRutaCheckout(rutaPendiente) || tieneCarritoLocal) {
        try {
          await iniciarSesion(formData.email.trim(), formData.password);
          const resultadoSync = await sincronizarCarritoLocalConServidor().catch(
            () => null
          );
          const destinoFinal =
            rutaPendiente && esRutaInternaSegura(rutaPendiente)
              ? rutaPendiente
              : '/checkout';
          consumirRetornoAuth();

          setSuccessMsg(
            '¡Cuenta registrada! Redirigiendo al checkout para finalizar tu compra...'
          );

          window.setTimeout(() => {
            navigate(destinoFinal, {
              replace: true,
              state: esRutaCheckout(destinoFinal)
                ? {
                    abrirCheckout: true,
                    resumenSync: resultadoSync
                      ? {
                          ajustadosPorStock: resultadoSync.ajustadosPorStock || [],
                          agotados: resultadoSync.agotados || [],
                        }
                      : null,
                  }
                : undefined,
            });
          }, 1200);
          return;
        } catch {
          // Si el inicio de sesión automático falla, continuar al login preservando carrito y retorno
        }
      }

      setSuccessMsg(
        '¡Cuenta registrada correctamente! Redirigiendo al inicio de sesión...'
      );

      window.setTimeout(() => {
        navigate('/cuenta/inicio-sesion', {
          replace: true,
          state: rutaPendiente
            ? { desde: rutaPendiente, motivoCarrito: vieneDelCarrito }
            : undefined,
        });
      }, 2500);
    } catch (err) {
      const mensajeLimpio = String(err.message || '')
        .replace(/^Value error,\s*/i, '')
        .trim();
      setError(
        mensajeLimpio ||
        'Ocurrió un error al registrar la cuenta.'
      );
    } finally {
      setLoading(false);
    }
  };

  /* ---------- Navegación entre pasos (solo visual) ---------- */

  // Al cambiar de paso, el foco va al título del paso nuevo
  useEffect(() => {
    if (pasoAnterior.current === paso) return;

    pasoAnterior.current = paso;
    tituloPasoRef.current?.focus();
  }, [paso]);

  const irAPaso = (destino) => {
    if (loading || successMsg) return;

    setSentido(destino < paso ? 'atras' : 'adelante');
    setPaso(destino);
  };

  // Valida solo los campos del paso con las reglas existentes
  const handleContinuar = (event) => {
    event.preventDefault();

    if (loading || successMsg) return;

    const campos = PASOS[paso].campos;

    setCamposRevisados((actual) => ({
      ...actual,
      ...Object.fromEntries(
        campos.map((campo) => [campo, true])
      ),
    }));

    const primerCampoConError = campos.find(
      (campo) => errores[campo]
    );

    if (primerCampoConError) {
      document.getElementById(primerCampoConError)?.focus();
      return;
    }

    irAPaso(paso + 1);
  };

  const pasoConErrores = (indice) =>
    PASOS[indice].campos.some((campo) => errores[campo]);

  const pasosRestantes = ULTIMO_PASO - paso;

  // En el resumen basta la sigla (CC, CE, TI) o «Pasaporte»
  const tipoDocCorto =
    OPCIONES_TIPO_DOC.find(
      (opcion) => opcion.valor === formData.id_TipoDoc
    )?.valor || formData.id_TipoDoc;

  const describir = (...ids) =>
    ids.filter(Boolean).join(' ') || undefined;

  /* ---------- Bloques de campos ---------- */

  const campoTexto = ({
    id,
    etiqueta,
    Icono,
    tipo = 'text',
    completo = false,
    ...props
  }) => (
    <div
      className={`ru-register__field${completo ? ' ru-register__field--full' : ''}`}
    >
      <label htmlFor={id}>{etiqueta} *</label>

      <div className="ru-register__input-wrap">
        <Icono size={17} aria-hidden="true" />

        <input
          id={id}
          name={id}
          type={tipo}
          value={formData[id]}
          onChange={handleChange}
          aria-invalid={Boolean(mostrarError(id))}
          aria-describedby={
            mostrarError(id) ? `${id}-error` : undefined
          }
          required
          {...props}
        />
      </div>

      <MensajeCampo
        id={`${id}-error`}
        mensaje={mostrarError(id)}
      />
    </div>
  );

  const pasoPersonales = (
    <div className="ru-register__grid">
      {campoTexto({
        id: 'nombres',
        etiqueta: 'Nombres',
        Icono: User,
        placeholder: 'Tus nombres',
        maxLength: 80,
        autoComplete: 'given-name',
      })}

      {campoTexto({
        id: 'apellidos',
        etiqueta: 'Apellidos',
        Icono: User,
        placeholder: 'Tus apellidos',
        maxLength: 80,
        autoComplete: 'family-name',
      })}

      <div className="ru-register__field">
        <label htmlFor="id_TipoDoc">
          Tipo de documento *
        </label>

        <div className="ru-register__input-wrap ru-register__input-wrap--select">
          <FileText size={17} aria-hidden="true" />

          <select
            id="id_TipoDoc"
            name="id_TipoDoc"
            value={formData.id_TipoDoc}
            onChange={handleChange}
            aria-invalid={Boolean(
              mostrarError('id_TipoDoc')
            )}
            aria-describedby={
              mostrarError('id_TipoDoc')
                ? 'id_TipoDoc-error'
                : undefined
            }
            required
          >
            <option value="">Seleccionar</option>

            {OPCIONES_TIPO_DOC.map((opcion) => (
              <option key={opcion.valor} value={opcion.valor}>
                {opcion.texto}
              </option>
            ))}
          </select>

          <ChevronDown
            className="ru-register__chevron"
            size={16}
            aria-hidden="true"
          />
        </div>

        <MensajeCampo
          id="id_TipoDoc-error"
          mensaje={mostrarError('id_TipoDoc')}
        />
      </div>

      <div className="ru-register__field">
        <label htmlFor="numeroDoc">
          Número de documento *
        </label>

        <div className="ru-register__input-wrap">
          <CreditCard size={17} aria-hidden="true" />

          <input
            id="numeroDoc"
            type="text"
            name="numeroDoc"
            placeholder={docConfig.placeholder}
            maxLength={docConfig.maxLength}
            inputMode={docConfig.inputMode}
            value={formData.numeroDoc}
            onChange={handleChange}
            aria-invalid={Boolean(
              mostrarError('numeroDoc')
            )}
            aria-describedby={
              mostrarError('numeroDoc')
                ? 'numeroDoc-error'
                : formData.id_TipoDoc
                  ? 'numero-doc-ayuda'
                  : undefined
            }
            required
          />
        </div>

        {mostrarError('numeroDoc') ? (
          <MensajeCampo
            id="numeroDoc-error"
            mensaje={mostrarError('numeroDoc')}
          />
        ) : (
          formData.id_TipoDoc && (
            <small
              id="numero-doc-ayuda"
              className="ru-register__hint"
            >
              {docConfig.hint}
            </small>
          )
        )}
      </div>
    </div>
  );

  const pasoContacto = (
    <div className="ru-register__grid">
      {campoTexto({
        id: 'email',
        etiqueta: 'Correo electrónico',
        Icono: Mail,
        tipo: 'email',
        completo: true,
        placeholder: 'tu@correo.com',
        autoComplete: 'email',
        autoCapitalize: 'none',
        spellCheck: false,
      })}

      {campoTexto({
        id: 'telefono',
        etiqueta: 'Teléfono',
        Icono: Phone,
        tipo: 'tel',
        placeholder: '300 000 0000',
        maxLength: 20,
        autoComplete: 'tel',
      })}

      <div className="ru-register__field">
        <label htmlFor="genero">Género *</label>

        <div className="ru-register__input-wrap ru-register__input-wrap--select">
          <Users size={17} aria-hidden="true" />

          <select
            id="genero"
            name="genero"
            value={formData.genero}
            onChange={handleChange}
            required
            aria-invalid={Boolean(mostrarError('genero'))}
            aria-describedby={
              mostrarError('genero')
                ? 'genero-error'
                : undefined
            }
          >
            <option value="">Seleccionar</option>

            {OPCIONES_GENERO.map((opcion) => (
              <option key={opcion} value={opcion}>
                {opcion}
              </option>
            ))}
          </select>

          <ChevronDown
            className="ru-register__chevron"
            size={16}
            aria-hidden="true"
          />
        </div>

        <MensajeCampo
          id="genero-error"
          mensaje={mostrarError('genero')}
        />
      </div>

      {campoTexto({
        id: 'direccion',
        etiqueta: 'Dirección',
        Icono: MapPin,
        completo: true,
        placeholder: 'Calle, barrio, ciudad',
        maxLength: 200,
        autoComplete: 'street-address',
      })}
    </div>
  );

  const pasoSeguridad = (
    <div className="ru-register__grid">
      <div className="ru-register__field ru-register__field--full">
        <label htmlFor="password">Contraseña *</label>

        <div className="ru-register__input-wrap">
          <Lock size={17} aria-hidden="true" />

          <input
            id="password"
            type={showPassword ? 'text' : 'password'}
            name="password"
            placeholder="Crea tu contraseña"
            value={formData.password}
            onChange={handleChange}
            autoComplete="new-password"
            aria-invalid={Boolean(mostrarError('password'))}
            aria-describedby={describir(
              mostrarError('password') && 'password-error',
              'password-estado'
            )}
            required
            className="ru-register__password"
          />

          <button
            type="button"
            className="ru-register__password-toggle"
            onClick={() =>
              setShowPassword((actual) => !actual)
            }
            aria-label={
              showPassword
                ? 'Ocultar contraseña'
                : 'Mostrar contraseña'
            }
            aria-pressed={showPassword}
            aria-controls="password"
          >
            {showPassword ? (
              <EyeOff size={18} aria-hidden="true" />
            ) : (
              <Eye size={18} aria-hidden="true" />
            )}
          </button>
        </div>

        {/* Barra calculada con las mismas reglas de obtenerRequisitosPassword */}
        <div
          className={`ru-register__meter ru-register__meter--${nivelPassword.nivel}`}
        >
          <div className="ru-register__meter-head">
            <span>Requisitos de la contraseña</span>
            <strong aria-hidden="true">
              {nivelPassword.porcentaje}%
            </strong>
          </div>

          <div
            className="ru-register__meter-track"
            role="progressbar"
            aria-label="Requisitos de la contraseña cumplidos"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={nivelPassword.porcentaje}
            aria-valuetext={`${nivelPassword.porcentaje} %`}
          >
            <span
              className="ru-register__meter-fill"
              style={{ width: `${nivelPassword.porcentaje}%` }}
            />
          </div>

          <p
            id="password-estado"
            className="ru-register__meter-text"
          >
            {nivelPassword.nivel === 'completa' && (
              <Check size={14} aria-hidden="true" />
            )}
            <span>{nivelPassword.texto}</span>
          </p>
        </div>

        <MensajeCampo
          id="password-error"
          mensaje={mostrarError('password')}
        />
      </div>

      <div className="ru-register__field ru-register__field--full">
        <label htmlFor="confirmarPassword">
          Confirmar contraseña *
        </label>

        <div className="ru-register__input-wrap">
          <Lock size={17} aria-hidden="true" />

          <input
            id="confirmarPassword"
            type={showConfirmPassword ? 'text' : 'password'}
            name="confirmarPassword"
            placeholder="Repite tu contraseña"
            value={formData.confirmarPassword}
            onChange={handleChange}
            autoComplete="new-password"
            aria-invalid={Boolean(
              mostrarError('confirmarPassword')
            )}
            aria-describedby={
              mostrarError('confirmarPassword')
                ? 'confirmarPassword-error'
                : undefined
            }
            required
            className="ru-register__password"
          />

          <button
            type="button"
            className="ru-register__password-toggle"
            onClick={() =>
              setShowConfirmPassword((actual) => !actual)
            }
            aria-label={
              showConfirmPassword
                ? 'Ocultar confirmación'
                : 'Mostrar confirmación'
            }
            aria-pressed={showConfirmPassword}
            aria-controls="confirmarPassword"
          >
            {showConfirmPassword ? (
              <EyeOff size={18} aria-hidden="true" />
            ) : (
              <Eye size={18} aria-hidden="true" />
            )}
          </button>
        </div>

        <MensajeCampo
          id="confirmarPassword-error"
          mensaje={mostrarError('confirmarPassword')}
        />
      </div>
    </div>
  );

  // Resumen sin contraseña: solo se muestran datos de perfil
  const gruposResumen = [
    {
      paso: 0,
      filas: [
        ['Nombre', `${formData.nombres.trim()} ${formData.apellidos.trim()}`],
        ['Documento', `${tipoDocCorto} ${formData.numeroDoc}`],
      ],
    },
    {
      paso: 1,
      filas: [
        ['Correo', formData.email.trim()],
        ['Teléfono', formData.telefono.trim()],
        ['Género', formData.genero],
        ['Dirección', formData.direccion.trim()],
      ],
    },
  ];

  const pasoConfirmacion = (
    <div className="ru-register__confirm">
      <div className="ru-register__summary">
        {gruposResumen.map((grupo) => (
          <section
            key={grupo.paso}
            className={`ru-register__summary-group${pasoConErrores(grupo.paso) ? ' has-error' : ''}`}
            aria-label={PASOS[grupo.paso].titulo}
          >
            <header>
              <h4>{PASOS[grupo.paso].titulo}</h4>

              <button
                type="button"
                className="ru-register__edit"
                onClick={() => irAPaso(grupo.paso)}
                disabled={loading || Boolean(successMsg)}
                aria-label={`Editar ${PASOS[grupo.paso].titulo.toLowerCase()}`}
              >
                <PencilLine size={14} aria-hidden="true" />
                <span>Editar</span>
              </button>
            </header>

            <dl>
              {grupo.filas.map(([clave, valor]) => (
                <div key={clave}>
                  <dt>{clave}</dt>
                  <dd>{valor || '—'}</dd>
                </div>
              ))}
            </dl>

            {pasoConErrores(grupo.paso) && (
              <p className="ru-register__summary-warning">
                <AlertCircle size={13} aria-hidden="true" />
                Hay datos por corregir en este paso.
              </p>
            )}
          </section>
        ))}
      </div>

      <div className="ru-register__terms">
        <label htmlFor="terminos">
          <input
            id="terminos"
            name="terminos"
            type="checkbox"
            checked={terminosAceptados}
            onChange={(event) => {
              setTerminosAceptados(event.target.checked);

              marcarCampo('terminos');
              setError('');
            }}
            aria-invalid={Boolean(mostrarError('terminos'))}
            aria-describedby={
              mostrarError('terminos')
                ? 'terminos-error'
                : undefined
            }
            required
          />

          <span className="ru-register__checkbox" aria-hidden="true">
            <Check size={13} />
          </span>

          <span>
            He leído y acepto los{' '}
            <Link
              to="/terminos-y-condiciones"
              state={{ desdeRegistro: true }}
              onClick={() =>
                guardarBorradorRegistro({
                  formData,
                  camposRevisados,
                  intentoRegistro,
                  terminosAceptados,
                  paso,
                  estadoNavegacion: location.state ?? null,
                })
              }
            >
              términos y condiciones
            </Link>
            .
          </span>
        </label>

        <MensajeCampo
          id="terminos-error"
          mensaje={mostrarError('terminos')}
        />
      </div>
    </div>
  );

  const contenidoPasos = [
    pasoPersonales,
    pasoContacto,
    pasoSeguridad,
    pasoConfirmacion,
  ];

  const bloqueado = loading || Boolean(successMsg);

  return (
    <main className="ru-register">
      {/* Mismas fotos que inicio de sesión; ambas montadas para cruzarlas sin parpadeo */}
      <div className="ru-register__background" aria-hidden="true">
        <div className="ru-register__photo ru-register__photo--claro" />
        <div className="ru-register__photo ru-register__photo--oscuro" />
      </div>

      <section
        className="ru-register__layout"
        aria-label="Registro en Raíz Urbana"
      >
        <aside className="ru-register__visual">
          <div className="ru-register__topbar">
            <Link
              to="/inicio"
              className="ru-register__brand"
              aria-label="Ir al inicio de Raíz Urbana"
              onClick={() => limpiarRetornoAuth()}
            >
              <span>RAÍZ URBANA</span>
              <span className="ru-register__brand-line" aria-hidden="true" />
            </Link>

            <div className="ru-register__theme">
              <InterruptorTema />
            </div>
          </div>

          <div className="ru-register__hero">
            <h1>
              Moda que refleja
              <br />
              <em>tu esencia.</em>
            </h1>

            <span className="ru-register__hero-line" aria-hidden="true" />

            <p>
              Crea tu cuenta para conocer nuestros
              productos y gestionar tu información.
            </p>
          </div>
        </aside>

        <div className="ru-register__panel">
          <div className="ru-register__card">
            <div className="ru-register__logo-row">
              <span className="ru-register__logo-line" aria-hidden="true" />

              <Link
                to="/inicio"
                className="ru-register__logo"
                aria-label="Ir al inicio de Raíz Urbana"
                title="Ir al inicio"
                onClick={() => limpiarRetornoAuth()}
              >
                <LogoRaizUrbana alt="" />
              </Link>

              <span className="ru-register__logo-line" aria-hidden="true" />
            </div>

            <header className="ru-register__heading">
              <h2>Crea tu cuenta</h2>
            </header>

            {/* Indicador de pasos */}
            <nav
              className="ru-register__stepper"
              aria-label="Pasos del registro"
            >
              <ol>
                {PASOS.map((item, indice) => {
                  const estado =
                    indice < paso
                      ? 'hecho'
                      : indice === paso
                        ? 'actual'
                        : 'pendiente';

                  return (
                    <li
                      key={item.titulo}
                      className={`ru-register__step-item is-${estado}`}
                      aria-current={
                        indice === paso ? 'step' : undefined
                      }
                    >
                      {indice < paso ? (
                        <button
                          type="button"
                          onClick={() => irAPaso(indice)}
                          disabled={bloqueado}
                          aria-label={`Volver al paso ${indice + 1}: ${item.titulo}`}
                        >
                          <span className="ru-register__step-dot">
                            <Check size={14} aria-hidden="true" />
                          </span>
                          <span className="ru-register__step-name">
                            {item.titulo}
                          </span>
                        </button>
                      ) : (
                        <span className="ru-register__step-static">
                          <span className="ru-register__step-dot">
                            {indice + 1}
                          </span>
                          <span className="ru-register__step-name">
                            {item.titulo}
                          </span>
                        </span>
                      )}
                    </li>
                  );
                })}
              </ol>

              <span className="ru-register__step-bar" aria-hidden="true">
                <span
                  style={{
                    width: `${(paso / ULTIMO_PASO) * 100}%`,
                  }}
                />
              </span>
            </nav>

            <p
              className="ru-register__step-status"
              aria-live="polite"
            >
              Paso {paso + 1} de {PASOS.length}
              {' · '}
              {pasosRestantes === 0
                ? 'Último paso'
                : `Falta${pasosRestantes === 1 ? '' : 'n'} ${pasosRestantes} paso${pasosRestantes === 1 ? '' : 's'}`}
            </p>

            {vieneDelCarrito && (
              <div
                role="status"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '10px',
                  padding: '12px 14px',
                  marginTop: '14px',
                  borderRadius: '10px',
                  border: '1px solid var(--rg-border)',
                  background: 'var(--rg-input)',
                  color: 'var(--rg-ink)',
                  fontSize: '13px',
                  lineHeight: 1.45,
                }}
              >
                <ShoppingBag size={18} style={{ flexShrink: 0 }} aria-hidden="true" />
                <span>
                  {cantidadCarritoLocal > 0
                    ? `Crea tu cuenta para finalizar tu compra. Conservaremos ${cantidadCarritoLocal} producto${cantidadCarritoLocal !== 1 ? 's' : ''} de tu carrito.`
                    : 'Crea tu cuenta para finalizar tu compra. Tus productos del carrito se conservarán.'}
                </span>
              </div>
            )}

            {error && (
              <div
                className="ru-register__alert ru-register__alert--error"
                role="alert"
              >
                <AlertCircle size={18} aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}

            {successMsg && (
              <div
                className="ru-register__alert ru-register__alert--success"
                role="status"
              >
                <CheckCircle2 size={18} aria-hidden="true" />
                <span>{successMsg}</span>
              </div>
            )}

            <form
              onSubmit={
                paso < ULTIMO_PASO
                  ? handleContinuar
                  : handleSubmit
              }
              onBlurCapture={handleBlur}
              className="ru-register__form"
              aria-busy={loading}
              noValidate
            >
              <fieldset
                key={paso}
                className={`ru-register__step ru-register__step--${sentido}`}
              >
                <legend
                  ref={tituloPasoRef}
                  tabIndex={-1}
                  className="ru-register__step-title"
                >
                  {PASOS[paso].titulo}
                  <span>{PASOS[paso].descripcion}</span>
                </legend>

                {contenidoPasos[paso]}
              </fieldset>

              <div className="ru-register__actions">
                {paso > 0 && (
                  <button
                    type="button"
                    className="ru-register__prev"
                    onClick={() => irAPaso(paso - 1)}
                    disabled={bloqueado}
                  >
                    <ArrowLeft size={18} aria-hidden="true" />
                    <span>Anterior</span>
                  </button>
                )}

                <button
                  type="submit"
                  className="ru-register__submit"
                  disabled={bloqueado}
                >
                  <span>
                    {paso < ULTIMO_PASO
                      ? 'Continuar'
                      : loading
                        ? 'Registrando cuenta...'
                        : 'Registrar cuenta'}
                  </span>

                  {loading ? (
                    <LoaderCircle
                      className="ru-register__spinner"
                      size={18}
                      aria-hidden="true"
                    />
                  ) : (
                    <ArrowRight size={18} aria-hidden="true" />
                  )}
                </button>
              </div>
            </form>

            <p className="ru-register__footer">
              ¿Ya tienes cuenta?{' '}
              <Link
                to="/cuenta/inicio-sesion"
                state={
                  destinoRetorno
                    ? { desde: destinoRetorno, motivoCarrito: vieneDelCarrito }
                    : undefined
                }
              >
                Inicia sesión
              </Link>
            </p>
          </div>
        </div>
      </section>
    </main>
  );
}
