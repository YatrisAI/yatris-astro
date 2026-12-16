// End-to-end: packs both packages, runs the packed `create-yatris` to generate
// a site, lets it install dependencies (from the npm registry) and build, then
// checks the result. Run after `npm run build`. Needs network for the site's
// own dependencies (Astro, Tailwind, Alpine).
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = resolve(import.meta.dirname, '..');
const work = resolve(root, '.e2e');
const packDir = join(work, 'pack');
const runnerDir = join(work, 'runner');
const site = join(work, 'site');
const env = { ...process.env, ASTRO_TELEMETRY_DISABLED: '1' };

/** Runs a command and returns its stdout (or stdout + stderr with `both`). */
function sh(command, cwd, { both = false } = {}) {
  const result = spawnSync(command, { cwd, shell: true, encoding: 'utf8', env });
  if (result.status !== 0) {
    throw new Error(`\`${command}\` failed (exit ${result.status})\n${result.stdout}\n${result.stderr}`);
  }
  return both ? `${result.stdout}\n${result.stderr}` : result.stdout;
}

function expect(condition, message) {
  if (!condition) throw new Error(`e2e: ${message}`);
  console.log(`ok - ${message}`);
}

const read = (path) => readFileSync(join(site, path), 'utf8');
const sha = (path) => createHash('sha256').update(readFileSync(join(site, path))).digest('hex');
const distFiles = (ext) =>
  readdirSync(join(site, 'dist'), { recursive: true })
    .map(String)
    .filter((f) => f.endsWith(ext))
    .map((f) => readFileSync(join(site, 'dist', f), 'utf8'));

rmSync(work, { recursive: true, force: true });
mkdirSync(packDir, { recursive: true });
mkdirSync(runnerDir, { recursive: true });

const packed = JSON.parse(
  sh(`npm pack --json --workspace packages/astro --workspace packages/create-yatris --pack-destination "${packDir}"`, root),
);
const tarball = (name) => join(packDir, packed.find((p) => p.name === name).filename).replaceAll('\\', '/');

writeFileSync(join(runnerDir, 'package.json'), JSON.stringify({ name: 'runner', private: true }));
sh(`npm install --offline --no-audit --no-fund "${tarball('create-yatris')}" "${tarball('@yatris/astro')}"`, runnerDir);

// Generate, install and build exactly as a user would, with @yatris/astro
// pointed at the packed tarball because it is not published yet.
// Not --offline: npm passes that on to the nested `npm install`.
sh(`npm exec -- create-yatris "${site}" --yes --yatris-astro "file:${tarball('@yatris/astro')}"`, runnerDir);
expect(existsSync(join(site, 'dist/index.html')), 'create-yatris installed dependencies and built the new site');
expect(existsSync(join(site, 'package-lock.json')), 'the new site has a lockfile');
expect(existsSync(join(site, '.git')), 'the new site is a Git repository (Tailwind then ignores .astro/)');
expect(sh('git symbolic-ref --short HEAD', site).trim() === 'main', 'the new repository starts on main, whatever the local Git default is');
expect(
  JSON.parse(read('.mcp.json')).mcpServers.yatris.url === JSON.parse(read('.yatris/mcp.json')).server.url &&
    read('.codex/config.toml').includes(`url = "${JSON.parse(read('.yatris/mcp.json')).server.url}"`),
  'Claude Code and Codex MCP configs are generated from the Yatris descriptor',
);
expect(!/bearer|authorization|token/i.test(read('.mcp.json') + read('.codex/config.toml').replace(/^#.*$/gm, '')), 'the MCP configs hold no credential');
expect(
  read('AGENTS.md').includes('Contact and inquiry forms always use Yatris') &&
    ['.agents/skills', '.claude/skills'].every((location) => sha(`${location}/yatris-contact-form/SKILL.md`) === sha('.agents/skills/yatris-contact-form/SKILL.md') && existsSync(join(site, location, 'yatris-contact-form/references/brief.schema.json'))),
  'the new site tells agents to use Yatris for contact forms and ships the yatris-contact-form skill to both agents (YatrisCMS#381)',
);
const reservationSkill = readdirSync(join(root, 'skills/yatris-reservation'), { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile())
  .map((entry) => join(entry.parentPath, entry.name).slice(join(root, 'skills/yatris-reservation').length + 1).replaceAll('\\', '/'));
const sourceSha = (file) => createHash('sha256').update(readFileSync(join(root, 'skills/yatris-reservation', file))).digest('hex');
expect(
  read('AGENTS.md').includes('Reservations always use Yatris') &&
    read('AGENTS.md').includes('`yatris-reservation`') &&
    reservationSkill.length >= 10 &&
    ['.agents/skills', '.claude/skills'].every((location) => reservationSkill.every((file) => existsSync(join(site, location, 'yatris-reservation', file)) && sha(`${location}/yatris-reservation/${file}`) === sourceSha(file))),
  `the new site tells agents to use Yatris for reservations and ships all ${reservationSkill.length} yatris-reservation skill files to both agents, byte for byte (YatrisCMS#422)`,
);
{
  // The skill's seed-less example declaration validates with the site's installed contract
  const examples = read('.claude/skills/yatris-reservation/references/examples.md').replace(/\r\n/g, '\n');
  mkdirSync(join(site, '.e2e-reservation'), { recursive: true });
  writeFileSync(join(site, '.e2e-reservation/setup.json'), /```json\n([\s\S]*?)```/.exec(examples)[1]);
  const valid = sh(`node --input-type=module -e "import { validateSetup } from '@yatris/astro/reservations'; import { readFileSync } from 'node:fs'; const r = validateSetup(JSON.parse(readFileSync('.e2e-reservation/setup.json', 'utf8'))); console.log(r.valid && r.errors.length === 0)"`, site).trim();
  rmSync(join(site, '.e2e-reservation'), { recursive: true, force: true });
  expect(valid === 'true', 'the yatris-reservation skill example declaration validates with the installed @yatris/astro');
}

const html = read('dist/index.html');
expect(html.includes('<html lang="ja">') && html.includes('<title>ホーム</title>'), 'home page has a language and a title');
expect(distFiles('.css').some((css) => css.includes('.sr-only')), 'Tailwind utilities used by the layout are in the built CSS');

// A representative Alpine component, using Tailwind, added the way a designer would.
writeFileSync(
  join(site, 'src/pages/alpine-check.astro'),
  `---
import BaseLayout from '../layouts/BaseLayout.astro';
---
<BaseLayout page={{ title: 'Alpine check' }}>
  <div x-data="{ open: false }" class="p-4">
    <button type="button" x-on:click="open = !open" x-bind:aria-expanded="open" aria-controls="panel">Toggle</button>
    <p id="panel" x-show="open" x-cloak class="text-emerald-700">Panel</p>
  </div>
</BaseLayout>
`,
);
sh('npm run build', site);
const alpineHtml = read('dist/alpine-check/index.html');
expect(alpineHtml.includes('x-data="{ open: false }"'), 'Alpine markup survives the production build');
expect(/<script[^>]+type="module"[^>]*src="\/_astro\//.test(alpineHtml), 'the page loads the bundled Alpine module script');
expect(distFiles('.js').some((js) => js.includes('Alpine') && js.includes('cloak')), 'Alpine is bundled locally (no CDN)');
expect(!/https?:\/\/(cdn|unpkg|jsdelivr)/.test(alpineHtml + html), 'no CDN script references');
expect(distFiles('.css').some((css) => css.includes('.text-emerald-700')), 'a new Tailwind utility works with no extra setup');

const secretish = /alk_[A-Za-z0-9]{8,}|ghp_[A-Za-z0-9]{10,}/;
expect(![...distFiles('.html'), ...distFiles('.js')].some((f) => secretish.test(f)), 'built output contains no credentials');

// yatris doctor: a fresh site passes, and each acceptance failure is caught.
const doctor = (args = '--no-build') => {
  const result = spawnSync(`npx yatris doctor --stage=scaffold --json ${args}`, { cwd: site, shell: true, encoding: 'utf8', env });
  const report = JSON.parse(result.stdout);
  return { status: result.status, report, errors: report.findings.filter((f) => f.severity === 'error').map((f) => f.code) };
};
const write = (path, text) => writeFileSync(join(site, path), text);
rmSync(join(site, 'src/pages/alpine-check.astro'));

let result = doctor('');
expect(result.status === 0 && result.report.ok, 'yatris doctor passes on a freshly scaffolded site (it builds first)');

const navigation = read('src/navigation.ts');
write('src/navigation.ts', navigation.replace("{ label: 'ホーム', href: '/' },", "{ label: 'ホーム', href: '/' },\n  { label: '無いページ', href: '/missing/' },"));
result = doctor('');
expect(result.status === 1 && result.errors.includes('build-failed'), 'an invalid navigation destination fails the build and doctor');
expect(result.report.findings.some((f) => f.message.includes('無いページ → /missing/')), 'the failure names the bad destination');
write('src/navigation.ts', navigation);

write('src/pages/untitled.astro', '<html lang="ja"><head><meta charset="utf-8"></head><body></body></html>');
sh('npm run build', site);
expect(doctor().errors.includes('missing-title'), 'a page with no title fails the audit');
rmSync(join(site, 'src/pages/untitled.astro'));

write('src/pages/leak.astro', `---\nimport BaseLayout from '../layouts/BaseLayout.astro';\n---\n<BaseLayout page={{ title: 'leak' }}><p>alk_${'Zz9'.repeat(14)}</p></BaseLayout>`);
sh('npm run build', site);
expect(doctor().errors.includes('credential-leak'), 'a leaked Yatris key in the built output fails the audit');
rmSync(join(site, 'src/pages/leak.astro'));

const config = read('astro.config.mjs');
const layout = read('src/layouts/BaseLayout.astro');
write('astro.config.mjs', config.replace('yatris()', "yatris({ gtmContainerId: 'GTM-TEST123' })"));
sh('npm run build', site);
const gtmHome = read('dist/index.html');
const gtmCount = (pattern) => (gtmHome.match(pattern) ?? []).length;
expect(
  gtmCount(/googletagmanager\.com\/gtm\.js/g) === 1 && gtmCount(/googletagmanager\.com\/ns\.html/g) === 1,
  'a configured GTM container renders exactly one head and one body installation',
);
expect(/<body>\s*<noscript><iframe src="https:\/\/www\.googletagmanager\.com\/ns\.html/.test(gtmHome), 'the GTM fallback follows <body> immediately');
expect(doctor().report.ok, 'doctor accepts the single integration-rendered GTM installation');
write(
  'src/layouts/BaseLayout.astro',
  layout
    .replace('<YatrisBodyStart />', '<YatrisBodyStart />\n    <YatrisBodyStart />')
    .replace('<YatrisHead page={page} />', '<YatrisHead page={page} />\n    <YatrisHead page={page} />'),
);
sh('npm run build', site);
expect(doctor().errors.includes('duplicate-gtm'), 'a duplicate GTM installation fails the audit');
write('src/layouts/BaseLayout.astro', layout);
write('astro.config.mjs', config);
sh('npm run build', site);
expect(doctor().report.ok, 'the restored site passes again');

// Contact forms (YatrisCMS#380): the renderer ships; the declaration, quiz
// answers, recipients and the preview never reach dist/.
mkdirSync(join(site, 'src/forms'), { recursive: true });
write('src/forms/full-coverage.json', readFileSync(join(root, 'contracts/forms/v1/examples/full-coverage.json'), 'utf8'));
write(
  'src/pages/contact.astro',
  `---
import BaseLayout from '../layouts/BaseLayout.astro';
import YatrisForm from '@yatris/astro/YatrisForm.astro';
---
<BaseLayout page={{ title: 'お問い合わせ' }}>
  <h1>お問い合わせ</h1>
  <YatrisForm form="full-coverage" hidden={{ source: 'e2e' }} classes={{ submit: 'px-4' }} />
</BaseLayout>
`,
);
// Reservations (YatrisCMS#421): the embed ships; the declaration, synthetic
// hosts and availability, the booking UI and the preview never reach dist/.
mkdirSync(join(site, 'src/reservations'), { recursive: true });
write('src/reservations/consultation.json', readFileSync(join(root, 'contracts/reservations/v1/examples/consultation.json'), 'utf8'));
write(
  'src/pages/booking.astro',
  `---
import BaseLayout from '../layouts/BaseLayout.astro';
import ReservationEmbed from '@yatris/astro/ReservationEmbed.astro';
---
<BaseLayout page={{ title: 'ご予約' }}>
  <h1>ご予約</h1>
  <ReservationEmbed setupKey="consultation" title="相談のご予約" theme={{ primary: '#4F46E5', radius: 8, fontFamily: '"Noto Sans JP", sans-serif' }} />
</BaseLayout>
`,
);
const reservationLeaks = () => {
  const text = [...distFiles('.html'), ...distFiles('.js'), ...distFiles('.css')].join('\n');
  // Declaration-only text, private seed values, synthetic data, the booking UI and preview code
  const markers = ['来社でのご相談は', 'ご相談内容の詳細', '大阪府大阪市北区', 'meet.google.com', '架空の担当者', 'sample_host', 'プレビュー：サンプル', 'yatris-booking-preview', 'X-Booking-Session', 'yb-root', 'hp_website', 'YATRIS_MCP_TOKEN', 'YATRIS_DELIVERY_API_KEY', 'YATRIS_SMTP'];
  return markers.filter((m) => text.includes(m));
};
const formLeaks = () => {
  const text = [...distFiles('.html'), ...distFiles('.js'), ...distFiles('.css')].join('\n');
  // Recipients, quiz answers, mail templates, declaration-only text and preview code
  const markers = ['contact@example.jp', 'fujisan', 'ふじさん', '{{submission.answers}}', '全項目サンプル', 'ご来店希望日時', 'yatris-forms-preview-module', 'プレビュー表示'];
  return markers.filter((m) => text.includes(m));
};
sh('npm run build', site);
let contactHtml = read('dist/contact/index.html');
expect(contactHtml.includes('data-yatris-form="full-coverage"') && contactHtml.includes('data-yf-mode="unconfigured"'), 'an unpaired build renders the form mount in its unavailable mode, not a preview');
expect(contactHtml.includes('<noscript>') && contactHtml.includes('JavaScript が必要です'), 'the form explains itself when JavaScript is disabled');
expect(/<script[^>]+type="module"[^>]*src="\/_astro\//.test(contactHtml) && distFiles('.js').some((js) => js.includes('data-yatris-form')), 'the page loads the bundled form renderer');
expect(distFiles('.css').some((css) => css.includes('.yf-field')), 'the default form styles are in the built CSS');
let leaked = formLeaks();
expect(leaked.length === 0, `dist/ holds no declaration content, quiz answer, recipient or preview code${leaked.length ? ` (found ${leaked.join(', ')})` : ''}`);
expect(doctor().report.ok, 'doctor passes a site with a form');
let bookingHtml = read('dist/booking/index.html');
expect(
  bookingHtml.includes('data-yatris-booking="consultation"') && bookingHtml.includes('data-yr-mode="unconfigured"') && bookingHtml.includes('現在、オンライン予約はご利用いただけません。') && !bookingHtml.includes('<iframe'),
  'an unpaired build renders the reservation embed in its unavailable state, never a fake booking',
);
leaked = reservationLeaks();
expect(leaked.length === 0, `dist/ holds no reservation declaration content, synthetic data, booking UI, preview code or credentials${leaked.length ? ` (found ${leaked.join(', ')})` : ''}`);

const previewBuild = (extraEnv) => spawnSync('npm run build', { cwd: site, shell: true, encoding: 'utf8', env: { ...env, ...extraEnv } });
let refused = previewBuild({ YATRIS_FORMS_PREVIEW: '1' });
expect(refused.status !== 0 && `${refused.stdout}${refused.stderr}`.includes('forms preview only runs under `astro dev`'), 'a production build refuses forms preview mode');
write('.env', 'YATRIS_FORMS_PREVIEW=1\n');
refused = previewBuild({});
expect(refused.status !== 0 && `${refused.stdout}${refused.stderr}`.includes('forms preview only runs under `astro dev`'), 'a production build refuses forms preview set in .env');
rmSync(join(site, '.env'));
refused = previewBuild({ YATRIS_RESERVATIONS_PREVIEW: '1' });
expect(refused.status !== 0 && `${refused.stdout}${refused.stderr}`.includes('reservations preview only runs under `astro dev`'), 'a production build refuses the reservations preview');
write('.env', 'YATRIS_RESERVATIONS_PREVIEW=1\n');
refused = previewBuild({});
expect(refused.status !== 0 && `${refused.stdout}${refused.stderr}`.includes('reservations preview only runs under `astro dev`'), 'a production build refuses the reservations preview set in .env');
rmSync(join(site, '.env'));
const validate = spawnSync('npx yatris reservations validate', { cwd: site, shell: true, encoding: 'utf8', env });
expect(validate.status === 0 && validate.stdout.includes('valid (consultation)'), 'yatris reservations validate checks the declaration offline');

// Paired: the mount names the public key and the Yatris definition URL. A
// stand-in answers the schema check a paired build makes; nothing else.
const yatrisPort = 4900 + Math.floor(Math.random() * 300);
const fakeYatris = spawn(
  process.execPath,
  ['-e', "require('http').createServer((q,s)=>{const ok=q.url==='/api/v1/sites/42/schema';s.writeHead(ok?200:404,{'content-type':'application/json'});s.end(ok?JSON.stringify({contractVersion:1,websiteId:42,schemaMode:'immediate'}):'{}')}).listen(+process.argv[1],'127.0.0.1')", String(yatrisPort)],
  { stdio: 'ignore' },
);
process.on('exit', () => fakeYatris.kill());
await new Promise((resolve) => setTimeout(resolve, 500));
const projectBefore = read('.yatris/project.json');
const yatrisOrigin = `http://127.0.0.1:${yatrisPort}`;
write('.yatris/project.json', JSON.stringify({ ...JSON.parse(projectBefore), websiteId: 42, site: { name: 'e2e', url: null, timezone: 'Asia/Tokyo' }, deliveryEndpoint: `${yatrisOrigin}/api/v1/delivery/42` }, null, 2));
const paired = spawnSync('npm run build', { cwd: site, shell: true, encoding: 'utf8', env: { ...env, YATRIS_MEASUREMENT: 'off' } });
expect(paired.status === 0, `a paired site with a form builds${paired.status === 0 ? '' : `\n${paired.stdout}\n${paired.stderr}`}`);
contactHtml = read('dist/contact/index.html');
expect(
  contactHtml.includes('data-yf-mode="live"') && contactHtml.includes('"publicKey":"42.full-coverage"') && contactHtml.includes(`"definitionUrl":"${yatrisOrigin}/api/v1/forms/42.full-coverage"`),
  'a paired build points the mount at <origin>/api/v1/forms/<websiteId>.<formKey>',
);
leaked = formLeaks();
expect(leaked.length === 0, `a paired dist/ holds no declaration content either${leaked.length ? ` (found ${leaked.join(', ')})` : ''}`);
bookingHtml = read('dist/booking/index.html');
expect(
  bookingHtml.includes('data-yr-mode="live"') && bookingHtml.includes('"bookingOrigin":"https://book.yatris.jp","websiteId":42') && /href="https:\/\/book\.yatris\.jp\/book\/42\/consultation\?theme=[A-Za-z0-9_-]+"/.test(bookingHtml),
  'a paired build embeds https://book.yatris.jp/book/<websiteId>/<setupKey> with a direct-link fallback',
);
expect(bookingHtml.includes('予約ページを新しいタブで開く') && bookingHtml.includes('"title":"相談のご予約"'), 'the embed carries its title and the visible fallback link');
expect(distFiles('.js').some((js) => js.includes('yatris-booking') && js.includes('allow-scripts')), 'the page loads the bundled embed client');
leaked = reservationLeaks();
expect(leaked.length === 0, `a paired dist/ holds no reservation declaration content, synthetic data, booking UI or credentials either${leaked.length ? ` (found ${leaked.join(', ')})` : ''}`);
fakeYatris.kill();
write('.yatris/project.json', projectBefore);
for (const path of ['src/forms', 'src/pages/contact.astro', 'src/reservations', 'src/pages/booking.astro']) rmSync(join(site, path), { recursive: true });
sh('npm run build', site);

// Delivery API loader, against a local stand-in for the Delivery API. The
// settings come from the site's ignored .env file, as they would locally.
const port = 4600 + Math.floor(Math.random() * 300);
const key = `alk_${'e2eKey'.repeat(7)}`;
const fixture = join(work, 'delivery.json');
const setItems = (value) => writeFileSync(fixture, JSON.stringify(value));
const work_ = (n, payload = { title: `実績 ${n}`, client: `顧客 ${n}` }) => ({
  canonical_id: `w-${n}`,
  type: 'works',
  version: 1,
  published_at: '2026-09-01T10:00:00+09:00',
  updated_at: `2026-09-01T10:${String(n % 60).padStart(2, '0')}:00+09:00`,
  payload,
});
setItems({ items: Array.from({ length: 150 }, (_, i) => work_(i + 1)) });
const server = spawn(process.execPath, [join(root, 'scripts/fake-delivery.mjs'), String(port), fixture, key], { stdio: 'ignore' });
process.on('exit', () => server.kill());
await new Promise((resolve) => setTimeout(resolve, 500));

write('.env', `YATRIS_DELIVERY_ENDPOINT=http://127.0.0.1:${port}/api/v1/delivery/7\nYATRIS_DELIVERY_API_KEY=${key}\n`);
mkdirSync(join(site, 'src/pages/works'), { recursive: true });
const workSchema = `const schema = z.object({ title: z.string(), client: z.string() });`;
write(
  'src/pages/works/index.astro',
  `---
import { z } from 'astro/zod';
import { getYatrisList } from '@yatris/astro/delivery';
import BaseLayout from '../../layouts/BaseLayout.astro';
${workSchema}
const works = await getYatrisList('works', { schema });
---
<BaseLayout page={{ title: '実績紹介' }}>
  <ul>{works.map((w) => <li><a href={\`/works/\${w.canonicalId}/\`}>{w.data.title}</a></li>)}</ul>
</BaseLayout>
`,
);
write(
  'src/pages/works/[id].astro',
  `---
import { z } from 'astro/zod';
import { getYatrisList } from '@yatris/astro/delivery';
import BaseLayout from '../../layouts/BaseLayout.astro';
export async function getStaticPaths() {
  // getStaticPaths cannot see other frontmatter variables, so the schema lives here.
  ${workSchema}
  const works = await getYatrisList('works', { schema });
  return works.map((work) => ({ params: { id: work.canonicalId }, props: { work } }));
}
const { work } = Astro.props;
---
<BaseLayout page={{ title: work.data.title }}><h1>{work.data.title}</h1><p>{work.data.client}</p></BaseLayout>
`,
);
write(
  'src/pages/news.astro',
  `---
import { getYatrisList } from '@yatris/astro/delivery';
import BaseLayout from '../layouts/BaseLayout.astro';
const news = await getYatrisList('news', { allowEmpty: true });
---
<BaseLayout page={{ title: 'お知らせ' }}>
  {news.length === 0 ? <p>お知らせはまだありません。</p> : <ul>{news.map((n) => <li>{n.canonicalId}</li>)}</ul>}
</BaseLayout>
`,
);

sh('npm run build', site);
expect(read('dist/works/index.html').split('href="/works/w-').length - 1 === 150, 'the list page renders all 150 published items across two API pages');
expect(existsSync(join(site, 'dist/works/w-150/index.html')) && read('dist/works/w-150/index.html').includes('顧客 150'), 'getStaticPaths builds a detail page per item');
expect(read('dist/news/index.html').includes('お知らせはまだありません。'), 'an empty list that is allowed to be empty renders its empty state');
expect(doctor().report.ok, 'doctor passes the content site and finds no key in the build output');
expect(!distFiles('.html').concat(distFiles('.js')).some((f) => f.includes(key)), 'the Delivery key never reaches the built output');

const failedBuild = (label) => {
  const r = spawnSync('npm run build', { cwd: site, shell: true, encoding: 'utf8', env });
  return { failed: r.status !== 0, output: `${r.stdout}\n${r.stderr}`, label };
};
setItems({ malformed: true });
let build = failedBuild();
expect(build.failed && build.output.includes('malformed Delivery response'), 'a malformed Delivery envelope fails the build');
setItems({ items: [work_(1), work_(2, { title: '実績 2' })] });
build = failedBuild();
expect(
  build.failed && build.output.includes('Content Type "works", item w-2: content does not match the declared schema'),
  'an item that does not match the declared schema fails the build, naming the item',
);
expect(!build.output.includes(key), 'build failures never print the Delivery key');

// YatrisCMS#670: an option added in the CMS and used in an item at once, while
// the repository still holds the zod module generated before it
const { syncSchema, sha256 } = await import(pathToFileURL(join(root, 'packages/astro/dist/schema.js')).href);
const propertyManifest = (revision, options) => {
  const canonical = JSON.stringify({
    content_types: [{ fields: [{ key: 'title', required: true, type: 'text' }, { key: 'kind', required: true, type: 'select', validations: { allowed_values: options } }], schema_version: 1, slug: 'properties', status: 'active', structure: 'list' }],
    contract: 1,
    website_id: 7,
  });
  return { contractVersion: 1, websiteId: 7, schemaRevision: revision, schemaDigest: sha256(canonical), state: 'active', canonical, generatedFiles: {} };
};
rmSync(join(site, 'src/pages/works'), { recursive: true });
const unpaired = read('.yatris/project.json');
const unsynced = read('.yatris/schema.lock.json');
write('.yatris/project.json', JSON.stringify({ ...JSON.parse(unpaired), websiteId: 7, site: { name: 'e2e', url: null, timezone: 'Asia/Tokyo' }, deliveryEndpoint: `http://127.0.0.1:${port}/api/v1/delivery/7` }, null, 2));
syncSchema(site, propertyManifest('schema_01', ['店舗']));
write(
  'src/pages/properties.astro',
  `---
import { getYatrisList } from '@yatris/astro/delivery';
import BaseLayout from '../layouts/BaseLayout.astro';
import { yatrisSchemas } from '../generated/yatris-zod';
const properties = await getYatrisList('properties', { schema: yatrisSchemas.properties });
---
<BaseLayout page={{ title: '物件' }}><ul>{properties.map((p) => <li>{p.data.title}（{p.data.kind}）</li>)}</ul></BaseLayout>
`,
);
const property = { ...work_(1, { title: '駅前の物件', kind: '店舗•居宅' }), type: 'properties' };
env.YATRIS_MEASUREMENT = 'off';
setItems({ items: [property] });
build = failedBuild();
expect(build.failed && build.output.includes('Content Type "properties"'), 'without the current schema, a new option in the content fails the build');
const committed = ['.yatris/schema.lock.json', 'src/generated/yatris-zod.ts'].map((path) => [path, read(path)]);
setItems({ items: [property], schema: propertyManifest('schema_02', ['店舗', '店舗•居宅']) });
build = failedBuild();
expect(!build.failed && read('dist/properties/index.html').includes('店舗•居宅'), `the build validates with the CMS's current schema${build.failed ? `\n${build.output}` : ''}`);
expect(build.output.includes('building with the current revision schema_02'), 'and says which revision it used');
expect(committed.every(([path, text]) => read(path) === text), 'without changing the committed schema files');
delete env.YATRIS_MEASUREMENT;
write('.yatris/project.json', unpaired);
write('.yatris/schema.lock.json', unsynced);
for (const path of ['src/pages/properties.astro', 'src/generated']) rmSync(join(site, path), { recursive: true });

server.kill();
for (const path of ['src/pages/news.astro', '.env']) rmSync(join(site, path), { recursive: true });

// The configuration matches what Astro's own installers produce.
const configBefore = sha('astro.config.mjs');
const pinned = ['package.json', 'package-lock.json'].map((path) => [path, read(path)]);
const added = sh('npx astro add tailwind alpinejs --yes', site, { both: true });
expect(added.includes('Configuration up-to-date'), '`astro add tailwind alpinejs` finds nothing to configure');
expect(sha('astro.config.mjs') === configBefore, '`astro add` leaves astro.config.mjs unchanged');
// It also moves Tailwind and Alpine to their newest releases. The update below
// starts from the platform's pinned versions, as on a real site: npm fails
// (ENOENT on an optional Tailwind package) when it has to downgrade them.
for (const [path, text] of pinned) write(path, text);
sh('npm ci --no-audit --no-fund', site);

// Release matrix (#272): update this real site from the packed release to a
// "next" release built from it, through a local release source, exercising
// conflict, rollback and success against real npm, Astro and git.
const { extractTarball } = await import(pathToFileURL(join(root, 'packages/astro/dist/update/tarball.js')).href);
const source = join(work, 'releases');
// Whatever this release is, the matrix updates it to the next patch version
const CURRENT = packed.find((p) => p.name === '@yatris/astro').version;
const NEXT = CURRENT.replace(/(\d+)$/, (patch) => String(Number(patch) + 1));
mkdirSync(source, { recursive: true });
const nextPackage = extractTarball(tarball('@yatris/astro'), join(work, 'next'));
const bump = (path, change) => writeFileSync(join(nextPackage, path), JSON.stringify(change(JSON.parse(readFileSync(join(nextPackage, path), 'utf8'))), null, 2));
bump('package.json', (pkg) => ({ ...pkg, version: NEXT, yatrisPlatform: { status: 'released' } }));
bump('platform.json', (m) => ({ ...m, platformVersion: NEXT, status: 'released', packages: { ...m.packages, '@yatris/astro': NEXT } }));
const skillFile = 'skills/alpinejs-development/SKILL.md';
writeFileSync(join(nextPackage, skillFile), `${readFileSync(join(nextPackage, skillFile), 'utf8')}\n<!-- e2e: changed in platform ${NEXT} -->\n`);
sh(`npm pack "${nextPackage}" --pack-destination "${source}"`, work);
cpSync(tarball('@yatris/astro'), join(source, `yatris-astro-${CURRENT}.tgz`));

const updateEnv = { ...env, YATRIS_UPDATE_SOURCE: source };
const git = (args) => sh(`git -c user.name=e2e -c user.email=e2e@example.invalid ${args}`, site);
const update = (args = '') => {
  const r = spawnSync(`npm run yatris:update --silent -- ${args}`, { cwd: site, shell: true, encoding: 'utf8', env: updateEnv });
  return { status: r.status, output: `${r.stdout}\n${r.stderr}` };
};
const siteSkills = ['.agents/skills/alpinejs-development/SKILL.md', '.claude/skills/alpinejs-development/SKILL.md'];
const installedYatris = () => JSON.parse(read('node_modules/@yatris/astro/package.json')).version;

write('src/pages/custom.astro', `---\nimport BaseLayout from '../layouts/BaseLayout.astro';\n---\n<BaseLayout page={{ title: '独自ページ' }}><p>site-owned</p></BaseLayout>\n`);
for (const location of ['.agents/skills', '.claude/skills']) {
  mkdirSync(join(site, location, 'site-voice'), { recursive: true });
  write(`${location}/site-voice/SKILL.md`, '# site voice\n');
}
git('add -A');
git('commit -q -m "site work"');

const check = spawnSync('npm run yatris:update:check --silent', { cwd: site, shell: true, encoding: 'utf8', env: updateEnv });
expect(check.status === 0 && check.stdout.includes(`Update available: Yatris platform ${CURRENT} → ${NEXT}`), 'yatris:update:check finds the newer stable release');
let run = update('--dry-run');
expect(run.status === 0 && run.output.includes('refresh .claude/skills/alpinejs-development/SKILL.md') && git('status --porcelain').trim() === '', '--dry-run lists the managed-file refresh and writes nothing');

const lockBefore = read('.yatris/platform.lock.json');
write(siteSkills[1], `${read(siteSkills[1])}\nOur own rule.\n`);
git('commit -q -am "customise a managed skill"');
run = update(`--yes --to ${NEXT}`);
expect(run.status === 1 && run.output.includes('customised') && read(siteSkills[1]).includes('Our own rule.'), 'a locally edited managed skill stops the update instead of being overwritten');
expect(read('.yatris/platform.lock.json') === lockBefore && installedYatris() === CURRENT && git('status --porcelain').trim() === '', 'the stopped update changed nothing (its proposal is in the ignored conflicts folder)');
git('revert --no-edit HEAD');

const pkgText = read('package.json');
const pkgLock = read('package-lock.json');
write('package.json', pkgText.replace('"scripts": {', '"scripts": {\n    "test": "node -e \\"process.exit(1)\\"",'));
git('commit -q -am "a failing test script"');
const touched = ['package.json', 'package-lock.json', '.yatris/platform.lock.json', ...siteSkills].map((p) => [p, read(p)]);
run = update(`--yes --to ${NEXT}`);
expect(run.status === 1 && run.output.includes('rolled back') && run.output.includes('npm run test'), 'a failing verification rolls the update back and names the failing command');
expect(touched.every(([p, text]) => read(p) === text) && installedYatris() === CURRENT, 'the rollback restored every file it touched and the previous dependencies');
expect(git('status --porcelain').trim() === '' && read('src/pages/custom.astro').includes('site-owned'), 'nothing else changed: the working tree is clean');

write('package.json', pkgText);
git('commit -q -am "remove the failing test"');
const head = git('rev-parse HEAD').trim();
run = update(`--yes --to ${NEXT}`);
expect(run.status === 0 && run.output.includes('verification passed'), 'the update applies and passes verification (doctor, which builds)');
expect(installedYatris() === NEXT && JSON.parse(read('.yatris/platform.lock.json')).platformVersion === NEXT, 'the platform package and lock advanced together');
expect(siteSkills.every((p) => read(p).includes(`changed in platform ${NEXT}`)), 'the managed skill was refreshed in both agent locations');
expect(read('src/pages/custom.astro').includes('site-owned') && read('.agents/skills/site-voice/SKILL.md') === '# site voice\n', 'site pages and custom skills survive the update');
const changed = git('status --porcelain').split('\n').filter(Boolean).map((l) => l.slice(3)).sort();
expect(JSON.stringify(changed) === JSON.stringify(['.agents/skills/alpinejs-development/SKILL.md', '.claude/skills/alpinejs-development/SKILL.md', '.yatris/platform.lock.json', 'package-lock.json', 'package.json']), `the update left a reviewable diff of exactly the managed files (${changed.join(', ')})`);
expect(git('rev-parse HEAD').trim() === head, 'the updater made no commit');
expect(pkgLock !== read('package-lock.json'), 'the lockfile records the new release');

if (!process.env.E2E_KEEP) rmSync(work, { recursive: true, force: true });
console.log('e2e: all checks passed');
