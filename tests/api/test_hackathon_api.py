"""
API tests for the Hackathon feature — full flow, all personas, lifecycle gates,
APP_ADMINS moderation, security, and Lakebase SQL path verification.

Runnable with unittest or pytest:
    env -u DATABRICKS_HOST -u DATABRICKS_TOKEN DATABRICKS_CONFIG_FILE=/dev/null \
        .venv/bin/python -m pytest tests/api/test_hackathon_api.py -c /dev/null -q
"""

import os
import sys
import unittest
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest.mock import patch

# Ensure the dev gate is open and Lakebase is off BEFORE importing the app.
os.environ.setdefault("USE_LAKEBASE", "false")
os.environ.setdefault("DEV_PERSONA_SWITCH", "true")

REPO_ROOT = Path(__file__).resolve().parents[2]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from starlette.testclient import TestClient  # noqa: E402
from app import app  # noqa: E402
from src.backend.api import hackathon as hk_mod  # noqa: E402

client = TestClient(app)


def _persona(email):
    """Headers that make the backend resolve the caller as `email`."""
    return {"x-dev-persona": email}


def _uniq(prefix):
    return f"{prefix}-{uuid.uuid4().hex[:8]}@databricks.com"


def _create_hackathon(organizer, status=None, **overrides):
    body = {"title": "Test Hackathon", **overrides}
    r = client.post("/api/hackathons", json=body, headers=_persona(organizer))
    assert r.status_code == 200, r.text
    hid = r.json()["hackathon_id"]
    if status:
        pr = client.patch(
            f"/api/hackathons/{hid}",
            json={"status": status},
            headers=_persona(organizer),
        )
        assert pr.status_code == 200, pr.text
    return hid


class TestHackathonCrud(unittest.TestCase):
    def test_health(self):
        r = client.get("/health")
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.json()["status"], "healthy")

    def test_list_returns_seed_demo(self):
        r = client.get("/api/hackathons", headers=_persona("anyone@databricks.com"))
        self.assertEqual(r.status_code, 200)
        titles = [h["title"] for h in r.json()]
        self.assertIn("V2V Build-Off 2026", titles)

    def test_create_sets_organizer_role_and_draft_status(self):
        org = _uniq("org")
        hid = _create_hackathon(org, title="Crud Cup")
        r = client.get(f"/api/hackathons/{hid}", headers=_persona(org))
        self.assertEqual(r.status_code, 200)
        d = r.json()
        self.assertEqual(d["title"], "Crud Cup")
        self.assertEqual(d["status"], "draft")
        self.assertEqual(d["your_role"], "organizer")
        self.assertTrue(d["can_manage"])
        self.assertEqual(d["created_by"], org)

    def test_create_persists_rich_fields(self):
        org = _uniq("org")
        hid = _create_hackathon(
            org,
            title="Rich Cup",
            location="NYC",
            venue="WeWork",
            max_participants=50,
            total_prize_pool=10000,
            rules="Be excellent",
            topics=["AI", "Data"],
            hackathon_type="hybrid",
            hide_results_until_completed=True,
        )
        d = client.get(f"/api/hackathons/{hid}", headers=_persona(org)).json()
        self.assertEqual(d["location"], "NYC")
        self.assertEqual(d["venue"], "WeWork")
        self.assertEqual(d["max_participants"], 50)
        self.assertEqual(d["total_prize_pool"], 10000)
        self.assertEqual(d["rules"], "Be excellent")
        self.assertEqual(d["topics"], ["AI", "Data"])
        self.assertTrue(d["hide_results_until_completed"])

    def test_get_missing_hackathon_404(self):
        r = client.get("/api/hackathons/does-not-exist", headers=_persona("a@b.com"))
        self.assertEqual(r.status_code, 404)

    def test_create_requires_title(self):
        r = client.post("/api/hackathons", json={}, headers=_persona("a@databricks.com"))
        self.assertEqual(r.status_code, 422)

    def test_edit_and_delete_hackathon(self):
        org = _uniq("org")
        hid = _create_hackathon(org, status="registration_open", title="Old Title")
        r = client.patch(
            f"/api/hackathons/{hid}",
            json={"title": "New Title", "hide_results_until_completed": True},
            headers=_persona(org),
        )
        self.assertEqual(r.status_code, 200)
        d = client.get(f"/api/hackathons/{hid}", headers=_persona(org)).json()
        self.assertEqual(d["title"], "New Title")
        self.assertTrue(d["hide_results_until_completed"])

        # Non-organizer cannot delete
        r_forbid = client.delete(f"/api/hackathons/{hid}", headers=_persona(_uniq("other")))
        self.assertEqual(r_forbid.status_code, 403)

        # Organizer deletes
        r_del = client.delete(f"/api/hackathons/{hid}", headers=_persona(org))
        self.assertEqual(r_del.status_code, 200)
        self.assertEqual(
            client.get(f"/api/hackathons/{hid}", headers=_persona(org)).status_code, 404
        )


class TestHackathonRolesAndLifecycle(unittest.TestCase):
    def test_non_organizer_cannot_edit(self):
        org = _uniq("org")
        other = _uniq("other")
        hid = _create_hackathon(org, status="registration_open")
        r = client.patch(
            f"/api/hackathons/{hid}",
            json={"status": "in_progress"},
            headers=_persona(other),
        )
        self.assertEqual(r.status_code, 403)

    def test_organizer_advances_and_rolls_back_status(self):
        org = _uniq("org")
        hid = _create_hackathon(org)
        r = client.patch(
            f"/api/hackathons/{hid}",
            json={"status": "registration_open"},
            headers=_persona(org),
        )
        self.assertEqual(r.status_code, 200)
        d = client.get(f"/api/hackathons/{hid}", headers=_persona(org)).json()
        self.assertEqual(d["status"], "registration_open")

        # Roll back to draft
        r2 = client.patch(
            f"/api/hackathons/{hid}",
            json={"status": "draft"},
            headers=_persona(org),
        )
        self.assertEqual(r2.status_code, 200)
        self.assertEqual(
            client.get(f"/api/hackathons/{hid}", headers=_persona(org)).json()["status"],
            "draft",
        )

    def test_invalid_status_rejected(self):
        org = _uniq("org")
        hid = _create_hackathon(org)
        r = client.patch(
            f"/api/hackathons/{hid}",
            json={"status": "bogus"},
            headers=_persona(org),
        )
        self.assertEqual(r.status_code, 400)

    def test_draft_is_private_to_organizer(self):
        org = _uniq("org")
        other = _uniq("part")
        hid = _create_hackathon(org, title="Secret Draft")

        # Other user cannot see draft in list, detail, or results
        list_ids = [h["hackathon_id"] for h in client.get("/api/hackathons", headers=_persona(other)).json()]
        self.assertNotIn(hid, list_ids)
        self.assertEqual(client.get(f"/api/hackathons/{hid}", headers=_persona(other)).status_code, 404)
        self.assertEqual(client.get(f"/api/hackathons/{hid}/results", headers=_persona(other)).status_code, 404)

        # Organizer DOES see it
        org_ids = [h["hackathon_id"] for h in client.get("/api/hackathons", headers=_persona(org)).json()]
        self.assertIn(hid, org_ids)

    def test_other_user_is_participant_when_open(self):
        org = _uniq("org")
        other = _uniq("part")
        hid = _create_hackathon(org, status="registration_open")
        d = client.get(f"/api/hackathons/{hid}", headers=_persona(other)).json()
        self.assertEqual(d["your_role"], "participant")
        self.assertFalse(d["can_manage"])

    def test_lifecycle_phase_gates_enforced(self):
        org = _uniq("org")
        leader = _uniq("leader")
        judge = _uniq("judge")
        voter = _uniq("voter")

        # In draft: cannot create team
        hid = _create_hackathon(org, title="Phase Gate Cup")
        client.post(f"/api/hackathons/{hid}/judges", json={"judge_emails": [judge]}, headers=_persona(org))
        self.assertEqual(
            client.post(f"/api/hackathons/{hid}/teams", json={"name": "Early"}, headers=_persona(leader)).status_code,
            400,
        )

        # Open registration: create team & submit allowed, score & vote blocked
        client.patch(f"/api/hackathons/{hid}", json={"status": "registration_open"}, headers=_persona(org))
        tid = client.post(
            f"/api/hackathons/{hid}/teams", json={"name": "Alpha"}, headers=_persona(leader)
        ).json()["team_id"]
        self.assertEqual(
            client.post(f"/api/hackathons/{hid}/teams/{tid}/submit", json={"title": "App"}, headers=_persona(leader)).status_code,
            200,
        )
        sid = client.get(f"/api/hackathons/{hid}", headers=_persona(org)).json()["submissions"][0]["submission_id"]
        self.assertEqual(
            client.post(f"/api/hackathons/{hid}/submissions/{sid}/score", json={"criteria": {"Innovation": 8}}, headers=_persona(judge)).status_code,
            400,
        )
        self.assertEqual(
            client.post(f"/api/hackathons/{hid}/submissions/{sid}/vote", headers=_persona(voter)).status_code,
            400,
        )

        # Judging: team creation & submission editing blocked; scoring & voting allowed
        client.patch(f"/api/hackathons/{hid}", json={"status": "judging"}, headers=_persona(org))
        self.assertEqual(
            client.post(f"/api/hackathons/{hid}/teams", json={"name": "Late"}, headers=_persona(_uniq("late"))).status_code,
            400,
        )
        self.assertEqual(
            client.post(f"/api/hackathons/{hid}/teams/{tid}/submit", json={"title": "Sneaky Edit"}, headers=_persona(leader)).status_code,
            400,
        )
        self.assertEqual(
            client.post(f"/api/hackathons/{hid}/submissions/{sid}/score", json={"criteria": {"Innovation": 9}}, headers=_persona(judge)).status_code,
            200,
        )
        self.assertEqual(
            client.post(f"/api/hackathons/{hid}/submissions/{sid}/vote", headers=_persona(voter)).status_code,
            200,
        )

        # Completed: scoring & voting locked
        client.patch(f"/api/hackathons/{hid}", json={"status": "completed"}, headers=_persona(org))
        self.assertEqual(
            client.post(f"/api/hackathons/{hid}/submissions/{sid}/score", json={"criteria": {"Innovation": 1}}, headers=_persona(judge)).status_code,
            400,
        )
        self.assertEqual(
            client.post(f"/api/hackathons/{hid}/submissions/{sid}/vote", headers=_persona(voter)).status_code,
            400,
        )


class TestTeams(unittest.TestCase):
    def test_create_and_join_team(self):
        org = _uniq("org")
        leader = _uniq("leader")
        member = _uniq("member")
        hid = _create_hackathon(org, status="registration_open", max_team_size=4)

        r = client.post(
            f"/api/hackathons/{hid}/teams",
            json={"name": "Rockets", "description": "go fast"},
            headers=_persona(leader),
        )
        self.assertEqual(r.status_code, 200, r.text)
        tid = r.json()["team_id"]

        d = client.get(f"/api/hackathons/{hid}", headers=_persona(leader)).json()
        self.assertIn(tid, d["my_team_ids"])
        team = next(t for t in d["teams"] if t["team_id"] == tid)
        self.assertEqual(team["leader_email"], leader)
        self.assertTrue(team["is_mine"])

        r = client.post(f"/api/hackathons/{hid}/teams/{tid}/join", headers=_persona(member))
        self.assertEqual(r.status_code, 200, r.text)
        d = client.get(f"/api/hackathons/{hid}", headers=_persona(member)).json()
        team = next(t for t in d["teams"] if t["team_id"] == tid)
        self.assertEqual(team["member_count"], 2)

    def test_cannot_join_two_teams(self):
        org = _uniq("org")
        user = _uniq("user")
        hid = _create_hackathon(org, status="registration_open")
        client.post(f"/api/hackathons/{hid}/teams", json={"name": "A"}, headers=_persona(user))
        r = client.post(f"/api/hackathons/{hid}/teams", json={"name": "B"}, headers=_persona(user))
        self.assertEqual(r.status_code, 400)

    def test_cannot_join_full_team(self):
        org = _uniq("org")
        leader = _uniq("leader")
        hid = _create_hackathon(org, status="registration_open", max_team_size=1)
        r = client.post(f"/api/hackathons/{hid}/teams", json={"name": "Solo"}, headers=_persona(leader))
        tid = r.json()["team_id"]
        r = client.post(f"/api/hackathons/{hid}/teams/{tid}/join", headers=_persona(_uniq("x")))
        self.assertEqual(r.status_code, 400)

    def test_max_participants_enforced(self):
        org = _uniq("org")
        hid = _create_hackathon(org, status="registration_open", max_participants=2)
        u1, u2, u3 = _uniq("u1"), _uniq("u2"), _uniq("u3")
        tid = client.post(f"/api/hackathons/{hid}/teams", json={"name": "T1"}, headers=_persona(u1)).json()["team_id"]
        self.assertEqual(client.post(f"/api/hackathons/{hid}/teams/{tid}/join", headers=_persona(u2)).status_code, 200)
        # Third participant hits max_participants cap
        self.assertEqual(client.post(f"/api/hackathons/{hid}/teams", json={"name": "T2"}, headers=_persona(u3)).status_code, 400)
        self.assertEqual(client.post(f"/api/hackathons/{hid}/teams/{tid}/join", headers=_persona(u3)).status_code, 400)

    def test_leave_team_promotes_and_cleans_up(self):
        org = _uniq("org")
        leader = _uniq("leader")
        member = _uniq("member")
        hid = _create_hackathon(org, status="registration_open")
        tid = client.post(f"/api/hackathons/{hid}/teams", json={"name": "Crew"}, headers=_persona(leader)).json()["team_id"]
        client.post(f"/api/hackathons/{hid}/teams/{tid}/join", headers=_persona(member))

        # Leader leaves -> member promoted to leader
        r = client.post(f"/api/hackathons/{hid}/teams/{tid}/leave", headers=_persona(leader))
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.json()["new_leader"], member)
        self.assertFalse(r.json()["team_deleted"])

        # Last member leaves without submission -> team deleted
        r2 = client.post(f"/api/hackathons/{hid}/teams/{tid}/leave", headers=_persona(member))
        self.assertEqual(r2.status_code, 200)
        self.assertTrue(r2.json()["team_deleted"])
        self.assertEqual(len(client.get(f"/api/hackathons/{hid}", headers=_persona(org)).json()["teams"]), 0)

    def test_leader_can_remove_member_and_delete_team(self):
        org = _uniq("org")
        leader = _uniq("leader")
        member = _uniq("member")
        hid = _create_hackathon(org, status="registration_open")
        tid = client.post(f"/api/hackathons/{hid}/teams", json={"name": "Crew"}, headers=_persona(leader)).json()["team_id"]
        client.post(f"/api/hackathons/{hid}/teams/{tid}/join", headers=_persona(member))

        # Member cannot remove or delete
        self.assertEqual(
            client.delete(f"/api/hackathons/{hid}/teams/{tid}", headers=_persona(member)).status_code,
            403,
        )
        # Leader removes member
        r = client.delete(f"/api/hackathons/{hid}/teams/{tid}/members/{member}", headers=_persona(leader))
        self.assertEqual(r.status_code, 200)
        # Leader deletes team
        r_del = client.delete(f"/api/hackathons/{hid}/teams/{tid}", headers=_persona(leader))
        self.assertEqual(r_del.status_code, 200)
        self.assertEqual(len(client.get(f"/api/hackathons/{hid}", headers=_persona(org)).json()["teams"]), 0)


class TestSubmissions(unittest.TestCase):
    def _setup_team(self, **hk_overrides):
        org = _uniq("org")
        leader = _uniq("leader")
        hid = _create_hackathon(org, status="registration_open", **hk_overrides)
        tid = client.post(
            f"/api/hackathons/{hid}/teams", json={"name": "T"}, headers=_persona(leader)
        ).json()["team_id"]
        return org, leader, hid, tid

    def test_leader_submits_project(self):
        org, leader, hid, tid = self._setup_team()
        r = client.post(
            f"/api/hackathons/{hid}/teams/{tid}/submit",
            json={"title": "Rocket App", "repo_url": "https://github.com/x/y"},
            headers=_persona(leader),
        )
        self.assertEqual(r.status_code, 200, r.text)
        d = client.get(f"/api/hackathons/{hid}", headers=_persona(leader)).json()
        self.assertEqual(len(d["submissions"]), 1)
        self.assertEqual(d["submissions"][0]["title"], "Rocket App")

    def test_non_leader_cannot_submit(self):
        org, leader, hid, tid = self._setup_team()
        r = client.post(
            f"/api/hackathons/{hid}/teams/{tid}/submit",
            json={"title": "Sneaky"},
            headers=_persona(_uniq("other")),
        )
        self.assertEqual(r.status_code, 403)

    def test_submit_is_idempotent_update(self):
        org, leader, hid, tid = self._setup_team()
        client.post(f"/api/hackathons/{hid}/teams/{tid}/submit", json={"title": "v1"}, headers=_persona(leader))
        client.post(f"/api/hackathons/{hid}/teams/{tid}/submit", json={"title": "v2"}, headers=_persona(leader))
        d = client.get(f"/api/hackathons/{hid}", headers=_persona(leader)).json()
        self.assertEqual(len(d["submissions"]), 1)
        self.assertEqual(d["submissions"][0]["title"], "v2")

    def test_submit_enforces_deadline_and_min_team_size(self):
        past = (datetime.now(timezone.utc) - timedelta(hours=1)).isoformat()
        _, leader, hid, tid = self._setup_team(submission_deadline=past)
        r = client.post(
            f"/api/hackathons/{hid}/teams/{tid}/submit",
            json={"title": "Too Late"},
            headers=_persona(leader),
        )
        self.assertEqual(r.status_code, 400)
        self.assertIn("deadline", r.json()["detail"].lower())

        # Min team size check
        _, leader2, hid2, tid2 = self._setup_team(min_team_size=2, max_team_size=4)
        r2 = client.post(
            f"/api/hackathons/{hid2}/teams/{tid2}/submit",
            json={"title": "Too Small"},
            headers=_persona(leader2),
        )
        self.assertEqual(r2.status_code, 400)
        self.assertIn("at least 2", r2.json()["detail"])

    def test_submit_rejects_javascript_urls(self):
        _, leader, hid, tid = self._setup_team()
        r = client.post(
            f"/api/hackathons/{hid}/teams/{tid}/submit",
            json={"title": "XSS", "demo_url": "javascript:alert(1)"},
            headers=_persona(leader),
        )
        self.assertEqual(r.status_code, 422)


class TestJudgeSelectorAndConflicts(unittest.TestCase):
    def test_bulk_assign_normalizes_and_dedupes(self):
        org = _uniq("org")
        hid = _create_hackathon(org)
        r = client.post(
            f"/api/hackathons/{hid}/judges",
            json={
                "judge_emails": [
                    "  Judge.One@Databricks.com  ",
                    "judge.two@databricks.com",
                    "judge.two@databricks.com",
                ]
            },
            headers=_persona(org),
        )
        self.assertEqual(r.status_code, 200, r.text)
        self.assertEqual(r.json()["added"], 2)
        d = client.get(f"/api/hackathons/{hid}", headers=_persona(org)).json()
        emails = sorted(j["email"] for j in d["judges"])
        self.assertEqual(emails, ["judge.one@databricks.com", "judge.two@databricks.com"])

    def test_organizer_cannot_self_assign(self):
        org = _uniq("org")
        hid = _create_hackathon(org)
        r = client.post(
            f"/api/hackathons/{hid}/judges", json={"judge_emails": [org]}, headers=_persona(org)
        )
        self.assertEqual(r.status_code, 400)

    def test_organizer_filtered_from_mixed_payload(self):
        org = _uniq("org")
        hid = _create_hackathon(org)
        r = client.post(
            f"/api/hackathons/{hid}/judges",
            json={"judge_emails": [org, "real.judge@databricks.com"]},
            headers=_persona(org),
        )
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.json()["added"], 1)

    def test_non_organizer_cannot_assign(self):
        org = _uniq("org")
        hid = _create_hackathon(org)
        r = client.post(
            f"/api/hackathons/{hid}/judges",
            json={"judge_emails": ["x@y.com"]},
            headers=_persona(_uniq("rando")),
        )
        self.assertEqual(r.status_code, 403)

    def test_remove_judge(self):
        org = _uniq("org")
        hid = _create_hackathon(org)
        client.post(
            f"/api/hackathons/{hid}/judges",
            json={"judge_emails": ["j1@databricks.com", "j2@databricks.com"]},
            headers=_persona(org),
        )
        r = client.delete(f"/api/hackathons/{hid}/judges/j1@databricks.com", headers=_persona(org))
        self.assertEqual(r.status_code, 200)
        d = client.get(f"/api/hackathons/{hid}", headers=_persona(org)).json()
        self.assertEqual([j["email"] for j in d["judges"]], ["j2@databricks.com"])

    def test_non_organizer_cannot_remove(self):
        org = _uniq("org")
        hid = _create_hackathon(org)
        client.post(
            f"/api/hackathons/{hid}/judges",
            json={"judge_emails": ["j1@databricks.com"]},
            headers=_persona(org),
        )
        r = client.delete(
            f"/api/hackathons/{hid}/judges/j1@databricks.com",
            headers=_persona(_uniq("rando")),
        )
        self.assertEqual(r.status_code, 403)

    def test_candidates_exclude_organizer_and_assigned(self):
        org = _uniq("org")
        hid = _create_hackathon(org)
        r = client.get(f"/api/hackathons/{hid}/judge-candidates", headers=_persona(org))
        self.assertEqual(r.status_code, 200)
        self.assertIn("candidates", r.json())
        self.assertNotIn(org, [c["email"] for c in r.json()["candidates"]])

    def test_candidates_organizer_only(self):
        org = _uniq("org")
        hid = _create_hackathon(org)
        r = client.get(f"/api/hackathons/{hid}/judge-candidates", headers=_persona(_uniq("x")))
        self.assertEqual(r.status_code, 403)

    def test_conflict_of_interest_between_judges_and_teams(self):
        org = _uniq("org")
        judge = _uniq("judge")
        player = _uniq("player")
        hid = _create_hackathon(org, status="registration_open")
        client.post(f"/api/hackathons/{hid}/judges", json={"judge_emails": [judge]}, headers=_persona(org))

        # Assigned judge cannot create a team
        r = client.post(f"/api/hackathons/{hid}/teams", json={"name": "Conflict"}, headers=_persona(judge))
        self.assertEqual(r.status_code, 400)

        # Player creates a team -> judge cannot join it, and player cannot be assigned as judge
        tid = client.post(f"/api/hackathons/{hid}/teams", json={"name": "Fair"}, headers=_persona(player)).json()["team_id"]
        self.assertEqual(
            client.post(f"/api/hackathons/{hid}/teams/{tid}/join", headers=_persona(judge)).status_code,
            400,
        )
        r_assign = client.post(
            f"/api/hackathons/{hid}/judges", json={"judge_emails": [player]}, headers=_persona(org)
        )
        self.assertEqual(r_assign.status_code, 400)
        self.assertIn(player, r_assign.json()["detail"])


class TestJudgingAndScoring(unittest.TestCase):
    def _setup_scored(self):
        org = _uniq("org")
        leader = _uniq("leader")
        judge = _uniq("judge")
        hid = _create_hackathon(
            org, status="in_progress", judging_criteria=["Innovation", "Technical"]
        )
        tid = client.post(
            f"/api/hackathons/{hid}/teams", json={"name": "T"}, headers=_persona(leader)
        ).json()["team_id"]
        client.post(
            f"/api/hackathons/{hid}/teams/{tid}/submit", json={"title": "Proj"}, headers=_persona(leader)
        )
        client.post(f"/api/hackathons/{hid}/judges", json={"judge_emails": [judge]}, headers=_persona(org))
        d = client.get(f"/api/hackathons/{hid}", headers=_persona(org)).json()
        sid = d["submissions"][0]["submission_id"]
        return org, leader, judge, hid, sid

    def test_judge_scores_submission_and_feedback_surfaces_on_results(self):
        org, leader, judge, hid, sid = self._setup_scored()
        r = client.post(
            f"/api/hackathons/{hid}/submissions/{sid}/score",
            json={
                "criteria": {"Innovation": 9, "Technical": 7},
                "feedback": "Great demo and clean pipeline.",
                "ai_assisted": True,
            },
            headers=_persona(judge),
        )
        self.assertEqual(r.status_code, 200, r.text)
        self.assertEqual(r.json()["overall"], 8.0)

        res = client.get(f"/api/hackathons/{hid}/results", headers=_persona(leader)).json()
        row = res["results"][0]
        self.assertEqual(len(row["feedback_items"]), 1)
        self.assertEqual(row["feedback_items"][0]["feedback"], "Great demo and clean pipeline.")
        self.assertTrue(row["feedback_items"][0]["ai_assisted"])
        self.assertEqual(row["ai_assisted_count"], 1)

    def test_non_judge_cannot_score(self):
        org, leader, judge, hid, sid = self._setup_scored()
        r = client.post(
            f"/api/hackathons/{hid}/submissions/{sid}/score",
            json={"criteria": {"Innovation": 5, "Technical": 5}},
            headers=_persona(_uniq("rando")),
        )
        self.assertEqual(r.status_code, 403)

    def test_score_is_clamped_0_10(self):
        org, leader, judge, hid, sid = self._setup_scored()
        r = client.post(
            f"/api/hackathons/{hid}/submissions/{sid}/score",
            json={"criteria": {"Innovation": 99, "Technical": -5}},
            headers=_persona(judge),
        )
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.json()["overall"], 5.0)

    def test_rescore_updates_not_duplicates(self):
        org, leader, judge, hid, sid = self._setup_scored()
        client.post(
            f"/api/hackathons/{hid}/submissions/{sid}/score",
            json={"criteria": {"Innovation": 1, "Technical": 1}},
            headers=_persona(judge),
        )
        client.post(
            f"/api/hackathons/{hid}/submissions/{sid}/score",
            json={"criteria": {"Innovation": 10, "Technical": 10}},
            headers=_persona(judge),
        )
        res = client.get(f"/api/hackathons/{hid}/results", headers=_persona(org)).json()
        row = res["results"][0]
        self.assertEqual(row["judge_count"], 1)
        self.assertEqual(row["avg_score"], 10.0)


class TestVotingAndResultsReveal(unittest.TestCase):
    def _setup_submission(self, **hk_overrides):
        org = _uniq("org")
        leader = _uniq("leader")
        hid = _create_hackathon(org, status="in_progress", **hk_overrides)
        tid = client.post(
            f"/api/hackathons/{hid}/teams", json={"name": "T"}, headers=_persona(leader)
        ).json()["team_id"]
        client.post(
            f"/api/hackathons/{hid}/teams/{tid}/submit", json={"title": "Proj"}, headers=_persona(leader)
        )
        d = client.get(f"/api/hackathons/{hid}", headers=_persona(org)).json()
        return org, leader, hid, d["submissions"][0]["submission_id"]

    def test_vote_toggles(self):
        org, _, hid, sid = self._setup_submission()
        voter = _uniq("voter")
        r1 = client.post(f"/api/hackathons/{hid}/submissions/{sid}/vote", headers=_persona(voter))
        self.assertEqual(r1.status_code, 200)
        self.assertTrue(r1.json()["voted"])
        self.assertEqual(r1.json()["vote_count"], 1)
        r2 = client.post(f"/api/hackathons/{hid}/submissions/{sid}/vote", headers=_persona(voter))
        self.assertFalse(r2.json()["voted"])
        self.assertEqual(r2.json()["vote_count"], 0)

    def test_results_rank_by_score_then_votes(self):
        org, _, hid, sid = self._setup_submission()
        client.post(f"/api/hackathons/{hid}/submissions/{sid}/vote", headers=_persona(_uniq("v")))
        res = client.get(f"/api/hackathons/{hid}/results", headers=_persona(org)).json()
        self.assertEqual(res["results"][0]["rank"], 1)
        self.assertEqual(res["results"][0]["vote_count"], 1)

    def test_voting_disabled_rejected(self):
        org, _, hid, sid = self._setup_submission(has_voting=False)
        r = client.post(f"/api/hackathons/{hid}/submissions/{sid}/vote", headers=_persona(_uniq("v")))
        self.assertEqual(r.status_code, 400)

    def test_hide_results_until_completed(self):
        org, leader, hid, _ = self._setup_submission(hide_results_until_completed=True)
        # Participant sees hidden empty results before Completed
        p_res = client.get(f"/api/hackathons/{hid}/results", headers=_persona(leader)).json()
        self.assertTrue(p_res["results_hidden"])
        self.assertEqual(p_res["results"], [])

        # Organizer sees preview
        o_res = client.get(f"/api/hackathons/{hid}/results", headers=_persona(org)).json()
        self.assertTrue(o_res["results_hidden"])
        self.assertTrue(o_res["can_manage"])
        self.assertEqual(len(o_res["results"]), 1)

        # Once Completed, everyone sees results
        client.patch(f"/api/hackathons/{hid}", json={"status": "completed"}, headers=_persona(org))
        p_after = client.get(f"/api/hackathons/{hid}/results", headers=_persona(leader)).json()
        self.assertFalse(p_after["results_hidden"])
        self.assertEqual(len(p_after["results"]), 1)


class TestAdminAndSecurity(unittest.TestCase):
    def test_app_admins_can_moderate_and_delete(self):
        org = _uniq("org")
        admin = _uniq("admin")
        hid = _create_hackathon(org, title="Admin Target")

        with patch.dict(os.environ, {"APP_ADMINS": f"{admin}, other.admin@databricks.com"}):
            # Admin can see private draft
            d = client.get(f"/api/hackathons/{hid}", headers=_persona(admin))
            self.assertEqual(d.status_code, 200)
            self.assertTrue(d.json()["can_manage"])
            self.assertTrue(d.json()["is_admin"])

            # Admin can edit and delete
            self.assertEqual(
                client.patch(f"/api/hackathons/{hid}", json={"status": "registration_open"}, headers=_persona(admin)).status_code,
                200,
            )
            self.assertEqual(
                client.delete(f"/api/hackathons/{hid}", headers=_persona(admin)).status_code,
                200,
            )

    def test_mixed_case_sso_email_matches_without_changing_resolve_user(self):
        org = _uniq("org")
        hid = _create_hackathon(org, status="in_progress")
        leader = _uniq("leader")
        tid = client.post(f"/api/hackathons/{hid}/teams", json={"name": "Mix"}, headers=_persona(leader)).json()["team_id"]
        client.post(f"/api/hackathons/{hid}/teams/{tid}/submit", json={"title": "Proj"}, headers=_persona(leader))
        judge_lower = f"jane.judge-{uuid.uuid4().hex[:6]}@databricks.com"
        judge_mixed = judge_lower.replace("jane.judge", "Jane.Judge").replace("databricks", "Databricks")
        client.post(f"/api/hackathons/{hid}/judges", json={"judge_emails": [judge_lower]}, headers=_persona(org))

        # Disable dev persona override so X-Forwarded-Email header is used directly
        with patch.object(hk_mod, "_dev_auth_enabled", return_value=False):
            d = client.get(
                f"/api/hackathons/{hid}",
                headers={"x-forwarded-email": judge_mixed},
            )
            self.assertEqual(d.status_code, 200)
            self.assertEqual(d.json()["your_role"], "judge")

            # Verify external _resolve_user still preserves exact header casing
            class _FakeReq:
                headers = {"x-forwarded-email": judge_mixed}

            self.assertEqual(hk_mod._resolve_user(_FakeReq()), judge_mixed)

    def test_dev_auth_locked_down_in_production_runtime(self):
        with patch.dict(os.environ, {"DEV_PERSONA_SWITCH": "true", "DATABRICKS_APP_NAME": "mcp-prod"}):
            self.assertFalse(hk_mod._dev_auth_enabled())
        with patch.dict(os.environ, {"DEV_PERSONA_SWITCH": "true", "DATABRICKS_CLIENT_ID": "sp-123"}):
            self.assertFalse(hk_mod._dev_auth_enabled())
        with patch.object(hk_mod, "is_lakebase_configured", return_value=True):
            with patch.dict(os.environ, {"DEV_PERSONA_SWITCH": "true"}):
                self.assertFalse(hk_mod._dev_auth_enabled())

    def test_validation_guards(self):
        org = _uniq("org")
        # min_team_size > max_team_size rejected
        r = client.post(
            "/api/hackathons",
            json={"title": "Bad Bounds", "min_team_size": 5, "max_team_size": 2},
            headers=_persona(org),
        )
        self.assertEqual(r.status_code, 422)

        # Empty timestamp coerced to None
        r2 = client.post(
            "/api/hackathons",
            json={"title": "Empty Dates", "start_date": "", "submission_deadline": "  "},
            headers=_persona(org),
        )
        self.assertEqual(r2.status_code, 200)
        d = client.get(f"/api/hackathons/{r2.json()['hackathon_id']}", headers=_persona(org)).json()
        self.assertIsNone(d["start_date"])
        self.assertIsNone(d["submission_deadline"])


class TestDevPersona(unittest.TestCase):
    def test_persona_config_enabled_in_test_env(self):
        r = client.get("/api/hackathons/dev/persona-config")
        self.assertEqual(r.status_code, 200)
        d = r.json()
        self.assertTrue(d["enabled"])
        self.assertGreater(len(d["personas"]), 0)

    def test_persona_header_changes_identity(self):
        r = client.get(
            "/api/hackathons/dev/persona-config",
            headers=_persona("specific.user@databricks.com"),
        )
        self.assertEqual(r.json()["current"], "specific.user@databricks.com")


class TestLakebaseSqlPath(unittest.TestCase):
    """Exercise the Lakebase SQL branch directly using mocked execute_query/execute_insert."""

    def setUp(self):
        hk_mod._reset_tables_ready()

    def tearDown(self):
        hk_mod._reset_tables_ready()

    def test_ensure_tables_runs_once_and_caches(self):
        executed_sql = []

        def fake_insert(sql, params=None):
            executed_sql.append(sql)
            return True

        with patch.object(hk_mod, "LAKEBASE_AVAILABLE", True), \
             patch.object(hk_mod, "is_lakebase_configured", return_value=True), \
             patch.object(hk_mod, "get_schema", return_value="test_schema"), \
             patch.object(hk_mod, "execute_insert", side_effect=fake_insert):
            s1 = hk_mod._ensure_tables()
            count_after_first = len(executed_sql)
            s2 = hk_mod._ensure_tables()
            self.assertEqual(s1, "test_schema")
            self.assertEqual(s2, "test_schema")
            self.assertEqual(count_after_first, len(hk_mod._DDL_STATEMENTS))
            self.assertEqual(len(executed_sql), count_after_first)

    def test_write_failure_raises_503_fail_closed(self):
        def fake_insert(sql, params=None):
            # Allow DDL statements, fail actual INSERT
            if sql.strip().upper().startswith(("CREATE", "ALTER")):
                return True
            return False

        with patch.object(hk_mod, "LAKEBASE_AVAILABLE", True), \
             patch.object(hk_mod, "is_lakebase_configured", return_value=True), \
             patch.object(hk_mod, "get_schema", return_value="test_schema"), \
             patch.object(hk_mod, "execute_insert", side_effect=fake_insert):
            r = client.post(
                "/api/hackathons",
                json={"title": "Will Fail"},
                headers={"x-forwarded-email": "org@databricks.com"},
            )
            self.assertEqual(r.status_code, 503)

    def test_list_hackathons_uses_batched_queries_no_n_plus_1(self):
        queries = []
        now = datetime.now(timezone.utc)
        fake_hackathons = [
            {
                "hackathon_id": f"h-{i}",
                "title": f"Cup {i}",
                "short_description": "",
                "description": "",
                "status": "registration_open",
                "hackathon_type": "online",
                "prize_description": "",
                "has_voting": True,
                "hide_results_until_completed": False,
                "created_by": "org@databricks.com",
                "created_at": now,
            }
            for i in range(10)
        ]

        def fake_query(sql, params=None):
            queries.append(sql)
            if "FROM test_schema.hackathons" in sql:
                return fake_hackathons
            if "FROM test_schema.hackathon_teams" in sql:
                return [{"hackathon_id": "h-0", "cnt": 3}]
            if "FROM test_schema.hackathon_submissions" in sql:
                return [{"hackathon_id": "h-0", "cnt": 2}]
            if "FROM test_schema.hackathon_judges" in sql:
                return [{"hackathon_id": "h-1"}]
            return []

        with patch.object(hk_mod, "LAKEBASE_AVAILABLE", True), \
             patch.object(hk_mod, "is_lakebase_configured", return_value=True), \
             patch.object(hk_mod, "get_schema", return_value="test_schema"), \
             patch.object(hk_mod, "execute_insert", return_value=True), \
             patch.object(hk_mod, "execute_query", side_effect=fake_query):
            r = client.get("/api/hackathons", headers={"x-forwarded-email": "judge@databricks.com"})
            self.assertEqual(r.status_code, 200)
            body = r.json()
            self.assertEqual(len(body), 10)
            # Constant 4 SELECT queries regardless of hackathon count
            self.assertEqual(len(queries), 4)
            self.assertEqual(body[0]["team_count"], 3)
            self.assertEqual(body[0]["submission_count"], 2)
            self.assertEqual(body[1]["your_role"], "judge")

    def test_delete_hackathon_cascades_all_7_tables(self):
        deletes = []

        def fake_insert(sql, params=None):
            if sql.strip().upper().startswith("DELETE"):
                deletes.append(sql)
            return True

        def fake_query(sql, params=None):
            if "FROM test_schema.hackathons" in sql:
                return [{"hackathon_id": "h-del", "title": "Del", "created_by": "org@databricks.com", "status": "draft"}]
            return []

        with patch.object(hk_mod, "LAKEBASE_AVAILABLE", True), \
             patch.object(hk_mod, "is_lakebase_configured", return_value=True), \
             patch.object(hk_mod, "get_schema", return_value="test_schema"), \
             patch.object(hk_mod, "execute_insert", side_effect=fake_insert), \
             patch.object(hk_mod, "execute_query", side_effect=fake_query):
            r = client.delete("/api/hackathons/h-del", headers={"x-forwarded-email": "org@databricks.com"})
            self.assertEqual(r.status_code, 200)
            self.assertEqual(len(deletes), 7)


class TestFullJourney(unittest.TestCase):
    """The complete organizer -> participant -> judge -> voter -> results flow."""

    def test_end_to_end(self):
        organizer = _uniq("organizer")
        leader = _uniq("leader")
        judge = _uniq("judge")
        voter = _uniq("voter")

        # 1. Organizer creates + opens registration
        hid = _create_hackathon(
            organizer,
            status="registration_open",
            title="Journey Cup",
            judging_criteria=["Innovation", "Impact"],
        )

        # 2. Organizer assigns a judge
        ja = client.post(
            f"/api/hackathons/{hid}/judges",
            json={"judge_emails": [judge]},
            headers=_persona(organizer),
        )
        self.assertEqual(ja.json()["added"], 1)

        # 3. Participant forms a team + submits
        tid = client.post(
            f"/api/hackathons/{hid}/teams",
            json={"name": "Journey Team"},
            headers=_persona(leader),
        ).json()["team_id"]
        client.post(
            f"/api/hackathons/{hid}/teams/{tid}/submit",
            json={"title": "Journey Project", "repo_url": "https://github.com/a/b"},
            headers=_persona(leader),
        )

        # 4. Advance to judging; judge scores + voter votes
        client.patch(f"/api/hackathons/{hid}", json={"status": "judging"}, headers=_persona(organizer))
        d_judge = client.get(f"/api/hackathons/{hid}", headers=_persona(judge)).json()
        self.assertEqual(d_judge["your_role"], "judge")
        sid = d_judge["submissions"][0]["submission_id"]
        client.post(
            f"/api/hackathons/{hid}/submissions/{sid}/score",
            json={"criteria": {"Innovation": 8, "Impact": 6}, "feedback": "nice"},
            headers=_persona(judge),
        )
        client.post(f"/api/hackathons/{hid}/submissions/{sid}/vote", headers=_persona(voter))

        # 5. Complete & verify results
        client.patch(f"/api/hackathons/{hid}", json={"status": "completed"}, headers=_persona(organizer))
        res = client.get(f"/api/hackathons/{hid}/results", headers=_persona(organizer)).json()
        top = res["results"][0]
        self.assertEqual(top["title"], "Journey Project")
        self.assertEqual(top["avg_score"], 7.0)
        self.assertEqual(top["judge_count"], 1)
        self.assertEqual(top["vote_count"], 1)
        self.assertEqual(top["rank"], 1)
        self.assertEqual(top["feedback_items"][0]["feedback"], "nice")


if __name__ == "__main__":
    unittest.main(verbosity=2)
