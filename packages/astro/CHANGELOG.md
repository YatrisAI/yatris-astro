# @yatris/astro

## 0.10.0

### Minor Changes

- A paired site in `immediate` schema mode builds with the schema the CMS has now, not the copy its repository last synced (YatrisCMS#670). A select option added in the CMS and used in an item at once no longer fails every build until someone runs `yatris schema sync` and commits the result. The build reads `GET {YATRIS_DELIVERY_ENDPOINT}/schema` and serves the modules generated from it in place of `src/generated/*`; no file is written. Without an answer it uses the committed files and warns. Sites in `revisioned` mode are unchanged.

## 0.9.3

### Patch Changes

- Contact forms tell a refused origin apart from a network failure. When the browser blocks the definition because Yatris did not allow the page's origin (a site tested on its pages.dev address before the domain moves, a www. variant), visitors no longer see 「通信状況をご確認」: they see 「このページではフォームを表示できませんでした…サイトの管理者にお知らせください」, and the console names the refused origin and where to allow it in Yatris (フォーム → サイト全体の設定 → 許可するオリジン). The renderer finds out with one opaque request to the same URL, only after a load has failed.

## 0.9.2

### Patch Changes

- `yatris update` reads versions as semver from 0.x on: a minor adds without breaking anything, so it no longer needs `--major`. Before, a 0.x minor (0.8.1 → 0.9.1) counted as a breaking change the way npm's caret reads it, and Yatris's daily update PRs stopped at 「メジャー更新のため手動実行が必要」 on every release. A release that breaks or removes something is now a new major (the first is 1.0.0), and only a major of the platform or of Astro still waits for `--major`. Sites update to this release on their own: 0.9.1 → 0.9.2 is a patch under either rule.

## 0.9.1

### Patch Changes

- `yatris update` no longer looks frozen on a slow test suite, and can no longer run for hours.
  - Each install and verification step (`npm install`, `npm run doctor`, `npm run test`, and the rollback's `npm ci`) now prints a line every minute with its latest output.
  - Each step is stopped after 30 minutes, together with everything it started (npm, a preview server, browsers), and the update rolls back. Set `YATRIS_UPDATE_STEP_TIMEOUT_MINUTES` to change the limit.
  - Interrupting the updater stops the step's processes instead of leaving them running.
  - Steps run with stdin closed.
  - `yatris doctor --build` uses the same limit.

## 0.9.0

### Minor Changes

- References carry the referenced item's slug (YatrisCMS#526). Delivery now expands a reference to `{ id, canonical_id, slug, title }`, where `slug` is the item's URL slug in its type. It is `null` while the item is unpublished or when its type keeps a slug field of its own. The generated zod module (zod generator 3) keeps `slug` instead of stripping it, so a page can link to a referenced item's page directly. Run `yatris schema sync --manifest <file>` to regenerate. Until then, a site synced with generator 2 still verifies, with a warning.

## 0.8.1

### Patch Changes

- Slug redirects also cover the old URL without its trailing slash. Cloudflare Pages matches a `_redirects` source's trailing slash exactly, so a link written as `/works/old-slug` (no slash) now reaches the item's current page too. The build log counts old item URLs, not lines.

## 0.8.0

### Minor Changes

- 75cf077: Item slugs (YatrisCMS#519). Every Delivery item now has `slug` (its URL slug in its type; `null` for a type that still keeps a slug field of its own, and from older servers) and `number`. `@yatris/astro/delivery` adds `getYatrisSlugPaths(type, options)` for a detail page's `getStaticPaths` (one path per published item, failing the build for an item without a slug), `getYatrisItemBySlug(type, slug)`, `getYatrisRedirects(type?)`, and `bySlug` / `redirects` on `createDeliveryClient`. Name each slug-routed detail page in `yatris({ slugRoutes: { works: '/works/[slug]/' } })`: a production build then writes a 301 from every old slug of an item to its current page into `_redirects`, after the site's own rules (which win for the same path), and fails past Cloudflare Pages' 2,000 static rules. New sites from `create-yatris` get the routing rules in `AGENTS.md` and a `slugRoutes` example in `astro.config.mjs`.

## 0.7.2

### Patch Changes

- The booking page shows Turnstile on the final submit only, and hidden unless Cloudflare needs the visitor to click (`appearance: interaction-only`). Choosing a slot no longer renders or sends a challenge; holds are protected by rate limits.

## 0.7.1

### Patch Changes

- eee93d0: Booking page polish for the smallest phones: the 空席表 week range sits on its own line above 前の7日 / 次の7日, step labels sit under their numbers instead of being cut to 「日時を…」, Turnstile switches to its compact size when the page is narrower than 300px, 「前へ」「次へ」 become arrows below 280px, the next-available button wraps after the date, and Japanese text breaks between phrases everywhere. Staff names are never cut to 「架空の担…」: phones get one column and a name wraps only at its space. Resizing no longer replaces the 「メニューの種類を選択すると…」 hint with an empty week.

## 0.7.0

### Minor Changes

- 110be00: Booking page redesign (`@yatris/astro/booking/client`, `components/YatrisBooking.css`): three steps (日時を選択 → 情報を入力 → 完了) in a card with a duration chip; date and time chosen together on a five-day week grid (a day strip and slot list below 640px) for appointments and services, and a seven-day 空席表 with ○ △ × – for parties; the mode's choices as cards above the picker (hosts and practitioners with おまかせ first, a filter and 「すべて表示」 past eight; 人数 pills); the review folded into the details step with a summary box and the terms above 「予約を確定する」 / 「予約をリクエストする」; a success panel. Every colour comes from the theme tokens; an embedded page draws no background or card. Japanese line breaking is strict and dates and times never break inside.
  
  `BookingStep` is now `select | details | outcome` (`stepsOf` returns these three for every flow); `selectionProblem` returns the new `SelectionProblem` type.
  
  Contract (additive): theme keys `font` and `headingFont` (`sans` | `serif`, always Noto; `fontFamily` and `headingFontFamily` stay valid but the booking UI ignores them), and optional availability fields `days[].closed` and `days[].slots[].few`. The synthetic preview simulates both.
  
  Forms field renderer: `FieldEnv.selectAsChoices` draws a short single-choice select as radio cards (the booking UI uses six); email and tel inputs default to `autocomplete="email"` / `"tel"` when the declaration names none.

## 0.6.0

### Minor Changes

- 5fe3ca6: The booking UI (`@yatris/astro/booking/client`) now draws the business flows (YatrisCMS#426). A `business` + `service` setup goes service → variant (each with its own duration) → practitioner preference (「指定しない」 leaves `practitionerKey` to the server) → date and time → details → review → outcome; a `business` + `party` setup asks the party size within `minSize`…`maxSize` first and shows the dining duration, never tables or pools. Both keep everything the time-slot flow guarantees (time zones, holds, idempotent submit, Turnstile, truthful outcomes, the postMessage protocol, theme and accessibility), feed `booking.service_key`, `booking.variant_key` and `booking.party_size` to question conditions as the server evaluates them, and send the visitor back to the right step with a Japanese notice when the server answers `invalid_selection`. New exports: `flowOf`, `stepsOf`, `selectionProblem`, `durationOf`, `contextValuesOf`, `keptSelection`, `sensitiveKeys`, `redactedBooking`. A live mount takes an optional `siteOrigin`, so a consent question's privacy link opens on the Website rather than the booking host (default: the embed's parent origin). The synthetic preview now covers service and party declarations too, with fake practitioner names, durations per selection inside the opening periods, and sensitive answers redacted from its log.
- b33d150: The forms contract gains question context and a sensitive marker, so reservations can reuse contact-form questions (YatrisCMS#418). Every input except `quiz` accepts `sensitive: true`; a `{{field.<key>}}` mail placeholder naming a sensitive field is rejected with the new `sensitive_placeholder` code, and consumers must keep sensitive answers off every outbound surface. The new `validateQuestions(fields, { context })` checks a bare node list with every node and condition rule of a declaration, and conditions may reference read-only context keys such as `booking.service_key`, which `evaluateActivity` and `validateSubmission` compare against consumer-supplied `contextValues`. Visitors can never set context values. Existing declarations validate and evaluate exactly as before; the new rules are covered by `fixtures/context.json` and two new declaration fixtures.
- 0ab863d: Reservations can now be placed on a site (YatrisCMS#421). `<ReservationEmbed setupKey="…" />` (`@yatris/astro/ReservationEmbed.astro`) renders an accessible iframe to the Yatris-hosted booking page on `book.yatris.jp`, with loading, unavailable and retry states and an always-visible direct link; an unpaired site shows the unavailable state, never a fake booking. The reservation contract gains the theme contract (colours, font stacks, spacing, radius; `validateTheme`, `encodeTheme`, `decodeTheme`, fixtures in `fixtures/theme.json`) and the versioned `postMessage` protocol (`parseBookingMessage`, `bookingMessage`, URL builders), both documented for the PHP twin. `@yatris/astro/booking/client` (`mountBooking`) is the framework-free time-slot booking flow shared by the hosted page and the new synthetic preview: `astro dev` with `YATRIS_RESERVATIONS_PREVIEW=1` runs the local declaration against clearly labelled synthetic hosts and availability and sends nothing, and `astro build` refuses the flag. `yatris reservations validate [<path>…]` checks declarations offline. `YATRIS_BOOKING_ORIGIN` points embeds at a local booking host during development.
- 8cd9589: Add the built-in `yatris-reservation` skill (YatrisCMS#422). One canonical, mode-aware skill covers time-slot appointments (hosts), business service bookings (practitioners and rooms) and business party bookings (tables or a seat pool). Agents run an adaptive interview of at most three questions a round that asks only the questions of the setup's mode (booking mode, durations and resources, hours and exceptions, confirmation policy, locations with Calendar and conferencing recorded as wishes for later phases, questions with name and email identity fields and `sensitive` clinic questions behind an unselected consent, a purpose notice and staff review, cutoffs and copy, theme and embedding through `<ReservationEmbed>` and its theme tokens), and record it in a resumable `src/reservations/<key>.brief.json` whose decisions are `confirmed`, `delegated` or `unresolved`. The brief schema (`references/brief.schema.json`) makes business facts (hosts, hours, capacity, durations, locations, the confirmation choice) impossible to delegate, labels delegated defaults with `proposedDefault: true` and rejects email addresses, so recipients stay with the Website Owner in Yatris. The skill writes the declaration with the operations seed only when every operating fact of the mode is confirmed, never uses synthetic data in it, lists the readiness blockers before live publication, says plainly that preview availability is synthetic and never asks for SMTP, OAuth or provider credentials. The managed `AGENTS.md` block now says reservations always use Yatris, with no third-party booking widgets or custom booking backends. New sites get the skill from `create-yatris`, existing sites get it and the guidance from `yatris update`, and `yatris doctor` treats it as built in. The `yatris-contact-form` skill now documents the forms `sensitive` question marker.
- 2076f0e: Add reservation contract v1 (`@yatris/astro/reservations`, YatrisCMS#419): the setup declaration for `src/reservations/<key>.json` (modes `time_slot` and `business` with `party` or `service` presentation, explicit `identityFields`, Japanese-only `locale`, forms-contract questions and an optional operations seed) and the operations object Yatris keeps as live revisions, with `validateSetup` and `validateOperations` built on the forms shape engine and issue codes; `reservationContext` for the `booking.*` question context by mode; `reservationPublicDefinition` and its digest; and Japanese API error messages. `contracts/reservations/v1/` publishes the README (setup, operations semantics and every error code, question context, public definition, availability/hold/booking/receipt/management wire formats, interval, timezone and DST rules), a generated `setup.schema.json`, `messages.ja.json`, shared fixtures for the PHP twin and one example per mode. The forms contract is unchanged.
- 82341e3: Add `yatris reservations plan | apply | pull | status` (YatrisCMS#432): synchronization of reservation setup definitions (`src/reservations/<key>.json`, not `*.brief.json`) with Yatris drafts through the Product MCP tools `plan_reservation_setups`, `apply_reservation_setups`, `list_reservation_setups`, `get_reservation_setup` and `get_reservation_setup_readiness`. It follows the contact-form sync exactly: local validation with `validateSetup` before anything is sent, a read-only plan against the baseline in `.yatris/reservations.lock.json` and the current Yatris draft and publication (builder edits included), drift and conflicts reported and never merged, an expiring plan file (`.yatris/reservations.plan.json`), atomic draft-only apply with an idempotency key, a pull that refuses to overwrite unsynchronized local work, and the forms exit codes. Sync covers setup definitions only: the `operations` seed is sent with each declaration and used by Yatris only when apply creates the setup; afterwards daily operations live in Yatris, their edits are shown as an informational live revision and never as drift or conflicts, routine sync never overwrites them, and `pull` never writes or removes an `operations` section. Omitting a file never deletes a setup. `status` shows readiness and the redacted live operations, labelled as live values and never as the seed. New sites ignore the reservations plan file through the template's `.gitignore`, and `yatris update` adds the rule to existing sites. The `yatris-reservation` skill now describes the plan → review → apply hand-off.

## 0.5.1

### Patch Changes

- bcd7f4e: `yatris update` now adds `.yatris/forms.plan.json` to `.gitignore` when Git does not already ignore it (YatrisCMS#395). New sites get that rule from the template, but sites created before contact forms did not, so a local forms sync plan could be committed or deployed. `--dry-run` lists the rule; a site that already ignores the file is left alone.

## 0.5.0

### Minor Changes

- 40b1a61: Add the built-in `yatris-contact-form` skill (YatrisCMS#381). Agents building or changing a contact or inquiry form run a short adaptive interview (purpose and placement, fields with explicitly confirmed requiredness, conditions, files and consent, client notification, visitor email, mail source, submission result, review; at most three questions a round), record it in a resumable `src/forms/<key>.brief.json` whose decisions are `confirmed`, `delegated` or `unresolved` (shape in the skill's `references/brief.schema.json`), then write the declaration, mount `<YatrisForm>`, validate, preview and report the Yatris import, publication and mail steps still pending. The skill never asks for SMTP credentials and explains both provisioning routes: the Website Owner on the dashboard's Connections page, or staff with the env-file helper. References cover the field registry, examples, condition grammar, commands and exit codes, error handling, secrets and scenarios. The managed `AGENTS.md` block now says contact forms always use Yatris and forbids Cloudflare Functions, `mailto:` forms, third-party form services and self-written SMTP senders, even as stopgaps. New sites get the skill from `create-yatris`; existing sites get it, and the new guidance, from `yatris update`. `yatris doctor` treats it as a built-in skill.
- 39345f2: Add the contact-form contract v1 (`@yatris/astro/forms`): the field registry, a declaration validator, condition and activity semantics, answer normalization and validation, the public definition projection and submission fingerprint, Japanese error messages, and a published JSON Schema with shared fixtures under `contracts/forms/v1/` (YatrisCMS#379).
- 1dbd213: Add the contact-form renderer `<YatrisForm form="…">` (`@yatris/astro/YatrisForm.astro`, browser renderer `@yatris/astro/forms/client`). It loads the published definition from Yatris at runtime, renders every contract v1 field and display node as accessible HTML with a stable `yf-*` class contract and zero-specificity default styles, runs conditions and validation in the browser, supports the 入力→確認→完了 step, and submits with the documented multipart wire format (idempotency, Turnstile, honeypot, every API error code). A local preview (`astro dev` with `YATRIS_FORMS_PREVIEW=1`) renders `src/forms/<key>.json` with synthetic responses and sends nothing; `astro build` refuses it. Add `yatris forms validate`; File parts are now named `files[<fieldKey>][]` (YatrisCMS#380).
- 5188f20: Contact-form synchronization and SMTP provisioning through the Yatris Product MCP (YatrisCMS#392, #390). `yatris forms plan` validates locally, then asks Yatris for a read-only comparison of each declaration with the recorded baseline (`.yatris/forms.lock.json`) and the current Yatris draft and publication (spec §4.1 drift matrix: `create`, `update_draft`, `noop`, `accept_remote`, `remote_drift`, `conflict`, `adopt_required`, `invalid`) and writes a gitignored plan file of paths and hashes. `yatris forms apply --plan <file>` refuses any declaration changed since the plan, saves Yatris drafts atomically with an idempotency key reused on retry, never publishes, and updates the lock. `yatris forms pull [--draft]` writes remote definitions only where no unsynchronized local edit would be lost, and can advance the baseline without a remote write. `yatris mail sync --env-file .env` imports customer SMTP settings as a pending profile without ever printing a value; empty variables send nothing. `yatris doctor` now checks declarations, `<YatrisForm>` mounts, redirect thanks routes, renderer capabilities and Yatris readiness, reporting remote checks as `unverified` (never passed) when offline (`--offline`), unpaired or without `YATRIS_MCP_TOKEN`. Exit codes: 0 ok, 1 invalid, 2 reconcile, 3 stale, 4 unpaired, 5 credentials, 69 not offered, 75 backend_unavailable. New sites gitignore `.yatris/forms.plan.json`.

## 0.4.0

### Minor Changes

- 66bf88e: Generated zod schemas keep image `variants` (YatrisCMS#329). `src/generated/yatris-zod.ts` now declares the resized copies Delivery serves on a library image (`variants: { width, height, url, webp_url }[]`, optional), which the previous schema let zod strip, so a page can build `srcset` from them without re-declaring the image fields. `.yatris/schema.lock.json` records the zod generator version it was synced with (`zodGenerator`), and `yatris schema verify --manifest` checks the file against that version: a lock synced by 0.3.0 has no version, counts as version 1 and keeps verifying, as do the build-time schema check and `yatris doctor`. Such a site gets the warning `schema-zod-outdated` until it runs `yatris schema sync --manifest <file>` again, which regenerates the file with `variants` and records version 2.

### Patch Changes

- 66bf88e: `yatris update` adds `.env.example` to a site that has none (YatrisCMS#329), from the release's template, so existing sites get the file the managed AGENTS.md block points agents at. It never replaces an existing `.env.example` and does not record it in `.yatris/platform.lock.json`: the file is the site's own once it exists. When Git would ignore the new file (an older `.gitignore` ignoring `.env.*` without `!.env.example`) or would not ignore `.env`, the update appends the missing rule to `.gitignore`. `--dry-run` lists both.

## 0.3.0

### Minor Changes

- 0fe2e42: `yatris schema sync` now also writes `src/generated/yatris-zod.ts` (YatrisCMS#307): a zod schema per Content Type, derived from the manifest's canonical schema and pinned in `.yatris/schema.lock.json` like Yatris's own generated files, so `yatris schema verify` catches a hand edit. Pass `yatrisSchemas['<slug>']` as the `schema` of `getYatrisList`, `getYatrisSingleton` or `getYatrisItem`. The new `repeater` field type becomes `z.array(z.object({ … }))` of its sub-fields with its `min_items` / `max_items` bounds (an optional repeater may also be empty); a list of strings is a repeater with one text sub-field. Locks written by earlier versions keep verifying; the file appears on the next sync.

### Patch Changes

- 27bc3f6: The managed AGENTS.md block documents CMS content reads and how a local build gets its Delivery key (the Yatris MCP tool `issue_delivery_key`) (YatrisCMS#307).
- 86ee2a0: `yatris schema verify` no longer reports `schema-lock-missing` for a `.yatris/schema.lock.json` that exists but has no revision synced yet (YatrisCMS#307). That case is now the warning `schema-lock-unsynced`, and `verify` exits 0 for it; `yatris schema status` says "no schema revision synced yet". Both, and a truly missing lock, name the next step: read `yatris://websites/{id}/schema` from the Yatris MCP, save it outside the repository and run `yatris schema sync --manifest <file>`. `yatris doctor` still treats the empty lock of a new site as normal. New sites get a `.env.example` for `YATRIS_DELIVERY_ENDPOINT` and `YATRIS_DELIVERY_API_KEY` that says where a local read key comes from.

## 0.2.0

### Minor Changes

- 3211daa: A paired site's production build now enforces its schema contract (YatrisCMS#304). It reads `GET {yatris}/api/v1/sites/{id}/schema` and, when the Website is in revisioned schema mode, fails unless `.yatris/schema.lock.json` names the active revision and digest (or the pending one whose deployment precedes its activation) and the generated files verify against the lock. A build that cannot read Yatris fails too. Immediate-mode sites are not checked, and unpaired projects and `astro dev` make no request. Yatris lets a Website switch to revisioned mode only once its repository is on this release.
- 8419265: Ordered Content Types (YatrisCMS#312). Delivery items gain `position`, the item's 1-based place in an Ordered Content Type, or `null` for other structures and from servers that do not send it. `getYatrisList` now returns an Ordered type in the editor's order (lowest position first, ties by ID) when no `sort` is given and every item has a position; anything else keeps the most-recently-updated-first default. `sort: 'position'` asks for that order explicitly and fails the build if an item has no position.
- b116828: Preview builds (YatrisCMS#310). A build of the `yatris-preview` branch that has `YATRIS_PREVIEW_URL` and `YATRIS_PREVIEW_KEY` (installed by Yatris on the Pages project's Preview environment only) reads the preview's draft items from Yatris: each one replaces the published item with the same canonical ID in `getYatrisList`, `getYatrisSingleton` and `getYatrisItem`, or is added when there is none. Every page of such a build gets `<meta name="robots" content="noindex, nofollow">` from `YatrisHead`, no Google Tag Manager or Search Console tag, and `dist/_headers` gains an `X-Robots-Tag: noindex, nofollow` rule for `/*` alongside the site's own rules. Any other branch, including the production branch, ignores the preview variables even if they leak into it, and a preview build whose drafts cannot be read fails instead of showing published content.

## 0.1.1

### Patch Changes

- aff24da: Require Node.js 22.19.0 or later. The pinned Astro stack depends on undici 8, which needs it; sites built on 22.12–22.18 got an npm engine warning (found on the reference site's Cloudflare Pages build). `yatris update` checks the platform's `node` requirement before updating.

## 0.1.0

### Minor Changes

- 6d5928e: Build-time Delivery API loader. `@yatris/astro/delivery` adds `getYatrisList`, `getYatrisSingleton`, `getYatrisItem` and `createDeliveryClient` for today's Delivery API: every page is fetched, only published items are read, an optional `schema` (for example from `astro/zod`) types and validates each item, empty lists fail unless `allowEmpty` is set, malformed or changing responses fail the build, transient failures retry, and the key is never printed. The integration loads `YATRIS_DELIVERY_*` from the site's ignored `.env` files. `yatris doctor` now fails direct Delivery API calls that bypass the loader.
- 981dc99: Document infrastructure and scaffold diagnostics. `@yatris/astro` adds the `yatris()` integration, `YatrisHead` and `YatrisBodyStart` components with the `YatrisPageMeta` contract (title, description, canonical, robots, social metadata, structured data, Search Console verification, and Google Tag Manager only when a container ID is configured), and fails the build when a `src/navigation.ts` destination was not built. `yatris doctor --stage=scaffold` checks the repository contract, lints `src/` and audits the build output (titles, language, canonical, duplicate or hand-written Google tags, runtime CDNs, leaked credentials). Generated sites use the components and get an `npm run doctor` script.
- f3c9550: Yatris MCP client configuration. Generated sites get a canonical `.yatris/mcp.json` descriptor plus credential-free Claude Code (`.mcp.json`) and Codex (`.codex/config.toml`) adapters derived from it, pointing at the platform's MCP URL (`https://app.yatris.jp/mcp/yatris`); people sign in with `claude mcp login yatris` / `codex mcp login yatris`. `yatris doctor` fails a missing descriptor, adapters that drift from it, and any credential in them. `AGENTS.md` tells agents to use only the Yatris MCP for live Yatris state.
- Measurement from Yatris. A paired site's production build reads its GTM container, Search Console token and consent policy from Yatris; unpaired projects and `astro dev` make no request. When the site requires consent, GTM uses Google's basic consent mode: it is not requested at all until `updateConsent()` grants analytics. `@yatris/astro/measurement` provides `trackEvent`, `updateConsent` and `storedConsent`.
- Pairing. `npx yatris connect` (and `create-yatris --pair`) pairs a repository with its Yatris Website using a single-use setup code typed at a prompt, so it never appears in shell history. It writes the site identity and the MCP configuration, never a key or token.
- 154cd62: Platform updater. `npm run yatris:update` moves a managed site to a newer approved Yatris platform release (a stable `@yatris/astro` version published by the release workflow on main, proven by npm provenance): the tested Astro, Tailwind and Alpine versions, the built-in skills in both agent locations, the managed block of `AGENTS.md` and the MCP configuration. It plans first (`--check`, `--dry-run`), needs confirmation for a major Astro or platform change, stops on locally edited managed files instead of overwriting them, runs `npm run doctor` and the site's tests, restores only the files it touched if anything fails (`--rollback` recovers an interrupted run), and never commits. New sites get `.yatris/platform.lock.json`, which `yatris doctor` now checks.
- 4382287: `npm create yatris <dir>` now creates a neutral managed Astro site: Astro with Tailwind CSS 4 and Alpine.js 3 configured the way `astro add` does, the base directory layout, a typed `src/navigation.ts`, a minimal accessible layout, `AGENTS.md`/`CLAUDE.md`, and the `tailwindcss-development` and `alpinejs-development` skills in both `.agents/skills/` and `.claude/skills/`. It initialises Git, installs pinned dependencies and runs the first build. `@yatris/astro` adds `defineNavigation` (`@yatris/astro/navigation`).
- 4a5c71d: `yatris schema status | sync --manifest=<file> | verify [--manifest=<file>]`: sites lock to an exact Yatris schema revision in `.yatris/schema.lock.json` and commit the Yatris-generated `src/generated/yatris-schema.ts`. `sync` writes only what an integrity-checked manifest from the Yatris MCP carries; `verify` is read-only. New sites start with an explicit empty lock, and `yatris doctor` fails a missing lock or a hand-edited generated file.

### Patch Changes

- 239f733: Reference-site findings (checkpoint 1): generated repositories start on `main` whatever the local Git default is, and the sign-in instructions now include the steps each client needs first (approving the project server in Claude Code, trusting the project in Codex).
