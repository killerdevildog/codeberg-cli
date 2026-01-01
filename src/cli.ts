#!/usr/bin/env node
import 'dotenv/config';
import { Command } from 'commander';
import { authCommand } from './commands/auth.js';
import { apiCommand } from './commands/api.js';
import { repoCommand } from './commands/repo.js';
import { issueCommand } from './commands/issue.js';
import { prCommand } from './commands/pr.js';

const program = new Command();

program
  .name('codeberg')
  .description('Codeberg CLI (gh-like)')
  .version('0.1.0')
  .addHelpText('after', `
EXAMPLES
  $ codeberg repo create my-project --public
  $ codeberg repo list
  $ codeberg issue list -R owner/repo
  $ codeberg pr list -R owner/repo
  $ codeberg api /user

LEARN MORE
  Use \`codeberg <command> --help\` for more information about a command.
`);

program.addCommand(authCommand());
program.addCommand(repoCommand());
program.addCommand(issueCommand());
program.addCommand(prCommand());
program.addCommand(apiCommand());

program.parseAsync(process.argv);
