/// <reference types="vitest/config" />
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { homeJsonLd } from './src/seo/site';
import { renderServiceWorker } from './src/pwa/renderServiceWorker';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { sentryVitePlugin } from '@sentry/vite-plugin';

/**
 * Injects the home JSON-LD from src/seo/site.ts into the static <head> so crawlers that
 * do not run JavaScript still get structured data. All other SEO lives in <head> via Helmet.
 */
const staticSeo = (): Plugin => ({
  name: 'static-seo',
  transformIndexHtml(html) {
    const jsonLd = JSON.stringify(homeJsonLd).replace(/</g, '\\u003c');
    return html.replace('<!--seo-jsonld-->', `<script type="application/ld+json" data-seo>${jsonLd}</script>`);
  },
});

/**
 * Emits /sw.js with the list of files the app needs to open offline: the page, scripts, styles,
 * the Latin fonts and the logo. The version changes whenever any of them does.
 */
const appShell = (): Plugin => ({
  name: 'app-shell-worker',
  apply: 'build',
  enforce: 'post',
  generateBundle(_options, bundle) {
    const built = Object.keys(bundle)
      .filter((file) => /\.(js|css)$/.test(file) || /-latin-\d+-normal-.*\.woff2$/.test(file))
      .map((file) => `/${file}`)
      .sort();
    const precache = ['/', '/favicon.svg', '/brand/notes-logo-light.svg', '/brand/notes-logo-dark.svg', ...built];
    const page = bundle['index.html'];
    const version = createHash('sha256')
      .update(precache.join('\n'))
      .update(page && page.type === 'asset' ? String(page.source) : '')
      .digest('hex')
      .slice(0, 12);
    const template = readFileSync(new URL('./src/pwa/sw.js', import.meta.url), 'utf8');
    this.emitFile({ type: 'asset', fileName: 'sw.js', source: renderServiceWorker(template, precache, version) });
  },
});

function releaseName() {
  return process.env.SENTRY_RELEASE || process.env.VERCEL_GIT_COMMIT_SHA || undefined;
}

function sentryVitePlugins() {
  const authToken = process.env.SENTRY_AUTH_TOKEN;
  if (!authToken) return [];
  return [
    sentryVitePlugin({
      org: process.env.SENTRY_ORG,
      project: process.env.SENTRY_PROJECT,
      authToken,
      disable: !authToken,
      release: { name: releaseName() },
      sourcemaps: { filesToDeleteAfterUpload: ['./dist/**/*.map'] },
    }),
  ];
}

export default defineConfig({
  define: {
    'import.meta.env.VITE_SENTRY_RELEASE': JSON.stringify(releaseName() || ''),
    'import.meta.env.VITE_SENTRY_ENVIRONMENT': JSON.stringify(process.env.VERCEL_ENV || process.env.NODE_ENV || 'development'),
  },
  plugins: [react(), staticSeo(), appShell(), ...sentryVitePlugins()],
  server: {
    port: 3000,
    host: true,
    proxy: { '/api': process.env.API_PROXY_TARGET || 'http://localhost:4000' },
  },
  preview: {
    proxy: { '/api': process.env.API_PROXY_TARGET || 'http://localhost:4000' },
  },
  test: {
    // Password hashing is deliberately slow.
    testTimeout: 20_000,
  },
  build: {
    outDir: 'dist',
    sourcemap: Boolean(process.env.SENTRY_AUTH_TOKEN),
  },
});
