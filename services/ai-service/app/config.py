"""Validated environment settings for FlowPilot AI Service."""

from pathlib import Path

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

# Monorepo root .env (services/ai-service/app/config.py -> repo root), then a service-local
# override. Missing files are ignored, so containers rely purely on real environment variables.
_SERVICE_DIR = Path(__file__).resolve().parent.parent
_ENV_FILES = (_SERVICE_DIR.parent.parent / ".env", _SERVICE_DIR / ".env")


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=_ENV_FILES, extra="ignore")

    ai_service_port: int = Field(default=8000, alias="AI_SERVICE_PORT")
    mongo_uri: str = Field(default="mongodb://localhost:27017/flowpilot", alias="MONGO_URI")
    qdrant_url: str = Field(default="http://localhost:6333", alias="QDRANT_URL")
    qdrant_collection: str = Field(default="flowpilot_chunks", alias="QDRANT_COLLECTION")
    s3_endpoint: str = Field(default="http://localhost:9000", alias="S3_ENDPOINT")
    s3_region: str = Field(default="us-east-1", alias="S3_REGION")
    s3_bucket: str = Field(default="flowpilot-docs", alias="S3_BUCKET")
    s3_access_key: str = Field(default="flowpilot-dev-key", alias="S3_ACCESS_KEY")
    s3_secret_key: str = Field(
        default="flowpilot-dev-secret-change-me",
        alias="S3_SECRET_KEY",
    )
    api_internal_base_url: str = Field(
        default="http://localhost:4000/internal/v1",
        alias="API_INTERNAL_BASE_URL",
    )
    internal_service_token: str = Field(
        default="change-me-internal-hmac-secret-min-32-chars",
        alias="INTERNAL_SERVICE_TOKEN",
    )
    llm_base_url: str = Field(default="https://openrouter.ai/api/v1", alias="LLM_BASE_URL")
    llm_api_key: str = Field(default="", alias="LLM_API_KEY")
    llm_primary_model: str = Field(default="openrouter/free", alias="LLM_PRIMARY_MODEL")
    llm_fallback_model: str = Field(
        default="google/gemma-4-31b-it:free",
        alias="LLM_FALLBACK_MODEL",
    )
    embedding_model: str = Field(default="BAAI/bge-small-en-v1.5", alias="EMBEDDING_MODEL")
    langfuse_enabled: bool = Field(default=False, alias="LANGFUSE_ENABLED")


def get_settings() -> Settings:
    return Settings()
