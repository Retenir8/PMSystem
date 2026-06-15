from __future__ import annotations

from functools import lru_cache
from pathlib import Path

from pydantic import Field, computed_field
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parents[2]
ENV_FILE = BACKEND_DIR / ".env"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_prefix="PMSYSTEM_",
        env_file=ENV_FILE,
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "PMSystem Backend"
    app_version: str = "0.1.0"
    api_prefix: str = "/api"
    api_host: str = "0.0.0.0"
    api_port: int = 8000
    api_reload: bool = False
    database_url: str | None = None
    db_user: str = "postgres"
    db_password: str = "postgres"
    db_host: str = "127.0.0.1"
    db_port: int = 5433
    db_name: str = "pmsystem"
    database_echo: bool = False
    pgvector_dimensions: int = 1536
    agent_mode: str = "disabled"
    llm_api_key: str | None = None
    llm_base_url: str | None = None
    llm_model: str = "gpt-4o-mini"
    static_dir: Path = Field(default=BACKEND_DIR / "static")
    upload_dir: Path = Field(default=BACKEND_DIR / "static" / "uploads")
    cors_origins: list[str] = ["*"]

    @computed_field  # type: ignore[prop-decorator]
    @property
    def resolved_database_url(self) -> str:
        if self.database_url:
            return self.database_url

        return (
            f"postgresql+asyncpg://{self.db_user}:{self.db_password}"
            f"@{self.db_host}:{self.db_port}/{self.db_name}"
        )

    @computed_field  # type: ignore[prop-decorator]
    @property
    def sync_database_url(self) -> str:
        return self.resolved_database_url.replace(
            "postgresql+asyncpg://",
            "postgresql://",
            1,
        )


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
