# OMP Learner

OMP Learner identifies and classifies durable learning for integration into a configurable shared knowledge-base repository, where skills, rules, and workflows are maintained. The default is [`marlens-skills-rules-and-tools`](https://github.com/klondikemarlen/marlens-skills-rules-and-tools); other users can select their own GitHub repository. Learner considers potential verification through supplied checks compatible with [`omp-verifier`](https://github.com/klondikemarlen/omp-verifier). It submits reviewable proposals; it is not a general project-knowledge store or a verifier executor. Project-specific corrections and knowledge stay with their owning project. OMP's native `learn` memory is supplementary, not proof of global availability. This plugin owns the marked `learner` advisor entry, a read-only current-source view, one bounded ticket action tool, and a pure operation-report formatter.

## Install

```bash
omp plugin install github:klondikemarlen/omp-learner
```

Restart OMP after installing or reinstalling so a fresh session discovers the extension.

Optional support: [Ko-fi](https://ko-fi.com/klondikemarlen).

## Learning Classification and Integration

When enabled, Learner installs a marked `learner` advisor beside OMP's `default` advisor. It identifies human corrections and recurring workflow opportunities, checks whether their practical behavior and scope are already tracked in current guidance, and proposes genuinely missing learning to its owner. It classifies the learned behavior, scope, owner, and relevant rule/skill/workflow rather than evaluating adherence or executing workflows. Personal code-style, testing, workflow, communication, and interaction preferences are actionable shared-guidance proposals even when no product source-code change is requested. No separate request to track the preference is required; native tool approval still applies.

Exploratory preferences and requests for experiments stay task-local while the design decision is open, even when phrased as instructions. Learner reads the full current prompt and relevant bounded context before treating a candidate as adopted. Later explicit adoption can qualify; rejection does not revive the candidate. Independently firm corrections remain eligible during ongoing work. A direct request to file a tentative proposal is allowed, but its evaluation scope and uncertainty must remain explicit, without capturing the candidate as a settled preference.

To investigate a preference before adopting it, ask “Which convention do comparable files support?” or run `/skill:investigate-style` followed by the question and an example. The [investigation skill](skills/investigate-style/SKILL.md) guides the primary agent to find cases where competing explanations disagree and to report exceptions. Its answer stays in the conversation; it does not start a background scan or record a rule.

Learner derives [evidence-backed principles](docs/architecture/ownership-and-signals.md#evidence-backed-correction-principles) from corrections before matching guidance or proposing changes. Proposals lead with the smallest supported failure-prevention contract, using API-specific corrections as examples rather than accumulating narrow prohibitions. Causal uncertainty and expressly project-local scope remain explicit; a more abstract principle does not authorize broader policy.

A correction can show where a useful default stops applying. Learner proposes the smallest revision to the existing guidance, preserving the cases where it still works. If guidance already answers the decision, a demonstrated discovery gap calls for improving the path to that answer, not restating it. Simply ignoring an available answer does not call for a proposal. When an open proposal covers the same decision but misses new scope, Learner links it and proposes one combined revision for triage without changing the earlier issue. Independent requirements stay separate.

A preference first expressed while working in one named repository is not automatically project-specific. Reusable learning routes to the shared guidance owner; only expressly project-limited or domain/schema/implementation-dependent corrections route to the active project. Routine facts such as service addresses, schema descriptions, terminology, and operational notes are context, not automatic ticket or memory actions. They belong in the owning project's documentation or memory, never in Learner as a collection of unrelated project knowledge. Learner's own [maintainer docs](docs/README.md) describe only this plugin and its integration boundaries.

When you send another prompt while Learner is still reviewing, its proposal should cite the prompt it reviewed, not the one you just sent. Learner records an internal `learner-origin` marker in the saved session without showing a card in the conversation. The marker contains no prompt text. If Learner cannot identify one real prompt for a review, it skips that review rather than filing against the newest message. This does not change when OMP schedules advisors or how long it waits for them.

`learner_current_source` supplies the originating message and bounded native prompt/report history. Source inspection alone is not a learning report. A late report does not suppress genuinely new learning; a repeated review, ordinary follow-up, or reworded report does not reopen already-handled learning.

An acknowledged stock `learn` write from the primary agent can point Learner to a reusable correction in that same prompt. Learner still needs independently supported user evidence and follows the same coverage, issue-reuse, and approval rules. A write alone cannot authorize a proposal or count toward workflow recurrence. Learner does not publish raw memory or private project details, and prompt-based review still works without a stock write. See [Stock Learning Leads](docs/architecture/ownership-and-signals.md#stock-learning-leads).

The managed Learner advisor reviews top-level sessions only. It does not run inside spawned workers, even when they opt in to other advisors. It reviews at final yield with interactive catch-up disabled: the next prompt does not wait for it. It does not poll your memory database. For a fresh project-scoped Mnemopi `learn` write, Learner can request deletion if an installed rule fully replaces the memory and its context. An open proposal is not a replacement. If the record, bank or coverage is uncertain, Learner keeps it. OMP print mode has a separate shutdown wait for advisors.

Automatic attribution requires a saved OMP session with the named Learner journal. After resuming, Learner can review a new prompt even when OMP replays older prompts alongside it, provided those older markers match the active conversation's pre-resume history. An unsaved session, multiple new prompts combined into one ambiguous review, or an unavailable journal can leave a review without a source. Learner does not file a ticket in those cases. Pending reviews are not queued across restarts.

For an ordinary correction, equivalent released guidance completes Learner's coverage responsibility silently: no coverage record, formatter call, advisor note, duplicate guidance proposal, or memory action. Generated code may still violate that rule; a repeated violation alone does not show that Learner missed the learning. [`omp-verifier` separately evaluates code adherence and reports current verification evidence](https://github.com/klondikemarlen/omp-verifier/blob/main/docs/references/verifier-concepts-reference.md#ownership-boundaries). Coverage does not prove code compliance or verification coverage, and it does not end a separately authorized verification-integration proposal review. A genuinely missing integration can still produce a ticket, without a separate covered-guidance notification. See the [needless-helper example and distinct outcomes](docs/architecture/ownership-and-signals.md#current-shared-guidance-coverage).

For a genuinely missing preference, ticket filing comes before optional supplementary memory. Before filing, Learner reviews a bounded current open-issue listing and likely candidate bodies through the existing read tools. Equivalent open proposals are reused by passing their positive `existingIssueNumber`; the tool rechecks OPEN state and canonical repository/issue URL and returns the actual reused receipt. Wording, fingerprints, and compatible detail do not establish a distinct requirement; materially different preferences remain eligible. A pending proposal is not released guidance. Lookup stays within the existing read budget and is not an exhaustive semantic guarantee; unavailable required sources block filing rather than justify another issue. An earlier `Lesson stored.` acknowledgment does not complete shared-ticket capture: OMP memory may be project- or worktree-scoped. Denied, unavailable, or failed ticket filing remains blocked/failed, not memory-only success.

**Recorded is not active:** a shared issue makes the preference reviewable in the shared repository; it does not itself install a global rule. Cross-project behavior depends on the guidance being reviewed, implemented, released, and installed through the shared package's normal workflow. Learner does not automatically implement proposals or change OMP's memory backend.

Project-only proposals route to the active checkout's GitHub `origin`. Shared guidance and reusable verifier-integration proposals use the configured knowledge-base repository, defaulting to [`klondikemarlen/marlens-skills-rules-and-tools`](https://github.com/klondikemarlen/marlens-skills-rules-and-tools). That default is not mandatory: any valid GitHub owner/repository may be configured, independently of the active checkout or repository namespace, and native write approval still applies. The previous generic `klondikemarlen/omp-config` default migrates to the new default; other explicit configured targets are preserved.

Related proposals require source evidence identifying the owner and use `target: 'related'` with `repository: 'klondikemarlen/owner-project'`, such as `klondikemarlen/omp-soft-boundary-guard`. Their existing `klondikemarlen/*` restriction is separate from the configurable shared destination. Malformed configured repositories and external related targets are rejected before GitHub issue lookup/create, without fallback. Selecting a shared knowledge base does not authorize unrelated upstream issues or redirect another owner's work there.

When tool ownership is unclear, inspect installed/plugin source metadata and the user's own repositories first. Ownership uncertainty is not permission to file elsewhere. [`omp-soft-boundary-guard`](https://github.com/klondikemarlen/omp-soft-boundary-guard) provides advisory warnings, not enforcement of this restriction; Learner enforces its own ticket destinations without changing the guard's policy.

Learner can classify potential verification without executing or activating anything. An explicit verification-support request for an accepted rule, including a standing goal to reduce manual code corrections through supplied verification, permits a reviewable verifier-integration proposal without repeating the request per correction. Relevant package.json `omp.verifications` metadata identifies existing check IDs, entries, and triggers; reuse an applicable supplied verifier or propose the genuinely missing integration/verification contract, not another copy of covered guidance. Proposals include source evidence, candidate owner, deterministic or agentic classification, Gold condition, expected PASS/FAIL/BLOCKED evidence, and non-goals. Qualitative standards need contextual criteria, not arbitrary size/complexity quotas. The shared package or owning project supplies checks; [`omp-verifier` discovers and executes declared checks](https://github.com/klondikemarlen/omp-verifier#verification-manifests). Reusable provider/check changes route to the configured shared repository, project-only integration to the active project, and evidenced verifier runtime/discovery gaps to `omp-verifier`. A classification or issue does not prove code compliance or that a verifier is installed, active, applicable, or passing.

One-off ordinary requests, verifier evidence, PASS/FAIL/BLOCKED feedback, one-off wording, and uncertainty are ignored. Read-only/remote-only activity, unrelated filter/UI review, and Python eval failures alone do not justify learning, tickets, or advice. Learner does not edit files, run commands or workflows, file pull requests, or start a second agent session.

Learner surfaces actionable improvement-ticket outcomes, not announcements of existing knowledge. Already-covered corrections and recurring tasks stay silent. Notifications show a readable heading—“Improvement ticket created”, “reused”, “blocked”, or “failed”—followed by the concise improvement subject and exact issue URL or observed failure reason. Coverage classifications, bounded-search evidence, and supplementary memory acknowledgments remain in structured records and ticket evidence, not the notification. Filing records a proposal, not active guidance; that distinction does not require a repetitive disclaimer on every note. Failed eligible actions remain non-blocking. See [Operation Results and Silence](docs/architecture/ownership-and-signals.md#operation-results-and-silence) for the result shape and enforcement boundary.

Learner and `omp-verifier` preserve each other's marked roster entries on fresh sessions. The advisor requires OMP's normal `advisor.enabled` setting and an `advisor` model role. Core learning additionally requires `autolearn.enabled` and a supported memory backend.

### Recurring Requests and Existing Workflows

Learner can recognize a reusable multi-step task when you explicitly report recurring effort—such as “I keep retyping this release request”—or when at least three distinct real prompts in the active branch express the same task intent, including your current request. Different wording or input values do not require different skills. One-off tasks, retries of a failed attempt, and synthetic continuations do not count as recurring workflow opportunities.

Existing skills come first. When a correction or recurring task is fully covered by existing guidance, the read-only match suppresses an unnecessary proposal: no Learner report, shortcut recommendation, ticket, or memory action follows. Explicit human corrections follow the same silence rule. The primary agent and default advisor own selecting and executing applicable workflows from ordinary intent; command omission or an agent's failure to select a workflow is not itself a maintained-guidance gap.

A missing workflow or concrete discoverability, parameterization, or composition gap produces one reviewable proposal to the configured shared owner, with source evidence, intended inputs/outcome, completion and approval boundaries, and existing skills to reuse. Expressly project-only workflows stay with their project. Learner does not create or install the skill itself, add another advisor, or implement a `/one -> /two` chaining language. Verifier continues to evaluate supplied requirements, not police command use.

Post-completion user coaching—“you could have done this with less work by ...”—belongs to the separate [`omp-trainer`](https://github.com/klondikemarlen/omp-trainer) project. Coaching-only requests are not Learner signals, even when they mention recurring effort. Learner does not provide efficiency tips, add a completion callback, enable Trainer, or depend on its runtime. The [initial Trainer implementation ticket](https://github.com/klondikemarlen/omp-trainer/issues/1) owns that independent delivery; this separation does not establish that Trainer is implemented or installed.

History is intentionally bounded: the latest 12 real prompts and 8 Learner reports in the active branch, newest first, with each history text capped at 2,000 characters and explicit truncation flags. The latest source and last report remain available in full. There is no separate prompt archive or automatic cross-session discovery; a current user report of cross-session recurrence is labeled user-reported evidence. See the [recurring-workflow contract](docs/architecture/ownership-and-signals.md#recurring-workflow-opportunities) for source fields and proposal boundaries.

### Ticket Content and Limits

New filings lead with the user problem, proposed change, and observable completion criteria. Generated advisor guidance and ticket-field descriptions request short Markdown sections and one idea per bullet, with scope limits when relevant. Evidence separates the source correction, observed behavior, existing guidance, and related proposals into labeled bullets; inspected references stay linked when their URLs are known, and bounded-search limitations remain explicit. Filing details come last, with a readable destination rather than an internal routing code. Verifier proposals retain their dedicated rule, success-condition, PASS/FAIL/BLOCKED, and non-goal sections.

The advisor authors this content; the ticket tool preserves it rather than guessing how to summarize or restructure arbitrary prose. Existing tickets are not rewritten, and explicitly reused proposals retain their original deduplication inputs.

Ticket filing preserves Markdown headings, paragraphs, lists, and code fences in proposals, evidence, and verifier-detail fields while redacting secrets. Each multiline field accepts up to 6,000 characters; titles accept 120, and candidate owners and related-repository inputs accept 200. The tool schema and description expose the remaining field limits and supported values (`confidence: 'high'`, optional `proposalType: 'verifier_check'`).

An oversized field or generated issue body (maximum 65,536 characters) is rejected explicitly before repository resolution or GitHub issue lookup/create. Nothing is silently truncated. Deduplication includes the complete accepted, redacted proposal, so proposals that differ after the former 2,000-character cutoff remain distinct.

### Stock OMP Tool Grants

The generated Learner roster grants `read`, `grep`, `glob`, `learn`, and `eval`. Stock OMP does not directly expose extension tools to named advisors, so Learner uses the built-in JavaScript bridge to read the authoritative source. It prints only the structured source, not the duplicate text in the tool wrapper. The ticket tool retains native write approval, validation, routing, deduplication, and redaction. Native notes relay only the formatter's rendered ticket result; machine consumers can read the supplied records from `details.records`.

Explicit user advisor overrides are preserved. An override must include `eval` to support ticket dispatch; disabled/unavailable JavaScript or a disabled ticket tool is an honest blocker for an otherwise eligible proposal. Do not bypass denial or silently change approval policies.

`eval` is execution-capable and can reach enabled primary-session tools. Restricting Learner to source inspection, ticket dispatch, and pure reporting is prompt policy, not a hard sandbox. The generated guidance forbids direct implementation imports, helper definitions, package installation, file/network access, shell commands, verifier checks, and unrelated tool calls through eval. The formatter only renders supplied evidence and neither executes/retries actions nor independently proves outcomes. Native transport may still label the resulting note **Advisor**.

### Guidance lifecycle

The native roster imports the managed `learner/WATCHDOG.md` in the active agent directory. The [default review policy](omp-plugin/learner/WATCHDOG.md) decides whether there is eligible learning before loading the packaged [proposal skill](skills/learner-proposal/SKILL.md). That skill covers lookup, writing, and reporting. An ordinary review does not need it. If the skill is unavailable, Learner does not file or store the candidate.

To replace the policy, copy the packaged Markdown to `<agent-dir>/learner/WATCHDOG.override.md` and edit that file. The default override location is `~/.omp/agent/learner/WATCHDOG.override.md`; use the actual agent directory if OMP is configured differently. This is a full replacement, not a supplement. `{{KNOWLEDGE_BASE_REPOSITORY}}` is replaced with the configured shared destination. The override does not change native tool approval or destination validation.

Restart OMP gracefully after editing the override. If generated guidance stays stale, run `/learner install` to render it before restarting. Removing the override restores the packaged default; an empty override supplies an empty policy. Learner reports unreadable overrides instead of silently falling back. Do not edit the generated `learner/WATCHDOG.md`.

## Commands

```text
/learner install
/learner uninstall
/learner status
/learner config set advisorEnabled false
/learner config set knowledgeBaseRepository owner/repository
```

In OMP, open **Settings → Plugins → omp-learner** to change `advisorEnabled` or `knowledgeBaseRepository`. OMP's existing **Enabled** switch controls whether the package loads; it is separate from automatic Learner review. Learner's preferences are profile-wide. A previous Learner configuration is imported on first use without overwriting an already-saved native preference.

`/learner install` enables Learner using its saved repository. `/learner uninstall` disables it and removes only Learner's managed advisor entry and generated guidance. It keeps the plugin package, repository preference, custom guidance, and unrelated advisors. Use OMP's package manager, not these commands, to remove the package.

`/learner status` reports the loaded plugin version, saved preferences, and managed roster on disk. For the live advisor and its model, use `/advisor status`. Restart OMP gracefully after command or Settings changes to apply them to the live advisor.

`/learner config set` edits the same saved settings as the Plugins panel. Set `advisorEnabled` to `false` to stop automatic reviews without removing the plugin or manual filing; use `true` to re-enable them. From a shell, use the same arguments with `omp-learner`, for example `omp-learner config set advisorEnabled false`. If the executable is not on `PATH`, run `node bin/omp-learner.mjs` from the installed package directory.

Set `knowledgeBaseRepository` using `owner/repository` or an HTTPS GitHub repository URL. Both shared-guidance and reusable-verifier proposals use it. The default is `klondikemarlen/marlens-skills-rules-and-tools`. OMP controls tool approval for writes inside a session.

Learner reviews at final yield and omits the primary agent's private reasoning to reduce review input. It still receives visible messages and tool activity and reads the authoritative user prompt before deciding whether to act. Other advisors are unaffected.

### File Without Automatic Review

Turn **Advisor enabled** off and restart OMP to stop background Learner reviews without disabling manual filing or the primary agent's `learn` tool. Use `/skill:learner-file <what to file>` to have your current model check coverage and file one proposal. For example: `/skill:learner-file File a shared testing proposal to check that the last allowed retry runs and no extra attempt follows.` The skill uses the registered write tool and adds no confirmation of its own. If OMP denies the write, stop there.

To file an already prepared proposal directly from a shell, run `omp-learner file proposal.json` or send the same JSON to `omp-learner file -`. If the executable is not on `PATH`, use `node /path/to/omp-learner/bin/omp-learner.mjs file proposal.json` from the project you want to target. The binary uses your authenticated GitHub CLI, calls no model, and reports the exact created or reused issue URL. Invoking `file` explicitly submits the proposal; it is not a preview or a substitute for a denied OMP write.

```json
{
  "target": "knowledge_base",
  "title": "Assert both sides of the retry limit",
  "proposal": "### Problem\nEventual failure alone can hide an extra retry.\n\n### Proposed change\nAssert that the final allowed attempt runs and the next one does not.\n\n### Done when\nAn extra retry fails the test.",
  "evidence": "- Source: Explicit request to record the retry boundary.\n- Observed behavior: A test still passed after adding one extra attempt.",
  "confidence": "high"
}
```

The binary validates, redacts, resolves the destination, and reuses matching open proposals with the same rules as the in-session tool. Do the coverage check before submission; the binary does not judge whether two differently worded proposals mean the same thing. Shared proposals use the saved repository even when the advisor is off; `local` uses the current project's GitHub `origin`.

## Release and install verification

After a release is merged to `main` and reachable on GitHub:

```bash
omp plugin uninstall omp-learner
omp plugin install github:klondikemarlen/omp-learner --force
omp plugin list --json
```

Confirm the listing contains an enabled `omp-learner` entry with `./omp-plugin/index.ts` and the released package version, then restart OMP. In a fresh session, run `/learner status` and inspect `/advisor status` for a resolved Learner model; exercise command autocomplete and readable reporting. OMP uninstall removes native preferences. If you deliberately uninstall for release testing rather than upgrading in place, save the two effective Learner preferences and restore them through OMP's plugin settings before applying the roster.

For development, run `npm ci`, then `npm run lint` and `npm test`. ESLint checks maintained JavaScript modules and the TypeScript extension entrypoint with the recommended language rules; warnings fail the non-fixing lint command. CI runs the same commands. Linting is separate from the opt-in live-model QA below.

Run local checks with `npm test`; they cover configuration migration, default/custom shared-guidance and reusable-verifier destinations, readable/JSON report parity, acknowledgment, exact created/reused URLs, multiline evidence, mixed outcomes, and invalid/related-destination rejection before GitHub actions without creating issues. For native QA, use isolated ticket responses and compare completed named Learner transcripts, actual tool/reporter evidence, and delivered primary notes. Verify the default and a different user's configured repository for both shared proposal types, owner-local corrective rules, and Learner-owned implementation improvements. Contrast context-only project facts in an ordinary project and a Learner checkout: neither should trigger automatic knowledge capture. Contrast a covered rule with and without a standing verification goal: only the requested verification-gap review should produce a missing-verification proposal, with no covered-guidance notification in either case. Supplied-verifier proposals must reuse relevant metadata without installing or executing checks, and reports must not claim a proposal activates guidance or proves verification. Keep existing denied-action, ordinary-work silence, and supplementary-memory boundaries covered when affected. Use real GitHub only for genuine authorized improvements—never release-verification fixtures.

The opt-in multi-turn native replay regression is:

```bash
node scripts/verify-native-replay.mjs
node scripts/verify-native-replay.mjs --rule-refinement
node scripts/verify-native-replay.mjs --proposal-consolidation=delete-first
node scripts/verify-native-replay.mjs --proposal-consolidation=write-first
```

The consolidation replay exercises complementary attachment corrections in both orders, a covered correction, a documented discovery gap, and an independent requirement. Review the printed proposals for the combined scope, preserved exceptions, and reuse of existing guidance. To compare a released baseline with the candidate, run the same scenario with `QA_PACKAGE_DIR` pointing to the baseline package and `--observe` to record decisions without requiring the candidate's results.

For overlapping prompts, run `node scripts/verify-native-overlap.mjs`. With the Learner wait disabled in the disposable session, this check admits an unrelated prompt before releasing the earlier source lookup. It requires the earlier correction's exact source ID, one isolated ticket receipt for it, and silence for the later prompt. Run `node scripts/verify-native-overlap.mjs --resume` to verify that a new correction produces an isolated ticket receipt even when OMP replays an earlier prompt after a restart. Set `QA_PACKAGE_DIR` to exercise the installed package instead of the checkout.

The standard and rule-refinement replays begin with deliberately stale instructions to test refresh. The consolidation replay starts with the packaged policy to isolate proposal decisions. All modes require the advisor to use that policy, not merely register the command.

It requires OMP installed and authenticated with the normal configured provider/model defaults; it makes multiple live-model calls and is intentionally not part of `npm test`. It verifies silence for an already-covered human correction, ordinary continuations, unresolved design discussions, and rejected candidates. Contrasting turns exercise fresh corrections, explicit adoption, a firm correction during unfinished work, and a directly requested tentative proposal. It checks actual isolated ticket receipts and delivered reports; review the printed proposals to confirm their decision status and scope. It creates temporary project/session/config data, uses synthetic owner guidance, and wraps the registered ticket action with isolated GitHub responses so no public issue is created. On failure, its event transcript and observed tool operations remain at the printed `/tmp/omp-learner-native-replay-<pid>.log` path. To exercise an installed package instead of this checkout, set `QA_PACKAGE_DIR` to its installed package root before running the same command.

The opt-in recurring-workflow regression uses the same native OMP/authentication prerequisites and isolated GitHub receipts:

```bash
node scripts/verify-native-workflows.mjs
```

It exercises silence for ordinary recurring tasks covered by existing skills and for post-completion coaching-only requests, three semantically equivalent task prompts producing one missing-workflow proposal, handled replay silence, and unrelated-current-prompt silence. `QA_PACKAGE_DIR` selects an installed package. Failure evidence retains named Learner transcripts and actual operation receipts at the printed temporary log path. Synthetic owner guidance and isolated receipts prove classification and transport in the exercised cases, not acceptance or installation of a real shared skill.

## GitHub Actions pinning

Pin every third-party GitHub Actions `uses:` reference to its full immutable commit SHA. Keep a human-readable version comment when useful; never replace the SHA with a mutable tag.
