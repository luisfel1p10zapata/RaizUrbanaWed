import os
from pathlib import Path
from dotenv import dotenv_values, load_dotenv  # type: ignore

# Cargar .env desde la raíz de backend-clean
_BASE_DIR = Path(__file__).resolve().parent.parent.parent
ENV_FILE = _BASE_DIR / ".env"
load_dotenv(ENV_FILE, override=False)


def leer_variable_entorno(clave: str, default: str = "") -> str:
    """Lee una variable desde backend-clean/.env (fresca) con respaldo en os.getenv."""
    valor_env = ""
    if ENV_FILE.exists():
        valores = dotenv_values(ENV_FILE)
        crudo = valores.get(clave)
        if crudo is not None:
            valor_env = str(crudo).strip()
    if valor_env:
        return valor_env
    return (os.getenv(clave) or default or "").strip()


class Settings:
    DATABASE_URL: str = os.getenv("DATABASE_URL", "")
    DB_HOST: str = os.getenv("DB_HOST", "localhost")
    DB_PORT: int = int(os.getenv("DB_PORT", "5432"))
    DB_NAME: str = os.getenv("DB_NAME", "")
    DB_USER: str = os.getenv("DB_USER", "")
    DB_PASSWORD: str = os.getenv("DB_PASSWORD", "")

    # Supabase Storage
    SUPABASE_URL: str = os.getenv("SUPABASE_URL", "").strip().rstrip("/")
    SUPABASE_SERVICE_ROLE_KEY: str = os.getenv(
        "SUPABASE_SERVICE_ROLE_KEY", ""
    ).strip()
    SUPABASE_STORAGE_BUCKET: str = (
        os.getenv("SUPABASE_STORAGE_BUCKET", "media").strip() or "media"
    )

    # Mercado Pago (Sandbox / Pruebas) - Nunca exponer MP_ACCESS_TOKEN al frontend
    MP_ACCESS_TOKEN: str = os.getenv("MP_ACCESS_TOKEN", "").strip()
    MP_SANDBOX: bool = (
        os.getenv("MP_SANDBOX", "true").strip().lower() not in ("0", "false", "no")
    )
    FRONTEND_URL: str = (
        os.getenv("FRONTEND_URL", "http://localhost:5173").strip().rstrip("/")
    )
    MP_WEBHOOK_URL: str = os.getenv("MP_WEBHOOK_URL", "").strip()


settings = Settings()
