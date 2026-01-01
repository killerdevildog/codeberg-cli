import { Command } from 'commander';
import { apiRequest, HttpError } from '../http.js';
import { input, confirm, select } from '@inquirer/prompts';
import ora from 'ora';

export function repoCommand(): Command {
  const repo = new Command('repo')
    .description('Work with Codeberg repositories')
    .addHelpText('after', `
ARGUMENTS
  A repository can be supplied as an argument in any of the following formats:
  - "OWNER/REPO"
  - by URL, e.g. "https://codeberg.org/OWNER/REPO"

EXAMPLES
  $ codeberg repo create
  $ codeberg repo create my-project --public
  $ codeberg repo list
  $ codeberg repo view owner/repo
  $ codeberg repo delete owner/repo

LEARN MORE
  Use \`codeberg repo <subcommand> --help\` for more information about a command.
`);

  // ─────────────────────────────────────────────────────────────────
  // repo create
  // ─────────────────────────────────────────────────────────────────
  repo
    .command('create [name]')
    .description('Create a new repository')
    .option('-d, --description <desc>', 'Description of the repository')
    .option('--public', 'Make the new repository public')
    .option('--private', 'Make the new repository private')
    .option('--readme', 'Add a README file to the new repository')
    .option('-l, --license <license>', 'Specify an Open Source License (e.g. MIT, GPL-3.0)')
    .option('-g, --gitignore <template>', 'Specify a gitignore template (e.g. Node, Python)')
    .option('--org <org>', 'Create the repository in an organization')
    .addHelpText('after', `
DESCRIPTION
  Create a new Codeberg repository.

  To create a repository interactively, use \`codeberg repo create\` with no arguments.

  To create a repository non-interactively, supply the repository name and one of
  \`--public\` or \`--private\`.

EXAMPLES
  # create a repository interactively
  $ codeberg repo create

  # create a new public repository
  $ codeberg repo create my-project --public

  # create a private repository with description
  $ codeberg repo create my-project --private -d "My awesome project"

  # create a repository with README and license
  $ codeberg repo create my-project --public --readme -l MIT

  # create a repository in an organization
  $ codeberg repo create my-project --public --org myorg
`)
    .action(async (name: string | undefined, options: {
      description?: string;
      public?: boolean;
      private?: boolean;
      readme?: boolean;
      license?: string;
      gitignore?: string;
      org?: string;
    }) => {
      let repoName = name;
      let isPrivate = options.private ?? false;
      let description = options.description ?? '';

      // Interactive mode if no name provided
      if (!repoName) {
        repoName = await input({ message: 'Repository name:' });
        if (!repoName.trim()) {
          console.error('Repository name is required.');
          process.exitCode = 1;
          return;
        }
        description = await input({ message: 'Description (optional):' });
        const visibility = await select({
          message: 'Visibility:',
          choices: [
            { name: 'Public', value: 'public' },
            { name: 'Private', value: 'private' }
          ]
        });
        isPrivate = visibility === 'private';
      } else if (!options.public && !options.private) {
        // Default to public if neither specified
        isPrivate = false;
      }

      const spinner = ora('Creating repository...').start();

      const body: Record<string, unknown> = {
        name: repoName,
        description,
        private: isPrivate,
        auto_init: options.readme ?? false
      };

      if (options.license) body.license = options.license;
      if (options.gitignore) body.gitignores = options.gitignore;

      try {
        let endpoint = '/user/repos';
        if (options.org) {
          endpoint = `/orgs/${options.org}/repos`;
        }

        const result = await apiRequest(endpoint, {
          method: 'POST',
          body
        }) as { html_url?: string; full_name?: string; clone_url?: string; ssh_url?: string };

        spinner.succeed(`Created repository ${result.full_name}`);
        console.log(`\n  ${result.html_url}`);
        console.log(`\n  Clone with HTTPS: git clone ${result.clone_url}`);
        console.log(`  Clone with SSH:   git clone ${result.ssh_url}`);
      } catch (e) {
        spinner.fail('Failed to create repository');
        if (e instanceof HttpError) {
          console.error(e.message);
          if (e.bodyText) console.error(e.bodyText);
        } else {
          throw e;
        }
        process.exitCode = 1;
      }
    });

  // ─────────────────────────────────────────────────────────────────
  // repo list
  // ─────────────────────────────────────────────────────────────────
  repo
    .command('list [owner]')
    .description('List repositories owned by user or organization')
    .option('-L, --limit <number>', 'Maximum number of repositories to list', '30')
    .option('--public', 'Show only public repositories')
    .option('--private', 'Show only private repositories')
    .option('--fork', 'Show only forks')
    .option('--source', 'Show only non-forks')
    .addHelpText('after', `
DESCRIPTION
  List repositories owned by a user or organization.

  If no owner is specified, lists repositories for the authenticated user.

EXAMPLES
  # list your repositories
  $ codeberg repo list

  # list repositories for a user
  $ codeberg repo list octocat

  # list repositories for an organization
  $ codeberg repo list myorg

  # list only public repositories
  $ codeberg repo list --public
`)
    .action(async (owner: string | undefined, options: {
      limit?: string;
      public?: boolean;
      private?: boolean;
      fork?: boolean;
      source?: boolean;
    }) => {
      const limit = parseInt(options.limit ?? '30', 10);
      const spinner = ora('Fetching repositories...').start();

      try {
        let endpoint = '/user/repos';
        if (owner) {
          // Check if it's an org or user
          endpoint = `/users/${owner}/repos`;
        }

        const repos = await apiRequest(`${endpoint}?limit=${limit}`) as Array<{
          full_name: string;
          description: string;
          private: boolean;
          fork: boolean;
          html_url: string;
          updated_at: string;
          stargazers_count: number;
        }>;

        spinner.stop();

        let filtered = repos;
        if (options.public) filtered = filtered.filter(r => !r.private);
        if (options.private) filtered = filtered.filter(r => r.private);
        if (options.fork) filtered = filtered.filter(r => r.fork);
        if (options.source) filtered = filtered.filter(r => !r.fork);

        if (filtered.length === 0) {
          console.log('No repositories found.');
          return;
        }

        console.log(`\nShowing ${filtered.length} of ${repos.length} repositories\n`);
        for (const r of filtered) {
          const visibility = r.private ? '🔒' : '🌐';
          const fork = r.fork ? '(fork)' : '';
          const stars = r.stargazers_count > 0 ? `⭐${r.stargazers_count}` : '';
          console.log(`${visibility} ${r.full_name} ${fork} ${stars}`);
          if (r.description) console.log(`   ${r.description}`);
        }
      } catch (e) {
        spinner.fail('Failed to list repositories');
        if (e instanceof HttpError) {
          console.error(e.message);
          if (e.bodyText) console.error(e.bodyText);
        } else {
          throw e;
        }
        process.exitCode = 1;
      }
    });

  // ─────────────────────────────────────────────────────────────────
  // repo view
  // ─────────────────────────────────────────────────────────────────
  repo
    .command('view [repository]')
    .description('View a repository')
    .option('-w, --web', 'Open the repository in the browser')
    .addHelpText('after', `
DESCRIPTION
  Display the description and README of a Codeberg repository.

  With \`--web\`, open the repository in a web browser instead.

  If no repository is specified, uses the current directory's git remote.

EXAMPLES
  $ codeberg repo view owner/repo
  $ codeberg repo view owner/repo --web
  $ codeberg repo view https://codeberg.org/owner/repo
`)
    .action(async (repository: string | undefined, options: { web?: boolean }) => {
      if (!repository) {
        console.error('Repository argument required (e.g. owner/repo)');
        process.exitCode = 1;
        return;
      }

      const repoPath = parseRepoArg(repository);
      if (!repoPath) {
        console.error('Invalid repository format. Use OWNER/REPO or full URL.');
        process.exitCode = 1;
        return;
      }

      if (options.web) {
        const url = `https://codeberg.org/${repoPath}`;
        console.log(`Opening ${url} in browser...`);
        const open = (await import('open')).default;
        await open(url);
        return;
      }

      const spinner = ora('Fetching repository...').start();

      try {
        const repo = await apiRequest(`/repos/${repoPath}`) as {
          full_name: string;
          description: string;
          html_url: string;
          private: boolean;
          fork: boolean;
          stargazers_count: number;
          forks_count: number;
          open_issues_count: number;
          default_branch: string;
          created_at: string;
          updated_at: string;
          clone_url: string;
          ssh_url: string;
        };

        spinner.stop();

        const visibility = repo.private ? 'private' : 'public';
        console.log(`\n${repo.full_name}`);
        console.log(`${repo.description || '(no description)'}\n`);
        console.log(`  Visibility:      ${visibility}`);
        console.log(`  Default branch:  ${repo.default_branch}`);
        console.log(`  Stars:           ${repo.stargazers_count}`);
        console.log(`  Forks:           ${repo.forks_count}`);
        console.log(`  Open issues:     ${repo.open_issues_count}`);
        console.log(`  Created:         ${repo.created_at}`);
        console.log(`  Updated:         ${repo.updated_at}`);
        console.log(`\n  ${repo.html_url}`);
        console.log(`\n  Clone (HTTPS):   git clone ${repo.clone_url}`);
        console.log(`  Clone (SSH):     git clone ${repo.ssh_url}`);

        // Try to fetch README
        try {
          const readme = await apiRequest(`/repos/${repoPath}/readme`) as { content?: string };
          if (readme.content) {
            const content = Buffer.from(readme.content, 'base64').toString('utf-8');
            console.log(`\n─── README ───────────────────────────────────────────────\n`);
            console.log(content);
          }
        } catch {
          // No README, that's fine
        }
      } catch (e) {
        spinner.fail('Failed to fetch repository');
        if (e instanceof HttpError) {
          console.error(e.message);
          if (e.bodyText) console.error(e.bodyText);
        } else {
          throw e;
        }
        process.exitCode = 1;
      }
    });

  // ─────────────────────────────────────────────────────────────────
  // repo delete
  // ─────────────────────────────────────────────────────────────────
  repo
    .command('delete <repository>')
    .description('Delete a repository')
    .option('-y, --yes', 'Skip confirmation prompt')
    .addHelpText('after', `
DESCRIPTION
  Delete a Codeberg repository.

  With \`--yes\`, skip the confirmation prompt.

EXAMPLES
  $ codeberg repo delete owner/repo
  $ codeberg repo delete owner/repo --yes
`)
    .action(async (repository: string, options: { yes?: boolean }) => {
      const repoPath = parseRepoArg(repository);
      if (!repoPath) {
        console.error('Invalid repository format. Use OWNER/REPO or full URL.');
        process.exitCode = 1;
        return;
      }

      if (!options.yes) {
        const confirmed = await confirm({
          message: `Are you sure you want to delete ${repoPath}? This cannot be undone.`,
          default: false
        });
        if (!confirmed) {
          console.log('Aborted.');
          return;
        }
      }

      const spinner = ora(`Deleting ${repoPath}...`).start();

      try {
        await apiRequest(`/repos/${repoPath}`, { method: 'DELETE' });
        spinner.succeed(`Deleted repository ${repoPath}`);
      } catch (e) {
        spinner.fail('Failed to delete repository');
        if (e instanceof HttpError) {
          console.error(e.message);
          if (e.bodyText) console.error(e.bodyText);
        } else {
          throw e;
        }
        process.exitCode = 1;
      }
    });

  // ─────────────────────────────────────────────────────────────────
  // repo edit
  // ─────────────────────────────────────────────────────────────────
  repo
    .command('edit <repository>')
    .description('Edit repository settings')
    .option('-d, --description <desc>', 'Set the repository description')
    .option('--visibility <visibility>', 'Change visibility: public, private')
    .option('--default-branch <branch>', 'Set the default branch')
    .option('--enable-issues', 'Enable issues')
    .option('--disable-issues', 'Disable issues')
    .option('--enable-wiki', 'Enable wiki')
    .option('--disable-wiki', 'Disable wiki')
    .option('--enable-prs', 'Enable pull requests')
    .option('--disable-prs', 'Disable pull requests')
    .addHelpText('after', `
DESCRIPTION
  Edit settings for a Codeberg repository.

EXAMPLES
  # change description
  $ codeberg repo edit owner/repo -d "New description"

  # make repository private
  $ codeberg repo edit owner/repo --visibility private

  # change default branch
  $ codeberg repo edit owner/repo --default-branch develop

  # disable issues
  $ codeberg repo edit owner/repo --disable-issues
`)
    .action(async (repository: string, options: {
      description?: string;
      visibility?: string;
      defaultBranch?: string;
      enableIssues?: boolean;
      disableIssues?: boolean;
      enableWiki?: boolean;
      disableWiki?: boolean;
      enablePrs?: boolean;
      disablePrs?: boolean;
    }) => {
      const repoPath = parseRepoArg(repository);
      if (!repoPath) {
        console.error('Invalid repository format. Use OWNER/REPO or full URL.');
        process.exitCode = 1;
        return;
      }

      const body: Record<string, unknown> = {};

      if (options.description !== undefined) body.description = options.description;
      if (options.visibility === 'private') body.private = true;
      if (options.visibility === 'public') body.private = false;
      if (options.defaultBranch) body.default_branch = options.defaultBranch;
      if (options.enableIssues) body.has_issues = true;
      if (options.disableIssues) body.has_issues = false;
      if (options.enableWiki) body.has_wiki = true;
      if (options.disableWiki) body.has_wiki = false;
      if (options.enablePrs) body.has_pull_requests = true;
      if (options.disablePrs) body.has_pull_requests = false;

      if (Object.keys(body).length === 0) {
        console.error('No changes specified. Use --help to see available options.');
        process.exitCode = 1;
        return;
      }

      const spinner = ora(`Updating ${repoPath}...`).start();

      try {
        await apiRequest(`/repos/${repoPath}`, {
          method: 'PATCH',
          body
        });
        spinner.succeed(`Updated repository ${repoPath}`);
      } catch (e) {
        spinner.fail('Failed to update repository');
        if (e instanceof HttpError) {
          console.error(e.message);
          if (e.bodyText) console.error(e.bodyText);
        } else {
          throw e;
        }
        process.exitCode = 1;
      }
    });

  // ─────────────────────────────────────────────────────────────────
  // repo clone
  // ─────────────────────────────────────────────────────────────────
  repo
    .command('clone <repository> [directory]')
    .description('Clone a repository locally')
    .addHelpText('after', `
DESCRIPTION
  Clone a Codeberg repository locally.

  If the repository argument is OWNER/REPO, it will be cloned from Codeberg.

EXAMPLES
  $ codeberg repo clone owner/repo
  $ codeberg repo clone owner/repo my-folder
`)
    .action(async (repository: string, directory?: string) => {
      const repoPath = parseRepoArg(repository);
      if (!repoPath) {
        console.error('Invalid repository format. Use OWNER/REPO or full URL.');
        process.exitCode = 1;
        return;
      }

      const cloneUrl = `https://codeberg.org/${repoPath}.git`;
      const args = ['clone', cloneUrl];
      if (directory) args.push(directory);

      const { spawn } = await import('child_process');
      const git = spawn('git', args, { stdio: 'inherit' });

      git.on('close', (code) => {
        if (code !== 0) {
          process.exitCode = code ?? 1;
        }
      });
    });

  // ─────────────────────────────────────────────────────────────────
  // repo fork
  // ─────────────────────────────────────────────────────────────────
  repo
    .command('fork <repository>')
    .description('Create a fork of a repository')
    .option('--org <org>', 'Fork to an organization')
    .option('--name <name>', 'Rename the forked repository')
    .addHelpText('after', `
DESCRIPTION
  Create a fork of a Codeberg repository.

EXAMPLES
  $ codeberg repo fork owner/repo
  $ codeberg repo fork owner/repo --org myorg
  $ codeberg repo fork owner/repo --name my-fork
`)
    .action(async (repository: string, options: { org?: string; name?: string }) => {
      const repoPath = parseRepoArg(repository);
      if (!repoPath) {
        console.error('Invalid repository format. Use OWNER/REPO or full URL.');
        process.exitCode = 1;
        return;
      }

      const spinner = ora(`Forking ${repoPath}...`).start();

      try {
        const body: Record<string, unknown> = {};
        if (options.org) body.organization = options.org;
        if (options.name) body.name = options.name;

        const result = await apiRequest(`/repos/${repoPath}/forks`, {
          method: 'POST',
          body: Object.keys(body).length > 0 ? body : undefined
        }) as { full_name?: string; html_url?: string };

        spinner.succeed(`Forked to ${result.full_name}`);
        console.log(`\n  ${result.html_url}`);
      } catch (e) {
        spinner.fail('Failed to fork repository');
        if (e instanceof HttpError) {
          console.error(e.message);
          if (e.bodyText) console.error(e.bodyText);
        } else {
          throw e;
        }
        process.exitCode = 1;
      }
    });

  return repo;
}

/**
 * Parse repository argument in formats:
 * - "owner/repo"
 * - "https://codeberg.org/owner/repo"
 */
function parseRepoArg(arg: string): string | null {
  // Full URL
  const urlMatch = arg.match(/codeberg\.org\/([^/]+\/[^/]+)/);
  if (urlMatch) {
    return urlMatch[1].replace(/\.git$/, '');
  }

  // owner/repo format
  if (/^[^/]+\/[^/]+$/.test(arg)) {
    return arg;
  }

  return null;
}
