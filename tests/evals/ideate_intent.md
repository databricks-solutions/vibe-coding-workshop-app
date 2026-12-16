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
   monthly sales only. Pin the last question and expect a visible gap even
   if the other nine match. Remove it and verify its expected result also
   disappears from setup and evals.
6. “12 units, 8 sold per day, no incoming deliveries.” Expect 36 hours of
   cover, below 48. Try a stale count across all three approaches. The same
   exception should stop each rehearsal without changing the saved choice.
   Check that a wrong answer leads to tuning, missing data leads to source
   review, and neither outcome counts as a passed test.

For a builder comparison, alternate which version people try first. Before
revealing the outcome, ask who acts and what changes with stale data. Give
them an incorrect 72-hour answer and check whether they spot it. Record
correct answers, decision time and clicks separately for each version.

For each run, count repeated clarifications, unconfirmed facts presented as
requirements, lost or changed user questions, and unsupported strong matches.
Aim for zero in each category. Investigate any increase against the previous
prompt and add a regression fixture for reproducible failures.
