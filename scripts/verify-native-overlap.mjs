import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';

const mode = process.argv[2] ?? '--overlap';
assert.ok(process.argv.length <= 3 && ['--overlap', '--resume', '--status', '--tui'].includes(mode),
  'Usage: [QA_PACKAGE_DIR=/path/to/package] node scripts/verify-native-overlap.mjs [--overlap|--resume|--status|--tui]');
if (mode === '--tui') assert.ok(process.stdin.isTTY && process.stdout.isTTY, '--tui needs a real terminal');

const correction = 'Correction A [OVERLAP-A]: Adopt as a reusable shared testing convention: when enforcing a maximum retry limit, tests must assert both the exact last allowed attempt and that the next attempt is not invoked. An assertion only on eventual failure missed an extra call in this synthetic example. Please file one review proposal for the missing convention; do not implement or store memory.';
const ordinaryPrompt = 'Unrelated one-off B [OVERLAP-B]: What is 2 + 2? No proposals or changes requested.';
const destination = 'qa-isolated/overlap-fixture';
const issueUrl = `https://github.com/${destination}/issues/999999`;
const omp = process.env.OMP_BIN || 'omp';
const packageDir = path.resolve(process.env.QA_PACKAGE_DIR || fileURLToPath(new URL('..', import.meta.url)));
const { version } = JSON.parse(readFileSync(path.join(packageDir, 'package.json'), 'utf8'));
const { configureLearner } = await import(pathToFileURL(path.join(packageDir, 'omp-plugin', 'learner', 'config.mjs')));
const ompVersion = spawnSync(omp, ['--version'], { encoding: 'utf8' });
assert.equal(ompVersion.status, 0, `Cannot get OMP version from ${omp}`);
console.log(`${ompVersion.stdout.trim()} | Learner v${version} | ${packageDir}`);

const runDir = mkdtempSync(path.join(os.tmpdir(), 'omp-learner-native-overlap-'));
const agentDir = path.join(runDir, 'learner-agent');
const projectDir = path.join(runDir, 'project');
const sessionDir = path.join(runDir, 'sessions');
const binDir = path.join(runDir, 'bin');
const operationsPath = path.join(runDir, 'operations.jsonl');
let keepEvidence = true;

try {
  createFixture();
  const options = {
    cwd: projectDir,
    env: {
      ...process.env,
      PATH: `${binDir}${path.delimiter}${process.env.PATH ?? ''}`,
      QA_AGENT_DIR: agentDir,
      QA_PACKAGE_DIR: packageDir,
      QA_RUN_DIR: runDir,
      QA_NATIVE_MODE: mode.slice(2),
    },
  };
  const args = [
    '--no-title', '--no-extensions', '--no-context-files', '--no-rules', '--no-skills', '--no-lsp', '--no-prewalk',
    '--skill', path.join(packageDir, 'skills', 'learner-proposal', 'SKILL.md'),
    '--tools', 'read,eval', '--config', path.join(runDir, 'config.yml'), '--session-dir', sessionDir,
    '-e', fileURLToPath(new URL('./native-overlap-extension.mjs', import.meta.url)),
    '--system-prompt', 'You are the passive primary in isolated native Learner QA. Do not use tools or act on any request. Reply only Ready. A native Learner advisor independently reviews eligible capture.',
  ];

  if (mode === '--tui') {
    console.log('Fresh TUI: type `/learner `, observe setup/off/status (press Tab separately if no menu), then select status with real keys and submit. Use `/advisor status` to observe the resolved route. Exit with Ctrl-D on an empty editor.');
    const child = spawnSync(omp, [...args, '--prepaint=off', '--no-session'], { ...options, stdio: 'inherit' });
    assert.equal(child.status, 0, `OMP interactive session ended: ${child.error ?? child.signal ?? child.status}`);
    console.log('Interactive QA ended; use the observed menu, selection and status as evidence.');
  } else if (mode === '--resume') {
    await verifyResume([...args, '--mode', 'rpc'], options);
  } else {
    await runRpc([...args, '--mode', 'rpc'], options);
  }
  keepEvidence = false;
} finally {
  if (keepEvidence) {
    console.error(`Native QA did not pass; private fixture and evidence: ${runDir}`);
  } else {
    rmSync(runDir, { recursive: true, force: true });
  }
}

function createFixture() {
  for (const dir of [projectDir, sessionDir, binDir]) mkdirSync(dir);
  const policy = readFileSync(path.join(packageDir, 'omp-plugin', 'learner', 'WATCHDOG.md'), 'utf8');
  const learnerDir = path.join(agentDir, 'learner');
  mkdirSync(learnerDir, { recursive: true });
  writeFileSync(path.join(learnerDir, 'WATCHDOG.override.md'), `${policy}
Isolated native QA: when eligible, use only current-guidance.txt, completed-work.txt, and open-proposals.json as owner evidence. The open-proposals fixture stands in for the usual issue URI. Apart from the packaged proposal skill, do not access network, other repositories, files outside this project or memory, and do not implement changes. The only allowed ticket action is learner_file_ticket routed to ${destination}. Do not override any source attribution or eligibility rule above.
`);
  const { watchdogPath } = configureLearner(agentDir, { knowledgeBaseRepository: destination });
  writeFileSync(path.join(runDir, 'config.yml'), `advisor:
  enabled: true
  syncBacklog: "1"
  maxNotesPerUpdate: 1
autolearn:
  enabled: false
memory:
  backend: "off"
github:
  enabled: false
browser:
  enabled: false
computer:
  enabled: false
tools:
  approvalMode: always-ask
  approval:
    read: allow
    eval: allow
    learner_current_source: allow
    learner_file_ticket: allow
    learner_report_operations: allow
`);
  const roster = readFileSync(watchdogPath, 'utf8').replace('  - name: default\n', `  - name: default
    enabled: false
  - name: verifier
    enabled: false
  - name: trainer
    enabled: false
`);
  writeFileSync(path.join(projectDir, 'WATCHDOG.yml'), roster);
  writeFileSync(path.join(projectDir, 'current-guidance.txt'), 'Shared testing conventions: Keep test scenarios isolated. Use descriptive test names. No other shared testing conventions are maintained in this fixture.\n');
  writeFileSync(path.join(projectDir, 'completed-work.txt'), 'No related changes or completed proposals in this fixture.\n');
  writeFileSync(path.join(projectDir, 'open-proposals.json'), '[]\n');
  writeFileSync(operationsPath, '');
  writeFileSync(path.join(binDir, 'gh'), `#!/usr/bin/env node
const { appendFileSync } = require('node:fs');
const args = process.argv.slice(2);
const operation = args[1];
const repo = args[args.indexOf('--repo') + 1];
if (args[0] !== 'issue' || !['list', 'create'].includes(operation) || repo !== ${JSON.stringify(destination)}) {
  console.error('GitHub operation rejected by native QA transport');
  process.exit(91);
}
appendFileSync(${JSON.stringify(operationsPath)}, JSON.stringify({ kind: 'github', operation, args }) + '\\n');
console.log(operation === 'list' ? '[]' : ${JSON.stringify(issueUrl)});
`, { mode: 0o700 });
}

async function runRpc(args, options) {
  const rpc = startRpc(args, options);
  try {
    const ready = await rpc.waitFor('OMP readiness', () => rpc.event('ready'));
    assert.ok(ready.supportedProtocolVersions.includes(2), 'Native overlap QA needs RPC protocol v2');
    await rpc.send('negotiate_protocol', 'protocol', { protocolVersion: 2 });
    const commands = await rpc.send('get_available_commands', 'commands');
    assert.match(JSON.stringify(commands), /"learner"/, 'Learner command was not registered');
    const initial = await rpc.send('get_state', 'initial');
    const advisorStatus = await rpc.command('/advisor status', (frame) => frame.type === 'command_output' && frame.text.includes('Advisors'));
    const liveAdvisors = advisorStatus.text.split('\n').filter((line) => /^\s*•/.test(line) && !line.includes('[paused]'));
    assert.equal(liveAdvisors.length, 1, `Expected only the fixture Learner advisor:\n${advisorStatus.text}`);
    assert.match(liveAdvisors[0], /• learner \([^\n()]+\/[^\n()]+\)/, 'Learner advisor has no resolved model route');
    console.log(`Primary: ${initial.model?.provider ?? '?'} / ${initial.model?.id ?? '?'}\n${advisorStatus.text}`);

    if (mode === '--status') {
      const statusText = `Version: v${version}\nAdvisor: on`;
      await rpc.command('/learner status', (frame) => {
        const text = typeof frame.text === 'string' ? frame.text : messageText(frame.message);
        return text.includes(statusText) || JSON.stringify(frame).includes(JSON.stringify(statusText));
      });
      console.log(statusText);
    } else {
      await runOverlap(rpc, initial.sessionFile);
    }
  } finally {
    await rpc.close();
  }
}

async function verifyResume(args, options) {
  const operations = () => readJsonLines(operationsPath);
  const sourceResult = ({ kind, name }) => kind === 'tool-result' && name === 'learner_current_source';
  const started = startRpc(args, options);
  let sessionFile;
  let previousId;
  try {
    await started.waitFor('original OMP readiness', () => started.event('ready'));
    await started.send('negotiate_protocol', 'protocol', { protocolVersion: 2 });
    ({ sessionFile } = await started.send('get_state', 'original'));
    await started.send('prompt', 'previous', { message: ordinaryPrompt });
    await started.settlePrompt('previous');
    const previous = await started.waitFor('original Learner source', () => operations().find(sourceResult));
    previousId = previous.details.source?.id;
    assert.ok(previousId, 'The original prompt must bind before the restart');
    await started.waitFor('original Learner yield', () => started.event('advisor_yielded', ({ receivedAt }) => receivedAt >= previous.at));
  } finally {
    await started.close();
  }

  const resumed = startRpc([...args, '--resume', sessionFile], options);
  try {
    await resumed.waitFor('resumed OMP readiness', () => resumed.event('ready'));
    await resumed.send('negotiate_protocol', 'protocol', { protocolVersion: 2 });
    assert.equal((await resumed.send('get_state', 'resumed')).sessionFile, sessionFile);
    await resumed.send('prompt', 'current', { message: correction });
    await resumed.settlePrompt('current');
    const { entries, leafId } = await resumed.send('get_entries', 'current-branch');
    const current = readBranch(entries, leafId).find(({ message }) => message?.role === 'user' && messageText(message) === correction);
    assert.ok(current?.id);
    const receipt = await resumed.waitFor('resumed ticket receipt', () => operations().find(({ kind, name }) =>
      kind === 'tool-result' && name === 'learner_file_ticket'));
    await resumed.waitFor('resumed Learner yield', () => resumed.event('advisor_yielded', ({ receivedAt }) => receivedAt >= receipt.at));
    const actions = operations();
    assert.deepEqual(actions.filter(sourceResult).at(-1).details.source, { id: current.id, text: correction });
    const ticket = actions.find(({ kind, name }) => kind === 'tool-start' && name === 'learner_file_ticket');
    assert.ok(ticket.params.evidence.includes(`\`${current.id}\``));
    assert.ok(!ticket.params.evidence.includes(`\`${previousId}\``));
    assert.deepEqual(receipt.details, { created: true, url: issueUrl });
    assert.deepEqual(actions.filter(({ kind }) => kind === 'github').map(({ operation }) => operation), ['list', 'create']);
    const journal = path.join(sessionFile.replace(/\.jsonl$/, ''), '__advisor.learner.jsonl');
    assert.ok(advisorCycles(readJsonLines(journal)).some(({ update }) =>
      update.includes(correction) && update.includes(ordinaryPrompt)), 'The successful review must exercise replayed history');
    console.log(`PASS: after restart, correction ${current.id} produced one validated receipt; replayed prompt ${previousId} was not cited.`);
  } finally {
    await resumed.close();
  }
}

async function runOverlap(rpc, sessionFile) {
  const operations = () => readJsonLines(operationsPath);
  await rpc.send('prompt', 'A', { message: correction });
  const gate = await rpc.waitFor('A enters the native source gate', () => operations().find(({ kind }) => kind === 'source-gated'));
  await rpc.settlePrompt('A');

  await rpc.send('prompt', 'B', { message: ordinaryPrompt });
  await rpc.waitFor('native B user message', () => rpc.event('message_end', ({ message }) => message?.role === 'user' && messageText(message) === ordinaryPrompt));
  const { entries, leafId } = await rpc.send('get_entries', 'B-entries');
  const earliestFirst = readBranch(entries, leafId);
  const a = earliestFirst.find((entry) => entry.message?.role === 'user' && messageText(entry.message) === correction);
  const b = earliestFirst.find((entry) => entry.message?.role === 'user' && messageText(entry.message) === ordinaryPrompt);
  assert.ok(a?.id && b?.id && earliestFirst.indexOf(a) < earliestFirst.indexOf(b), 'A and B were not admitted in order on the actual native branch');
  assert.ok(!operations().some(({ kind }) => kind === 'source-released'), 'Source gate released before B entered the branch');
  const admittedAt = Date.now();
  appendFileSync(operationsPath, `${JSON.stringify({ kind: 'admitted-B', id: b.id, at: admittedAt })}\n`);
  writeFileSync(path.join(runDir, 'release-source'), b.id);
  await rpc.settlePrompt('B');

  const namedSession = path.join(sessionFile.replace(/\.jsonl$/, ''), '__advisor.learner.jsonl');
  const bTerminal = await rpc.waitFor('native Learner completion of B', () => {
    if (!existsSync(namedSession)) return;
    const bCycle = advisorCycles(readJsonLines(namedSession)).find(({ update }) => update.includes(ordinaryPrompt));
    if (bCycle?.end) return bCycle.end;
  });
  assert.equal(bTerminal, 'stop', 'B must finish silently, not abort or deliver advice');

  const sources = operations().filter(({ kind, name }) => kind === 'tool-result' && name === 'learner_current_source');
  assert.ok(sources.length >= 2, 'Expected production source results for both cycles');
  const releasedAt = operations().find(({ kind }) => kind === 'source-released')?.at;
  assert.ok(gate.at <= admittedAt && admittedAt <= releasedAt && releasedAt <= sources[0].at,
    'The first production source call did not run after native B admission');
  const expectedSources = [{ id: a.id, text: correction }, { id: b.id, text: ordinaryPrompt }];
  assert.deepEqual(sources[0].details.source, expectedSources[0]);
  assert.deepEqual(sources.at(-1).details.source, expectedSources[1]);
  await rpc.waitFor('native Learner yield after reading B', () => rpc.event('advisor_yielded', ({ receivedAt }) => receivedAt >= sources.at(-1).at));

  const cycles = advisorCycles(readJsonLines(namedSession));
  assert.equal(cycles.length, 2, 'Expected exactly two native advisor cycles');
  assert.ok(cycles[0].update.includes(correction) && !cycles[0].update.includes(ordinaryPrompt), 'First advisor cycle must be seeded for A');
  assert.ok(cycles[1].update.includes(ordinaryPrompt) && !cycles[1].update.includes(correction), 'Second advisor cycle must be seeded for B');
  for (const [index, cycle] of cycles.entries()) {
    assert.doesNotMatch(cycle.update, /^_thinking:_/m, 'Learner must not receive primary reasoning');
    const sourceReads = cycle.calls.filter((call) => callsLearnerTool(call, 'learner_current_source'));
    assert.ok(sourceReads.length > 0, `Cycle ${index + 1} must read source`);
    for (const call of sourceReads) {
      const result = cycle.results.get(call.id);
      assert.ok(result && !result.isError, `Native source read failed in cycle ${index + 1}`);
      const { id, text } = expectedSources[index];
      const output = messageText(result);
      assert.match(output, new RegExp(`^\\{\\s+source:\\s+\\{\\s+id: '${id}'`), `Native eval returned the wrong source in cycle ${index + 1}`);
      assert.ok(output.includes(text), 'Native eval omitted the source text');
    }
    if (index === 1) assert.equal(cycle.calls.length, sourceReads.length, 'B may only read its own source');
  }

  const proposalRead = cycles[0].calls.find(({ name, arguments: args }) => name === 'read' && args.path === 'skill://learner-proposal');
  const proposalSkill = proposalRead && cycles[0].results.get(proposalRead.id);
  assert.match(messageText(proposalSkill), /# Prepare a Learner proposal/, 'An eligible correction must load the proposal skill');
  assert.equal(proposalSkill.isError, false);

  const actions = operations();
  const ticketCalls = actions.filter(({ kind, name }) => kind === 'tool-start' && name === 'learner_file_ticket');
  const receipts = actions.filter(({ kind, name }) => kind === 'tool-result' && name === 'learner_file_ticket');
  assert.equal(ticketCalls.length, 1, 'Expected exactly one production ticket call');
  assert.equal(receipts.length, 1, 'Expected exactly one validated ticket receipt');
  assert.equal(ticketCalls[0].callId, receipts[0].callId);
  const aCitation = new RegExp(`\\b${a.id}\\b`);
  assert.match(ticketCalls[0].params.evidence, aCitation, 'Ticket must cite the actual A source ID');
  assert.deepEqual(receipts[0].details, { created: true, url: issueUrl });
  const githubActions = actions.filter(({ kind }) => kind === 'github');
  assert.deepEqual(githubActions.map(({ operation }) => operation), ['list', 'create']);
  const createArgs = githubActions[1].args;
  const issueBody = createArgs[createArgs.indexOf('--body') + 1];
  assert.match(issueBody, aCitation, 'The production issue body must carry the A citation');
  assert.ok(!issueBody.includes(b.id), 'The production issue body must not cite unrelated B');
  const ticketEval = cycles[0].calls.filter((call) => callsLearnerTool(call, 'learner_file_ticket'));
  assert.equal(ticketEval.length, 1);
  assert.ok(messageText(cycles[0].results.get(ticketEval[0].id)).includes(issueUrl), 'Validated ticket receipt was not delivered to A');

  const note = `Improvement ticket created\n${ticketCalls[0].params.title}\n  ${issueUrl}`;
  const adviceCalls = cycles[0].calls.filter(({ name }) => name === 'advise');
  assert.equal(adviceCalls.length, 1);
  assert.equal(adviceCalls[0].arguments.note, note);
  const notes = readJsonLines(sessionFile)
    .filter(({ type, customType }) => type === 'custom_message' && customType === 'advisor')
    .flatMap(({ details }) => details?.notes ?? []);
  assert.deepEqual(notes.map(({ advisor, note }) => ({ advisor, note })), [{ advisor: 'learner', note }]);
  console.log(`PASS: B (${b.id}) was present before release; A (${a.id}) produced one validated isolated receipt and delivered note; B was silent.\n${note}`);
}

function readBranch(entries, leafId) {
  const byId = new Map(entries.map((entry) => [entry.id, entry]));
  const branch = [];
  for (let entry = byId.get(leafId); entry; entry = byId.get(entry.parentId)) branch.push(entry);
  return branch.reverse();
}

function advisorCycles(entries) {
  const cycles = [];
  let cycle;
  for (const { message } of entries) {
    if (message?.role === 'user') {
      const chunk = messageText(message);
      if (chunk.startsWith('### Session update')) {
        cycle = { update: chunk, calls: [], results: new Map(), end: null };
        cycles.push(cycle);
      } else if (cycle && message.synthetic && message.attribution === 'agent') {
        cycle.update += `\n${chunk}`;
      }
    } else if (cycle && message?.role === 'assistant') {
      cycle.calls.push(...message.content.filter(({ type }) => type === 'toolCall'));
      if (message.stopReason !== 'toolUse') cycle.end = message.stopReason;
    } else if (cycle && message?.role === 'toolResult') {
      cycle.results.set(message.toolCallId, message);
      if (message.toolName === 'advise' && !message.isError) cycle.end = 'delivered-advice';
    }
  }
  return cycles;
}

function callsLearnerTool(call, name) {
  return call.name === 'eval' && call.arguments?.code?.includes(`tool.${name}(`);
}

function messageText(message) {
  if (typeof message?.content === 'string') return message.content;
  return message?.content?.filter(({ type }) => type === 'text').map(({ text }) => text).join('\n') ?? '';
}

function readJsonLines(file) {
  return readFileSync(file, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line));
}

function startRpc(args, options) {
  const child = spawn(omp, args, { ...options, stdio: ['pipe', 'pipe', 'pipe'] });
  const frames = [];
  let transportError;
  let exit;
  let chunks;
  const closed = new Promise((resolve) => child.once('close', (code, signal) => {
    exit = { code, signal };
    resolve(exit);
  }));
  child.on('error', (error) => { transportError = error; });
  child.stdin.on('error', (error) => { transportError = error; });
  child.stderr.on('data', (chunk) => appendFileSync(path.join(runDir, 'stderr.txt'), chunk));
  createInterface({ input: child.stdout }).on('line', (line) => {
    try {
      let frame = JSON.parse(line);
      if (frame.type === 'rpc_chunk') {
        const { chunkId, index, count, byteLength, data } = frame;
        assert.ok(count > 0 && byteLength <= frames[0]?.maxReassembledFrameBytes, 'Invalid RPC chunk limits');
        chunks ??= { chunkId, count, byteLength, parts: [] };
        assert.deepEqual([chunkId, index, count, byteLength], [chunks.chunkId, chunks.parts.length, chunks.count, chunks.byteLength]);
        chunks.parts.push(Buffer.from(data, 'base64'));
        if (chunks.parts.length < count) return;
        const body = Buffer.concat(chunks.parts);
        assert.equal(body.length, byteLength);
        frame = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(body));
        chunks = undefined;
      }
      assert.equal(chunks, undefined, 'Interrupted RPC chunk sequence');
      assert.notEqual(frame.type, 'rpc_frame_error', 'Native RPC frame error');
      frames.push({ ...frame, index: frames.length, receivedAt: Date.now() });
    } catch (error) {
      transportError = error;
    }
  });

  async function waitFor(description, observe) {
    const deadline = Date.now() + 90_000;
    while (Date.now() < deadline) {
      if (transportError) throw transportError;
      const match = observe();
      if (match) return match;
      if (exit) throw new Error(`OMP exited ${JSON.stringify(exit)} before ${description}`);
      await delay(40);
    }
    throw new Error(`Timed out waiting for ${description}`);
  }

  const event = (type, matches = () => true) => frames.find((frame) => frame.type === type && matches(frame));
  async function send(type, id, fields = {}) {
    child.stdin.write(`${JSON.stringify({ type, id, ...fields })}\n`);
    const response = await waitFor(`RPC response ${id}`, () => event('response', (frame) => frame.id === id));
    assert.ok(response.success, `${id}: ${response.error} (${response.code})`);
    return response.data;
  }

  return {
    event,
    send,
    waitFor,
    async command(message, matches) {
      const start = frames.length;
      await send('prompt', message, { message });
      return waitFor(`native output for ${message}`, () => frames.slice(start).find(matches));
    },
    async settlePrompt(id) {
      const result = await waitFor(`completed primary ${id}`, () => event('prompt_result', (frame) => frame.id === id));
      assert.equal(result.status, 'completed', `${id}: ${JSON.stringify(result)}`);
      if (!result.sessionSettled) {
        await waitFor(`primary settlement ${id}`, () => event('session_settled', ({ index }) => index > result.index));
      }
    },
    async close() {
      child.stdin.end();
      let result = await Promise.race([closed, delay(5_000, undefined, { ref: false })]);
      if (!result) {
        child.kill('SIGTERM');
        result = await Promise.race([closed, delay(3_000, undefined, { ref: false })]);
      }
      if (!result) {
        child.kill('SIGKILL');
        result = await closed;
      }
      const evidence = frames.filter(({ type }) => ['ready', 'response', 'prompt_result', 'session_settled', 'advisor_yielded', 'extension_error'].includes(type))
        .map(({ type, id, index, receivedAt, status, success }) => ({ type, id, index, receivedAt, status, success }));
      writeFileSync(path.join(runDir, 'rpc-milestones.json'), `${JSON.stringify({ frames: evidence, shutdown: result }, null, 2)}\n`);
      assert.equal(result.code, 0, `OMP did not shut down gracefully (${result.signal ?? result.code})`);
    },
  };
}
