from functools import lru_cache

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    port: int = Field(default=8000, alias="PORT")
    database_url: str = Field(
        default="postgres://stockflow:stockflow@localhost:5432/stockflow?sslmode=disable",
        alias="DATABASE_URL",
    )
    redis_url: str = Field(default="redis://localhost:6379/0", alias="REDIS_URL")
    jwt_secret: str = Field(
        default="change-this-dev-jwt-secret-min-32-chars",
        alias="JWT_SECRET",
    )
    stream_worker_enabled: bool = Field(default=True, alias="STREAM_WORKER_ENABLED")
    stream_block_ms: int = Field(default=5000, alias="STREAM_BLOCK_MS")
    cors_origins: str = Field(default="*", alias="CORS_ORIGINS")

    @field_validator("jwt_secret")
    @classmethod
    def validate_secret(cls, v: str) -> str:
        if len(v.strip()) < 16:
            raise ValueError("JWT_SECRET must be at least 16 characters")
        return v.strip()

    def cors_origin_list(self) -> list[str]:
        parts = [p.strip() for p in self.cors_origins.split(",") if p.strip()]
        return parts or ["*"]


@lru_cache
def get_settings() -> Settings:
    return Settings()
