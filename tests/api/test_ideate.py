"""
API tests for Ideate's structured steps and the submit-to-catalog endpoint.

Runnable with the Python stdlib (no pytest required):

    USE_LAKEBASE=false DEV_PERSONA_SWITCH=true python3 -m unittest tests.api.test_ideate -v

The LLM and Lakebase accessors are monkeypatched on `src.backend.api.ideate`,
so no Databricks connectivity is needed.
"""

import asyncio
import json
import os
import sys
import unittest
from pathlib import Path

os.environ.setdefault("USE_LAKEBASE", "false")
os.environ.setdefault("DEV_PERSONA_SWITCH", "true")

REPO_ROOT = Path(__file__).resolve().parents[2]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from src.backend.api import ideate  # noqa: E402
from src.backend.api import ideate_ideas as ideas  # noqa: E402


IMPACT = {
    "driver": "time_saved",
    "driver_label": "Faster swap decisions per event",
    "scope": "Crew schedulers at one hub",
    "questions": [
        {"key": "baseline_minutes", "question": "How long today?", "unit": "minutes",
         "options": [{"label": "15 to 30 minutes", "value": 22.5}, {"label": "30 to 45 minutes", "value": 37.5}],
         "estimate": {"label": "About 37 minutes", "value": 37.5}, "why": "Typical IROP swap"},
        {"key": "target_minutes", "question": "How long after?", "unit": "minutes",
         "options": [{"label": "Under 5", "value": 3}, {"label": "About 10", "value": 10}]},
        {"key": "bogus_key", "question": "Ignored?", "unit": "minutes",
         "options": [{"label": "a", "value": 1}, {"label": "b", "value": 2}]},
        {"key": "events_per_day", "question": "How often?", "unit": "furlongs",
         "options": [{"label": "A few", "value": 3}, {"label": "Bad", "value": "x"}, {"label": "Many", "value": 10}]},
    ],
    "assumed": [
        {"key": "hourly_rate", "label": "Loaded hourly rate", "value": 45, "unit": "$/hour"},
        {"key": "baseline_minutes", "label": "dup of an asked key", "value": 1},
    ],
    "cost": {"data_gb_per_day": 0.5, "refresh": "frequent", "transforms": "medium", "users": 10, "hours_per_day": 99},
}


class TestNormalize(unittest.TestCase):
    def test_impact_keeps_valid_questions_and_clamps_cost(self):
        out = ideate._normalize("impact", IMPACT)
        self.assertEqual(out["driver"], "time_saved")
        self.assertEqual([q["key"] for q in out["questions"]], ["baseline_minutes", "target_minutes", "events_per_day"])
        events = out["questions"][2]
        self.assertEqual(events["unit"], "units")
        self.assertEqual([o["value"] for o in events["options"]], [3.0, 10.0])
        self.assertEqual(out["questions"][1]["estimate"]["value"], 10.0)
        self.assertEqual([a["key"] for a in out["assumed"]], ["hourly_rate"])
        self.assertEqual(out["cost"]["hoursPerDay"], 24)
        self.assertEqual(out["cost"]["refresh"], "frequent")

    def test_impact_rejects_unknown_driver_or_too_few_questions(self):
        self.assertIsNone(ideate._normalize("impact", {**IMPACT, "driver": "vibes"}))
        self.assertIsNone(ideate._normalize("impact", {**IMPACT, "questions": IMPACT["questions"][:1]}))

    def test_summary_maps_to_camel_case(self):
        out = ideate._normalize("summary", {
            "subtitle": "s", "what_we_build": "w", "problem_today": "p",
            "metric": {"label": "Time to swap", "today": "30 to 45 minutes", "target": "within minutes"},
            "workflow_steps": ["a", "b", "c", "d", "e"],
            "stack": {"data": "Sample data", "serve": ""},
            "risks": [{"risk": "r", "guard": "g"}, "junk"],
            "next_steps": ["1", "2", "3"], "decision": "d",
        })
        self.assertEqual(out["problemToday"], "p")
        self.assertEqual(len(out["workflowSteps"]), 4)
        self.assertEqual(out["stack"]["serve"], "Not needed")
        self.assertEqual(out["risks"], [{"risk": "r", "guard": "g"}])
        self.assertIsNone(ideate._normalize("summary", {"subtitle": "only"}))

    def test_spark_is_specific_and_drops_duplicate_alternatives(self):
        out = ideate._normalize("spark", {
            "title": "t", "statement": "s", "industry": "Airlines",
            "industry_alternatives": ["airlines", "Airports"], "catalog_industry": "travel",
        })
        self.assertEqual(out["industryAlternatives"], ["Airports"])
        self.assertEqual(out["catalogIndustry"], "travel")

    def test_impact_keeps_distinct_secondary_levers_rollout_and_capture(self):
        out = ideate._normalize("impact", {
            **IMPACT,
            "questions": IMPACT["questions"] + [
                {"key": "rollout_units", "question": "How many hubs?", "unit": "units",
                 "options": [{"label": "5", "value": 5}, {"label": "10", "value": 10}]},
            ],
            "assumed": [{"key": "hourly_rate", "label": "Rate", "value": 45, "unit": "$/hour", "from_answer": True}],
            "secondary": [
                {"driver": "time_saved", "label": "same as primary", "inputs": [{"key": "headcount", "value": 3}]},
                {"driver": "cost_avoided", "label": "Fewer delays", "inputs": [
                    {"key": "events_per_year", "value": 300, "unit": "events"},
                    {"key": "events_per_year", "value": 1},
                    {"key": "bogus", "value": 1},
                ]},
                {"driver": "cost_avoided", "label": "duplicate driver", "inputs": [{"key": "cost_per_event", "value": 1}]},
                {"driver": "revenue_uplift", "label": "no numbers", "inputs": [{"key": "uplift_pct", "value": "x"}]},
            ],
            "rollout": {"unit": "hubs", "pilot": 0, "full": 99999, "why": "network"},
            "capture_rate": 3,
        })
        self.assertEqual(out["questions"][-1]["key"], "rollout_units")
        self.assertTrue(out["assumed"][0]["fromAnswer"])
        self.assertEqual([s["driver"] for s in out["secondary"]], ["cost_avoided"])
        self.assertEqual([i["key"] for i in out["secondary"][0]["inputs"]], ["events_per_year"])
        self.assertEqual(out["rollout"], {"unit": "hubs", "pilot": 1.0, "full": 10000.0, "why": "network"})
        self.assertEqual(out["captureRate"], 1.0)

    def test_impact_drops_rollout_question_without_rollout_and_needs_two_real_questions(self):
        rollout_q = {"key": "rollout_units", "question": "How many?", "unit": "units",
                     "options": [{"label": "5", "value": 5}, {"label": "10", "value": 10}]}
        out = ideate._normalize("impact", {**IMPACT, "questions": IMPACT["questions"] + [rollout_q]})
        self.assertNotIn("rollout_units", [q["key"] for q in out["questions"]])
        self.assertIsNone(out["rollout"])
        self.assertIsNone(out["captureRate"])
        only_one = {**IMPACT, "questions": IMPACT["questions"][:1] + [rollout_q], "rollout": {"unit": "hubs"}}
        self.assertIsNone(ideate._normalize("impact", only_one))

    def test_clarify_and_followup_carry_why_recommended_and_multi(self):
        out = ideate._normalize("clarify", {"questions": [
            {"dimension": "user", "question": "Who?", "why": "Names the persona", "options": ["a", "b", "c"], "recommended": 1, "multi": True, "max_picks": 9},
            {"dimension": "trigger", "question": "Why now?", "options": ["a", "b", "c"], "multi": True},
            {"dimension": "scope", "question": "Not do?", "options": ["a", "b", "c", "d"], "recommended": 7, "multi": False, "max_picks": 99},
            {"dimension": "cost", "question": "Cost?", "options": ["a", "b"], "recommended": True, "multi": True, "max_picks": 2},
        ]})
        user, trigger, scope, cost = out["questions"]
        self.assertEqual((user["why"], user["recommended"], user["multi"], user["maxPicks"]), ("Names the persona", 1, True, 2))
        self.assertEqual((trigger["multi"], trigger["maxPicks"]), (True, 2))
        self.assertEqual((scope["recommended"], scope["multi"], scope["maxPicks"]), (-1, True, 3))
        self.assertEqual(cost["recommended"], -1)
        self.assertFalse(cost["multi"])
        self.assertNotIn("maxPicks", cost)
        f = ideate._normalize("followup", {"followup": {"question": "Scale?", "options": ["a", "b"], "recommended": 0, "multi": True, "max_picks": 2}})["followup"]
        self.assertEqual((f["dimension"], f["recommended"], f["multi"], f["isFollowup"]), ("business", 0, False, True))
        self.assertNotIn("maxPicks", f)

    def test_followup_and_workflow_normalize_and_fail_open(self):
        out = ideate._normalize("followup", {
            "followup": None,
            "workflow": [
                {"actor": "Lakehouse", "kind": "system", "action": "Scores items in the App", "handoff": "Flags at-risk"},
                {"actor": "Ramp controller", "kind": "persona", "action": "Sees turn risk in Lakebase", "handoff": "Clicks approve"},
                {"actor": "Connecting passenger", "kind": "persona", "action": "Boards on time", "handoff": "Should be stripped"},
            ],
        })
        self.assertIsNone(out["followup"])
        wf = out["workflow"]
        self.assertEqual(len(wf), 3)
        self.assertEqual([w["kind"] for w in wf], ["system", "persona", "customer"])
        self.assertEqual(wf[0]["actor"], "Automated alert")
        self.assertEqual(wf[0]["action"], "Scores items")
        self.assertEqual(wf[1]["action"], "Sees turn risk")
        self.assertEqual(wf[0]["handoff"], "Flags at-risk")
        self.assertNotIn("handoff", wf[-1])
        # Fail-open when workflow has fewer than 2 valid steps or is malformed
        short = ideate._normalize("followup", {"followup": None, "workflow": [{"actor": "Only one", "action": "Step"}]})
        self.assertNotIn("workflow", short)
        standalone = ideate._normalize("workflow", {"workflow": "not-a-list"})
        self.assertEqual(standalone, {"workflow": []})

    def test_shape_keeps_one_recommendation_and_valid_value_fields(self):
        out = ideate._normalize("shape", {"options": [
            {"kind": "copilot", "title": "A", "value_lever": "cost_avoided", "value_size": "$$$", "hard_share": "Mostly Hard",
             "recommended": True, "recommended_why": "Biggest hard dollars"},
            {"kind": "automation", "title": "B", "value_lever": "vibes", "value_size": "lots", "recommended": True, "recommended_why": "x"},
        ]})
        a, b = out["options"]
        self.assertEqual((a["valueLever"], a["valueSize"], a["hardShare"], a["recommended"]), ("cost_avoided", "$$$", "mostly hard", True))
        self.assertEqual((b["valueLever"], b["valueSize"], b["recommended"], b["recommendedWhy"]), (None, None, False, ""))

    def test_shape_enforces_genie_bundle_per_kind(self):
        out = ideate._normalize("shape", {"options": [
            {"kind": "copilot", "title": "A", "surfaces": ["Databricks App"], "ask_examples": ["Which gates are short?", "", "Why?", "x?", "y?"]},
            {"kind": "automation", "title": "B", "surfaces": ["Agent", "Lakebase"], "genie_placement": "nowhere"},
            {"kind": "insight", "title": "C", "surfaces": ["AI/BI Dashboard"], "no_genie_why": "Read-only wallboard", "ask_examples": ["Q?"]},
        ]})
        a, b, c = out["options"]
        self.assertEqual((a["surfaces"], a["geniePlacement"]), (["App", "Genie", "Dashboard"], "in_app"))
        self.assertEqual(a["askExamples"], ["Which gates are short?", "Why?", "x?"])
        self.assertNotIn("noGenieWhy", a)
        self.assertEqual((b["surfaces"], b["geniePlacement"]), (["App", "Agent", "Genie", "Dashboard", "Lakebase"], "in_app"))
        self.assertEqual((c["surfaces"], c["geniePlacement"], c["askExamples"], c["noGenieWhy"]),
                         (["Dashboard"], "genie_space", [], "Read-only wallboard"))
        insights = ideate._normalize("shape", {"options": [{"kind": "ask", "title": "D", "surfaces": ["Genie"]}]}, {"mode": "insights"})
        self.assertEqual(insights["options"][0]["surfaces"], ["Genie", "Dashboard"])

    def test_summary_and_spark_value_fields(self):
        out = ideate._normalize("summary", {
            "subtitle": "s", "what_we_build": "w", "problem_today": "p", "metric": {"label": "m"},
            "pilot_success": "Down 15% in 8 weeks", "kill_criterion": "No change", "unlocks_next": ["a", "b", "c"],
        })
        self.assertEqual((out["pilotSuccess"], out["killCriterion"], out["unlocksNext"]), ("Down 15% in 8 weeks", "No change", ["a", "b"]))
        spark = ideate._normalize("spark", {"title": "t", "statement": "s", "industry": "Airlines", "business_line": "Cost", "value_hypothesis": "v"})
        self.assertEqual((spark["businessLine"], spark["valueHypothesis"]), ("cost", "v"))
        self.assertIsNone(ideate._normalize("spark", {"title": "t", "statement": "s", "industry": "x", "business_line": "fun"})["businessLine"])


class TestInsightsMode(unittest.TestCase):
    def test_insights_prompts_limit_surfaces_and_use_insight_shapes(self):
        prompt = ideate.build_step_system_prompt("shape", "insights")
        self.assertIn('"ask"', prompt)
        self.assertIn('"signal"', prompt)
        self.assertNotIn('"Agent"', prompt)
        self.assertIn('"copilot"', ideate.build_step_system_prompt("shape"))

    def test_insights_brief_has_question_and_data_sections(self):
        prompt = ideate.brief_prompt_for("insights")
        self.assertIn("## Questions It Will Answer", prompt)
        self.assertIn("## Data It Needs", prompt)
        self.assertNotIn("## Test Scenarios", prompt)
        self.assertIn("## Test Scenarios", ideate.brief_prompt_for("ideate"))

    def test_shape_kinds_follow_mode(self):
        data = {"options": [{"kind": "copilot", "title": "A"}, {"kind": "Monitor", "title": "B"}]}
        kinds = [o["kind"] for o in ideate._normalize("shape", data, {"mode": "insights"})["options"]]
        self.assertEqual(kinds, ["ask", "monitor"])
        kinds = [o["kind"] for o in ideate._normalize("shape", data)["options"]]
        self.assertEqual(kinds, ["copilot", "copilot"])

    def test_questions_keep_provided_first_and_dedupe(self):
        out = ideate._normalize("questions", {"questions": [
            "Which stores missed target last week?",
            "1. which stores missed target last week",
            "- What drove returns this month",
            "30-day churn by region?",
            "A?", "B?", "C?",
        ]}, {"providedQuestions": ["Which stores missed target last week?"]})
        self.assertEqual(out["questions"][:3], [
            "Which stores missed target last week?",
            "What drove returns this month?",
            "30-day churn by region?",
        ])
        self.assertEqual(len(out["questions"]), ideate.MAX_GENIE_QUESTIONS)

    def test_questions_alternates_are_distinct_from_the_main_set(self):
        out = ideate._normalize("questions", {
            "questions": ["Which stores missed target?", "What drove returns?"],
            "alternates": ["which stores missed target", "Shrink by region?", "Top late suppliers?", "A?", "B?", "C?"],
        }, {})
        self.assertEqual(out["questions"], ["Which stores missed target?", "What drove returns?"])
        self.assertEqual(out["alternates"][:2], ["Shrink by region?", "Top late suppliers?"])
        self.assertEqual(len(out["alternates"]), ideate.MAX_GENIE_ALTERNATES)

    def test_insights_business_case_describes_a_genie_build(self):
        prompt = ideate.build_step_system_prompt("summary", "insights")
        self.assertIn("Genie space", prompt)
        self.assertNotIn("Declarative Pipelines", prompt)
        self.assertIn("Declarative Pipelines", ideate.build_step_system_prompt("summary"))

    def test_questions_step_is_known(self):
        self.assertIn("questions", ideate.STEP_PROMPTS)
        self.assertIsNone(ideate._normalize("questions", {"questions": []}, {}))


class _Req:
    headers: dict = {}


class TestQuestionValidation(unittest.TestCase):
    def setUp(self):
        self._llm = ideate.call_databricks_serving_endpoint
        self._user = ideate._get_session_user
        ideate._get_session_user = lambda request: "me@example.com"

    def tearDown(self):
        ideate.call_databricks_serving_endpoint = self._llm
        ideate._get_session_user = self._user

    def test_real_time_question_falls_back_to_track_live(self):
        async def unavailable(**kwargs):
            raise RuntimeError("offline")

        ideate.call_databricks_serving_endpoint = unavailable
        out = asyncio.run(ideate.validate_ideate_question(
            ideate.QuestionValidateRequest(
                question="Which departures are at risk right now?",
                existing_questions=[],
                idea={},
            ),
            _Req(),
        ))
        self.assertEqual(out["kind"], "track_live")
        self.assertFalse(out["aiAssisted"])
        self.assertTrue(out["valid"])

    def test_duplicate_is_rejected_without_ai(self):
        out = asyncio.run(ideate.validate_ideate_question(
            ideate.QuestionValidateRequest(
                question="Which flights are delayed?",
                existing_questions=["Which flights are delayed?"],
                idea={},
            ),
            _Req(),
        ))
        self.assertTrue(out["duplicate"])
        self.assertFalse(out["valid"])

    def test_ai_metadata_preserves_original_and_offers_clearer_wording(self):
        async def llm(**kwargs):
            return {"response": json.dumps({
                "valid": True,
                "kind": "predictive",
                "drives_action": "Assign a gate before risk rises",
                "metrics": ["At-risk departures"],
                "dimensions": ["Flight", "Gate"],
                "clearer_question": "Which departures are likely to leave late in the next hour?",
                "message": "Clear predictive question.",
            })}

        ideate.call_databricks_serving_endpoint = llm
        out = asyncio.run(ideate.validate_ideate_question(
            ideate.QuestionValidateRequest(
                question="what flights late next",
                existing_questions=[],
                idea={"title": "Departure risk"},
            ),
            _Req(),
        ))
        self.assertEqual(out["kind"], "look_ahead")
        self.assertEqual(out["metrics"], ["At-risk departures"])
        self.assertTrue(out["clearerQuestion"].endswith("?"))
        self.assertTrue(out["aiAssisted"])


class TestSubmit(unittest.TestCase):
    def setUp(self):
        self.inserts = []
        self.rows = {"label": [{"industry_label": "Travel & Hospitality"}], "taken": [{"use_case": "crew_timeout_risk"}], "version": [{"v": 0}]}
        self._ideas_ensure = ideas._ensure_table
        self._ideas_resolve_user = ideas._resolve_user
        self._orig = {n: getattr(ideate, n) for n in (
            "is_lakebase_configured", "execute_query", "execute_insert", "get_schema",
            "_invalidate_cache", "_get_session_user", "call_databricks_serving_endpoint")}

        def query(sql, params=None):
            s = " ".join(sql.split()).lower()
            if s.startswith("select industry_label"):
                return self.rows["label"]
            if "distinct use_case" in s:
                return self.rows["taken"]
            if "max(version)" in s:
                return self.rows["version"]
            return []

        async def llm(**kwargs):
            return {"response": "## Business Context\nGenerated."}

        ideate.is_lakebase_configured = lambda: True
        ideate.execute_query = query
        ideate.execute_insert = lambda sql, params=None: self.inserts.append((sql, params)) or True
        ideate.get_schema = lambda: "s"
        ideate._invalidate_cache = lambda: None
        ideate._get_session_user = lambda request: "me@example.com"
        ideate.call_databricks_serving_endpoint = llm
        ideas._ensure_table = lambda: None
        ideas._resolve_user = lambda request: "me@example.com"
        ideas._memory.clear()
        payload = {
            "id": "idea-submit-1",
            "title": "Crew Timeout Risk",
            "revision": 1,
            "approved": ["brief"],
            "brief": "## Problem\nCrew timeout risk.",
        }
        ideas._memory[payload["id"]] = {
            "id": payload["id"], "created_by": "me@example.com", "payload": payload,
            "approved": ["brief"], "review_history": [], "catalog_ref": None,
        }

    def tearDown(self):
        for n, f in self._orig.items():
            setattr(ideate, n, f)
        ideas._ensure_table = self._ideas_ensure
        ideas._resolve_user = self._ideas_resolve_user
        ideas._memory.clear()

    def _submit(self, **kw):
        values = {
            "idea_id": "idea-submit-1",
            "idea": {"id": "idea-submit-1", "revision": 1},
            "industry_label": "Travel & Hospitality",
            "use_case_label": "Crew Timeout Risk",
            **kw,
        }
        body = ideate.IdeateSubmitRequest(**values)
        return asyncio.run(ideate.ideate_submit(body, _Req()))

    def test_catalog_uses_selected_saved_content_only(self):
        prompts = []

        async def capture(**kwargs):
            prompts.append(kwargs["prompt"])
            return {"response": "## Business Context\nSelected."}

        ideate.call_databricks_serving_endpoint = capture
        ideas._memory["idea-submit-1"]["payload"].update({
            "approved": ["spark", "clarify", "shape", "questions", "brief"],
            "spark": {"constraints": ["Manual approval only"]},
            "shapes": [{"id": "bad", "title": "Auto-purchase"}, {"id": "ok", "title": "Transfer list"}],
            "chosenShapeId": "ok",
            "questions": [{"id": "owner", "dimension": "user", "question": "Who?"}],
            "answers": {"owner": "Store manager", "removed": "Old owner"},
            "genieQuestions": ["Which stores are short?"],
            "questionDetails": {"Which stores are short?": {"drivesAction": "Transfer goods"},
                                "Removed?": {"metrics": ["Stale metric"]}},
            "decisions": [{"text": "x" * 20000}],
        })
        self._submit(business_case={"estimate": "Skipped ROI"})
        for expected in ("Manual approval only", "Transfer list", "Store manager", "Transfer goods", "Crew timeout risk."):
            self.assertIn(expected, prompts[0])
        for omitted in ("Auto-purchase", "Old owner", "Stale metric", "Skipped ROI", "decisions"):
            self.assertNotIn(omitted, prompts[0])

    def test_inserts_inactive_with_unique_key(self):
        out = self._submit(industry="travel", category="Operations")
        self.assertEqual(out["useCase"], "crew_timeout_risk_2")
        self.assertEqual(out["version"], 1)
        sql, params = self.inserts[0]
        self.assertIn("FALSE", sql)
        self.assertIn("category", sql)
        self.assertEqual(params[0], "travel")
        self.assertEqual(params[4], "## Business Context\nGenerated.")
        self.assertEqual(out["review"]["status"], "pending")

    def test_resubmit_reuses_linked_key_and_version(self):
        ideas._memory["idea-submit-1"]["catalog_ref"] = {
            "industry": "travel", "useCase": "crew_timeout_risk", "version": 1,
        }
        ideas._memory["idea-submit-1"]["review_status"] = "changes_requested"
        out = self._submit(industry="travel", use_case="crew_timeout_risk")
        self.assertEqual(out["useCase"], "crew_timeout_risk")
        self.assertEqual(out["version"], 1)
        self.assertIn("UPDATE s.usecase_descriptions", self.inserts[0][0])
        self.assertEqual(out["review"]["status"], "pending")

    def test_new_industry_gets_a_key_from_its_label(self):
        self.rows["label"] = []
        self.rows["taken"] = []
        body = ideate.IdeateSubmitRequest(
            idea_id="idea-submit-1", idea={"id": "idea-submit-1", "revision": 1},
            industry_label="Airlines", use_case_label="Crew Timeout Risk",
        )
        out = asyncio.run(ideate.ideate_submit(body, _Req()))
        self.assertEqual(out["industry"], "airlines")
        self.assertEqual(out["industryLabel"], "Airlines")

    def test_tags_submission_source_for_review_queue(self):
        self._submit(industry="travel")
        sql, _ = self.inserts[0]
        self.assertIn("source", sql)
        self.assertIn("'ideate_pending'", sql)

    def test_falls_back_without_source_column(self):
        calls = []
        ideate.execute_insert = lambda sql, params=None: calls.append(sql) or len(calls) > 1
        self._submit(industry="travel")
        self.assertEqual(len(calls), 2)
        self.assertNotIn("source", calls[1])
        self.assertIn("category", calls[1])

    def test_falls_back_to_legacy_columns(self):
        calls = []
        ideate.execute_insert = lambda sql, params=None: calls.append(sql) or len(calls) > 2
        self._submit(industry="travel")
        self.assertEqual(len(calls), 3)
        self.assertNotIn("category", calls[2])

    def test_requires_saved_owned_current_idea_with_approved_brief(self):
        del ideas._memory["idea-submit-1"]
        missing = self._submit()
        self.assertEqual(missing.status_code, 404)
        ideas._memory["idea-submit-1"] = {
            "id": "idea-submit-1", "created_by": "other@example.com",
            "payload": {"id": "idea-submit-1", "revision": 1, "approved": ["brief"], "brief": "x"},
        }
        self.assertEqual(self._submit().status_code, 403)
        ideas._memory["idea-submit-1"]["created_by"] = "me@example.com"
        ideas._memory["idea-submit-1"]["payload"]["approved"] = []
        self.assertEqual(self._submit().status_code, 400)

    def test_rejects_stale_client_revision(self):
        out = self._submit(idea={"id": "idea-submit-1", "revision": 0})
        self.assertEqual(out.status_code, 409)

    def test_saved_idea_submit_review_alias_builds_catalog_request(self):
        out = asyncio.run(ideas.submit_saved_idea_for_review("idea-submit-1", _Req()))
        self.assertEqual(out["review"]["status"], "pending")
        self.assertEqual(out["ideaId"], "idea-submit-1")


class TestIdeaStudioVersion2(unittest.TestCase):
    def test_version_defaults_to_v1_and_prompts_only_add_v2_when_requested(self):
        self.assertEqual(ideate.get_idea_studio_version(), "v1")
        v1_q = ideate.build_step_system_prompt("questions", "ideate", version="v1")
        v2_q = ideate.build_step_system_prompt("questions", "ideate", version="v2")
        self.assertIn("expected_result", v1_q)
        self.assertNotIn("drives_action", v1_q)
        self.assertIn("drives_action", v2_q)
        self.assertIn("question_details", v2_q)
        self.assertIn('{"question": "Exact question text?"', v2_q)
        self.assertNotIn('{{"question": "Exact question text?"', v2_q)
        self.assertNotIn("Key Results", ideate.brief_prompt_for("ideate", version="v1"))
        self.assertIn("Key Results", ideate.brief_prompt_for("ideate", version="v2"))

    def test_v2_questions_normalize_details_and_preserve_v1_shape_when_absent(self):
        v1_out = ideate._normalize("questions", {"questions": ["Which platforms are crowded?"]})
        self.assertNotIn("questionDetails", v1_out)

        v2_out = ideate._normalize("questions", {
            "questions": [
                "What is the predicted peak load by platform in the next 2 hours?",
                "Which platforms had the highest dwell variance yesterday?",
            ],
            "question_details": [
                {
                    "question": "What is the predicted peak load by platform in the next 2 hours",
                    "kind": "predictive",
                    "drives_action": "Deploy platform staff before peak crowding",
                    "metrics": ["predicted-vs-actual congestion", "peak-load smoothing"],
                    "dimensions": ["platform", "time window"],
                },
                {
                    "question": "Which platforms had the highest dwell variance yesterday?",
                    "kind": "look_back",
                    "drives_action": "Redesign boarding schedule buffer",
                },
            ],
        })
        details = v2_out["questionDetails"]
        q1 = "What is the predicted peak load by platform in the next 2 hours?"
        self.assertEqual(details[q1]["kind"], "look_ahead")
        self.assertEqual(details[q1]["drivesAction"], "Deploy platform staff before peak crowding")
        self.assertEqual(details[q1]["metrics"], ["predicted-vs-actual congestion", "peak-load smoothing"])
        self.assertEqual(details[q1]["dimensions"], ["platform", "time window"])

    def test_v2_question_details_fall_back_to_position_when_model_rephrases_text(self):
        out = ideate._normalize("questions", {
            "questions": [
                "Which platforms are crowded now?",
                "Where should we deploy staff next?",
            ],
            "question_details": [
                {"question": "Which platforms currently have crowding?", "kind": "track_live", "drives_action": "Watch the busiest platform"},
                {"question": "Where should station leads deploy staff?", "kind": "what_to_do", "drives_action": "Move staff before the peak"},
            ],
        })
        self.assertEqual(out["questionDetails"]["Which platforms are crowded now?"]["kind"], "track_live")
        self.assertEqual(out["questionDetails"]["Where should we deploy staff next?"]["kind"], "what_to_do")

    def test_v2_spark_shape_and_summary_optional_fields(self):
        spark = ideate._normalize("spark", {
            "title": "Predictive Station Congestion",
            "statement": "Station leads see crowding 30 minutes ahead.",
            "industry": "Rail",
            "aliases": ["Congestion Forecasting", "Dwell-Time Management"],
            "primary_entity": "platform / station / 30-min window",
        })
        self.assertEqual(spark["aliases"], ["Congestion Forecasting", "Dwell-Time Management"])
        self.assertEqual(spark["primaryEntity"], "platform / station / 30-min window")

        shape = ideate._normalize("shape", {"options": [{
            "kind": "copilot",
            "title": "Station Load Copilot",
            "decision_style": "Recommends · You confirm",
            "cadence": "Real-time (30m ahead)",
        }]})
        self.assertEqual(shape["options"][0]["decisionStyle"], "Recommends · You confirm")
        self.assertEqual(shape["options"][0]["cadence"], "Real-time (30m ahead)")

        summary = ideate._normalize("summary", {
            "subtitle": "s",
            "what_we_build": "w",
            "key_results": [
                {"kr": "Congestion peak prediction", "target": ">=80% precision at 30-min horizon"},
                {"kr": "Dwell-time overruns", "target": "-20%"},
            ],
        })
        self.assertEqual(len(summary["keyResults"]), 2)
        self.assertEqual(summary["keyResults"][0]["kr"], "Congestion peak prediction")


class TestAiDlcAlignment(unittest.TestCase):
    def test_ai_contribution_only_on_proposed_recipient_nodes(self):
        nodes = [
            {"actor": "Automated alert", "action": "Reports low stock", "ai_action": "Predicts shortages"},
            {"actor": "Clerk", "action": "Checks counts", "ai_action": "  Flags   discrepancies in the App "},
            {"actor": "Manager", "action": "Reviews order", "aiAction": "Drafts a reorder"},
            {"actor": "Shopper", "action": "Finds items on shelf"},
        ]
        idea = {"rawIdea": ". ".join(n["action"] for n in nodes)}
        for step, key in (("followup", "current_workflow"), ("workflow", "currentWorkflow")):
            with self.subTest(step=step):
                out = ideate._normalize(step, {"workflow": nodes, key: nodes}, idea)
                proposed = out["workflow"]
                self.assertEqual([n.get("aiAction") for n in proposed],
                                 [None, "Flags discrepancies", "Drafts a reorder", None])
                self.assertEqual(proposed[0]["kind"], "system")
                self.assertEqual([n["action"] for n in proposed], [n["action"] for n in nodes])
                self.assertFalse(any("ai_action" in n for n in proposed))
                self.assertEqual(out["currentWorkflow"], [
                    {k: v for k, v in n.items() if k != "aiAction"} for n in proposed
                ])
                for version in ("v1", "v2"):
                    prompt = ideate.build_step_system_prompt(step, "ideate", version)
                    self.assertIn('"ai_action":', prompt)
                    self.assertIn("BEFORE that person acts", prompt)
                    self.assertIn('without "ai_action"', prompt)

    def test_invalid_or_repeated_ai_action_does_not_drop_workflow_nodes(self):
        for value in ([], {"text": "Predicts shortages"}, "  ", "x" * 200, "Reviews order", " reviews ORDER in the App. "):
            with self.subTest(value=value):
                out = ideate._normalize("workflow", {"workflow": [
                    {"actor": "Clerk", "action": "Checks stock"},
                    {"actor": "Manager", "action": "Reviews order", "ai_action": value},
                ]})
                self.assertEqual(len(out["workflow"]), 2)
                self.assertNotIn("aiAction", out["workflow"][1])

    def test_current_workflow_requires_a_source_for_every_step(self):
        current = [
            {"actor": "Clerk", "action": "Counts stock", "evidence": "I count stock", "handoff": "Calls manager"},
            {"actor": "Manager", "action": "Reviews shortages", "evidence": "manager reviews shortages"},
        ]
        proposed = [
            {"actor": "Assistant", "action": "Flags shortages"},
            {"actor": "Manager", "action": "Reviews shortages"},
        ]
        idea = {"rawIdea": "I count stock, then call the manager.",
                "answers": [{"answer": "The manager reviews shortages."}]}
        for step, key in (("followup", "current_workflow"), ("workflow", "currentWorkflow")):
            data = {key: current, "workflow": proposed}
            out = ideate._normalize(step, data, idea)
            self.assertEqual([n["actor"] for n in out["currentWorkflow"]], ["Clerk", "Manager"])
            self.assertNotIn("evidence", out["currentWorkflow"][0])
            self.assertEqual(out["workflow"][0]["actor"], "Assistant")
            self.assertNotIn("currentWorkflow", ideate._normalize(step, data, {"workflow": current}))
            self.assertNotIn("currentWorkflow", ideate._normalize(step, data, {"rawIdea": idea["rawIdea"]}))
            self.assertNotIn("currentWorkflow", ideate._normalize(step, {key: current[:1]}, idea))
            unknown = [current[0], {**current[1], "evidence": "Not sure yet"}]
            self.assertNotIn("currentWorkflow", ideate._normalize(step, {key: unknown}, idea, "Not sure yet"))
            refined = ideate._normalize(step, data, {"rawIdea": idea["rawIdea"]}, "The manager reviews shortages.")
            self.assertEqual(refined["currentWorkflow"], out["currentWorkflow"])
            self.assertIn("current_workflow", ideate.build_step_system_prompt(step))

    def test_shape_rehearsal_stays_optional_and_separate_from_insights(self):
        options = [
            {"kind": "insight", "ai_action": "Flags low stock.", "human_action": "You decide whether to reorder."},
            {"kind": "copilot", "aiAction": "Drafts a reorder.", "humanAction": "You review or reject it."},
            {"kind": "automation", "ai_action": "Checks reorder rules.", "human_action": "You review exceptions."},
        ]
        data = {"options": [{**o, "exception": "  Stock count is stale. "} for o in options]}
        shapes = ideate._normalize("shape", data)["options"]
        self.assertEqual(len({s["aiAction"] for s in shapes}), 3)
        self.assertEqual(len({s["humanAction"] for s in shapes}), 3)
        self.assertEqual({s["exception"] for s in shapes}, {"Stock count is stale."})
        invalid = {"kind": "automation", "ai_action": [], "human_action": "  ", "exception": "x" * 200}
        for shape in [ideate._normalize("shape", {"options": [invalid]})["options"][0],
                      *ideate._normalize("shape", data, {"mode": "insights"})["options"]]:
            self.assertTrue({"aiAction", "humanAction", "exception"}.isdisjoint(shape))
        self.assertNotIn("ai_action", ideate.build_step_system_prompt("shape", "insights"))

    def test_expected_result_is_not_assigned_by_position_or_fuzzy_match(self):
        question = "How many hours of stock remain?"
        result = "12 units at 8 per day with no receipts → 36 hours."
        for key in ("expected_result", "expectedResult"):
            details = [{"question": question, key: result}]
            out = ideate._normalize("questions", {"questions": [question], "question_details": details})
            self.assertEqual(out["questionDetails"][question], {"expectedResult": result})
            for other in ("How many hours?", "Who can order?"):
                out = ideate._normalize("questions", {"questions": [other], "question_details": details})
                self.assertNotIn("questionDetails", out)

    def test_priority_test_guides_both_brief_versions_even_in_long_contexts(self):
        priority = {"question": "Who reviews the refund?", "expectedResult": "Supervisor approval required."}
        prompt = ideate._context_block({"other": "x" * ideate.MAX_CONTEXT_CHARS, "priorityTest": priority}, None)
        self.assertIn(priority["question"], prompt)
        self.assertIn(priority["expectedResult"], prompt)
        for version in ("v1", "v2"):
            brief = ideate.brief_prompt_for("ideate", version)
            self.assertIn("priorityTest.question", brief)
            self.assertIn("priorityTest.expectedResult", brief)
            self.assertIn("ai_action", ideate.build_step_system_prompt("shape", "ideate", version))
            self.assertIn("expected_result", ideate.build_step_system_prompt("questions", "ideate", version))

    def test_sparse_intent_and_decision_based_clarification(self):
        result = ideate._normalize("spark", {
            "statement": "Reduce empty shelves.", "affected_systems": [], "constraints": [],
            "open_questions": ["Who can approve a transfer?"],
        })
        self.assertFalse(result.get("affectedSystems"))
        self.assertFalse(result.get("constraints"))
        self.assertEqual(result["openQuestions"], ["Who can approve a transfer?"])
        for mode in ("insights", "ideate"):
            for version in ("v1", "v2"):
                self.assertIn("empty arrays", ideate.build_step_system_prompt("spark", mode, version))
                clarify = ideate.build_step_system_prompt("clarify", mode, version)
                self.assertIn("1 to 6 questions", clarify)
                self.assertIn("approvedUseCase", clarify)
                self.assertNotIn("question 5", clarify)

    def test_preserve_ten_provided_questions_without_adding_more(self):
        supplied = [f"Store {i} transfers" for i in range(10)]
        result = ideate._normalize("questions", {"questions": ["Unrequested?"]}, {"providedQuestions": supplied})
        self.assertEqual(result["questions"], supplied)

    def test_spark_normalizes_systems_constraints_and_open_questions(self):
        spark = ideate._normalize("spark", {
            "title": "Claims Status Self-Service",
            "statement": "Customers check claim status in the portal without calling handlers.",
            "industry": "Property & Casualty Insurance",
            "affected_systems": ["claims-core API", "Customer portal", "CRM"],
            "constraints": ["No new PII in portal session", "Existing SSO auth only"],
            "open_questions": ["Do third-party loss adjusters need access?"],
        })
        self.assertEqual(spark["affectedSystems"], ["claims-core API", "Customer portal", "CRM"])
        self.assertEqual(spark["constraints"], ["No new PII in portal session", "Existing SSO auth only"])
        self.assertEqual(spark["openQuestions"], ["Do third-party loss adjusters need access?"])

    def test_clarify_allows_multi_select_nfr_and_shape_normalizes_policy_conflicts(self):
        clarify = ideate._normalize("clarify", {"questions": [
            {"dimension": "nfr", "question": "Which guardrails must hold on day one?",
             "options": ["No PII in session", "Existing SSO only", "Human approval"], "multi": False, "max_picks": 9},
        ]})
        nfr_q = clarify["questions"][0]
        self.assertTrue(nfr_q["multi"])
        self.assertEqual(nfr_q["maxPicks"], 3)

        shape = ideate._normalize("shape", {"options": [
            {"kind": "copilot", "title": "Claim Copilot", "policy_conflicts": []},
            {"kind": "automation", "title": "Auto-Approve Bot", "recommended": True,
             "policy_conflicts": ["Autonomous action conflicts with human-approval constraint"]},
        ]})
        self.assertNotIn("policyConflicts", shape["options"][0])
        self.assertFalse(shape["options"][1]["recommended"])
        self.assertEqual(shape["options"][1]["policyConflicts"], [
            "Autonomous action conflicts with human-approval constraint",
        ])

    def test_prompts_carry_constraints_and_step_aware_challenges(self):
        challenge = ideate.build_step_system_prompt("challenge")
        self.assertIn("policyConflicts", challenge)
        self.assertIn("kill criteria", challenge)
        brief = ideate.brief_prompt_for("ideate")
        self.assertIn("confirmedIntent.constraints", brief)


class TestTimeoutAndMaxTokens(unittest.TestCase):
    def setUp(self):
        self._llm = ideate.call_databricks_serving_endpoint
        self._user = ideate._get_session_user
        self._budget = ideate.STEP_REQUEST_BUDGET_S
        self._attempt_t = ideate.STEP_ATTEMPT_TIMEOUT_S
        self._min_rem = ideate.STEP_RETRY_MIN_REMAINING_S
        ideate._get_session_user = lambda request: "me@example.com"

    def tearDown(self):
        ideate.call_databricks_serving_endpoint = self._llm
        ideate._get_session_user = self._user
        ideate.STEP_REQUEST_BUDGET_S = self._budget
        ideate.STEP_ATTEMPT_TIMEOUT_S = self._attempt_t
        ideate.STEP_RETRY_MIN_REMAINING_S = self._min_rem

    def test_parse_json_handles_embedded_fence_and_trailing_commas(self):
        raw = 'Here is the JSON:\n```json\n{"options": [{"kind": "copilot", "title": "A",}],}\n```\nDone.'
        parsed = ideate._parse_json(raw)
        self.assertEqual(parsed, {"options": [{"kind": "copilot", "title": "A"}]})

    def test_shape_step_uses_full_token_ceiling_and_recovers_after_bad_first_attempt(self):
        seen_tokens = []

        async def llm(**kwargs):
            seen_tokens.append(kwargs.get("max_tokens"))
            if len(seen_tokens) == 1:
                return {"response": '{"options": [{"kind": "copilot"', "model": "m", "usage": {"completion_tokens": 8000}}
            return {
                "response": json.dumps({"options": [{"kind": "copilot", "title": "Radar Copilot", "value": "Cuts delays", "effort": "M"}]}),
                "model": "m",
                "usage": {"completion_tokens": 420},
            }

        ideate.call_databricks_serving_endpoint = llm
        out = asyncio.run(ideate.ideate_step(ideate.IdeateStepRequest(step="shape", idea={"title": "Delay Radar"}), _Req()))
        self.assertEqual(seen_tokens, [8000, 8000])
        self.assertEqual(out["step"], "shape")
        self.assertEqual(out["data"]["options"][0]["title"], "Radar Copilot")

    def test_step_timeout_returns_504_cleanly(self):
        async def slow_llm(**kwargs):
            await asyncio.sleep(0.2)
            return {"response": "{}"}

        ideate.call_databricks_serving_endpoint = slow_llm
        ideate.STEP_REQUEST_BUDGET_S = 0.05
        ideate.STEP_ATTEMPT_TIMEOUT_S = 0.03
        ideate.STEP_RETRY_MIN_REMAINING_S = 10.0

        res = asyncio.run(ideate.ideate_step(ideate.IdeateStepRequest(step="shape", idea={"title": "Delay Radar"}), _Req()))
        self.assertEqual(res.status_code, 504)


if __name__ == "__main__":
    unittest.main()
