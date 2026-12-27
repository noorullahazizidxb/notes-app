import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { renderServiceWorker } from './renderServiceWorker';

const ORIGIN = 'https://notes.example';
const template = readFileSync(new URL('./sw.js', import.meta.url), 'utf8');
const PRECACHE = ['/', '/assets/index-abc.js'];

type Listener = (event: Record<string, unknown>) => void;

const setup = () => {
  const listeners: Record<string, Listener> = {};
  const stores = new Map<string, Map<string, Response>>();
  const network = { online: true, requested: [] as string[] };
  const keyOf = (request: string | { url: string }) => new URL(typeof request === 'string' ? request : request.url, ORIGIN).pathname;
  const fetchFake = async (request: string | { url: string }) => {
    network.requested.push(keyOf(request));
    if (!network.online) throw new TypeError('offline');
    return new Response(`network ${keyOf(request)}`);
  };
  const caches = {
    open: async (name: string) => {
      const store = stores.get(name) ?? new Map<string, Response>();
      stores.set(name, store);
      return {
        addAll: async (urls: string[]) => urls.forEach((url) => store.set(url, new Response(`cached ${url}`))),
        match: async (request: string | { url: string }) => store.get(keyOf(request))?.clone(),
      };
    },
    keys: async () => [...stores.keys()],
    delete: async (name: string) => stores.delete(name),
  };
  const self = {
    location: { origin: ORIGIN },
    addEventListener: (type: string, listener: Listener) => void (listeners[type] = listener),
  };
  new Function('self', 'caches', 'fetch', renderServiceWorker(template, PRECACHE, 'v2'))(self, caches, fetchFake);

  const lifecycle = async (type: 'install' | 'activate') => {
    let done: Promise<unknown> = Promise.resolve();
    listeners[type]({ waitUntil: (p: Promise<unknown>) => void (done = p) });
    await done;
  };
  /** The body the worker answers with, or null when it leaves the request to the browser. */
  const request = async (path: string, init: { method?: string; mode?: string; origin?: string } = {}) => {
    let response: Promise<Response> | null = null;
    listeners.fetch({
      request: { url: `${init.origin ?? ORIGIN}${path}`, method: init.method ?? 'GET', mode: init.mode ?? 'no-cors' },
      respondWith: (r: Promise<Response>) => void (response = r),
    });
    return response ? (await (response as Promise<Response>)).text() : null;
  };
  return { stores, network, lifecycle, request };
};

describe('service worker', () => {
  let sw: ReturnType<typeof setup>;
  beforeEach(async () => {
    sw = setup();
    await sw.lifecycle('install');
  });

  it('gets pages from the network while online, so a new release is never hidden', async () => {
    expect(await sw.request('/notes', { mode: 'navigate' })).toBe('network /notes');
  });

  it('opens any page from the precached shell when offline', async () => {
    sw.network.online = false;
    expect(await sw.request('/editor/123', { mode: 'navigate' })).toBe('cached /');
  });

  it('serves precached build files without asking the network', async () => {
    expect(await sw.request('/assets/index-abc.js')).toBe('cached /assets/index-abc.js');
    expect(sw.network.requested).toEqual([]);
  });

  it('never touches the API, other origins or writes', async () => {
    expect(await sw.request('/api/notes')).toBeNull();
    expect(await sw.request('/api/auth/google', { mode: 'navigate' })).toBeNull();
    expect(await sw.request('/gtag/js', { origin: 'https://www.googletagmanager.com' })).toBeNull();
    expect(await sw.request('/notes', { method: 'POST', mode: 'navigate' })).toBeNull();
  });

  it('removes only its own older caches when it takes over', async () => {
    sw.stores.set('notes-shell-v1', new Map());
    sw.stores.set('unrelated', new Map());
    await sw.lifecycle('activate');
    expect([...sw.stores.keys()].sort()).toEqual(['notes-shell-v2', 'unrelated']);
  });
});
