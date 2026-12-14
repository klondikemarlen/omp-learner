import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { createLearnerPreferences } from '../omp-plugin/learner/preferences.mjs';

function createProfile(t, initialSettings = {}) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'learner-preferences-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const settings = { ...initialSettings };
  const runConfig = (action, [key, value]) => {
    if (action === 'list') return JSON.stringify({ settings });

    assert.equal(action, 'set');
    settings[key] = key === 'advisorEnabled' ? value === 'true' : value;
  };
  return { dir, settings, preferences: createLearnerPreferences(dir, runConfig) };
}

test('when the native advisor switch is already set, migration imports only the missing destination', async (t) => {
  // Arrange
  const { dir, settings, preferences } = createProfile(t, { advisorEnabled: false });
  const learnerDir = path.join(dir, 'learner');
  mkdirSync(learnerDir);
  writeFileSync(path.join(learnerDir, 'config.json'), JSON.stringify({
    version: 6,
    enabled: true,
    knowledgeBaseRepository: 'owner/legacy',
  }));

  // Act
  await preferences.apply();

  // Assert
  assert.deepEqual(settings, { advisorEnabled: false, knowledgeBaseRepository: 'owner/legacy' });
});

test('when the native destination changes, applying settings refreshes Learner guidance', async (t) => {
  // Arrange
  const { dir, settings, preferences } = createProfile(t, { advisorEnabled: true, knowledgeBaseRepository: 'owner/old' });
  await preferences.apply();
  settings.knowledgeBaseRepository = 'owner/new';

  // Act
  await preferences.command(['apply']);

  // Assert
  assert.match(readFileSync(path.join(dir, 'learner', 'WATCHDOG.md'), 'utf8'), /Configured shared knowledge base: owner\/new/);
});

test('when native settings disable Learner with an invalid destination, applying removes its roster entry', async (t) => {
  // Arrange
  const { dir, settings, preferences } = createProfile(t, { advisorEnabled: true, knowledgeBaseRepository: 'owner/current' });
  await preferences.apply();
  settings.knowledgeBaseRepository = 'invalid';
  settings.advisorEnabled = false;

  // Act
  await preferences.apply();

  // Assert
  assert.doesNotMatch(readFileSync(path.join(dir, 'WATCHDOG.yml'), 'utf8'), /^\s*- name: learner$/m);
});

test('when applying disabled native settings, Learner preserves the invalid destination for correction', async (t) => {
  // Arrange
  const { settings, preferences } = createProfile(t, { advisorEnabled: false, knowledgeBaseRepository: 'invalid' });

  // Act
  await preferences.command(['apply']);

  // Assert
  assert.deepEqual(settings, { advisorEnabled: false, knowledgeBaseRepository: 'invalid' });
});

test('when enabling with an invalid saved destination, setup leaves the advisor off', async (t) => {
  // Arrange
  const { settings, preferences } = createProfile(t, { advisorEnabled: false, knowledgeBaseRepository: 'invalid' });

  // Act / Assert
  await assert.rejects(preferences.command(['setup']), /GitHub owner\/repository/);
  assert.equal(settings.advisorEnabled, false);
});

test('when setup receives an invalid destination, it preserves both native preferences', async (t) => {
  // Arrange
  const { settings, preferences } = createProfile(t, { advisorEnabled: false, knowledgeBaseRepository: 'owner/current' });

  // Act / Assert
  await assert.rejects(preferences.command(['setup', 'invalid']), /GitHub owner\/repository/);
  assert.deepEqual(settings, { advisorEnabled: false, knowledgeBaseRepository: 'owner/current' });
});
