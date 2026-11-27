"""Environment-based application settings.

All configuration is read from environment variables (optionally via a local
`.env` file, which is git-ignored). See `backend/.env.example` for the full list.
"""

from functools import lru_cache
from typing import Annotated, Literal

from pydantic import Field, SecretStr, field_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict

LLMProvider = Literal["none", "openai", "anthropic", "azure_openai", "openai_compatible"]


class LLMSettings(BaseSettings):
    """Provider-neutral LLM configuration boundary.

    Document extraction (`app/extraction/llm.py`) is the only LLM caller. It
    depends on this object only, never on provider-specific environment
    variables, so the provider can be swapped by configuration alone. The default
    provider is "none": the app starts and runs without any API key, and
    extraction reports that it isn't configured.

    `openai` and `openai_compatible` are supported through one chat-completions
    adapter, which covers free-tier APIs such as Groq, Google Gemini's
    OpenAI-compatible endpoint, OpenRouter, and a local Ollama.
    """

    model_config = SettingsConfigDict(env_prefix="LLM_", env_file=".env", extra="ignore")

    provider: LLMProvider = "none"
    model: str | None = None
    api_key: SecretStr | None = None
    base_url: str | None = None
    timeout_seconds: float = Field(default=30.0, gt=0)
    # Document text sent to the model is trimmed to this many characters, which
    # keeps requests inside free-tier context and token-per-minute limits.
    max_input_chars: int = Field(default=60_000, gt=1_000)

    @field_validator("model", "base_url", "api_key", mode="before")
    @classmethod
    def _blank_is_none(cls, value: object) -> object:
        if isinstance(value, str):
            return value.strip() or None
        return value

    @property
    def is_configured(self) -> bool:
        return self.provider != "none" and bool(self.model)

    @property
    def resolved_base_url(self) -> str | None:
        if self.base_url:
            return self.base_url.rstrip("/")
        if self.provider == "openai":
            return "https://api.openai.com/v1"
        return None


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    app_name: str = "ClearClaim API"
    environment: Literal["local", "test", "staging", "production"] = "local"
    # Supabase Postgres connection string (contains the DB password; keep it in
    # backend/.env). Use the "Session pooler" string from the Supabase dashboard's
    # Connect dialog: it works over IPv4 and supports prepared statements and DDL.
    # Unset is allowed: the API still starts and /health/ready reports not_ready.
    database_url: str | None = None
    # Supabase recommends at least `require`; use `verify-full` with a root cert
    # for MITM protection.
    database_sslmode: Literal["disable", "prefer", "require", "verify-ca", "verify-full"] = (
        "require"
    )
    database_sslrootcert: str | None = None
    cors_origins: Annotated[list[str], NoDecode] = [
        "http://localhost:3000",
        "http://127.0.0.1:3000",
    ]

    # --- Clerk authentication ------------------------------------------------
    # The same publishable key the frontend uses (NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY).
    # It is public, not a secret: the API derives Clerk's issuer and JWKS URL from
    # it and verifies session tokens locally. No Clerk secret key is needed here.
    clerk_publishable_key: str | None = None
    # Origins allowed in a token's `azp` claim. Defaults to CORS_ORIGINS.
    clerk_authorized_parties: Annotated[list[str] | None, NoDecode] = None

    # --- Supabase Storage (claim document uploads) ----------------------------
    # Project URL, e.g. https://<ref>.supabase.co. The service-role key is a
    # SECRET: it bypasses RLS, so it lives in backend/.env only and never reaches
    # the browser. Unset is allowed: upload endpoints then answer 503.
    supabase_url: str | None = None
    supabase_service_role_key: SecretStr | None = None
    storage_bucket: str = "claim-documents"

    @field_validator("cors_origins", "clerk_authorized_parties", mode="before")
    @classmethod
    def _split_csv(cls, value: object) -> object:
        # Accept a comma-separated string, e.g. "http://localhost:3000,http://127.0.0.1:3000".
        if isinstance(value, str):
            return [item.strip() for item in value.split(",") if item.strip()]
        return value

    @field_validator(
        "clerk_publishable_key", "supabase_url", "supabase_service_role_key", mode="before"
    )
    @classmethod
    def _blank_is_none(cls, value: object) -> object:
        if isinstance(value, str) and not value.strip():
            return None
        return value.strip() if isinstance(value, str) else value

    @property
    def authorized_parties(self) -> list[str]:
        return self.clerk_authorized_parties or self.cors_origins

    @field_validator("database_url", mode="before")
    @classmethod
    def _normalize_database_url(cls, value: object) -> object:
        # The Supabase dashboard gives `postgresql://...`; SQLAlchemy needs the
        # psycopg 3 driver spelled out.
        if isinstance(value, str):
            value = value.strip()
            if not value:
                return None
            for prefix in ("postgresql://", "postgres://"):
                if value.startswith(prefix):
                    return "postgresql+psycopg://" + value[len(prefix) :]
        return value

    def database_connect_args(self) -> dict[str, object]:
        args: dict[str, object] = {"connect_timeout": 5, "sslmode": self.database_sslmode}
        if self.database_sslrootcert:
            args["sslrootcert"] = self.database_sslrootcert
        # Safe on every Supabase connection type, and required if someone points
        # DATABASE_URL at the transaction pooler (port 6543).
        args["prepare_threshold"] = None
        return args


@lru_cache
def get_settings() -> Settings:
    return Settings()


@lru_cache
def get_llm_settings() -> LLMSettings:
    return LLMSettings()
