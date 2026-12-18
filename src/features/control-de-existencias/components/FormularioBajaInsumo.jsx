import { useEffect, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';

import SearchableSelect from '../../../components/ui/SearchableSelect';
import { registrarBajaInsumoApi } from '../services/bajasInsumosService';
import {
  MAX_DESCRIPCION_BAJA,
  MOTIVOS_BAJA,
  limpiarEspacios,
  validarFormularioBaja,
} from '../validations/insumosValidations';

import './BajasInsumos.css';

/**
 * Formulario único para registrar una baja de insumo.
 *
 * Lo usan el módulo «Bajas de insumos» y la acción «Dar de baja» de
 * Insumos. Ambos llaman al mismo endpoint (POST /api/bajas-insumos), que
 * exige el permiso «Bajas Insumos» y usa una sola función SQL: la baja se
 * guarda una vez y el stock se descuenta una vez.
 *
 * @param {Array<{id:number|string, nombre:string, stock:number, estado:string}>} insumos
 * @param {string|number} [idInsumoInicial]  Insumo preseleccionado.
 * @param {boolean} [bloquearInsumo]         Si es true no se puede cambiar el insumo.
 * @param {Function} onCerrar
 * @param {Function} onRegistrada            Recibe { idBaja, stockResultante, idInsumo, cantidad, nombreInsumo }.
 */
export default function FormularioBajaInsumo({
  insumos = [],
  idInsumoInicial = '',
  bloquearInsumo = false,
  onCerrar,
  onRegistrada,
}) {
  const [formulario, setFormulario] = useState({
    idInsumo: idInsumoInicial ? String(idInsumoInicial) : '',
    cantidad: '',
    tipoMotivo: '',
    descripcion: '',
  });

  const [tocados, setTocados] = useState({});
  const [intentoGuardar, setIntentoGuardar] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [errorApi, setErrorApi] = useState('');

  // Evita un doble envío aunque se haga doble clic antes de re-renderizar.
  const enviandoRef = useRef(false);

  const insumosDisponibles = useMemo(
    () =>
      insumos.filter(
        (insumo) => insumo.estado === 'Activo' && Number(insumo.stock) > 0
      ),
    [insumos]
  );

  const insumoSeleccionado = useMemo(
    () =>
      insumosDisponibles.find(
        (insumo) => String(insumo.id) === formulario.idInsumo
      ),
    [insumosDisponibles, formulario.idInsumo]
  );

  // Insumo fijo (desde Insumos) aunque no esté disponible, para explicar por qué.
  const insumoFijo = bloquearInsumo
    ? insumos.find((insumo) => String(insumo.id) === formulario.idInsumo)
    : null;

  const errores = validarFormularioBaja(formulario, insumoSeleccionado);

  const mostrarError = (campo) =>
    tocados[campo] || intentoGuardar ? errores[campo] : '';

  useEffect(() => {
    const cerrarConEscape = (evento) => {
      if (evento.key === 'Escape' && !enviandoRef.current) onCerrar?.();
    };

    window.addEventListener('keydown', cerrarConEscape);
    return () => window.removeEventListener('keydown', cerrarConEscape);
  }, [onCerrar]);

  const cambiarCampo = (campo, valor) => {
    setFormulario((actual) => ({ ...actual, [campo]: valor }));
    setTocados((actual) => ({ ...actual, [campo]: true }));
    setErrorApi('');
  };

  const cerrar = () => {
    if (enviandoRef.current) return;
    onCerrar?.();
  };

  const registrar = async (evento) => {
    evento.preventDefault();

    if (enviandoRef.current) return;

    setIntentoGuardar(true);

    if (Object.values(errores).some(Boolean)) return;

    enviandoRef.current = true;
    setGuardando(true);
    setErrorApi('');

    const descripcion = limpiarEspacios(formulario.descripcion);

    try {
      const resultado = await registrarBajaInsumoApi({
        idInsumo: Number(formulario.idInsumo),
        cantidad: Number(formulario.cantidad),
        tipoMotivo: formulario.tipoMotivo,
        descripcion: descripcion || null,
      });

      enviandoRef.current = false;
      setGuardando(false);

      onRegistrada?.({
        idBaja: resultado?.idBaja,
        stockResultante: resultado?.stockResultante,
        idInsumo: Number(formulario.idInsumo),
        cantidad: Number(formulario.cantidad),
        nombreInsumo: insumoSeleccionado?.nombre || '',
      });
    } catch (error) {
      enviandoRef.current = false;
      setGuardando(false);
      setErrorApi(error.message || 'No fue posible registrar la baja.');
    }
  };

  const descripcionObligatoria = formulario.tipoMotivo === 'Otro';

  return (
    <div className="bajas-page bajas-formulario-raiz">
      <div
        className="bajas-modal-fondo"
        onMouseDown={(evento) => {
          if (evento.target === evento.currentTarget) cerrar();
        }}
      >
        <section
          className="bajas-modal"
          role="dialog"
          aria-modal="true"
          aria-labelledby="bajas-titulo-registro"
        >
          <div className="bajas-modal__header">
            <div>
              <span>NUEVO REGISTRO</span>
              <h2 id="bajas-titulo-registro">Registrar baja</h2>
            </div>

            <button
              type="button"
              className="bajas-cerrar"
              onClick={cerrar}
              disabled={guardando}
              aria-label="Cerrar"
            >
              <X size={20} aria-hidden="true" />
            </button>
          </div>

          <form className="bajas-formulario" onSubmit={registrar} noValidate>
            <div className="bajas-modal__contenido">
              <p className="bajas-nota">
                La cantidad registrada se descontará una sola vez del stock del
                insumo y quedará en el historial de bajas.
              </p>

              <div className="bajas-campo">
                <label htmlFor="bajas-insumo">Insumo *</label>

                {bloquearInsumo ? (
                  <input
                    id="bajas-insumo"
                    type="text"
                    readOnly
                    value={
                      insumoFijo
                        ? `${insumoFijo.nombre} — Stock: ${insumoFijo.stock}`
                        : 'Insumo no disponible'
                    }
                    aria-invalid={Boolean(mostrarError('idInsumo'))}
                  />
                ) : (
                  <SearchableSelect
                    id="bajas-insumo"
                    name="idInsumo"
                    options={insumosDisponibles.map((insumo) => ({
                      value: String(insumo.id),
                      label: `${insumo.nombre} — Stock: ${insumo.stock}`,
                    }))}
                    value={formulario.idInsumo}
                    onChange={(valor) => cambiarCampo('idInsumo', String(valor))}
                    onBlur={() =>
                      setTocados((actual) => ({ ...actual, idInsumo: true }))
                    }
                    placeholder="Escribe para buscar un insumo"
                    disabled={guardando}
                    hasError={Boolean(mostrarError('idInsumo'))}
                    errorId="bajas-insumo-error"
                  />
                )}

                {(mostrarError('idInsumo') ||
                  (bloquearInsumo && errores.idInsumo)) && (
                  <small
                    id="bajas-insumo-error"
                    className="bajas-error-campo"
                    role="alert"
                  >
                    {bloquearInsumo && insumoFijo
                      ? insumoFijo.estado !== 'Activo'
                        ? 'El insumo está inactivo: actívalo antes de darlo de baja.'
                        : 'El insumo no tiene stock disponible para dar de baja.'
                      : errores.idInsumo}
                  </small>
                )}
              </div>

              <div className="bajas-fila-2">
              <div className="bajas-campo">
                <label htmlFor="bajas-cantidad">Cantidad *</label>

                <input
                  id="bajas-cantidad"
                  name="cantidad"
                  type="number"
                  min="1"
                  step="1"
                  max={insumoSeleccionado?.stock}
                  value={formulario.cantidad}
                  onChange={(evento) => cambiarCampo('cantidad', evento.target.value)}
                  onBlur={() => setTocados((actual) => ({ ...actual, cantidad: true }))}
                  placeholder="Ejemplo: 2"
                  aria-invalid={Boolean(mostrarError('cantidad'))}
                  disabled={guardando}
                />

                {insumoSeleccionado && (
                  <span className="bajas-ayuda">
                    Stock disponible: {insumoSeleccionado.stock}
                  </span>
                )}

                {mostrarError('cantidad') && (
                  <small className="bajas-error-campo" role="alert">
                    {mostrarError('cantidad')}
                  </small>
                )}
              </div>

              <div className="bajas-campo">
                <label htmlFor="bajas-tipo-motivo">Motivo *</label>

                <select
                  id="bajas-tipo-motivo"
                  name="tipoMotivo"
                  value={formulario.tipoMotivo}
                  onChange={(evento) => cambiarCampo('tipoMotivo', evento.target.value)}
                  onBlur={() => setTocados((actual) => ({ ...actual, tipoMotivo: true }))}
                  aria-invalid={Boolean(mostrarError('tipoMotivo'))}
                  disabled={guardando}
                >
                  <option value="">Selecciona un motivo</option>
                  {MOTIVOS_BAJA.map((motivo) => (
                    <option key={motivo} value={motivo}>
                      {motivo}
                    </option>
                  ))}
                </select>

                {mostrarError('tipoMotivo') && (
                  <small className="bajas-error-campo" role="alert">
                    {mostrarError('tipoMotivo')}
                  </small>
                )}
              </div>
              </div>

              <div className="bajas-campo">
                <label htmlFor="bajas-descripcion">
                  Descripción {descripcionObligatoria ? '*' : '(opcional)'}
                </label>

                <textarea
                  id="bajas-descripcion"
                  name="descripcion"
                  value={formulario.descripcion}
                  onChange={(evento) => cambiarCampo('descripcion', evento.target.value)}
                  onBlur={() => setTocados((actual) => ({ ...actual, descripcion: true }))}
                  placeholder={
                    descripcionObligatoria
                      ? 'Describe el motivo de la baja'
                      : 'Detalle adicional (opcional)'
                  }
                  maxLength={MAX_DESCRIPCION_BAJA}
                  rows={3}
                  aria-invalid={Boolean(mostrarError('descripcion'))}
                  disabled={guardando}
                />

                <span className="bajas-ayuda">
                  {formulario.descripcion.length}/{MAX_DESCRIPCION_BAJA} caracteres
                </span>

                {mostrarError('descripcion') && (
                  <small className="bajas-error-campo" role="alert">
                    {mostrarError('descripcion')}
                  </small>
                )}
              </div>

              {errorApi && (
                <p className="bajas-error-campo bajas-error-api" role="alert">
                  {errorApi}
                </p>
              )}
            </div>

            <div className="bajas-modal__acciones">
              <button
                type="button"
                className="bajas-btn bajas-btn--secundario"
                onClick={cerrar}
                disabled={guardando}
              >
                Cancelar
              </button>

              <button
                type="submit"
                className="bajas-btn bajas-btn--principal"
                disabled={guardando}
              >
                {guardando ? 'Guardando...' : 'Registrar baja'}
              </button>
            </div>
          </form>
        </section>
      </div>
    </div>
  );
}
