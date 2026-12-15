import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

import { configureLearner } from '../omp-plugin/learner/config.mjs';
import { registerLearnerOrigin } from '../omp-plugin/learner/origin.mjs';
import { createLearnerSourceTool } from '../omp-plugin/learner/source.mjs';
import { createLearnerTicketTool } from '../omp-plugin/learner/ticket.mjs';

const IDEMPOTENT_PROMPT = 'Use the exact native user entry even when prompts repeat.';
const ISSUE_URL = 'https://github.com/fixture/repository/issues/1';
const INVALID_SOURCE = /no valid source bound/;
const scalar = {
  describe() { return this; },
  int() { return this; },
  max() { return this; },
  optional() { return this; },
  positive() { return this; },
};
const z = { object: (shape) => shape, enum: (values) => values, string: () => scalar, number: () => scalar, boolean: () => scalar };

const user = (id, text = IDEMPOTENT_PROMPT, flags) => ({
  id,
  type: 'message',
  message: { role: 'user', content: [{ type: 'text', text }], attribution: 'user', ...flags },
});
const userChunk = (text) => ({ role: 'user', synthetic: true, attribution: 'agent', content: [{ type: 'text', text }] });
const heading = (text = IDEMPOTENT_PROMPT) => userChunk(`### Session update\n\n**user**:\n${text}\n`);
const markerChunk = (marker) => userChunk(`[${marker.customType}] ${marker.content}\n`);
const evalRow = (id) => ({ role: 'assistant', stopReason: 'toolUse', content: [{ type: 'toolCall', name: 'eval', id }] });
const evalResult = (toolCallId) => ({ role: 'toolResult', toolCallId, content: [] });

function reviewFixture(t) {
  const root = mkdtempSync(path.join(os.tmpdir(), 'learner-review-origin-'));
  t.after(() => rmSync(root, { force: true, recursive: true }));
  configureLearner(root, { knowledgeBaseRepository: 'fixture/repository' });
  const journalDir = path.join(root, 'session');
  const journal = path.join(journalDir, '__advisor.learner.jsonl');
  mkdirSync(journalDir);

  const entries = new Map();
  let leaf = null;
  const append = (entry) => {
    entries.set(entry.id, { ...entry, parentId: leaf });
    leaf = entry.id;
  };
  append({ id: 'root', type: 'custom', customType: 'session_activation' });

  const sessionManager = {
    getSessionFile: () => `${journalDir}.jsonl`,
    getLeafId: () => leaf,
    getEntry: (id) => entries.get(id),
    getBranch: () => {
      const branch = [];
      for (let id = leaf; id !== null; id = entries.get(id).parentId) branch.unshift(entries.get(id));
      return branch;
    },
  };
  const main = { agent: { kind: 'main' }, sessionManager };
  const advisor = { ...main, agent: { id: 'advisor', kind: 'sub' } };
  const listeners = new Map();
  const emit = (event, payload, ctx = main) => listeners.get(event)(payload, ctx);
  let enabled = true;
  const origin = registerLearnerOrigin({ on: (event, handler) => listeners.set(event, handler) }, () => enabled);
  const sourceTool = createLearnerSourceTool({ origin, z });
  const github = [];
  const ticketTool = createLearnerTicketTool({
    origin,
    z,
    agentDir: root,
    runGh: async (args) => {
      github.push(args[1]);
      return args[1] === 'list' ? '[]' : ISSUE_URL;
    },
  });

  return {
    main, advisor, append, github, emit, journal,
    setEnabled(value) { enabled = value; },
    setLeaf(id) { leaf = id; },
    prepare: (reason = 'prompt', ctx) => emit('before_agent_start', { reason }, ctx)?.message,
    storeMarker: (id, marker) => append({ id, type: 'custom_message', ...marker }),
    writeUpdate(...messages) {
      const records = messages.map((message, index) => ({
        type: 'message', id: `journal-${index}`, parentId: index === 0 ? null : `journal-${index - 1}`, message,
      }));
      writeFileSync(journal, records.map((record) => JSON.stringify(record)).join('\n') + '\n');
    },
    startEval: (id, ctx = advisor) => emit('tool_call', { toolName: 'eval', toolCallId: id }, ctx),
    finishEval: (id) => emit('tool_result', { toolName: 'eval', toolCallId: id }),
    read: async (id = 'js-learner_current_source-one', params = {}) => (await sourceTool.execute(id, params, undefined, undefined, main)).details,
    retirement(sourceId, callId) {
      const invocation = origin.capture('learner_retire_memory', 'js-learner_retire_memory-one', main);
      return origin.readRetirement(invocation, undefined, sourceId, callId);
    },
    file: (evidence, id = 'js-learner_file_ticket-one') => ticketTool.execute(id, {
      target: 'knowledge_base', title: 'Durable correction', proposal: 'Use the exact reviewed source.', evidence, confidence: 'high',
    }, undefined, undefined, main),
  };
}

function recordLearn(fixture, id, memory, { isError = false, receipt = 'Lesson stored.', args = {}, parallel = [] } = {}) {
  fixture.append({ id: `call-${id}`, type: 'message', message: {
    role: 'assistant', timestamp: 100, content: [
      { type: 'toolCall', name: 'learn', id, arguments: { memory, context: 'private', ...args } }, ...parallel,
    ],
  } });
  fixture.append({ id: `result-${id}`, type: 'message', message: {
    role: 'toolResult', timestamp: 110, toolName: 'learn', toolCallId: id, isError, content: [{ type: 'text', text: receipt }],
  } });
}

test('a delayed review sees acknowledged primary writes for its own prompt only', async (t) => {
  const fixture = reviewFixture(t);
  const marker = fixture.prepare();
  fixture.append(user('origin'));
  fixture.storeMarker('origin-marker', marker);
  recordLearn(fixture, 'stored', 'Preserve the original failure.');
  recordLearn(fixture, 'queued', 'Keep the initial diagnosis.', { receipt: 'Lesson queued for retention.' });
  recordLearn(fixture, 'failed', 'Failed write', { isError: true });
  recordLearn(fixture, 'unconfirmed', 'Unconfirmed write', { receipt: 'Cancelled.' });
  fixture.append(user('continuation', 'Synthetic', { synthetic: true }));
  recordLearn(fixture, 'synthetic-write', 'Ignore');
  fixture.append(user('later'));
  recordLearn(fixture, 'later-write', 'Unrelated');
  fixture.startEval('inspect');
  fixture.writeUpdate(heading(), markerChunk(marker), evalRow('inspect'));

  assert.deepEqual((await fixture.read()).stockLearnings, [
    { memory: 'Keep the initial diagnosis.' }, { memory: 'Preserve the original failure.', callId: 'stored', context: 'private' },
  ]);
  assert.deepEqual(await fixture.retirement('origin', 'stored'), {
    memory: 'Preserve the original failure.', context: 'private', timestamp: 100, completedAt: 110,
  });
  assert.equal(await fixture.retirement('origin', 'later-write'), null);
  assert.equal(await fixture.retirement('later', 'stored'), null);
  assert.equal(await fixture.retirement('origin', 'queued'), null);
});

test('global, managed-skill and parallel writes remain leads but cannot authorize deletion', async (t) => {
  const fixture = reviewFixture(t);
  const marker = fixture.prepare();
  fixture.append(user('origin'));
  fixture.storeMarker('origin-marker', marker);
  recordLearn(fixture, 'shared', 'Keep shared memory.', { args: { scope: 'global' } });
  recordLearn(fixture, 'skill', 'Keep skill memory.', { args: { skill: { name: 'review' } } });
  recordLearn(fixture, 'batch', 'Keep concurrent memory.', {
    parallel: [{ type: 'toolCall', name: 'eval', id: 'other', arguments: {} }],
  });
  fixture.startEval('inspect');
  fixture.writeUpdate(heading(), markerChunk(marker), evalRow('inspect'));

  assert.deepEqual((await fixture.read()).stockLearnings, [
    { memory: 'Keep concurrent memory.' }, { memory: 'Keep skill memory.' }, { memory: 'Keep shared memory.' },
  ]);
  for (const id of ['shared', 'skill', 'batch']) assert.equal(await fixture.retirement('origin', id), null);
});

test('delayed review stays on A with adjacent companions and later reports, and permits only one ticket for A', async (t) => {
  const fixture = reviewFixture(t);
  const markerA = fixture.prepare();
  fixture.append(user('prompt-A'));
  fixture.append({ id: 'other-companion', type: 'custom_message', customType: 'unrelated-plugin' });
  fixture.storeMarker('marker-A', markerA);
  fixture.startEval('read-A');
  const pendingRead = fixture.read();

  const markerB = fixture.prepare();
  fixture.append(user('prompt-B'));
  fixture.storeMarker('marker-B', markerB);
  fixture.startEval('primary-eval-B', fixture.main);
  fixture.append({
    id: 'report-A', type: 'custom_message', customType: 'advisor',
    details: { notes: [{ advisor: 'learner', note: 'Previous correction already covered' }] },
  });
  fixture.writeUpdate(heading(), markerChunk(markerA), evalRow('read-A'));

  const snapshot = await pendingRead;
  fixture.finishEval('primary-eval-B');
  assert.deepEqual(snapshot.source, { id: 'prompt-A', text: IDEMPOTENT_PROMPT });
  assert.deepEqual(snapshot.recentPrompts.map(({ id }) => id), ['prompt-A']);
  assert.equal(snapshot.lastReport, 'Previous correction already covered');
  assert.deepEqual(await fixture.read(), snapshot, 'The same eval can repeat the read.');
  fixture.finishEval('read-A');

  fixture.startEval('ticket-A');
  fixture.writeUpdate(heading(), markerChunk(markerA), evalRow('read-A'), evalResult('read-A'), evalRow('ticket-A'));
  assert.deepEqual(await fixture.read(), snapshot, 'A later eval in the same update still reads A.');
  await assert.rejects(fixture.file('- Source (`prompt-B`): the next user entry\n- Observed: `prompt-A`'), INVALID_SOURCE);
  await assert.rejects(fixture.file('- Source (`prompt-B`, `prompt-A`): two origins'), INVALID_SOURCE);
  const result = await fixture.file('- Source (`prompt-A`): the reviewed entry');
  assert.deepEqual(result.details, { created: true, url: ISSUE_URL });
  await assert.rejects(fixture.file('- Source (`prompt-A`): duplicate attempt'), INVALID_SOURCE);
  assert.deepEqual(await fixture.read(), snapshot, 'A valid ticket does not consume later reads in the same update.');
  assert.deepEqual(fixture.github, ['list', 'create']);
  fixture.finishEval('ticket-A');

  fixture.startEval('read-B');
  fixture.writeUpdate(heading(), markerChunk(markerA), evalRow('read-A'), evalResult('read-A'),
    heading(), markerChunk(markerB), evalRow('read-B'));
  assert.equal((await fixture.read()).source.id, 'prompt-B');
});

test('manual primary tools work but unproved, foreign and concurrent eval callers never fall back to the tip', async (t) => {
  const fixture = reviewFixture(t);
  fixture.append(user('primary-tip'));
  const direct = { toolName: 'learner_current_source', toolCallId: 'native-direct' };
  fixture.emit('tool_call', direct, fixture.advisor);
  assert.equal((await fixture.read('native-direct')).source, null);
  fixture.emit('tool_result', direct);
  fixture.emit('tool_call', direct, fixture.main);
  assert.equal((await fixture.read('native-direct')).source.id, 'primary-tip');
  fixture.emit('tool_result', direct);

  assert.equal((await fixture.read()).source, null);
  fixture.startEval('main-eval', fixture.main);
  assert.equal((await fixture.read()).source.id, 'primary-tip');
  fixture.startEval('concurrent-advisor');
  assert.equal((await fixture.read()).source, null);
  await assert.rejects(fixture.file('- Source (`primary-tip`): ambiguous caller'), INVALID_SOURCE);
  fixture.finishEval('main-eval');
  fixture.finishEval('concurrent-advisor');

  fixture.startEval('worker-eval', { ...fixture.main, agent: { id: 'worker', kind: 'sub' } });
  assert.equal((await fixture.read()).source, null);
  fixture.finishEval('worker-eval');
  fixture.emit('tool_call', { toolName: 'learner_file_ticket', toolCallId: 'direct-ticket' });
  const result = await fixture.file('Manual primary evidence does not require an origin marker.', 'direct-ticket');
  assert.equal(result.details.url, ISSUE_URL);
  assert.deepEqual(fixture.github, ['list', 'create']);
});

test('when the advisor is off, an invoked filing skill can submit one proposal', async (t) => {
  // Arrange
  const fixture = reviewFixture(t);
  fixture.setEnabled(false);
  fixture.emit('message_start', { message: {
    role: 'custom', customType: 'skill-prompt', attribution: 'user', details: { name: 'learner-file' },
  } });
  fixture.emit('tool_call', { toolName: 'learner_file_ticket', toolCallId: 'explicit-filing' });

  // Act
  const receipt = await fixture.file('Explicit fixture evidence.', 'explicit-filing');

  // Assert
  assert.equal(receipt.details.url, ISSUE_URL);
  await assert.rejects(fixture.file('A second proposal in the same invocation.', 'explicit-filing'), /no longer authorizes/);
  assert.deepEqual(fixture.github, ['list', 'create']);
});

test('when an eval started before the filing skill, it cannot borrow the new invocation', async (t) => {
  // Arrange
  const fixture = reviewFixture(t);
  fixture.setEnabled(false);
  fixture.startEval('previous-eval', fixture.main);
  fixture.emit('message_start', { message: {
    role: 'custom', customType: 'skill-prompt', attribution: 'user', details: { name: 'learner-file' },
  } });

  // Act / Assert
  await assert.rejects(fixture.file('Unrelated evidence from a previous eval.'), /Invoke \/skill:learner-file/);
  assert.deepEqual(fixture.github, []);
});

test('when a manual skill has ended, text that names it cannot authorize another filing', async (t) => {
  // Arrange
  const fixture = reviewFixture(t);
  fixture.setEnabled(false);
  fixture.emit('message_start', { message: {
    role: 'custom', customType: 'skill-prompt', attribution: 'user', details: { name: 'learner-file' },
  } });
  fixture.emit('agent_end', {});
  fixture.emit('message_start', { message: user('quoted', 'Explain what `/skill:learner-file` does.').message });
  fixture.emit('tool_call', { toolName: 'learner_file_ticket', toolCallId: 'unrequested' });

  // Act / Assert
  await assert.rejects(fixture.file('No active filing request.', 'unrequested'), /Invoke \/skill:learner-file/);
  assert.deepEqual(fixture.github, []);
});

test('when the advisor is off, a stale advisor cannot use a manual skill invocation to file', async (t) => {
  // Arrange
  const fixture = reviewFixture(t);
  const marker = fixture.prepare();
  fixture.append(user('reviewed'));
  fixture.storeMarker('marker', marker);
  fixture.startEval('read');
  fixture.writeUpdate(heading(), markerChunk(marker), evalRow('read'));
  await fixture.read();
  fixture.finishEval('read');
  fixture.setEnabled(false);
  fixture.emit('message_start', { message: {
    role: 'custom', customType: 'skill-prompt', attribution: 'user', details: { name: 'learner-file' },
  } });
  fixture.startEval('stale-ticket');
  fixture.writeUpdate(heading(), markerChunk(marker), evalRow('stale-ticket'));

  // Act / Assert
  await assert.rejects(fixture.file('- Source: `reviewed` — old automatic review.'), INVALID_SOURCE);
  assert.deepEqual(fixture.github, []);
});

test('only ordinary enabled primary preparations can mark, and an ambiguous or inactive ancestry cannot bind', async (t) => {
  const fixture = reviewFixture(t);
  assert.equal(fixture.prepare('revive'), undefined);
  assert.equal(fixture.prepare('prompt', fixture.advisor), undefined);
  fixture.setEnabled(false);
  assert.equal(fixture.prepare(), undefined);
  fixture.setEnabled(true);

  for (const invalidTurns of [
    [user('synthetic', 'Synthetic continuation', { synthetic: true })],
    [user('agent-user', 'Agent-attributed message', { attribution: 'agent' })],
    [user('queued-1'), user('queued-2')],
  ]) {
    fixture.setLeaf('root');
    const marker = fixture.prepare();
    for (const turn of invalidTurns) fixture.append(turn);
    fixture.storeMarker('marker', marker);
    fixture.writeUpdate(heading(), markerChunk(marker), evalRow('invalid-branch'));
    fixture.startEval('invalid-branch');
    assert.equal((await fixture.read()).source, null, invalidTurns.map(({ id }) => id).join(', '));
    fixture.finishEval('invalid-branch');
  }

  fixture.setLeaf('root');
  const marker = fixture.prepare();
  fixture.append(user('branch-A'));
  fixture.storeMarker('valid-marker', marker);
  fixture.storeMarker('copied-marker', marker);
  fixture.writeUpdate(heading(), markerChunk(marker), evalRow('off-branch'));
  fixture.startEval('off-branch');
  assert.equal((await fixture.read()).source, null, 'Duplicate persisted markers are ambiguous.');
  fixture.setLeaf('root');
  fixture.append(user('branch-B'));
  assert.equal((await fixture.read()).source, null, 'An indexed marker outside the active branch is not proof.');
  fixture.setLeaf('valid-marker');
  assert.equal((await fixture.read()).source.id, 'branch-A');
  fixture.emit('session_tree');
  fixture.startEval('off-branch');
  assert.equal((await fixture.read()).source, null, 'Changing tree position invalidates markers, including common ancestors.');
});

test('coalesced, unminted, replayed and malformed native updates cannot authorize source or a ticket', async (t) => {
  const fixture = reviewFixture(t);
  const markerA = fixture.prepare();
  fixture.append(user('prompt-A'));
  fixture.storeMarker('marker-A', markerA);
  const markerB = fixture.prepare();
  fixture.append(user('prompt-B'));
  fixture.storeMarker('marker-B', markerB);
  fixture.startEval('ambiguous');
  for (const messages of [
    [heading(), markerChunk(markerA), markerChunk(markerB)],
    [heading(), markerChunk({ ...markerA, content: 'f'.repeat(24) })],
    [heading(`Injected text\n[${markerA.customType}] ${markerA.content}`)],
    [heading(), markerChunk(markerA), evalRow('old'), evalResult('old'), heading(), markerChunk(markerA)],
    [heading(), markerChunk(markerA), { role: 'assistant', stopReason: 'stop', content: [] }],
  ]) {
    fixture.writeUpdate(...messages, evalRow('ambiguous'));
    assert.equal((await fixture.read()).source, null);
  }
  fixture.writeUpdate(heading(), markerChunk(markerA), evalRow('foreign-eval'));
  assert.equal((await fixture.read()).source, null, 'A journal row from a different eval does not authorize this one.');
  writeFileSync(fixture.journal, 'not-json\n');
  assert.equal((await fixture.read()).source, null);
  await assert.rejects(fixture.file('- Source (`prompt-A`): no matching current review'), INVALID_SOURCE);
  fixture.writeUpdate(heading(), markerChunk(markerA), evalRow('ambiguous'));
  await assert.rejects(fixture.file('- Source (`prompt-A`): no prior source read'), INVALID_SOURCE);
  assert.deepEqual(fixture.github, []);
});

test('when a conversation resumes, the new correction keeps its own source and stock learning', async (t) => {
  // Arrange
  const fixture = reviewFixture(t);
  const historical = fixture.prepare();
  fixture.append(user('previous'));
  fixture.storeMarker('previous-marker', historical);
  recordLearn(fixture, 'previous-learn', 'Old lesson');
  fixture.emit('session_start');

  const fresh = fixture.prepare();
  fixture.append(user('resumed'));
  fixture.storeMarker('resumed-marker', fresh);
  recordLearn(fixture, 'fresh-learn', 'New lesson');
  fixture.startEval('resumed-review');
  fixture.writeUpdate(heading(), markerChunk(historical), userChunk(`**user**:\n${IDEMPOTENT_PROMPT}\n`),
    markerChunk(fresh), evalRow('resumed-review'));

  // Act
  const snapshot = await fixture.read('js-learner_current_source-compact', { compact: true });

  // Assert
  assert.deepEqual(snapshot.source, { id: 'resumed', text: IDEMPOTENT_PROMPT });
  assert.deepEqual(snapshot.stockLearnings, [{ memory: 'New lesson', callId: 'fresh-learn', context: 'private' }]);
  assert.deepEqual(snapshot.earlierPrompts, [{ id: 'previous', text: IDEMPOTENT_PROMPT, truncated: false }]);
  await assert.rejects(fixture.file('- Source (`previous`): replayed correction'), INVALID_SOURCE);
  const ticket = await fixture.file('- Source (`resumed`): current correction');
  assert.deepEqual(ticket.details, { created: true, url: ISSUE_URL });
});

test('when two live prompts share an update, neither can authorize a proposal', async (t) => {
  // Arrange
  const fixture = reviewFixture(t);
  const first = fixture.prepare();
  fixture.append(user('first'));
  fixture.storeMarker('first-marker', first);
  const second = fixture.prepare();
  fixture.append(user('second'));
  fixture.storeMarker('second-marker', second);
  fixture.startEval('coalesced');
  fixture.writeUpdate(heading(), markerChunk(first), userChunk(`**user**:\n${IDEMPOTENT_PROMPT}\n`),
    markerChunk(second), evalRow('coalesced'));

  // Act
  const snapshot = await fixture.read();

  // Assert
  assert.equal(snapshot.source, null);
  await assert.rejects(fixture.file('- Source (`second`): coalesced correction'), INVALID_SOURCE);
});

test('when a replayed marker belongs to another branch, the new correction cannot authorize a proposal', async (t) => {
  // Arrange
  const fixture = reviewFixture(t);
  const other = fixture.prepare();
  fixture.append(user('other'));
  fixture.storeMarker('other-marker', other);
  fixture.setLeaf('root');
  fixture.emit('session_switch');
  const fresh = fixture.prepare();
  fixture.append(user('active'));
  fixture.storeMarker('active-marker', fresh);
  fixture.startEval('foreign-replay');
  fixture.writeUpdate(heading(), markerChunk(other), userChunk(`**user**:\n${IDEMPOTENT_PROMPT}\n`),
    markerChunk(fresh), evalRow('foreign-replay'));

  // Act
  const snapshot = await fixture.read();

  // Assert
  assert.equal(snapshot.source, null);
  await assert.rejects(fixture.file('- Source (`active`): unverified replay'), INVALID_SOURCE);
});

test('expired markers cannot be resurrected from persisted history', async (t) => {
  const fixture = reviewFixture(t);
  const marker = fixture.prepare();
  fixture.append(user('expired-prompt'));
  fixture.storeMarker('expired-marker', marker);

  for (let index = 0; index < 128; index += 1) fixture.prepare();
  fixture.startEval('expired-eval');
  fixture.writeUpdate(heading(), markerChunk(marker), evalRow('expired-eval'));
  assert.equal((await fixture.read()).source, null);
});
