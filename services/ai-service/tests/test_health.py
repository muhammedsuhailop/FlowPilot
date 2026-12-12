"""Unit tests for FlowPilot AI Service health and internal auth guards."""

from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_health_endpoint() -> None:
    res = client.get("/health")
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "ok"
    assert body["service"] == "flowpilot-ai-service"
    assert body["embeddingModel"] == "BAAI/bge-small-en-v1.5"


def test_internal_route_rejects_missing_token() -> None:
    res = client.get("/internal/v1/ping", headers={"X-Tenant-Id": "coolbreeze_001"})
    assert res.status_code == 401


def test_internal_route_requires_tenant_header() -> None:
    res = client.get(
        "/internal/v1/ping",
        headers={"X-Internal-Service-Token": "change-me-internal-hmac-secret-min-32-chars"},
    )
    assert res.status_code == 400


def test_internal_route_accepts_valid_headers() -> None:
    res = client.get(
        "/internal/v1/ping",
        headers={
            "X-Internal-Service-Token": "change-me-internal-hmac-secret-min-32-chars",
            "X-Tenant-Id": "coolbreeze_001",
        },
    )
    assert res.status_code == 200
    assert res.json() == {"status": "ok", "tenantId": "coolbreeze_001"}
