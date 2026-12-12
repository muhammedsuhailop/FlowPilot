"""FastAPI entry point for FlowPilot AI Service."""

from hmac import compare_digest

from fastapi import Depends, FastAPI, Header, HTTPException, status

from app.config import Settings, get_settings

app = FastAPI(title="FlowPilot AI Service", version="0.1.0")


def verify_internal_request(
    x_internal_service_token: str | None = Header(default=None),
    x_tenant_id: str | None = Header(default=None),
    settings: Settings = Depends(get_settings),  # noqa: B008
) -> str:
    """Enforce internal service token and mandatory tenant context header."""
    if not x_internal_service_token or not compare_digest(
        x_internal_service_token, settings.internal_service_token
    ):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid internal service token",
        )
    if not x_tenant_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Missing X-Tenant-Id header",
        )
    return x_tenant_id


@app.get("/health")
def health(settings: Settings = Depends(get_settings)) -> dict:  # noqa: B008
    return {
        "status": "ok",
        "service": "flowpilot-ai-service",
        "embeddingModel": settings.embedding_model,
        "qdrantCollection": settings.qdrant_collection,
    }


@app.get("/internal/v1/ping")
def internal_ping(tenant_id: str = Depends(verify_internal_request)) -> dict:
    return {"status": "ok", "tenantId": tenant_id}
