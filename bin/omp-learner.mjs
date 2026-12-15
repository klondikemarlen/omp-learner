#!/usr/bin/env node

import { readFileSync } from 'node:fs';

import { createLearnerPreferences, LEARNER_COMMANDS, readProfileAgentDir } from '../omp-plugin/learner/preferences.mjs';
import { fileLearnerTicket } from '../omp-plugin/learner/ticket.mjs';

const FILE_USAGE = 'Usage: omp-learner file <proposal.json|->';
const args = process.argv.slice(2);
const [command, input, ...rest] = args;
try {
  if (command === '--help' || command === '-h') {
    console.log(`Usage: omp-learner ${LEARNER_COMMANDS.join(' | ')}\n${FILE_USAGE}`);
  } else if (command === 'file') {
    if (!input || rest.length) throw new Error(FILE_USAGE);
    if (input === '--help' || input === '-h') {
      console.log(FILE_USAGE);
    } else {
      const proposal = JSON.parse(readFileSync(input === '-' ? 0 : input, 'utf8'));
      const result = await fileLearnerTicket(proposal, {
        cwd: process.cwd(),
        async readKnowledgeBaseRepository() {
          const agentDir = await readProfileAgentDir();
          return createLearnerPreferences(agentDir).readKnowledgeBaseRepository();
        },
      });
      console.log(result.content[0].text);
    }
  } else {
    const agentDir = await readProfileAgentDir();
    const response = await createLearnerPreferences(agentDir).command(args);
    if (response.startsWith('Usage:')) throw new Error(response.replace('/learner', 'omp-learner'));
    console.log(response);
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
