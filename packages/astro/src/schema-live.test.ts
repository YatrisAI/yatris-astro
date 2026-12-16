import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import yatris from './index.js';
import { LOCK_PATH, readLock, sha256, syncSchema, verifySchema, ZOD_PATH, type SchemaManifest } from './schema.js';
import { liveSchemaPlugin, loadLiveSchema } from './schema-live.js';

const WEBSITE = 6;
const TYPES = 'src/generated/yatris-schema.ts';
const env = { YATRIS_DELIVERY_ENDPOINT: `https://app.yatris.jp/api/v1/delivery/${WEBSITE}/`, YATRIS_DELIVERY_API_KEY: 'alk_key' };

/** The takeyasu case: a property type list, before and after an option was added. */
function manifest(revision: string, options: string[], websiteId = WEBSITE): SchemaManifest {
  const canonical = JSON.stringify({
    content_types: [{ fields: [{ key: 'property_type', required: true, type: 'select', validations: { allowed_values: options } }], schema_version: 1, slug: 'properties', status: 'active', structure: 'list' }],
    contract: 1,
    website_id: websiteId,
  });
  const types = `export const schemaRevision = "${revision}" as const;\n`;
  return { contractVersion: 1, websiteId, schemaRevision: revision, schemaDigest: sha256(canonical), state: 'active', canonical, generatedFiles: { [TYPES]: { contents: types, sha256: sha256(types) } } };
}

const before = manifest('schema_01before', ['店舗']);
const after = manifest('schema_02after', ['店舗', '店舗•居宅']);

let root: string;
let requests: { url: string; authorization: string | null }[];

function answering(body: unknown, status = 200): typeof fetch {
  return (async (url: string, init?: RequestInit) => {
    requests.push({ url: String(url), authorization: new Headers(init?.headers).get('authorization') });
    return new Response(JSON.stringify(body), { status });
  }) as typeof fetch;
}

const rootUrl = () => pathToFileURL(`${root}/`);
const load = (fetch: typeof globalThis.fetch, overrides: Record<string, string | undefined> = env) => loadLiveSchema({ root: rootUrl(), env: overrides, fetch });
const answer = (m: SchemaManifest, schemaMode = 'immediate') => answering({ schemaMode, manifest: m });

beforeEach(() => {
  root = realpathSync.native(mkdtempSync(join(tmpdir(), 'yatris-schema-live-')));
  requests = [];
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  rmSync(root, { recursive: true, force: true });
});

describe('the current schema of an immediate site (YatrisCMS#670)', () => {
  it('generates the modules from the CMS, and leaves the repository as it is', async () => {
    syncSchema(root, before);
    const committed = readFileSync(join(root, ZOD_PATH), 'utf8');

    const { live } = await load(answer(after));

    expect(requests).toEqual([{ url: `https://app.yatris.jp/api/v1/delivery/${WEBSITE}/schema`, authorization: 'Bearer alk_key' }]);
    expect(live).toMatchObject({ from: 'schema_01before', revision: 'schema_02after' });
    expect(live?.files[ZOD_PATH]).toContain('店舗•居宅');
    expect(live?.files[TYPES]).toContain('schema_02after');
    expect(committed).not.toContain('店舗•居宅');
    expect(readFileSync(join(root, ZOD_PATH), 'utf8')).toBe(committed);
    expect(readLock(root)?.schemaRevision).toBe('schema_01before');
    expect(verifySchema(root)).toEqual([]);
  });

  it('serves them for the committed files only, however the path is written', async () => {
    syncSchema(root, before);
    const { live } = await load(answer(after));
    const plugin = liveSchemaPlugin(rootUrl(), live!);
    const path = join(root, ZOD_PATH).replaceAll('\\', '/');

    expect(plugin.load(path)).toContain('店舗•居宅');
    expect(plugin.load(`${path}?v=1`)).toContain('店舗•居宅');
    expect(plugin.load(path.replace('yatris-zod', 'other'))).toBeUndefined();
    expect(plugin.load('\0virtual:yatris/config')).toBeUndefined();
  });

  it('changes nothing when the repository is up to date', async () => {
    syncSchema(root, after);
    await expect(load(answer(after))).resolves.toEqual({ live: null });
  });

  it('asks nothing of a site without a synced schema or without its delivery settings', async () => {
    await expect(load(answer(after))).resolves.toEqual({ live: null });
    syncSchema(root, before);
    await expect(load(answer(after), {})).resolves.toEqual({ live: null });
    expect(requests).toEqual([]);
  });

  it('builds with the committed files when the schema cannot be used, and says so', async () => {
    syncSchema(root, before);
    const offline = (async () => {
      throw new Error('no network');
    }) as typeof fetch;

    await expect(load(offline)).resolves.toMatchObject({ live: null, warning: expect.stringContaining('no network') });
    await expect(load(answering({}, 503))).resolves.toMatchObject({ live: null, warning: expect.stringContaining('HTTP 503') });
    await expect(load(answer({ ...after, schemaDigest: before.schemaDigest }))).resolves.toMatchObject({ live: null, warning: expect.stringContaining('digest mismatch') });
    await expect(load(answer(manifest('schema_x', ['店舗', 'a'], 9)))).resolves.toMatchObject({ live: null, warning: expect.stringContaining('Website 9') });
    // A Yatris that does not serve it yet, and a site that has since become revisioned
    await expect(load(answering({}, 404))).resolves.toEqual({ live: null });
    await expect(load(answer(after, 'revisioned'))).resolves.toEqual({ live: null });
  });

  it('keeps the zod generator the repository was written with', async () => {
    syncSchema(root, before);
    const lock = readLock(root)!;
    writeFileSync(join(root, LOCK_PATH), JSON.stringify({ ...lock, zodGenerator: undefined }));

    const unrecorded = (await load(answer(after))).live?.files[ZOD_PATH];
    writeFileSync(join(root, LOCK_PATH), JSON.stringify(lock));
    const recorded = (await load(answer(after))).live?.files[ZOD_PATH];

    expect(unrecorded).toBeDefined();
    expect(recorded).toBeDefined();
    writeFileSync(join(root, LOCK_PATH), JSON.stringify({ ...lock, zodGenerator: 99 }));
    await expect(load(answer(after))).resolves.toMatchObject({ live: null, warning: expect.stringContaining('version 99') });
  });
});

describe('the integration', () => {
  type Plugin = { name: string; load?: (id: string) => unknown };

  async function plugins(command: 'dev' | 'build', schemaMode: 'immediate' | 'revisioned' = 'immediate'): Promise<Plugin[]> {
    const ref = { id: before.schemaRevision, digest: before.schemaDigest };
    vi.stubEnv('YATRIS_DELIVERY_ENDPOINT', env.YATRIS_DELIVERY_ENDPOINT);
    vi.stubEnv('YATRIS_DELIVERY_API_KEY', env.YATRIS_DELIVERY_API_KEY);
    vi.stubGlobal('fetch', async (url: string) => {
      requests.push({ url: String(url), authorization: null });
      if (String(url).includes('/delivery/')) return new Response(JSON.stringify({ schemaMode, manifest: after }));
      if (String(url).endsWith('/schema')) return new Response(JSON.stringify({ contractVersion: 1, websiteId: WEBSITE, schemaMode, activeRevision: schemaMode === 'revisioned' ? ref : null, pendingRevision: null }));
      return new Response(JSON.stringify({ contractVersion: 1, gtmContainerId: null, consentMode: null, searchConsoleVerification: null }));
    });
    let config: { vite?: { plugins?: Plugin[] } } = {};
    await yatris().hooks['astro:config:setup']({ config: { root: rootUrl() }, command, updateConfig: (value) => (config = value) });
    return config.vite?.plugins ?? [];
  }

  beforeEach(() => {
    mkdirSync(join(root, '.yatris'), { recursive: true });
    writeFileSync(join(root, '.yatris/project.json'), JSON.stringify({ contractVersion: 1, websiteId: WEBSITE, deliveryEndpoint: env.YATRIS_DELIVERY_ENDPOINT }));
    syncSchema(root, before);
    expect(existsSync(join(root, ZOD_PATH))).toBe(true);
  });

  it('builds an immediate site with the current schema', async () => {
    const live = (await plugins('build')).find((plugin) => plugin.name === 'yatris:live-schema');
    expect(live?.load?.(join(root, ZOD_PATH))).toContain('店舗•居宅');
  });

  it('never replaces the schema of a revisioned site, or of astro dev', async () => {
    expect((await plugins('build', 'revisioned')).map((plugin) => plugin.name)).not.toContain('yatris:live-schema');
    expect((await plugins('dev')).map((plugin) => plugin.name)).not.toContain('yatris:live-schema');
    expect(requests.filter(({ url }) => url.includes('/delivery/'))).toEqual([]);
  });
});
