import { Command } from 'commander';
import { apiRequest, HttpError } from '../http.js';
import { input, editor, select } from '@inquirer/prompts';
import ora from 'ora';

export function issueCommand(): Command {
  const issue = new Command('issue')
    .description('Work with Codeberg issues')
    .option('-R, --repo <repo>', 'Select repository (OWNER/REPO)')
    .addHelpText('after', `
ARGUMENTS
  An issue can be supplied as argument in any of the following formats:
  - by number, e.g. "123"
  - by URL, e.g. "https://codeberg.org/OWNER/REPO/issues/123"

EXAMPLES
  $ codeberg issue list -R owner/repo
  $ codeberg issue create -R owner/repo
  $ codeberg issue view 123 -R owner/repo
  $ codeberg issue close 123 -R owner/repo

LEARN MORE
  Use \`codeberg issue <subcommand> --help\` for more information about a command.
`);

  // ─────────────────────────────────────────────────────────────────
  // issue list
  // ─────────────────────────────────────────────────────────────────
  issue
    .command('list')
    .description('List issues in a repository')
    .option('-R, --repo <repo>', 'Select repository (OWNER/REPO)')
    .option('-s, --state <state>', 'Filter by state: open, closed, all', 'open')
    .option('-l, --label <label>', 'Filter by label')
    .option('-a, --assignee <user>', 'Filter by assignee')
    .option('-L, --limit <number>', 'Maximum number of issues to list', '30')
    .addHelpText('after', `
EXAMPLES
  $ codeberg issue list -R owner/repo
  $ codeberg issue list -R owner/repo --state closed
  $ codeberg issue list -R owner/repo --label bug
  $ codeberg issue list -R owner/repo --assignee username
`)
    .action(async (options: {
      repo?: string;
      state?: string;
      label?: string;
      assignee?: string;
      limit?: string;
    }) => {
      const repoPath = options.repo || await promptForRepo();
      if (!repoPath) return;

      const spinner = ora('Fetching issues...').start();

      try {
        const params = new URLSearchParams();
        params.set('state', options.state ?? 'open');
        params.set('limit', options.limit ?? '30');
        if (options.label) params.set('labels', options.label);
        if (options.assignee) params.set('assigned', 'true');

        const issues = await apiRequest(`/repos/${repoPath}/issues?${params}`) as Array<{
          number: number;
          title: string;
          state: string;
          user: { login: string };
          labels: Array<{ name: string; color: string }>;
          comments: number;
          created_at: string;
          updated_at: string;
        }>;

        spinner.stop();

        if (issues.length === 0) {
          console.log(`No ${options.state ?? 'open'} issues found.`);
          return;
        }

        console.log(`\nShowing ${issues.length} issues in ${repoPath}\n`);
        for (const i of issues) {
          const state = i.state === 'open' ? '🟢' : '🔴';
          const labels = i.labels.map(l => `[${l.name}]`).join(' ');
          console.log(`${state} #${i.number}  ${i.title}  ${labels}`);
          console.log(`   opened by ${i.user.login} • ${i.comments} comments`);
        }
      } catch (e) {
        spinner.fail('Failed to list issues');
        handleError(e);
      }
    });

  // ─────────────────────────────────────────────────────────────────
  // issue view
  // ─────────────────────────────────────────────────────────────────
  issue
    .command('view <number>')
    .description('View an issue')
    .option('-R, --repo <repo>', 'Select repository (OWNER/REPO)')
    .option('-w, --web', 'Open in browser')
    .option('-c, --comments', 'Show comments')
    .addHelpText('after', `
EXAMPLES
  $ codeberg issue view 123 -R owner/repo
  $ codeberg issue view 123 -R owner/repo --web
  $ codeberg issue view 123 -R owner/repo --comments
`)
    .action(async (number: string, options: { repo?: string; web?: boolean; comments?: boolean }) => {
      const repoPath = options.repo || await promptForRepo();
      if (!repoPath) return;

      if (options.web) {
        const url = `https://codeberg.org/${repoPath}/issues/${number}`;
        console.log(`Opening ${url}...`);
        const open = (await import('open')).default;
        await open(url);
        return;
      }

      const spinner = ora('Fetching issue...').start();

      try {
        const issue = await apiRequest(`/repos/${repoPath}/issues/${number}`) as {
          number: number;
          title: string;
          body: string;
          state: string;
          user: { login: string };
          labels: Array<{ name: string }>;
          assignees: Array<{ login: string }>;
          comments: number;
          created_at: string;
          updated_at: string;
          html_url: string;
        };

        spinner.stop();

        const state = issue.state === 'open' ? '🟢 Open' : '🔴 Closed';
        console.log(`\n${issue.title}`);
        console.log(`${state} • #${issue.number} opened by ${issue.user.login}\n`);
        
        if (issue.labels.length > 0) {
          console.log(`Labels: ${issue.labels.map(l => l.name).join(', ')}`);
        }
        if (issue.assignees.length > 0) {
          console.log(`Assignees: ${issue.assignees.map(a => a.login).join(', ')}`);
        }
        console.log(`Comments: ${issue.comments}`);
        console.log(`Created: ${issue.created_at}`);
        console.log(`Updated: ${issue.updated_at}`);
        console.log(`\n${issue.html_url}`);

        if (issue.body) {
          console.log(`\n─── Description ──────────────────────────────────────────\n`);
          console.log(issue.body);
        }

        if (options.comments && issue.comments > 0) {
          const comments = await apiRequest(`/repos/${repoPath}/issues/${number}/comments`) as Array<{
            user: { login: string };
            body: string;
            created_at: string;
          }>;
          
          console.log(`\n─── Comments (${comments.length}) ─────────────────────────────────────\n`);
          for (const c of comments) {
            console.log(`${c.user.login} • ${c.created_at}`);
            console.log(c.body);
            console.log('');
          }
        }
      } catch (e) {
        spinner.fail('Failed to fetch issue');
        handleError(e);
      }
    });

  // ─────────────────────────────────────────────────────────────────
  // issue create
  // ─────────────────────────────────────────────────────────────────
  issue
    .command('create')
    .description('Create a new issue')
    .option('-R, --repo <repo>', 'Select repository (OWNER/REPO)')
    .option('-t, --title <title>', 'Issue title')
    .option('-b, --body <body>', 'Issue body')
    .option('-l, --label <label...>', 'Add labels')
    .option('-a, --assignee <user...>', 'Assign users')
    .addHelpText('after', `
EXAMPLES
  # create interactively
  $ codeberg issue create -R owner/repo

  # create with title and body
  $ codeberg issue create -R owner/repo -t "Bug report" -b "Description here"

  # create with labels
  $ codeberg issue create -R owner/repo -t "Bug" -l bug -l urgent
`)
    .action(async (options: {
      repo?: string;
      title?: string;
      body?: string;
      label?: string[];
      assignee?: string[];
    }) => {
      const repoPath = options.repo || await promptForRepo();
      if (!repoPath) return;

      let title = options.title;
      let body = options.body;

      if (!title) {
        title = await input({ message: 'Issue title:' });
        if (!title.trim()) {
          console.error('Title is required.');
          process.exitCode = 1;
          return;
        }
      }

      if (!body) {
        body = await editor({ message: 'Issue body (opens editor):' });
      }

      const spinner = ora('Creating issue...').start();

      try {
        const payload: Record<string, unknown> = { title, body };
        if (options.label?.length) payload.labels = options.label;
        if (options.assignee?.length) payload.assignees = options.assignee;

        const result = await apiRequest(`/repos/${repoPath}/issues`, {
          method: 'POST',
          body: payload
        }) as { number: number; html_url: string };

        spinner.succeed(`Created issue #${result.number}`);
        console.log(`\n  ${result.html_url}`);
      } catch (e) {
        spinner.fail('Failed to create issue');
        handleError(e);
      }
    });

  // ─────────────────────────────────────────────────────────────────
  // issue close
  // ─────────────────────────────────────────────────────────────────
  issue
    .command('close <number>')
    .description('Close an issue')
    .option('-R, --repo <repo>', 'Select repository (OWNER/REPO)')
    .addHelpText('after', `
EXAMPLES
  $ codeberg issue close 123 -R owner/repo
`)
    .action(async (number: string, options: { repo?: string }) => {
      const repoPath = options.repo || await promptForRepo();
      if (!repoPath) return;

      const spinner = ora(`Closing issue #${number}...`).start();

      try {
        await apiRequest(`/repos/${repoPath}/issues/${number}`, {
          method: 'PATCH',
          body: { state: 'closed' }
        });
        spinner.succeed(`Closed issue #${number}`);
      } catch (e) {
        spinner.fail('Failed to close issue');
        handleError(e);
      }
    });

  // ─────────────────────────────────────────────────────────────────
  // issue reopen
  // ─────────────────────────────────────────────────────────────────
  issue
    .command('reopen <number>')
    .description('Reopen an issue')
    .option('-R, --repo <repo>', 'Select repository (OWNER/REPO)')
    .addHelpText('after', `
EXAMPLES
  $ codeberg issue reopen 123 -R owner/repo
`)
    .action(async (number: string, options: { repo?: string }) => {
      const repoPath = options.repo || await promptForRepo();
      if (!repoPath) return;

      const spinner = ora(`Reopening issue #${number}...`).start();

      try {
        await apiRequest(`/repos/${repoPath}/issues/${number}`, {
          method: 'PATCH',
          body: { state: 'open' }
        });
        spinner.succeed(`Reopened issue #${number}`);
      } catch (e) {
        spinner.fail('Failed to reopen issue');
        handleError(e);
      }
    });

  // ─────────────────────────────────────────────────────────────────
  // issue comment
  // ─────────────────────────────────────────────────────────────────
  issue
    .command('comment <number>')
    .description('Add a comment to an issue')
    .option('-R, --repo <repo>', 'Select repository (OWNER/REPO)')
    .option('-b, --body <body>', 'Comment body')
    .addHelpText('after', `
EXAMPLES
  $ codeberg issue comment 123 -R owner/repo -b "Thanks for reporting!"
  $ codeberg issue comment 123 -R owner/repo  # opens editor
`)
    .action(async (number: string, options: { repo?: string; body?: string }) => {
      const repoPath = options.repo || await promptForRepo();
      if (!repoPath) return;

      let body = options.body;
      if (!body) {
        body = await editor({ message: 'Comment body (opens editor):' });
      }

      if (!body?.trim()) {
        console.error('Comment body is required.');
        process.exitCode = 1;
        return;
      }

      const spinner = ora('Adding comment...').start();

      try {
        await apiRequest(`/repos/${repoPath}/issues/${number}/comments`, {
          method: 'POST',
          body: { body }
        });
        spinner.succeed(`Added comment to issue #${number}`);
      } catch (e) {
        spinner.fail('Failed to add comment');
        handleError(e);
      }
    });

  // ─────────────────────────────────────────────────────────────────
  // issue edit
  // ─────────────────────────────────────────────────────────────────
  issue
    .command('edit <number>')
    .description('Edit an issue')
    .option('-R, --repo <repo>', 'Select repository (OWNER/REPO)')
    .option('-t, --title <title>', 'New title')
    .option('-b, --body <body>', 'New body')
    .option('--add-label <label...>', 'Add labels')
    .option('--remove-label <label...>', 'Remove labels')
    .option('--add-assignee <user...>', 'Add assignees')
    .option('--remove-assignee <user...>', 'Remove assignees')
    .addHelpText('after', `
EXAMPLES
  $ codeberg issue edit 123 -R owner/repo -t "New title"
  $ codeberg issue edit 123 -R owner/repo --add-label bug
`)
    .action(async (number: string, options: {
      repo?: string;
      title?: string;
      body?: string;
      addLabel?: string[];
      removeLabel?: string[];
      addAssignee?: string[];
      removeAssignee?: string[];
    }) => {
      const repoPath = options.repo || await promptForRepo();
      if (!repoPath) return;

      const payload: Record<string, unknown> = {};
      if (options.title) payload.title = options.title;
      if (options.body) payload.body = options.body;

      // For labels/assignees, we need to fetch current and modify
      if (options.addLabel || options.removeLabel || options.addAssignee || options.removeAssignee) {
        const current = await apiRequest(`/repos/${repoPath}/issues/${number}`) as {
          labels: Array<{ name: string }>;
          assignees: Array<{ login: string }>;
        };

        if (options.addLabel || options.removeLabel) {
          let labels = current.labels.map(l => l.name);
          if (options.addLabel) labels = [...new Set([...labels, ...options.addLabel])];
          if (options.removeLabel) labels = labels.filter(l => !options.removeLabel?.includes(l));
          payload.labels = labels;
        }

        if (options.addAssignee || options.removeAssignee) {
          let assignees = current.assignees.map(a => a.login);
          if (options.addAssignee) assignees = [...new Set([...assignees, ...options.addAssignee])];
          if (options.removeAssignee) assignees = assignees.filter(a => !options.removeAssignee?.includes(a));
          payload.assignees = assignees;
        }
      }

      if (Object.keys(payload).length === 0) {
        console.error('No changes specified. Use --help to see available options.');
        process.exitCode = 1;
        return;
      }

      const spinner = ora(`Updating issue #${number}...`).start();

      try {
        await apiRequest(`/repos/${repoPath}/issues/${number}`, {
          method: 'PATCH',
          body: payload
        });
        spinner.succeed(`Updated issue #${number}`);
      } catch (e) {
        spinner.fail('Failed to update issue');
        handleError(e);
      }
    });

  return issue;
}

async function promptForRepo(): Promise<string | null> {
  const repo = await input({ message: 'Repository (OWNER/REPO):' });
  if (!repo.trim() || !repo.includes('/')) {
    console.error('Invalid repository format. Use OWNER/REPO.');
    process.exitCode = 1;
    return null;
  }
  return repo.trim();
}

function handleError(e: unknown): void {
  if (e instanceof HttpError) {
    console.error(e.message);
    if (e.bodyText) console.error(e.bodyText);
  } else {
    throw e;
  }
  process.exitCode = 1;
}
