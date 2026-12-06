"""Capa de servicio del módulo de Dashboard."""

from datetime import date
from typing import Any
import unicodedata

from app.modules.dashboard.repository import DashboardRepository
from app.modules.dashboard.schemas import DashboardResumenResponse


def _norm(valor: str | None) -> str:
    txt = str(valor or "").strip().lower()
    if not txt:
        return ""
    return "".join(
        ch for ch in unicodedata.normalize("NFD", txt)
        if unicodedata.category(ch) != "Mn"
    )


def _resolver_permisos_dashboard(usuario_actual: dict[str, Any] | None) -> tuple[dict[str, Any], set[str]]:
    rol_norm = _norm((usuario_actual or {}).get("rol"))
    permisos_raw = (usuario_actual or {}).get("permisos") or []
    permisos_norm = {_norm(p) for p in permisos_raw if p}

    es_admin = rol_norm == "administrador" or "acceso total" in permisos_norm
    puede_ver_rentabilidad = rol_norm == "administrador"

    pestanas = ["resumen"]
    if es_admin or "ventas" in permisos_norm:
        pestanas.append("ventas")
    if es_admin or bool({"productos", "control de existencias", "inventario"} & permisos_norm):
        pestanas.append("ropa")
    if es_admin or bool({"orden de produccion", "produccion", "insumos"} & permisos_norm):
        pestanas.append("accesorios")
    if es_admin or bool({"compras", "proveedores"} & permisos_norm):
        pestanas.append("compras")
    if es_admin or bool({"usuarios", "ventas"} & permisos_norm):
        pestanas.append("clientes")

    return (
        {
            "es_administrador": es_admin,
            "puede_ver_rentabilidad": puede_ver_rentabilidad,
            "pestanas_permitidas": pestanas,
        },
        permisos_norm,
    )


class DashboardService:
    """Orquesta indicadores y estadísticas de solo lectura del Dashboard respetando roles."""

    def __init__(self, repositorio: DashboardRepository | None = None):
        self.repositorio = repositorio if repositorio is not None else DashboardRepository()

    def obtener_resumen(
        self,
        *,
        usuario_actual: dict[str, Any] | None = None,
        fecha_desde: date | None = None,
        fecha_hasta: date | None = None,
        linea: str = "todo",
        categoria_id: int | None = None,
        canal: str = "todos",
    ) -> DashboardResumenResponse:
        permisos_info, permisos_norm = _resolver_permisos_dashboard(usuario_actual)
        datos = self.repositorio.obtener_resumen_ejecutivo(
            fecha_desde=fecha_desde,
            fecha_hasta=fecha_hasta,
            linea=linea,
            categoria_id=categoria_id,
            canal=canal,
            puede_ver_rentabilidad=permisos_info["puede_ver_rentabilidad"],
            permisos_norm=permisos_norm,
        )
        datos["permisos"] = permisos_info
        return DashboardResumenResponse.model_validate(datos)
