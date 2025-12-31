import { Command } from 'commander';
import { apiRequest, HttpError } from '../http.js';

export function apiCommand(): Command {
  const api = new Command('api').description('Call the Codenburg API');

  api
    .argument('<path>', 'API path (e.g. /user) or full URL')
    .option('-X, --method <method>', 'HTTP method', 'GET')
    .option('-H, --header <header...>', 'Additional header (repeatable), e.g. -H "accept: application/json"')
    .option('-f, --field <field...>', 'JSON field (repeatable) key=value')
    .action(async (path: string, options: { method: string; header?: string[]; field?: string[] }) => {
      const headers: Record<string, string> = {};
      for (const h of options.header ?? []) {
        const idx = h.indexOf(':');
        if (idx === -1) continue;
        const k = h.slice(0, idx).trim().toLowerCase();
        const v = h.slice(idx + 1).trim();
        if (k) headers[k] = v;
      }

      const body: Record<string, unknown> = {};
      for (const f of options.field ?? []) {
        const idx = f.indexOf('=');
        if (idx === -1) continue;
        const k = f.slice(0, idx).trim();
        const v = f.slice(idx + 1).trim();
        if (!k) continue;
        body[k] = coerce(v);
      }

      const hasBody = Object.keys(body).length > 0;

      try {
        const out = await apiRequest(path, {
          method: options.method.toUpperCase(),
          headers,
          body: hasBody ? body : undefined
        });
        process.stdout.write(`${formatJson(out)}\n`);
      } catch (e) {
        if (e instanceof HttpError) {
          // eslint-disable-next-line no-console
          console.error(e.message);
          if (e.bodyText) {
            // eslint-disable-next-line no-console
            console.error(e.bodyText);
          }
          process.exitCode = 1;
          return;
        }
        throw e;
      }
    });

  return api;
}

function formatJson(v: unknown): string {
  if (typeof v === 'string') return v;
  return JSON.stringify(v, null, 2);
}

function coerce(v: string): unknown {
  if (v === 'true') return true;
  if (v === 'false') return false;
  if (v === 'null') return null;
  if (!Number.isNaN(Number(v)) && v.trim() !== '') return Number(v);
  try {
    return JSON.parse(v);
  } catch {
    return v;
  }
}
