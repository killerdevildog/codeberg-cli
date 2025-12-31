import Conf from 'conf';
import os from 'node:os';

export type CbConfig = {
  baseUrl?: string;
  token?: string;
};

/**
 * Stores configuration in user scope (typically ~/.config). Conf sets safe permissions.
 * We additionally avoid putting any default token here; token is set via auth commands.
 */
export const config = new Conf<CbConfig>({
  projectName: 'cb-cli',
  schema: {
    baseUrl: { type: 'string' },
    token: { type: 'string' }
  },
  defaults: {
    baseUrl: undefined,
    token: undefined
  }
});

export function getBaseUrl(): string {
  const env = process.env.CB_BASE_URL;
  const stored = config.get('baseUrl');
  return env?.trim() || stored?.trim() || 'https://api.codenburg.com';
}

export function getToken(): string | undefined {
  const env = process.env.CB_TOKEN;
  const stored = config.get('token');
  return env?.trim() || stored?.trim() || undefined;
}

export function tokenSource(): 'env' | 'config' | 'none' {
  const env = process.env.CB_TOKEN;
  if (env && env.trim()) return 'env';
  const stored = config.get('token');
  if (stored && stored.trim()) return 'config';
  return 'none';
}

export function userConfigHint(): string {
  return `Set a token with \`cb auth login\` (stores it in your user config) or export CB_TOKEN. Config home: ${os.homedir()}`;
}
