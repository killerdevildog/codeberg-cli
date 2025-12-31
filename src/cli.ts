#!/usr/bin/env node
import { Command } from 'commander';
import { authCommand } from './commands/auth.js';
import { apiCommand } from './commands/api.js';

const program = new Command();

program
  .name('cb')
  .description('Codenburg CLI (gh-like)')
  .version('0.1.0');

program.addCommand(authCommand());
program.addCommand(apiCommand());

program.parseAsync(process.argv);
