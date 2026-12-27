import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = resolve(__dirname, '../..');
const headers = readFileSync(resolve(root, 'public/_headers'), 'utf8');
const html = readFileSync(resolve(root, 'index.html'), 'utf8').replace(/\r\n/g, '\n');

const hash = (script: string) => `'sha256-${createHash('sha256').update(script).digest('base64')}'`;

describe('public/_headers', () => {
  it('allows every inline script in index.html by hash, whatever the line endings of the deployed file', () => {
    const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((match) => match[1]);

    expect(scripts.length).toBeGreaterThan(0);
    for (const script of scripts) {
      expect(headers).toContain(hash(script));
      expect(headers).toContain(hash(script.replace(/\n/g, '\r\n')));
    }
  });

  it('forbids framing, locks down plugins and the base URL, and starts the full policy in report-only mode', () => {
    expect(headers).toContain("Content-Security-Policy: frame-ancestors 'none'");
    expect(headers).toContain('X-Frame-Options: DENY');
    expect(headers).toMatch(/Content-Security-Policy-Report-Only: default-src 'self'/);
    expect(headers).toContain("object-src 'none'");
    expect(headers).toContain("base-uri 'self'");
    expect(headers).toMatch(/Strict-Transport-Security: max-age=\d{7,}/);
    expect(headers).toContain('Permissions-Policy:');
  });

  it('does not allow unsafe-inline or unsafe-eval scripts', () => {
    const scriptSrc = headers.match(/script-src ([^;]*);/)?.[1] ?? '';

    expect(scriptSrc).not.toMatch(/unsafe-/);
  });
});
