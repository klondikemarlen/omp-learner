#!/usr/bin/env node

import { createLearnerPreferences, readProfileAgentDir } from '../omp-plugin/learner/preferences.mjs';

const args = process.argv.slice(2);
if (args[0] === '--help' || args[0] === '-h') {
  console.log('Usage: node bin/omp-learner.mjs setup [owner/repository] | off | status | apply');
} else {
  try {
    const agentDir = await readProfileAgentDir();
    const response = await createLearnerPreferences(agentDir).command(args);
    if (response.startsWith('Usage:')) throw new Error(response.replace('/learner', 'omp-learner'));
    console.log(response);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
