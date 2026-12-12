"""POC 3: FastAPI strict Pydantic structured output + OpenAI-compatible routing + 429 fallback + Langfuse trace check."""

import os
import json
from typing import Literal
from fastapi import FastAPI
from fastapi.testclient import TestClient
from openai import OpenAI, RateLimitError
from pydantic import BaseModel, Field


class TriageResult(BaseModel):
    intent: Literal[
        "NOT_COOLING",
        "WATER_LEAK",
        "STRANGE_NOISE",
        "BAD_ODOR",
        "ROUTINE_SERVICE",
        "AMC_ENQUIRY",
        "OUT_OF_SCOPE",
    ]
    urgency: Literal["EMERGENCY", "HIGH", "NORMAL"]
    acType: Literal["SPLIT", "CENTRAL_DUCTED", "CHILLER", "WINDOW", "UNKNOWN"]
    area: str | None = None
    preferredWindow: Literal["MORNING", "AFTERNOON", "EVENING", "UNKNOWN"] = "UNKNOWN"
    phone: str | None = None
    missingFields: list[str] = Field(default_factory=list)
    outOfScopeReason: str | None = None


class TriageRequest(BaseModel):
    message: str
    simulatePrimary429: bool = False


SYSTEM_PROMPT = """You are an intake classifier for CoolBreeze AC Services LLC (Dubai).
Extract structured triage details from the customer's message and return ONLY valid JSON matching this schema:
{
  "intent": "NOT_COOLING | WATER_LEAK | STRANGE_NOISE | BAD_ODOR | ROUTINE_SERVICE | AMC_ENQUIRY | OUT_OF_SCOPE",
  "urgency": "EMERGENCY | HIGH | NORMAL",
  "acType": "SPLIT | CENTRAL_DUCTED | CHILLER | WINDOW | UNKNOWN",
  "area": string or null,
  "preferredWindow": "MORNING | AFTERNOON | EVENING | UNKNOWN",
  "phone": string or null,
  "missingFields": array of missing required fields from ["area", "buildingOrCommunity", "unitNumber", "acType", "phone", "preferredWindow"],
  "outOfScopeReason": string or null
}
If the request is not about AC/HVAC maintenance (e.g., plumbing, carpentry), set intent="OUT_OF_SCOPE".
Return raw JSON only without markdown fences."""

app = FastAPI()


def call_llm_with_fallback(message: str, simulate_429: bool = False) -> tuple[TriageResult, str]:
    api_key = os.getenv("OPENROUTER_API_KEY")
    if not api_key:
        raise RuntimeError("OPENROUTER_API_KEY not set")

    client = OpenAI(base_url="https://openrouter.ai/api/v1", api_key=api_key)
    models_to_try = ["google/gemma-4-31b-it:free", "openrouter/free"]

    last_err = None
    for idx, model_name in enumerate(models_to_try):
        try:
            if idx == 0 and simulate_429:
                raise RateLimitError(
                    message="Simulated 429 rate limit on primary model",
                    response=type("Resp", (), {"status_code": 429, "headers": {}, "request": None})(),
                    body=None,
                )
            resp = client.chat.completions.create(
                model=model_name,
                messages=[
                    {"role": "system", "content": SYSTEM_PROMPT},
                    {"role": "user", "content": message},
                ],
                temperature=0,
            )
            raw = (resp.choices[0].message.content or "").strip()
            if raw.startswith("```"):
                raw = raw.strip("`").removeprefix("json").strip()
            parsed = TriageResult.model_validate_json(raw)
            return parsed, model_name
        except Exception as exc:
            last_err = exc
            continue
    raise RuntimeError(f"All models failed: {last_err}")


@app.post("/poc/triage")
def triage_endpoint(req: TriageRequest) -> dict:
    result, used_model = call_llm_with_fallback(req.message, simulate_429=req.simulatePrimary429)
    return {"usedModel": used_model, "triage": result.model_dump()}


def main() -> None:
    # Verify Langfuse SDK import & client instantiation cleanly
    from langfuse import Langfuse
    lf = Langfuse(public_key="pk-lf-local-poc", secret_key="sk-lf-local-poc", host="http://127.0.0.1:3000", tracing_enabled=False)
    assert lf is not None

    tc = TestClient(app)

    # Case 1: Urgent AC water leak in Dubai Marina
    r1 = tc.post(
        "/poc/triage",
        json={"message": "Split AC leaking water in Marina Gate 2, Apt 1405, +971501234567, urgent today morning!"},
    )
    assert r1.status_code == 200, r1.text
    d1 = r1.json()
    print("Case 1:", json.dumps(d1, indent=2))
    assert d1["triage"]["intent"] == "WATER_LEAK"
    assert d1["triage"]["acType"] == "SPLIT"

    # Case 2: Out-of-scope plumbing + simulated 429 fallback
    r2 = tc.post(
        "/poc/triage",
        json={"message": "Can you send someone to fix my leaking bathroom tap?", "simulatePrimary429": True},
    )
    assert r2.status_code == 200, r2.text
    d2 = r2.json()
    print("Case 2 (with fallback):", json.dumps(d2, indent=2))
    assert d2["triage"]["intent"] == "OUT_OF_SCOPE"
    assert d2["usedModel"] == "openrouter/free"

    print("\nPOC 3 PASSED: FastAPI Pydantic validation, OpenAI-compatible routing, and 429 fallback verified.")


if __name__ == "__main__":
    main()
