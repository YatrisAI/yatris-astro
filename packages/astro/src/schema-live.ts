import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { derivedFiles, parseManifest, readLock, type SchemaManifest } from './schema.js';
import { isZodGenerator, ZOD_GENERATOR_UNRECORDED } from './schema-zod.js';

/**
 * The current schema for an `immediate` site's production build
 * (YatrisCMS#670).
 *
 * On an immediate Website a schema change in the CMS applies at once, and the
 * next published item may use it: a new select option, say. The repository
 * still holds the zod module generated before the change, which rejects that
 * item, so every build failed until someone synced and committed the schema.
 *
 * Such a build now reads the schema from where it reads the content,
 * `GET {YATRIS_DELIVERY_ENDPOINT}/schema`, and serves the modules generated
 * from it in place of the committed `src/generated/*` files. Nothing is
 * written: the repository, its lock and `yatris schema verify` see no change.
 *
 * A site that never synced a schema has no such files and asks for nothing.
 * When the schema cannot be read the build goes on with the committed files,
 * as it did before. A revisioned site is never touched: its build must match
 * the repository (ADR-0011).
 */

export interface LiveSchemaSource {
  root: URL;
  env?: Record<string, string | undefined>;
  fetch?: typeof fetch;
}

export interface LiveSchema {
  from: string;
  revision: string;
  /** Repository path → the module's current contents. */
  files: Record<string, string>;
}

export type LiveSchemaResult = { live: LiveSchema } | { live: null; warning?: string };

const KEEPS = 'the build uses the committed src/generated files';

export async function loadLiveSchema(source: LiveSchemaSource): Promise<LiveSchemaResult> {
  const env = source.env ?? process.env;
  const lock = readLock(fileURLToPath(source.root));
  const endpoint = env.YATRIS_DELIVERY_ENDPOINT;
  const key = env.YATRIS_DELIVERY_API_KEY;
  if (!lock || lock.schemaRevision === null || !endpoint || !key) return { live: null };

  const url = `${endpoint.replace(/\/$/, '')}/schema`;
  let manifest: SchemaManifest;
  try {
    const response = await (source.fetch ?? fetch)(url, { headers: { accept: 'application/json', authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(30_000) });
    // A Yatris from before YatrisCMS#670 does not serve it
    if (response.status === 404) return { live: null };
    if (!response.ok) return { live: null, warning: `could not read the current schema (HTTP ${response.status}); ${KEEPS}` };
    const body = (await response.json()) as { schemaMode?: unknown; manifest?: unknown };
    if (body.schemaMode !== 'immediate') return { live: null };
    manifest = parseManifest(body.manifest);
  } catch (error) {
    return { live: null, warning: `could not read the current schema (${(error as Error).message}); ${KEEPS}` };
  }

  if (lock.websiteId !== null && manifest.websiteId !== lock.websiteId) {
    return { live: null, warning: `Yatris sent the schema of Website ${manifest.websiteId}, but the lock is for Website ${lock.websiteId}; ${KEEPS}` };
  }
  if (manifest.schemaDigest === lock.schemaDigest) return { live: null };

  // The zod module keeps the shape the site was written against: a newer
  // generator comes with `yatris schema sync`, never by itself
  const generator = lock.zodGenerator ?? ZOD_GENERATOR_UNRECORDED;
  if (!isZodGenerator(generator)) return { live: null, warning: `the lock records zod generator version ${String(generator)}, which this @yatris/astro cannot write; ${KEEPS}` };

  const files: Record<string, string> = {};
  for (const [path, file] of Object.entries(derivedFiles(manifest, generator))) {
    if (path in (lock.generatedFiles ?? {})) files[path] = file.contents;
  }
  return { live: { from: lock.schemaRevision, revision: manifest.schemaRevision, files } };
}

/** Serves the current modules wherever the site imports the committed ones. */
export function liveSchemaPlugin(root: URL, live: LiveSchema) {
  const modules = new Map(Object.entries(live.files).map(([path, contents]) => [normalize(join(fileURLToPath(root), path)), contents]));
  return {
    name: 'yatris:live-schema',
    enforce: 'pre' as const,
    load: (id: string) => modules.get(normalize(id.split('?')[0])),
  };
}

function normalize(path: string): string {
  const slashed = path.replaceAll('\\', '/');
  // Windows drive letters arrive in either case
  return /^[A-Z]:/.test(slashed) ? slashed[0].toLowerCase() + slashed.slice(1) : slashed;
}
