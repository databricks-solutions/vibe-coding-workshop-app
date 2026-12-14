"""Tests for POST /api/build/guide and src/backend/services/build_guide.py."""

import pytest
from fastapi import FastAPI
from starlette.testclient import TestClient

from src.backend.api import routes
from src.backend.services import build_guide


def test_fallback_extracts_cover_dont_and_strips_placeholders():
    prompt = """
Build the Gold aggregation table for <CATALOG>.<SCHEMA>.
1. Create the silver orders Delta table in Unity Catalog.
2. Aggregate daily revenue into gold revenue summary.
3. Do not hardcode warehouse IDs in SQL files.
"""
    guide = build_guide.fallback("Create Gold Tables", "Build Gold metrics", prompt)

    assert guide["fallback"] is True
    assert guide["goal"] == "Build Gold metrics"
    assert len(guide["cover"]) >= 2
    assert any("silver orders" in item.lower() for item in guide["cover"])
    assert any("Do not hardcode" in item for item in guide["dont"])
    assert len(guide["checks"]) >= 2
    assert "<CATALOG>" not in " ".join(guide["cover"])
    assert "<SCHEMA>" not in " ".join(guide["cover"])


def test_fallback_handles_plain_prose_without_bullets():
    prompt = (
        "Deploy the Databricks App from the workspace directory. "
        "Check the health endpoint returns HTTP 200."
    )
    guide = build_guide.fallback("Deploy App", "", prompt)

    assert guide["fallback"] is True
    assert guide["goal"] == "Deploy App"
    assert guide["checks"]


@pytest.mark.asyncio
async def test_build_step_guide_caches_and_uses_llm_when_available(monkeypatch):
    build_guide.clear_cache()
    calls = []

    async def fake_call(**kwargs):
        calls.append(kwargs)
        return {
            "response": (
                '{"goal": "Spin up a clean Genie Space over Gold tables.",'
                ' "why": "Genie needs curated Gold tables first.",'
                ' "minutes": 8,'
                ' "needs": "Gold tables in Unity Catalog",'
                ' "cover": ["Open Genie in your workspace", "Attach the two Gold tables"],'
                ' "dont": ["Never attach raw bronze tables"],'
                ' "checks": ["Ask a sample revenue question and confirm SQL executes"]}'
            )
        }

    monkeypatch.setattr(build_guide, "call_databricks_serving_endpoint", fake_call)

    first = await build_guide.build_step_guide(
        tag="genie_space_setup",
        title="Create Genie Space",
        description="Build Genie over Gold",
        prompt="1. Create a Genie space over gold_sales.",
        assistant="Genie Code",
        project="Retail Analytics",
    )
    second = await build_guide.build_step_guide(
        tag="genie_space_setup",
        title="Create Genie Space",
        description="Build Genie over Gold",
        prompt="1. Create a Genie space over gold_sales.",
        assistant="Genie Code",
        project="Retail Analytics",
    )

    assert first.get("fallback") is None
    assert first["goal"] == "Spin up a clean Genie Space over Gold tables."
    assert first["minutes"] == 8
    assert first["cover"] == ["Open Genie in your workspace", "Attach the two Gold tables"]
    assert first["dont"] == ["Never attach raw bronze tables"]
    assert second == first
    assert len(calls) == 1  # cached on second call


@pytest.mark.asyncio
async def test_build_step_guide_falls_back_cleanly_on_llm_error(monkeypatch):
    build_guide.clear_cache()

    async def broken_call(**_kwargs):
        raise RuntimeError("serving endpoint unreachable")

    monkeypatch.setattr(build_guide, "call_databricks_serving_endpoint", broken_call)

    guide = await build_guide.build_step_guide(
        tag="lakebase_setup",
        title="Deploy Lakebase",
        description="Provision Lakebase",
        prompt="1. Provision a Lakebase instance.\n2. Verify the connection string works.",
    )
    assert guide["fallback"] is True
    assert guide["cover"]


def test_build_guide_route_contract(monkeypatch):
    build_guide.clear_cache()

    async def broken_call(**_kwargs):
        raise RuntimeError("offline")

    monkeypatch.setattr(build_guide, "call_databricks_serving_endpoint", broken_call)

    app = FastAPI()
    app.include_router(routes.router, prefix="/api")
    client = TestClient(app)

    resp = client.post(
        "/api/build/guide",
        json={
            "tag": "bronze_layer_creation",
            "title": "Seed Bronze Data",
            "description": "Generate initial bronze tables",
            "prompt": "1. Generate 500 synthetic orders.\n2. Confirm the table exists in Unity Catalog.",
            "assistant": "Cursor",
            "project": "Supply Chain",
        },
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["ok"] is True
    assert body["guide"]["fallback"] is True
    assert isinstance(body["guide"]["cover"], list) and body["guide"]["cover"]
    assert isinstance(body["guide"]["checks"], list) and body["guide"]["checks"]
