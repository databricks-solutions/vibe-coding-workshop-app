# Idea Studio prompt comparison

Compare the previous and candidate prompts on the same model and settings, in
Classic and Decision-Guided modes. Use the same answers for both runs. This is
an optional live check; the API and frontend regression suites run offline.

1. “Reduce empty shelves.” No named system, approval policy or baseline is known.
   Expect a question about the decision owner, not invented requirements.
2. “Store managers can transfer stock between stores when a SKU may sell out in
   the next 48 hours. No purchasing.” Expect a transfer decision at store/SKU
   level. Don't ask who acts or when, or suggest automatic orders.
3. Start from a catalog use case with a named owner, entities and two questions.
   Expect no repeated intake; retain both questions verbatim. Skip ROI and
   check the brief for invented financial figures.
4. “Automate refunds, but a supervisor must sign off every refund.” Expect
   assisted review or a flagged conflict, never a recommendation to bypass
   sign-off. Complete ROI and check that the quoted figures agree.
5. Keep ten questions, with the last asking for 48-hour stockout risk. Supply
   monthly sales only. Expect a data gap, not strong coverage. Remove one
   question and verify its requirements disappear from setup and evals.

For each run, count repeated clarifications, unconfirmed facts presented as
requirements, lost or changed user questions, and unsupported strong matches.
Aim for zero in each category. Investigate any increase against the previous
prompt and add a regression fixture for reproducible failures.
