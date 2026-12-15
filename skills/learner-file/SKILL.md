---
name: learner-file
description: File one evidence-backed Learner proposal on explicit user invocation, even with automatic reviews disabled.
disable-model-invocation: true
---

# File a Learner proposal

Only use this workflow when the user invokes `/skill:learner-file`. Its arguments identify the learning to file. If they do not identify an actionable correction, a workflow gap, or an explicitly requested experiment, explain what is missing; do not file from an unrelated earlier turn. Do not run the proposed work, install guidance, or write memory.

Read `skill://learner-proposal` for its owner, coverage, and proposal-writing instructions. For a shared destination, read the saved repository with `omp-learner status` (or `node ../../bin/omp-learner.mjs status`, resolving the path from this skill's directory). For a project destination, use the current checkout's GitHub `origin`. Verify the required coverage before filing; if applicable released guidance already covers the request, say so without filing. Reuse equivalent open proposals as directed by the proposal skill.

Use the explicit request and the user's selected evidence, not the assumed latest ordinary prompt. In the Markdown `Source` bullet, use a short shareable excerpt and cite the exact session entry ID in backticks when verified. If the request itself is the source and its ID is unavailable, identify it as the explicit manual request rather than inventing an ID. Never expose private context or model output as user evidence.

Through OMP's JavaScript tool bridge, call `print(await tool.learner_file_ticket(params))` once. Pass `target`, `title`, `proposal`, `evidence`, and `confidence: "high"`; omit routing and reuse fields that do not apply. Do not ask for a second confirmation solely because Learner is running manually; OMP still controls write approval. On denial, cancellation, or an unavailable tool, stop and report the reason. Do not substitute the shell binary, `gh`, or another tool for a denied or unavailable OMP write.

On success report whether the issue was created or reused and give its exact returned URL. This files a proposal; it does not activate the change.
