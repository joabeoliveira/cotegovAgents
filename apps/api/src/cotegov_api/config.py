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

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )


@lru_cache
def get_settings() -> Settings:
    return Settings()
