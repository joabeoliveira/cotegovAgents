from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    app_name: str = "Cotegov Agents API"
    environment: str = "development"
    database_url: str = (
        "postgresql://cotegov:cotegov_local_only@localhost:55432/cotegov"
    )
    api_public_url: str = "http://localhost:8000"
    web_public_url: str = "http://localhost:3000"

    # Optional OAuth 2.0 credentials for real external integrations (never exposed to browser)
    google_client_id: str = ""
    google_client_secret: str = ""
    microsoft_client_id: str = ""
    microsoft_client_secret: str = ""

    # Optional encryption key for connector/custom tool secrets at rest (never exposed to browser)
    connector_secret_key: str = ""

    # Optional server-side AI provider (OpenAI-compatible / OpenRouter). Never exposed to browser.
    ai_provider: str = "local_rules"
    ai_base_url: str = "https://openrouter.ai/api/v1"
    ai_model: str = "google/gemini-2.5-flash"
    ai_api_key: str = ""

    # Optional OIDC / SSO Institucional (Keycloak, Entra ID, Gov.br). Never expose client_secret to browser.
    oidc_provider_name: str = "SSO Institucional (Gov.br / Keycloak)"
    oidc_issuer_url: str = ""
    oidc_client_id: str = ""
    oidc_client_secret: str = ""
    oidc_redirect_uri: str = "http://localhost:3000/api/auth/oidc/callback"
    oidc_scopes: str = "openid profile email"

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )


@lru_cache
def get_settings() -> Settings:
    return Settings()
