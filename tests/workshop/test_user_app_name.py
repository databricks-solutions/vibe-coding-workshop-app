"""Per-user app name: one derivation shared by every route that reports it."""

import asyncio
import json

import pytest

from src.backend.api import routes
from src.backend.workshop.naming import derive_user_app_name, user_part

EMAIL = "jane.doe@databricks.com"


def test_normal_email():
    assert derive_user_app_name(EMAIL, "Fleet Ops") == "jane-d-fleet-ops"


def test_no_last_name():
    assert derive_user_app_name("jane@databricks.com", "Fleet Ops") == "jane-fleet-ops"


def test_no_email():
    assert derive_user_app_name(None, "Fleet Ops") == "user-fleet-ops"
    assert derive_user_app_name("", "Fleet Ops") == "user-fleet-ops"


def test_no_use_case():
    assert derive_user_app_name(EMAIL, None) == "jane-d-vibe-coding"
    assert derive_user_app_name(EMAIL, "  ") == "jane-d-vibe-coding"
    assert derive_user_app_name(EMAIL, "!!!") == "jane-d-vibe-coding"


def test_long_use_case_is_cut_to_26_without_trailing_hyphen():
    name = derive_user_app_name(EMAIL, "Predictive maintenance for fleet vehicles")
    assert len(name) <= 26
    assert not name.endswith("-")
    assert name == "jane-d-predictive-maintena"
    # A cut that lands on a hyphen drops it.
    cut = derive_user_app_name(EMAIL, "abcdefghijklmnopqrstuvwxyz")
    assert cut == "jane-d-abcdefghijklmnopqrs"
    landing = derive_user_app_name(EMAIL, "abcdefghijklmnopqr stuv")
    assert landing == "jane-d-abcdefghijklmnopqr"
    assert not landing.endswith("-")


def test_punctuation_in_use_case():
    assert derive_user_app_name(EMAIL, "  Sales & Ops: Q4!! ") == "jane-d-sales-ops-q4"


def test_user_part_separators():
    assert user_part(EMAIL, "_") == "jane_d"
    assert user_part(EMAIL, "-") == "jane-d"
    assert user_part(None, "-") == "user"


# --- both routes agree for one session ---------------------------------------


def _install_fakes(monkeypatch, row, stored=None):
    row = dict(row, session_parameters=json.dumps(stored or {}))
    writes = []

    def fake_query(sql, params=None):
        return [dict(row)]

    monkeypatch.setattr(routes, "get_schema", lambda: "s")
    monkeypatch.setattr(routes, "execute_query", fake_query)
    monkeypatch.setattr(routes, "execute_insert", lambda sql, params=None: writes.append(params))
    monkeypatch.setattr(routes, "get_workshop_parameters_sync", lambda: {})

    async def no_globals(response):
        return []

    monkeypatch.setattr(routes, "get_workshop_parameters", no_globals)
    return writes


def _route_value(session_id="sid"):
    from fastapi import Response

    out = asyncio.run(routes.get_session_parameters(session_id, Response()))
    return {p.param_key: p.param_value for p in out}.get("user_app_name")


ROW = {"created_by": EMAIL, "use_case_label": None, "use_case": "Fleet Ops", "workshop_level": "builder"}


def test_both_routes_return_the_same_value(monkeypatch):
    _install_fakes(monkeypatch, ROW)
    effective = routes.get_effective_workshop_parameters("sid")["user_app_name"]
    assert effective == "jane-d-fleet-ops"
    assert _route_value() == effective


def test_fallback_route_honours_the_use_case(monkeypatch):
    _install_fakes(monkeypatch, ROW)
    # Force the effective path to miss the name so the route's own fallback runs.
    monkeypatch.setattr(routes, "get_effective_workshop_parameters", lambda sid=None: {})
    assert _route_value() == "jane-d-fleet-ops"


def test_stored_name_is_left_alone(monkeypatch):
    writes = _install_fakes(monkeypatch, ROW, {"user_app_name": "custom-name"})
    assert routes.get_effective_workshop_parameters("sid")["user_app_name"] == "custom-name"
    assert not any("user_app_name" in (w[0] if w else "") for w in writes)


def test_stored_name_over_30_is_rederived_and_persisted(monkeypatch):
    stored = {"user_app_name": "jane-d-" + "x" * 30, "use_case_slug": "keep-me"}
    writes = _install_fakes(monkeypatch, ROW, stored)
    assert routes.get_effective_workshop_parameters("sid")["user_app_name"] == "jane-d-fleet-ops"
    assert any(json.loads(w[0]).get("user_app_name") == "jane-d-fleet-ops" for w in writes)


def test_stored_name_of_30_is_kept(monkeypatch):
    keep = "a" * 30
    _install_fakes(monkeypatch, ROW, {"user_app_name": keep})
    assert routes.get_effective_workshop_parameters("sid")["user_app_name"] == keep


def test_no_use_case_serves_the_fallback_without_persisting(monkeypatch):
    row = dict(ROW, use_case=None)
    writes = _install_fakes(monkeypatch, row)
    assert routes.get_effective_workshop_parameters("sid")["user_app_name"] == "jane-d-vibe-coding"
    assert writes == []
    assert _route_value() == "jane-d-vibe-coding"


def _persisted_app_names(writes):
    return [json.loads(w[0])["user_app_name"] for w in writes if "user_app_name" in json.loads(w[0])]


@pytest.mark.parametrize("level", ["accelerator", "genie-accelerator"])
def test_accelerator_no_use_case_serves_fallback_without_persisting_app_name(monkeypatch, level):
    # _suffix is the lakehouse schema here (always set), so it must not gate the app name.
    writes = _install_fakes(monkeypatch, dict(ROW, use_case=None, workshop_level=level))
    assert routes.get_effective_workshop_parameters("sid")["user_app_name"] == "jane-d-vibe-coding"
    assert _persisted_app_names(writes) == []


@pytest.mark.parametrize("level", ["accelerator", "genie-accelerator"])
def test_accelerator_with_use_case_persists_app_name(monkeypatch, level):
    writes = _install_fakes(monkeypatch, dict(ROW, workshop_level=level))
    assert routes.get_effective_workshop_parameters("sid")["user_app_name"] == "jane-d-fleet-ops"
    assert _persisted_app_names(writes) == ["jane-d-fleet-ops"]


def test_use_case_chosen_later_derives_and_persists(monkeypatch):
    writes = _install_fakes(monkeypatch, dict(ROW, use_case=None))
    assert routes.get_effective_workshop_parameters("sid")["user_app_name"] == "jane-d-vibe-coding"
    assert writes == []
    writes = _install_fakes(monkeypatch, ROW)
    assert routes.get_effective_workshop_parameters("sid")["user_app_name"] == "jane-d-fleet-ops"
    assert json.loads(writes[0][0])["user_app_name"] == "jane-d-fleet-ops"


def test_long_stored_name_with_no_use_case_uses_fallback_unpersisted(monkeypatch):
    row = dict(ROW, use_case=None)
    writes = _install_fakes(monkeypatch, row, {"user_app_name": "x" * 31})
    assert routes.get_effective_workshop_parameters("sid")["user_app_name"] == "jane-d-vibe-coding"
    assert writes == []
