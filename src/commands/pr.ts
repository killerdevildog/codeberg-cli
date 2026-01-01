import { Command } from 'commander';
import { apiRequest, HttpError } from '../http.js';
import { input, editor, select, confirm } from '@inquirer/prompts';
import ora from 'ora';

export function prCommand(): Command {
  const pr = new Command('pr')
    .description('Work with Codeberg pull requests')
    .option('-R, --repo <repo>', 'Select repository (OWNER/REPO)')
    .addHelpText('after', `
ARGUMENTS
  A pull request can be supplied as argument in any of the following formats:
  - by number, e.g. "123"
  - by URL, e.g. "https://codeberg.org/OWNER/REPO/pulls/123"
  - by branch name, e.g. "feature-branch"

EXAMPLES
  $ codeberg pr list -R owner/repo
  $ codeberg pr create -R owner/repo
  $ codeberg pr view 123 -R owner/repo
  $ codeberg pr merge 123 -R owner/repo

LEARN MORE
  Use \`codeberg pr <subcommand> --help\` for more information about a command.
`);

  // ─────────────────────────────────────────────────────────────────
  // pr list
  // ─────────────────────────────────────────────────────────────────
  pr
    .command('list')
    .description('List pull requests in a repository')
    .option('-R, --repo <repo>', 'Select repository (OWNER/REPO)')
    .option('-s, --state <state>', 'Filter by state: open, closed, all', 'open')
    .option('-l, --label <label>', 'Filter by label')
    .option('-L, --limit <number>', 'Maximum number of PRs to list', '30')
    .addHelpText('after', `
EXAMPLES
  $ codeberg pr list -R owner/repo
  $ codeberg pr list -R owner/repo --state closed
  $ codeberg pr list -R owner/repo --state all
`)
    .action(async (options: {
      repo?: string;
      state?: string;
      label?: string;
      limit?: string;
    }) => {
      const repoPath = options.repo || await promptForRepo();
      if (!repoPath) return;

      const spinner = ora('Fetching pull requests...').start();

      try {
        const params = new URLSearchParams();
        params.set('state', options.state ?? 'open');
        params.set('limit', options.limit ?? '30');
        if (options.label) params.set('labels', options.label);

        const prs = await apiRequest(`/repos/${repoPath}/pulls?${params}`) as Array<{
          number: number;
          title: string;
          state: string;
          user: { login: string };
          head: { ref: string };
          base: { ref: string };
          labels: Array<{ name: string }>;
          merged: boolean;
          created_at: string;
        }>;

        spinner.stop();

        if (prs.length === 0) {
          console.log(`No ${options.state ?? 'open'} pull requests found.`);
          return;
        }

        console.log(`\nShowing ${prs.length} pull requests in ${repoPath}\n`);
        for (const p of prs) {
          let state = '🟢';
          if (p.merged) state = '🟣';
          else if (p.state === 'closed') state = '🔴';
          
          const labels = p.labels.map(l => `[${l.name}]`).join(' ');
          console.log(`${state} #${p.number}  ${p.title}  ${labels}`);
          console.log(`   ${p.head.ref} → ${p.base.ref} • by ${p.user.login}`);
        }
      } catch (e) {
        spinner.fail('Failed to list pull requests');
        handleError(e);
      }
    });

  // ─────────────────────────────────────────────────────────────────
  // pr view
  // ─────────────────────────────────────────────────────────────────
  pr
    .command('view <number>')
    .description('View a pull request')
    .option('-R, --repo <repo>', 'Select repository (OWNER/REPO)')
    .option('-w, --web', 'Open in browser')
    .option('-c, --comments', 'Show comments')
    .addHelpText('after', `
EXAMPLES
  $ codeberg pr view 123 -R owner/repo
  $ codeberg pr view 123 -R owner/repo --web
  $ codeberg pr view 123 -R owner/repo --comments
`)
    .action(async (number: string, options: { repo?: string; web?: boolean; comments?: boolean }) => {
      const repoPath = options.repo || await promptForRepo();
      if (!repoPath) return;

      if (options.web) {
        const url = `https://codeberg.org/${repoPath}/pulls/${number}`;
        console.log(`Opening ${url}...`);
        const open = (await import('open')).default;
        await open(url);
        return;
      }

      const spinner = ora('Fetching pull request...').start();

      try {
        const pr = await apiRequest(`/repos/${repoPath}/pulls/${number}`) as {
          number: number;
          title: string;
          body: string;
          state: string;
          merged: boolean;
          mergeable: boolean;
          user: { login: string };
          head: { ref: string; repo?: { full_name: string } };
          base: { ref: string };
          labels: Array<{ name: string }>;
          assignees: Array<{ login: string }>;
          requested_reviewers: Array<{ login: string }>;
          created_at: string;
          updated_at: string;
          merged_at: string | null;
          html_url: string;
          additions: number;
          deletions: number;
          changed_files: number;
        };

        spinner.stop();

        let state = '🟢 Open';
        if (pr.merged) state = '🟣 Merged';
        else if (pr.state === 'closed') state = '🔴 Closed';

        console.log(`\n${pr.title}`);
        console.log(`${state} • #${pr.number} by ${pr.user.login}\n`);
        console.log(`${pr.head.ref} → ${pr.base.ref}`);
        console.log(`+${pr.additions} -${pr.deletions} in ${pr.changed_files} files\n`);
        
        if (pr.labels.length > 0) {
          console.log(`Labels: ${pr.labels.map(l => l.name).join(', ')}`);
        }
        if (pr.assignees.length > 0) {
          console.log(`Assignees: ${pr.assignees.map(a => a.login).join(', ')}`);
        }
        if (pr.requested_reviewers.length > 0) {
          console.log(`Reviewers: ${pr.requested_reviewers.map(r => r.login).join(', ')}`);
        }
        
        console.log(`Mergeable: ${pr.mergeable ? 'Yes' : 'No'}`);
        console.log(`Created: ${pr.created_at}`);
        if (pr.merged_at) console.log(`Merged: ${pr.merged_at}`);
        console.log(`\n${pr.html_url}`);

        if (pr.body) {
          console.log(`\n─── Description ──────────────────────────────────────────\n`);
          console.log(pr.body);
        }

        if (options.comments) {
          const comments = await apiRequest(`/repos/${repoPath}/issues/${number}/comments`) as Array<{
            user: { login: string };
            body: string;
            created_at: string;
          }>;
          
          if (comments.length > 0) {
            console.log(`\n─── Comments (${comments.length}) ─────────────────────────────────────\n`);
            for (const c of comments) {
              console.log(`${c.user.login} • ${c.created_at}`);
              console.log(c.body);
              console.log('');
            }
          }
        }
      } catch (e) {
        spinner.fail('Failed to fetch pull request');
        handleError(e);
      }
    });

  // ─────────────────────────────────────────────────────────────────
  // pr create
  // ─────────────────────────────────────────────────────────────────
  pr
    .command('create')
    .description('Create a pull request')
    .option('-R, --repo <repo>', 'Select repository (OWNER/REPO)')
    .option('-t, --title <title>', 'PR title')
    .option('-b, --body <body>', 'PR body')
    .option('-B, --base <branch>', 'Base branch (target)', 'main')
    .option('-H, --head <branch>', 'Head branch (source)')
    .option('-l, --label <label...>', 'Add labels')
    .option('-a, --assignee <user...>', 'Assign users')
    .option('-r, --reviewer <user...>', 'Request reviewers')
    .option('--draft', 'Create as draft')
    .addHelpText('after', `
DESCRIPTION
  Create a pull request on Codeberg.

  The --head flag specifies which branch contains your changes.
  The --base flag specifies the branch you want to merge into (default: main).

EXAMPLES
  # create interactively
  $ codeberg pr create -R owner/repo

  # create with title and branches
  $ codeberg pr create -R owner/repo -t "Add feature" -H feature-branch

  # create targeting develop branch
  $ codeberg pr create -R owner/repo -t "Fix bug" -H bugfix -B develop

  # create as draft with reviewers
  $ codeberg pr create -R owner/repo -t "WIP" -H wip --draft -r reviewer1
`)
    .action(async (options: {
      repo?: string;
      title?: string;
      body?: string;
      base?: string;
      head?: string;
      label?: string[];
      assignee?: string[];
      reviewer?: string[];
      draft?: boolean;
    }) => {
      const repoPath = options.repo || await promptForRepo();
      if (!repoPath) return;

      let title = options.title;
      let body = options.body;
      let head = options.head;

      if (!head) {
        head = await input({ message: 'Head branch (your changes):' });
        if (!head.trim()) {
          console.error('Head branch is required.');
          process.exitCode = 1;
          return;
        }
      }

      if (!title) {
        title = await input({ message: 'PR title:' });
        if (!title.trim()) {
          console.error('Title is required.');
          process.exitCode = 1;
          return;
        }
      }

      if (!body) {
        body = await editor({ message: 'PR body (opens editor):' });
      }

      const spinner = ora('Creating pull request...').start();

      try {
        const payload: Record<string, unknown> = {
          title,
          body: body || '',
          head,
          base: options.base ?? 'main'
        };
        if (options.label?.length) payload.labels = options.label;
        if (options.assignee?.length) payload.assignees = options.assignee;

        const result = await apiRequest(`/repos/${repoPath}/pulls`, {
          method: 'POST',
          body: payload
        }) as { number: number; html_url: string };

        spinner.succeed(`Created pull request #${result.number}`);
        console.log(`\n  ${result.html_url}`);

        // Request reviewers separately if specified
        if (options.reviewer?.length) {
          await apiRequest(`/repos/${repoPath}/pulls/${result.number}/requested_reviewers`, {
            method: 'POST',
            body: { reviewers: options.reviewer }
          });
          console.log(`  Requested reviewers: ${options.reviewer.join(', ')}`);
        }
      } catch (e) {
        spinner.fail('Failed to create pull request');
        handleError(e);
      }
    });

  // ─────────────────────────────────────────────────────────────────
  // pr merge
  // ─────────────────────────────────────────────────────────────────
  pr
    .command('merge <number>')
    .description('Merge a pull request')
    .option('-R, --repo <repo>', 'Select repository (OWNER/REPO)')
    .option('-m, --merge', 'Merge commit (default)')
    .option('-s, --squash', 'Squash and merge')
    .option('-r, --rebase', 'Rebase and merge')
    .option('-d, --delete-branch', 'Delete the head branch after merge')
    .option('-y, --yes', 'Skip confirmation')
    .addHelpText('after', `
EXAMPLES
  $ codeberg pr merge 123 -R owner/repo
  $ codeberg pr merge 123 -R owner/repo --squash
  $ codeberg pr merge 123 -R owner/repo --rebase
  $ codeberg pr merge 123 -R owner/repo --delete-branch
`)
    .action(async (number: string, options: {
      repo?: string;
      merge?: boolean;
      squash?: boolean;
      rebase?: boolean;
      deleteBranch?: boolean;
      yes?: boolean;
    }) => {
      const repoPath = options.repo || await promptForRepo();
      if (!repoPath) return;

      // Determine merge style
      let mergeStyle = 'merge';
      if (options.squash) mergeStyle = 'squash';
      else if (options.rebase) mergeStyle = 'rebase';

      if (!options.yes) {
        const confirmed = await confirm({
          message: `Merge PR #${number} using ${mergeStyle}?`,
          default: true
        });
        if (!confirmed) {
          console.log('Aborted.');
          return;
        }
      }

      const spinner = ora(`Merging pull request #${number}...`).start();

      try {
        await apiRequest(`/repos/${repoPath}/pulls/${number}/merge`, {
          method: 'POST',
          body: {
            Do: mergeStyle,
            delete_branch_after_merge: options.deleteBranch ?? false
          }
        });
        spinner.succeed(`Merged pull request #${number}`);

        if (options.deleteBranch) {
          console.log('  Head branch deleted.');
        }
      } catch (e) {
        spinner.fail('Failed to merge pull request');
        handleError(e);
      }
    });

  // ─────────────────────────────────────────────────────────────────
  // pr close
  // ─────────────────────────────────────────────────────────────────
  pr
    .command('close <number>')
    .description('Close a pull request without merging')
    .option('-R, --repo <repo>', 'Select repository (OWNER/REPO)')
    .addHelpText('after', `
EXAMPLES
  $ codeberg pr close 123 -R owner/repo
`)
    .action(async (number: string, options: { repo?: string }) => {
      const repoPath = options.repo || await promptForRepo();
      if (!repoPath) return;

      const spinner = ora(`Closing PR #${number}...`).start();

      try {
        await apiRequest(`/repos/${repoPath}/pulls/${number}`, {
          method: 'PATCH',
          body: { state: 'closed' }
        });
        spinner.succeed(`Closed pull request #${number}`);
      } catch (e) {
        spinner.fail('Failed to close pull request');
        handleError(e);
      }
    });

  // ─────────────────────────────────────────────────────────────────
  // pr reopen
  // ─────────────────────────────────────────────────────────────────
  pr
    .command('reopen <number>')
    .description('Reopen a pull request')
    .option('-R, --repo <repo>', 'Select repository (OWNER/REPO)')
    .addHelpText('after', `
EXAMPLES
  $ codeberg pr reopen 123 -R owner/repo
`)
    .action(async (number: string, options: { repo?: string }) => {
      const repoPath = options.repo || await promptForRepo();
      if (!repoPath) return;

      const spinner = ora(`Reopening PR #${number}...`).start();

      try {
        await apiRequest(`/repos/${repoPath}/pulls/${number}`, {
          method: 'PATCH',
          body: { state: 'open' }
        });
        spinner.succeed(`Reopened pull request #${number}`);
      } catch (e) {
        spinner.fail('Failed to reopen pull request');
        handleError(e);
      }
    });

  // ─────────────────────────────────────────────────────────────────
  // pr checkout
  // ─────────────────────────────────────────────────────────────────
  pr
    .command('checkout <number>')
    .description('Check out a pull request locally')
    .option('-R, --repo <repo>', 'Select repository (OWNER/REPO)')
    .addHelpText('after', `
DESCRIPTION
  Fetch and check out a pull request branch locally.

EXAMPLES
  $ codeberg pr checkout 123 -R owner/repo
`)
    .action(async (number: string, options: { repo?: string }) => {
      const repoPath = options.repo || await promptForRepo();
      if (!repoPath) return;

      const spinner = ora('Fetching PR details...').start();

      try {
        const pr = await apiRequest(`/repos/${repoPath}/pulls/${number}`) as {
          head: { ref: string; repo?: { clone_url: string } };
        };

        spinner.stop();

        const branchName = `pr-${number}`;
        const headRef = pr.head.ref;

        console.log(`Checking out PR #${number} (${headRef}) as ${branchName}...`);

        const { spawn } = await import('child_process');
        
        // Fetch the PR ref and create a local branch
        const git = spawn('git', ['fetch', 'origin', `pull/${number}/head:${branchName}`], { stdio: 'inherit' });
        
        git.on('close', (code) => {
          if (code !== 0) {
            console.error('Failed to fetch PR. Make sure you are in a git repository with the correct remote.');
            process.exitCode = code ?? 1;
            return;
          }

          const checkout = spawn('git', ['checkout', branchName], { stdio: 'inherit' });
          checkout.on('close', (code2) => {
            if (code2 !== 0) {
              process.exitCode = code2 ?? 1;
            }
          });
        });
      } catch (e) {
        spinner.fail('Failed to fetch pull request');
        handleError(e);
      }
    });

  // ─────────────────────────────────────────────────────────────────
  // pr diff
  // ─────────────────────────────────────────────────────────────────
  pr
    .command('diff <number>')
    .description('View changes in a pull request')
    .option('-R, --repo <repo>', 'Select repository (OWNER/REPO)')
    .addHelpText('after', `
EXAMPLES
  $ codeberg pr diff 123 -R owner/repo
`)
    .action(async (number: string, options: { repo?: string }) => {
      const repoPath = options.repo || await promptForRepo();
      if (!repoPath) return;

      const spinner = ora('Fetching diff...').start();

      try {
        const diff = await apiRequest(`/repos/${repoPath}/pulls/${number}.diff`, {
          headers: { accept: 'text/plain' }
        });

        spinner.stop();
        console.log(diff);
      } catch (e) {
        spinner.fail('Failed to fetch diff');
        handleError(e);
      }
    });

  // ─────────────────────────────────────────────────────────────────
  // pr comment
  // ─────────────────────────────────────────────────────────────────
  pr
    .command('comment <number>')
    .description('Add a comment to a pull request')
    .option('-R, --repo <repo>', 'Select repository (OWNER/REPO)')
    .option('-b, --body <body>', 'Comment body')
    .addHelpText('after', `
EXAMPLES
  $ codeberg pr comment 123 -R owner/repo -b "LGTM!"
  $ codeberg pr comment 123 -R owner/repo  # opens editor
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
        spinner.succeed(`Added comment to PR #${number}`);
      } catch (e) {
        spinner.fail('Failed to add comment');
        handleError(e);
      }
    });

  // ─────────────────────────────────────────────────────────────────
  // pr review
  // ─────────────────────────────────────────────────────────────────
  pr
    .command('review <number>')
    .description('Add a review to a pull request')
    .option('-R, --repo <repo>', 'Select repository (OWNER/REPO)')
    .option('-a, --approve', 'Approve the pull request')
    .option('-r, --request-changes', 'Request changes')
    .option('-c, --comment', 'Leave a comment review')
    .option('-b, --body <body>', 'Review body')
    .addHelpText('after', `
EXAMPLES
  $ codeberg pr review 123 -R owner/repo --approve
  $ codeberg pr review 123 -R owner/repo --request-changes -b "Please fix X"
  $ codeberg pr review 123 -R owner/repo --comment -b "Looks good overall"
`)
    .action(async (number: string, options: {
      repo?: string;
      approve?: boolean;
      requestChanges?: boolean;
      comment?: boolean;
      body?: string;
    }) => {
      const repoPath = options.repo || await promptForRepo();
      if (!repoPath) return;

      let event = 'COMMENT';
      if (options.approve) event = 'APPROVED';
      else if (options.requestChanges) event = 'REQUEST_CHANGES';

      let body = options.body;
      if (!body && (options.requestChanges || options.comment)) {
        body = await editor({ message: 'Review body (opens editor):' });
      }

      const spinner = ora('Submitting review...').start();

      try {
        await apiRequest(`/repos/${repoPath}/pulls/${number}/reviews`, {
          method: 'POST',
          body: {
            event,
            body: body || ''
          }
        });
        spinner.succeed(`Submitted ${event.toLowerCase().replace('_', ' ')} review`);
      } catch (e) {
        spinner.fail('Failed to submit review');
        handleError(e);
      }
    });

  return pr;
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
