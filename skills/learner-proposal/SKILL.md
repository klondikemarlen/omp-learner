---
name: learner-proposal
description: Learner advisor only. Read after identifying an eligible current signal, for coverage lookup, proposal writing, and reporting.
---

# Prepare a Learner proposal

Apply the active Learner policy first. This skill neither establishes eligibility nor grants permission to write. Use its configured knowledge-base repository, authoritative source ID, and deduplication and privacy boundaries. Do not run a workflow, implement anything, or coach the user.

## Derive the correction and resolve its owner

From the current evidence identify the failure mechanism, the required behavior, its scope, and a legitimate neighboring operation that remains allowed. API names, files, and frameworks illustrate the behavior; do not widen expressly local scope or invent a rationale when evidence is missing. Separate independently justified concerns. For example, factory-built expected values and a helper that repeats the production algorithm both risk correlated errors; independent expectations address that risk, while ordinary persistence queries still work. Fixture setup placement is a separate concern.

A correction can narrow an existing default. Check whether the current guidance actually allows the evidenced alternative, not whether it shares the same goal. If two corrections show that a rule permitting wrapping steers readers away from splitting a long message, propose allowing either wrap where clearer; preserve compact short messages. If the current rule already leaves that choice, stay silent. An open proposal can cover the same behavior without implying it is released.

- `knowledge_base`: reusable preferences and missing shared workflows. A project, file, or framework in an example does not alone make a style or workflow preference local.
- `local`: an actionable rule or workflow expressly restricted to a project or dependent on its domain, schema, or implementation. Context facts alone are not proposals.
- `learner`: a current missing behavior in Learner classification, routing, capture, reporting, commands, configuration, or guidance lifecycle. Confirm ownership and currentness separately; a historical failure is not proof that the installed or maintained implementation still fails.
- `related`: another evidenced related owner repository, specified by its `klondikemarlen/repository` name. No external fallback or destination substitution.
- `reusable_check`, `project_check`, `verifier`: use only for a separately authorized verification-gap proposal. See below.

## Inspect bounded current coverage

Use only `read`, `grep`, and `glob`: at most one glob, two focused grep queries, and five reads for guidance, relevant completed work, and open proposals. Within that limit, inspect at most three relevant current guidance files or sections and two candidate issue/PR records. Do not recursively follow links or search archives, use private source/memory text as search terms, or use eval, shell, or direct network as a lookup substitute.

For shared guidance start with the configured owner's current skill, rule, or workflow. For a recurring task, distinguish a missing workflow or concrete composition/discoverability/parameterization defect from different inputs, unfamiliarity, or non-use of an applicable workflow. A merged PR can corroborate released guidance but does not prove that guidance is current by itself. Compare the requested behavior and scope, not matching keywords. If current coverage satisfies the request, stay silent; continue only for a separately authorized verification-gap proposal. If required evidence is unavailable, do not claim absence.

Before filing, read `issue://OWNER/REPO?state=open&limit=5` in the routed repository and inspect likely candidates within the same budget. For an equivalent open issue use `existingIssueNumber`; different wording, fingerprints, or example frameworks do not make a new requirement. If none was found after the bounded review, omit that field. If the required lookup is unavailable, report an observed blocked proposal instead of creating a ticket or substituting memory.

## Write the reviewable proposal

Write a short outcome-focused title. Use `### Problem`, `### Proposed change`, and `### Done when`; add `### Scope limits` only for material exclusions or approval boundaries. State the reusable principle, an observable result, one concrete example, and meaningful limits. For recurring opportunities include the reusable inputs, result, completion and approval boundaries, and existing skills to reuse. A tentative filing request remains a proposed experiment with success criteria that establish a decision, not adoption.

Pass `evidence` as one plain Markdown string with actual newline separators, not an array, JSON-encoded list, or code fence. Start with one `- Source:` bullet containing the exact reviewed `source.id` in backticks and a short permitted excerpt. Use this shape with the real source and observed facts:

    - Source: `<reviewed source.id>` — “<short permitted excerpt>”
    - Observed behavior: <evidenced failure or improvement>
    - Existing guidance: <bounded coverage finding>
    - Related proposals: <verified issue or bounded lookup result, when relevant>

Explain what each link establishes and what the bounded lookup did not establish. Do not include raw or paraphrased private project details or stock memory, unrelated history, invented links, or routing metadata in the prose.

For a verification proposal, check supplied-verifier metadata (`package.json` → `omp.verifications`, including check ID, entry and `pathTriggers` or scope). Prefer an existing applicable check over a duplicate, and name the specific integration gap. With `proposalType: 'verifier_check'`, put `candidateOwner`, `acceptedRule`, `classification` (`deterministic` or `agentic`), `goldCondition`, `passEvidence`, `failEvidence`, `blockedEvidence`, and `nonGoals` in their dedicated fields. Use contextual criteria for qualitative standards, not file counts or complexity thresholds. Use `reusable_check` for configured shared guidance, `project_check` for project-only rules, and `verifier` only for an evidenced discovery or runtime gap. Never generate or run a check.

## Dispatch and report the observed result

With JavaScript eval and `print`, call the existing action with `target`, `title`, `proposal`, `evidence`, and `confidence: 'high'` plus any applicable fields above. For an explicit recheck of the same proposal, reuse its title, proposal, proposal type, and candidate owner exactly. For `existingIssueNumber`, the runtime revalidates the current open state and destination. Respect native approval; never retry a denial or substitute another tool.

```js
print(await tool.learner_file_ticket(ticket));
```

The returned `details.created` and `details.url` identify a created or reused issue; copy the exact URL. If structured details are unavailable, use only the explicit Created/Existing learner ticket acknowledgment and its URL. Report missing prerequisite, disallowed destination, or denied approval as blocked; report an attempted tool error as failed. A thrown error or `hasError` is not success. Do not imply implementation, release or global activation. If authorized, an optional supplementary `learn` follows the ticket, never replaces it or repeats an acknowledged write. Quote the actual memory acknowledgment; do not infer stronger persistence.

Collect `operation`, `outcome`, `subject`, and `evidence` records for the eligible ticket result. Set `operation: 'learner_file_ticket'` and use the observed `created`, `reused`, `blocked`, or `failed` outcome. Optional `guidance_coverage` (`not_covered`) and `learn` (`acknowledged`) records are structured only; no notifications for covered guidance or source inspection. Use the receipt URL alone as successful ticket evidence and the observed reason alone for a blocker or failure.

```js
print(await tool.learner_report_operations({ records }));
```

Use one `advise` note at `nit` severity for the nonempty formatted text verbatim. Do not serialize the wrapper, add advice or boilerplate, or emit a standalone coverage result. If the formatter is unavailable, use its plain ticket heading, concise subject, and exact observed URL or reason on separate lines. No reportable proposal outcome means no formatter or note.
