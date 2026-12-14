# Release & Open-Source Governance — DebugBundle

Version: v1
Last updated: 2026-11-15

---

## Product Scope and Separate Consent

Release authority is product-specific. Work in this repository is limited to
DebugBundle and the DebugBundle-owned SDK/plugin distributions included in the
requested release. General approval to proceed with releases does not authorize
changes to another product owned by the same person.

Consumer telemetry, repository access, shared ownership, credentials, internal
dogfooding and release runbooks are evidence or tools, never consent to update a
consumer. Dependency changes, commits/pushes, publication/deployment, production
canaries, database mutations and infrastructure/access changes in another product
require separate explicit consent naming the product and action. In particular,
publishing DebugBundle's WordPress plugin does not authorize installing or
updating it on any existing WordPress site.

Report consumer adoption requirements without executing them. Disclose any
unauthorized consumer action; do not compound it with an unapproved rollback or
additional changes. These boundaries apply before every cross-repository or
production mutation and take precedence over release-train follow-through.

---

## Package Release Eligibility

Apply this gate before choosing versions, creating distribution tags/releases or
dispatching package publication workflows, including for SDKs, CLI/MCP, shared
libraries and developer plugins. For each distribution, record **Publish** or
**Retain**, with the concrete reason in the release plan.

- Publish only when shipped code or installed behaviour changes, or there is a
  concrete distribution need: an installation/compatibility repair, required
  security/license/signing metadata correction, or a necessary version-aligned
  package-family/dependency change. Record the specific need; a changed file alone
  is not a release justification.
- README, setup-example, guide, blog, copy and formatting changes alone retain
  existing official package versions and artifacts. Update repository documentation
  and deploy the site when appropriate. A README being bundled in an immutable
  published archive does not itself require a new package release; its refreshed
  copy can ship with the next otherwise necessary release.
- Executable skill/prompt instructions that change what an installed agent does
  count as installed behaviour, even when the source file is Markdown. Ordinary
  explanatory documentation does not.
- Version constants, changelogs, release-only lockfile edits and dependency-pin
  changes created solely to publish documentation do not establish eligibility.
  Do not cascade wrapper, native or dogfooding dependency bumps merely to adopt
  an upstream documentation-only patch. Retain compatible published dependencies
  unless an actual installation or runtime need requires their replacement.
- General instructions to "release everything" select all eligible changes;
  they do not require publishing every repository with modified documentation.
  Apply this gate before expanding the release train. Required compatibility
  checks of retained published artifacts still apply; all normal qualification,
  exact-artifact and registry-consumer gates remain mandatory for selected releases.

---

## 1. Required Repository Files

The public repository must contain these root-level files:

| File                                         | Purpose                                                 | Status   |
| -------------------------------------------- | ------------------------------------------------------- | -------- |
| `README.md`                                  | Project overview, quick start, badges, links            | Required |
| `LICENSE`                                    | Apache-2.0 full text                                    | Required |
| `CONTRIBUTING.md`                            | How to contribute (fork, branch, test, PR)              | Required |
| `CODE_OF_CONDUCT.md`                         | Community conduct standards (Contributor Covenant v2.1) | Required |
| `SECURITY.md`                                | Vulnerability disclosure process                        | Required |
| `CHANGELOG.md`                               | Release history (Keep a Changelog format)               | Required |
| `.github/ISSUE_TEMPLATE/bug_report.yml`      | Structured bug report template                          | Required |
| `.github/ISSUE_TEMPLATE/feature_request.yml` | Feature request template                                | Required |
| `.github/PULL_REQUEST_TEMPLATE.md`           | PR checklist (tests, docs, breaking changes)            | Required |

---

## 2. CI/CD Pipeline Specification

### Public Repository (`.github/workflows/`)

**ci.yml** — Runs on every push and PR:

1. `pnpm install` (frozen lockfile)
2. `turbo lint` (ESLint)
3. `turbo typecheck` (tsc --noEmit)
4. `turbo test` (vitest run)
5. `turbo build`

**release-cli-package.yml** — Runs on `cli-v*` tags or manual dispatch:

1. Validate the CLI release manifest and version
2. Run focused CLI package tests
3. Pack and smoke-test the staged artifact
4. Publish `@debugbundle/cli` to npm
5. Smoke-test a clean install from the registry

An eligible CLI package release must also verify the portable skill's exact CLI
installer pin. Stage unpublished installer pins on a release branch until registry
installation passes. A required change to the portable skill's installer pin or
installed instructions needs its own fresh ClawHub patch and post-publication
security verification. Ordinary README corrections do not trigger CLI or skill
releases. Retain unchanged MCP/plugin/developer versions after checking applicable
compatibility; do not bypass a stale installer-pin test for a selected release.

**release-mcp-package.yml** — Runs on `mcp-v*` tags or manual dispatch:

1. Validate the MCP release manifest and version
2. Run focused MCP package tests
3. Pack and smoke-test the staged artifact
4. Verify the candidate with native Codex on Node 22, 24, and 26, and build/validate the version-aligned OpenClaw companion
5. Publish `@debugbundle/mcp` to npm
6. Smoke-test clean stdio and native Codex installs from the registry

The MCP package release manifest must include package-level MCP Registry metadata (`server.json`) alongside `package.json`, `README.md`, `LICENSE`, and the executable bin wrapper so public registry and marketplace submissions can be validated from the same release artifact.

**release-shared-js-packages.yml** — Runs on `shared-js-v*` tags or manual dispatch:

1. Validate the shared package versions
2. Run focused shared-package tests
3. Build the shared packages and prepare publish manifests
4. Pack and smoke-test staged artifacts
5. Verify both packed SHA-512 integrity values against exact npm versions; retain
   identical published artifacts and publish only missing packages
6. Smoke-test clean installs from the registry

The `shared-js-v*` tag or manual `version` input identifies shared-types. Redaction
uses its independently reviewed manifest version. Validate both as stable versions
before registry checks and use each exact version for registry state, packed
consumers and published consumers. A shared-types schema API major does not require
an unrelated redaction major. A partially published pair is safe to resume only
after both candidate archives are checked: any published identity or integrity
mismatch aborts before either package is published. Registry errors other than an
exact-version 404 fail closed. For the Zod 4 candidate the proposed pair is
shared-types 3.0.0 / redaction 2.7.0; see `zod-v4-migration.md` (archived in `debugbundle-cloud`).

**release.yml** — Runs on `v*` tags or manual dispatch:

1. Validate that the requested stable version matches the root package version
2. Run the focused core release quality gates and public-site artifact contract checks
3. Create the canonical core GitHub tag and Release while reporting the independently versioned package surfaces

The root release is the canonical product release for the core monorepo. It does not republish the independently versioned CLI, MCP, shared JS, or standalone SDK packages.

### Hosted Core Version Checklist

Before deploying changed core/runtime behavior, explicitly choose the next root `package.json` version and add its dated `CHANGELOG.md` section. Backwards-compatible bug fixes, resource-lifecycle corrections, and internal refactors normally use a patch increment; new public capabilities use a minor increment, and breaking changes follow the major-version policy below. Documentation/evidence-only follow-ups and redeployments of unchanged runtime code do not require another bump.

Verify the root version inside the deployed API/worker images and retain the exact deployed commit/digests as separate build identifiers. Do not change independent CLI, MCP, OpenAI plugin, shared JS, or SDK versions merely to match the core release. Confirm whether the owner also authorized the canonical GitHub tag/Release; a hosted deploy alone must not silently publish other distribution surfaces.

Public CI must NEVER contain deployment config, cloud credentials, or infrastructure code.

### Codex Developer Plugin

The repository marketplace at `.agents/plugins/marketplace.json` distributes `plugins/debugbundle-codex` with independent plugin semver and an exact published `@debugbundle/mcp` pin. Keep its MCP config, package README, public Codex guide, and package contract test aligned when releasing MCP. Changes that meet the package release eligibility gate require a plugin version/changelog update; ordinary documentation changes retain the published version. `make codex-plugin-check` preserves existing client contracts; `make codex-plugin-smoke` builds and tests the candidate tarball through a pinned real Codex client in a disposable container with local synthetic auth and no model turn or customer API call.

`make codex-plugin-smoke-published` repeats the clean native-client test against the exact MCP version in `apps/mcp/package.json` after publication, independently of the older marketplace pin. It updates only the disposable test marketplace; public GitHub installation tests must retain the real published marketplace pin. The MCP release workflow gates publication on the candidate test and checks the registry artifact afterward. Publish MCP 1.9.0 before advertising this initial plugin, then complete the existing MCP ecosystem follow-through below.

A GitHub install becomes available only after the reviewed package and catalog are pushed to the public default branch. Keep candidates that pin an unpublished MCP version on a release branch; run the MCP release workflow from that reviewed ref and verify the registry artifact before promoting the catalog to the default branch. Publish the matching site guide and article only after the public GitHub installation succeeds; do not advertise an OpenAI directory listing. The hosted OpenAI plugin remains independently versioned, authenticated, and gated. Repository publication, site deployment, and the existing MCP ecosystem pipeline remain separate authorized release actions.

### Gemini CLI Developer Extension

`plugins/debugbundle-gemini/` is the core-owned Gemini CLI extension source. Its root `gemini-extension.json` and `skills/debugbundle/SKILL.md` must remain valid as a standalone package, use independent extension semver and an exact already-published `@debugbundle/mcp` pin, and preserve the shared agent interface guidance. `make gemini-extension-check` validates source contracts, archive boundaries, and agent setup; `make gemini-extension-package` makes a deterministic, root-layout ZIP. Packaging rejects extra manifest/server capabilities, embedded credential settings, invalid versions, and non-regular source paths. `make gemini-extension-smoke` installs the extracted archive through a pinned native Gemini CLI in a disposable container, drives real tool calls using recorded model responses, and verifies local evidence, project-skill activation, auth boundaries, updates, and removal. No model API or customer API request is part of that smoke. See `gemini-developer-integration.md` (archived in `debugbundle-cloud`) for the release sequence and acceptance limits.

Gemini installs from a repository or release archive with the manifest at its absolute root. The core monorepo subdirectory is a local-path install source; it must not be advertised as a GitHub one-command install. Publish the reviewed package through a standalone public `debugbundle-gemini` repository or a validated standalone release source. For the repository path, tag its version and publish a GitHub Release with the validated standalone ZIP; a tag alone does not populate GitHub Releases. Run `make gemini-extension-verify-public` to compare every tracked public file with core and confirm the version tag resolves to public `main`. Verify install/update/removal from that exact public source before claiming availability. For Gemini gallery discovery, the public repository needs the `gemini-cli-extension` GitHub topic, a root manifest or root-layout release archive, a version tag for the gallery's daily crawl, and the gallery's own indexing. A successful Git installation does not establish gallery visibility. Source preparation, public repository publication, site deployment, and gallery indexing are separate gates. Do not alter Codex/Claude packages or the hosted OpenAI endpoint merely to publish Gemini.

The [agent distribution ledger](../spec/agent-distribution-ledger.md) records the independently versioned Codex, Claude Code, and Gemini CLI developer packages, their MCP pins, public channels, and last verified release evidence. Update it with each package release. A new MCP npm release triggers a review of their exact pins, not an automatic republish. The MCP ecosystem manifest/report remains responsible for the npm server and its registry, marketplace, and discovery follow-through; it must not imply that the three developer packages were republished.

### MCP Ecosystem Follow-Through

After the GitHub-managed npm publish for `@debugbundle/mcp` succeeds, maintainers must run the repo-owned local MCP ecosystem release pipeline from the exact published npm version rather than rebuilding from workspace sources. The local pipeline is responsible for:

1. Repacking the published `@debugbundle/mcp` artifact into an MCPB bundle and rerunning the stdio smoke test.
2. Publishing the repo-owned `apps/mcp/server.json` metadata to the official MCP Registry.
3. Publishing the MCPB bundle to Smithery under the configured namespace/slug.
4. Publishing the GitHub-backed portable shared skill from `apps/mcp/clawhub/debugbundle/` to the Smithery Skills registry.
5. Publishing the portable shared skill from `apps/mcp/clawhub/debugbundle/` to ClawHub/OpenClaw.
6. Building, validating, and publishing the OpenClaw plugin package from `apps/openclaw-plugin/` to ClawHub. Verification must match the expected version; an older latest package is a failed release state.
7. Verifying that Smithery publication is publicly indexed, not merely addressable by an exact object URL. For MCPB releases, query the public directory with `remote=false` so stdio records are included. Exact-record existence without public registry visibility is a failed release state.
8. Verifying ClawHub discovery against the seven bounded capability-first queries in `apps/mcp/ecosystem-release-manifest.json`, with limited retries for index propagation. At least five queries must place DebugBundle in the top 10; five, six or seven passing queries satisfy discovery. Fewer than five fail. Preserve all individual ranks/misses and the configured minimum in the report. Exact-slug lookup alone is not sufficient. This owner-approved policy (18 November 2026) replaces the previous all-seven requirement; exact-version security and installation gates remain mandatory and independent.
9. Emitting the follow-up discovery checklist for pull-based directories such as Glama and LobeHub, which should be treated as verification surfaces unless they later document a first-party publish API.

Verification must reject an older official Registry version. Smithery's public directory does not expose a reliable release version, so an existing indexed MCP or skill listing counts as an update only when the current release report also records an accepted publish for that target.

**Smithery retirement (verified 1 November 2026):** [the provider notice](https://smithery.ai/future) retires its API, accounts, keys, CLI/SDK and managed connections on 31 October. The curated public directory remains. The MCP publisher now returns HTTP 403, "Updating servers has been removed". Treat `smithery` and `smitherySkill` as retired publication channels, not passing updates; preserve historical records and explicitly exclude these targets from new publish runs. No replacement proxy or account migration is implied. Supported MCP Registry and ClawHub publication/security gates remain mandatory.

Before publishing any OpenClaw-related target, run `make openclaw-release-check`: native package/manifest/artifact validation and portable skill, permission, parity, legacy-contract and release-gate regressions must pass. This includes `openclaw-runtime-check` on Node 22/24/26: import the emitted ESM with native Node, register its tools and execute compressed project-scoped loopback reads, pagination, approval and invalid-scope checks. The gate also runs `openclaw-installed-check`: a clean pinned host installs the packed plugin normally, loads the complete runtime catalog and executes the qualified installed entry. At release preparation, refresh and qualify the current public host as well via `OPENCLAW_CHECK_HOST_VERSION`; retain the supported minimum independently. Manifest validation through a transpiling loader alone cannot qualify the runtime. The ecosystem pipeline enforces this before its first external publication, and the MCP npm workflow runs the same check. Plugin publication additionally requires the pinned ClawHub package inspector and dry-run publish to pass before any registry write. A failed preflight aborts all publishers. Record each accepted publication receipt immediately. Platform scans run after upload and remain a separate mandatory gate.

Both ClawHub distributions are mandatory security acceptance gates (FR-MCP-18 / AC-OPENCLAW-04): inspect the exact expected skill and plugin versions, require completed clean ClawScan overall audit and final review results, and require unblocked clean skill moderation. Missing, pending, suspicious/Review, blocked, failed, unavailable, or stale results fail closed. Preserve the complete scanner findings and final disposition in the report; publication receipts, file hashes and directory indexing are separate evidence. A final clean platform review may adjudicate a heuristic warning as benign; agents must not locally suppress findings or claim every individual scanner passed. After propagation, rerun verification; never mark the release complete while either distribution lacks a pass. Partial ClawHub publication verifies both distributions without publishing the unchanged companion. Older publication-only reports must not satisfy the gate.

**VirusTotal retirement (verified 12 November 2026):** the [immutable provider notice](https://github.com/openclaw/clawhub/blob/23840e2772a12cdda7ac12f07c4e647792a52dfe/CHANGELOG.md) confirms that ClawHub removed VirusTotal from its scanning pipeline and public API. Exact-version public skill/plugin responses independently confirm the current ClawScan-only shape. Record the retired source explicitly; do not fabricate an antivirus pass or wait for a result the provider no longer produces. Current ClawScan overall/final review and skill moderation remain mandatory; missing or adverse active results still fail closed. Preserve and reject any returned adverse historical antivirus evidence. Historical release receipts retain their original outcome. This provider-contract correction does not relax artifact, native installation or capability-first discovery checks.

Because these registry-authenticated workflows depend on local browser login state, host-installed publisher tools, and marketplace-specific credentials, they intentionally run through the host-side `make release-mcp-ecosystem-*` targets instead of the Docker-backed CI lanes. The source-of-truth config for this follow-through lives in `apps/mcp/ecosystem-release-manifest.json`.

#### Official MCP Registry maintainer renewal

`com.debugbundle/mcp` uses DNS ownership verification for `debugbundle.com`. The published DNS TXT record and the corresponding Ed25519 private key are operator-managed secrets; never commit either one or paste the private key into a chat, shell history, or CI log.

Before a local MCP ecosystem release, renew the publisher session if `mcp-publisher` reports an expired Registry JWT:

```sh
export MCP_REGISTRY_KEY_PATH="/secure/operator/path/to/debugbundle.com/key.pem"
# Extract the 32-byte Ed25519 secret from the PEM container. This works with
# macOS's bundled LibreSSL, which cannot parse Ed25519 through `openssl pkey`.
export MCP_REGISTRY_PRIVATE_KEY="$(awk 'NR > 1 && !/-----/ { printf \"%s\", $0 }' "$MCP_REGISTRY_KEY_PATH" | base64 -D | tail -c 32 | xxd -p -c 256)"

mcp-publisher logout
mcp-publisher login dns --domain debugbundle.com --private-key "$MCP_REGISTRY_PRIVATE_KEY"

unset MCP_REGISTRY_PRIVATE_KEY
```

The Registry JWT is intentionally short-lived and must not be made permanent. The durable key is the DNS-verification signing key. After login succeeds, resume `pnpm mcp:ecosystem:run --version <published-version>` from the repository root.

### Package Release Checklist

Post-publication registry smoke tests use a fresh empty npm cache, isolated from
packed-candidate validation. Metadata visibility alone is insufficient: the exact
published archive must download and install before registry acceptance passes.

All seven npm packages publish through GitHub Actions trusted publishers (OIDC),
with `id-token: write` confined to the publishing job and npm CLI pinned to 11.5.2.
Do not pass `NPM_TOKEN` or `NODE_AUTH_TOKEN` to publishing steps. Each npm trusted
publisher must match the source repository and exact workflow filename, leave
the environment blank while these workflows use no environment, and allow
direct `npm publish`. Published manifests must include the matching GitHub
`repository.url`. Core owns shared types/redaction, CLI and MCP; the JS SDK repo
owns Node/browser; the React Native repo owns its SDK. Remove old repository
publishing secrets only after successful OIDC publication and registry smokes.

Any SDK or package published to an external registry must satisfy these minimum artifact checks before release is considered complete:

1. Every publishable package includes a package-level `README.md` that is present in the final published artifact.
2. Every publishable package includes the project license text or the registry-equivalent required license metadata in the final published artifact.
3. The release workflow validates staged artifacts before publish and then validates a clean install from the target registry after publish.
4. Registry-specific provenance/signing settings must match the actual hosting constraints. For npm releases from private GitHub repositories, do not enable GitHub provenance until the source repository is public or the registry/provider supports that private-source flow.

### Cross-Repo SDK Release Discipline

Every standalone SDK repository must adopt the same release-hardening pattern before it counts as release-ready:

1. At each eligible package release, documentation must be shipped inside the published artifact and must cover configuration source precedence, runtime support labels, install examples for every claimed setup mode, service naming guidance, safe startup/status semantics, and first-event verification. This artifact requirement does not trigger documentation-only releases.
2. Release workflows must validate the staged artifact before publish and rerun an application-driven clean-install smoke from the target registry after publish.
3. Any package family that is documented as version-aligned must publish as one coherent family and must avoid mixed-version public snippets.
4. New SDK implementation plans (maintained in `debugbundle-cloud/spec/sdks/` or the target SDK repository) must describe their release workflow, clean-install smoke path, and publish-time compatibility matrix before implementation starts.

### Rust crates.io releases

`debugbundle/debugbundle-rust` releases through version tags. The planner derives
source, version and SHA-256 from the latest complete eight-job qualification for
that exact source; owners do not copy checksums between workflow forms. Tooling
repairs may reuse a qualified SDK checkout without changing its immutable crate.
Fresh Cargo publish output is compared before credentials are used. Existing
matching versions select verification only; uploads are never blindly retried.
Acceptance includes the public index/download checksum and real registry-installed
standalone, Axum and Actix applications, then the exact-source GitHub release.

Initial namespace creation uses the bootstrap credential once. Subsequent versions
require the crates.io Trusted Publisher for owner `debugbundle`, repository
`debugbundle-rust`, workflow `release.yml`, environment `crates-io`; never fall
back to the bootstrap token when trusted authentication fails. Confirm that
registry identity and an actual OIDC exchange before claiming unattended releases
are operational. First publication and recovery
records the alpha's acceptance, successful identity check and bootstrap-secret removal.

### CocoaPods Trunk Transition — Mobile Release Preflight

Before planning an affected release, review the current
CocoaPods transition checklist.
The provider announces read-only testing on 2–6 November 2026 and permanent
read-only on 2 December 2026; refresh the schedule before an affected release.
Existing specs remain available. Swift supports SPM and Git-tag pods; React
Native retains compatible Trunk installs and offers the supported Git native
source through bare Podfiles and its Expo config plugin.

For each Swift/React Native release, qualify the exact native installation source
independent of new Trunk writes and adapt release automation without weakening
tests or published-consumer gates. Never report a denied Trunk publication as a
successful publication. Record the supported channel and exact artifact evidence
before publishing a dependent RN release. Swift 3.1.2 and React Native 3.1.1 select immutable Git-tag CocoaPods resolution;
public SPM, Git-pod, bare RN and Expo runtime checks gate publication. See the
current release evidence before declaring qualification complete. Independent
package releases remain separately qualified.

### V1 Release Train Order

Apply the package release eligibility gate first; only selected distributions
participate in this order. Retain other published versions. The V1 release train
must publish dependency roots before dependent wrappers. Do not publish a package
that embeds, pins, wraps, or documents another DebugBundle package until that
prerequisite version is visible from the target registry and its published-artifact
smoke has passed.

1. Publish core-owned shared JS packages from `debugbundle/debugbundle`: `@debugbundle/shared-types` and `@debugbundle/redaction`.
2. Publish the JS SDK family from `debugbundle/debugbundle-js`: `@debugbundle/sdk-node` and `@debugbundle/sdk-browser` at the same version, after the matching shared-package version is already on npm.
3. Publish independent backend SDKs and package families whose public artifacts do not bundle another DebugBundle SDK: Python, PHP, Rust, Java, Go, Ruby, Android, Swift, .NET, CLI, and MCP. Version-aligned package families must publish coherently as one family.
4. Publish React Native only after the Android Maven package family and the Swift native package it delegates to are available from their supported public sources and smoke-tested through the actual RN consumer path. Apply the CocoaPods transition preflight above; SPM availability alone does not establish RN pod dependency resolution.
5. Publish WordPress only after the PHP SDK and browser SDK versions it requires are published and smoke-tested; rebuild the bundled browser asset from those exact published versions before assembling the plugin ZIP.
6. Bump internal dogfooding manifests only after their referenced registry versions exist, then run hosted/source-deploy validation.
7. Update the Claude Code catalog, plugin manifest, and pinned MCP install command only after that npm MCP version is published and its registry smoke passes. Source package release candidates must not make marketplace installs resolve an unpublished version.
8. Create the canonical core GitHub release after package-specific release workflows and registry smoke checks are green.

Rust participates when a change meets the package release eligibility gate;
README or packaged-documentation changes alone retain its current version.
For an eligible release, choose its independent version, qualify the exact archive and publish it through
`debugbundle-rust/release.yml` before advertising that version. Record the selected
stable version in `sdks.json` under `releases.rust`; unchanged Rust releases retain
their current version. `make rust-release-check` and the canonical core workflow
verify that version's non-yanked crates.io metadata, index checksum and downloaded
archive before the core release is created. The core release notes report Rust's
independent version and repository; core pushes never implicitly publish a crate.

### Internal Dogfooding Version Touchpoints

Our own source-deployed surfaces intentionally dogfood the published JS packages
instead of workspace-linking them implicitly. When a surface needs a newly
published dependency for an eligible code/compatibility change, update its manifest
in the same release-prep slice before hosted validation. An upstream documentation-only
patch does not require dependency adoption or another release. Applicable manifests:

- Root `package.json`: `@debugbundle/shared-types`, `@debugbundle/redaction`, `@debugbundle/sdk-node`
- Hosted app `apps/web/package.json`: `@debugbundle/sdk-browser`
- Public site `site/package.json`: `@debugbundle/sdk-browser`

Do not bump those dogfooding manifests ahead of a registry publish. The hosted source deploy workflow installs from those manifests and should always resolve packages that already exist in the target registry.

### Agent Skill Routing Parity

Every changed or new agent plugin, including the Gemini extension and future Muse plugins, must satisfy `contracts/agent-interface-routing.md` and `make agent-guidance-check`. CLI-first defaults must coexist with explicit user interface choices, MCP-only hosts, independent authentication, exact project scope, authorization, and readback. Skill-only plugin patches may increment plugin semver while retaining an exact already-published MCP server pin; update the plugin catalog and changelog without fabricating a server release. Source changes reach installed users only through the existing package/plugin update flow.

### Official OpenAI Plugin Release Discipline

The official OpenAI plugin is an independent public surface. It starts at strict semver `1.0.0` and does not inherit the root, CLI, npm MCP, OpenClaw, or shared-package version. Local reinstall cachebusters may use semver build metadata, but public packages and portal versions must not.

The release driver must be repository-owned and independent from `release-mcp-package.yml` and the MCP ecosystem follow-through. Publishing `@debugbundle/mcp` must never bump, package, scan, submit, publish, announce, or otherwise mutate the OpenAI plugin. Likewise, an OpenAI release must not silently publish npm/MCP Registry/Smithery/ClawHub/OpenClaw artifacts.

Every candidate must deterministically record and verify:

- plugin version and source commit;
- deployed immutable API image digest;
- permanent resource origin and MCP endpoint;
- registered OpenAI app/connection ID after Developer Mode registration exists;
- skill, listing, starter-prompt, test-case, release-note, data-map, and asset hashes; and
- the exact scanned tool names/order, titles, descriptions, input/output schemas, annotations, and security schemes.

The manifest's source commit identifies the commit containing the implementation inputs, not a
self-reference to the commit that records the manifest. One immediately following evidence-only
commit may contain the manifest itself; verification must prove that the recorded commit is an
ancestor and that no path except `apps/mcp/openai/release-manifest.json` changed between it and the
current commit. Any other committed or working-tree change invalidates the candidate until it is
prepared again.

Refresh and verify this source record after the final implementation commits and before
core CI/release promotion, even when the OpenAI plugin itself is unchanged. A test
against the previous committed checkout does not qualify new uncommitted inputs.
After a hosted rollout, refresh the record again with the independently verified
API image digest; complete other evidence edits before the final manifest-only commit.

Validation fails before any external action for placeholders, missing assets, path escapes, unknown manifest fields, stale connection metadata, hash/version/origin drift, or any mismatch with `tests/fixtures/openai-plugin-v1/`. No reviewer credential, domain-challenge token, OAuth key, client assertion, or other secret may enter the package, release manifest, source control, CI artifact, or log.

#### Candidate And Production Gates

An OpenAI candidate is not submission-ready until all of the following are independently evidenced:

1. contract/data-map/privacy/threat-model review is complete;
2. all twenty-five dedicated readers prove zero customer-state mutation and schema-valid bounded results, including no retained-sample or AnalyticsBundle-state query from the aggregate-only OpenAI analytics readers;
3. OAuth/OIDC conformance, CIMD/client-auth, revocation, retention, reviewer isolation, host isolation, and negative security suites pass;
4. stdio, CLI/member auth, OpenClaw, installed project, SDK ingestion, and existing API compatibility suites pass;
5. the universal production MCP endpoint is deployed at the exact permanent origin with immutable digest evidence;
6. same-host load, database reserve, Redis fail-closed, Caddy gate/rollback, monitoring, and every capacity threshold pass;
7. reviewer credentials and synthetic fixtures pass an outside-network smoke without MFA, email, SMS, private networking, or customer data;
8. public website, support, privacy, terms, and OpenAI plugin documentation are live and match the verified publisher identity; and
9. the submission corpus contains at least five positive and three negative reproducible test cases, accurate starter prompts, release notes, country/region decision, and current tool scan.

Developer Mode connection/scan is testing evidence only. It does not authorize submission and the portal must submit the production MCP URL from scratch, not reference an existing integration/app ID.

The current portal submission begins with a ZIP on the **With MCP** path. The local Developer Mode package contains `.app.json` and an `apps` reference; the repository release driver must exclude both from the portal ZIP, declare the permanent production endpoint in `.mcp.json`, include the current listing URLs and exactly five positive/three negative cases, and record the resulting ZIP hashes. Portal validation and skill scans do not replace domain verification, a current MCP tool scan, a reviewer-accessible demo recording, or valid private reviewer credentials. The generated ZIP must not contain credentials or the domain challenge token. If CIMD is unavailable during MCP connection, retain the approved `private_key_jwt` OAuth contract and escalate the exact portal finding rather than switching registration modes.

Explicitly select OAuth and `client.mode: "cimd"` under the remote server's `extensions["com.openai"].auth`; omit provided client credentials, bearer headers, and endpoint overrides supplied by discovery. After uploading a new version, inspect the portal's saved MCP JSON before connecting. Existing registrations may retain locked settings; a fresh owner-authorized **With MCP** draft is a fallback, not evidence that the connection succeeds. Preserve the old draft until the replacement is checked, and validate domain-challenge ownership before changing any token. See the current [OpenAI submission guidance](https://developers.openai.com/plugins/deploy/submission#configure-authentication-for-submission).

`make openai-plugin-diagnostics` may prepare a deterministic connection-test ZIP with a distinct internal identity and the unchanged compatibility layout. Unqualified formats must not be emitted. These are not canonical release candidates and must not be submitted or published as the official plugin. Their builder must preserve OAuth/endpoint/skill/review semantics, perform no external action, and leave the canonical manifest untouched. User-authorised uploads still require inspecting the resulting portal record ID and settings; a changed package name or recreated draft does not prove a new MCP registration.

#### Approval And Portal Gates

- Creating or editing non-live local packet files is reversible preparation. Opening/altering a portal draft, submitting for review, selecting Cancel Review, appealing, publishing, unpublishing, deleting a plugin, or changing a live directory record is an external action.
- Submission requires explicit owner approval after review of the exact candidate digest, scan, listing, permissions, five-positive/three-negative corpus, reviewer lifecycle, production evidence, and policy attestations.
- Cancel Review and resubmission require fresh explicit owner approval because only one version may be in review at a time and cancellation changes external review state.
- OpenAI approval does not authorize publication. Publication requires a separate explicit owner approval after confirming that the approved snapshot still matches the immutable production contract.
- Tool name/title/description, input/output schema, annotation, security scheme, initialization instructions, or MCP path changes require deploy, new draft/version, scan, review, and approved publication. Breaking tool-contract changes are forbidden; evolve additively and keep old contracts available. An origin change requires a new plugin.

#### Publication, Discovery, Communication, And Spend

After an explicitly approved publication, verify independently that:

- the approved version is the published version;
- the live endpoint and scanned contract still match the release manifest;
- OAuth linking and all representative/negative cases work outside the operator network;
- the plugin appears through capability-oriented discovery in the universal Plugins Directory shared by ChatGPT and Codex, not merely through an exact URL/name; and
- support/revocation/monitoring paths and the MCP-only emergency gate are ready.

Publication is not directory discovery, and discovery is not announcement approval. Directory metadata edits, launch posts, email, social/press outreach, partner communication, and other announcements each require the owner's explicit communication approval. A free external monitor may be proposed only after current terms are verified; any new recurring spend, paid identity provider, larger host, or separate MCP instance requires explicit owner approval before purchase or mutation.

Release reporting must keep these evidence states separate: contract/documentation, local/automated, live backend, deployed immutable artifact, Developer Mode/scan, submitted/in review, approved, published, directory-discoverable, communicated, and owner-approved. A green earlier state never implies a later one.

This release discipline was rechecked on 2026-09-05 against the current official OpenAI [plugin guidelines](https://developers.openai.com/plugins/app-guidelines), [security and privacy guidance](https://developers.openai.com/plugins/guides/security-privacy), [plugin submission](https://developers.openai.com/plugins/deploy/submission), and [MCP server review](https://developers.openai.com/plugins/deploy/app-review) requirements. Those documents remain the external source for privacy disclosures and restricted data, portal permissions, verified publisher identity, universal production URLs, scan contents, reviewer access, review lifecycle, and the distinction between approval and publication; this repository's stricter owner-approval gates still apply. Revalidate again if submission occurs after 2026-09-12 or the live portal differs.

### Private Repository (`debugbundle-cloud`)

Handles production deployment, container publishing to private registries, and infrastructure provisioning. See `/rules/architectural-constraints.md` section 6a.

---

## 3. Breaking Change Policy

### Production

- Breaking changes require a major version bump.
- Migration guide must be published: what changed, why, how to update.
- Deprecated features retained for at least one major version before removal.
- Breaking changes must be announced in CHANGELOG under `### Breaking`.

### Production Database Schema Evolution Policy

- Production database changes must use ordered forward migrations. Clean-schema bootstrap files are not a supported upgrade mechanism.
- Hosted and self-hosted deploy procedures must run migrations before new application code is started against the target database.
- Schema changes must follow expand/contract rollout discipline: additive migration first, compatible code next, optional backfill after that, destructive cleanup only in a later release.
- Any release that changes schema-dependent runtime behavior must include migration-path tests plus deploy/readiness validation that fails closed when required migrations are missing or invalid.
- Agent-authored release reviews must explicitly check for unsafe destructive-in-place changes, bootstrap-as-migration regressions, and deploy ordering mistakes.
- Automatic initialization may call `db:bootstrap --if-empty`, which skips every populated public schema without seeding the migration ledger. Installed schemas then run `db:migrate`. Never recover from startup/migration failure by automatically deleting database volumes.

---

## 4. Root README Structure

The root `README.md` must contain:

1. **Project name + tagline** — "DebugBundle — Production debugging bundles for AI agents"
2. **Badge row** — CI status, npm version, license, Discord/community link
3. **What is DebugBundle?** — 2-3 sentence description
4. **Key features** — Bundle creation, CLI/API/MCP access, agent-native, self-hostable
5. **Quick start** — Install SDK → init → verify (< 5 minutes)
6. **Documentation links** — Docs site, API reference, CLI reference
7. **Self-hosting** — Link to `deploy/docker-compose.yml` and self-host guide
8. **Contributing** — Link to CONTRIBUTING.md
9. **License** — Apache-2.0 with brief explanation

---

## 5. Example Applications

The repository should include example applications under `examples/`:

| Example                   | Framework | Description                              |
| ------------------------- | --------- | ---------------------------------------- |
| `examples/express-basic/` | Express   | Minimal Express app with DebugBundle SDK |
| `examples/fastify-basic/` | Fastify   | Minimal Fastify app with DebugBundle SDK |
| `examples/nextjs-basic/`  | Next.js   | Next.js app with server + browser SDK    |

Each example must include:

- `README.md` with setup instructions
- Working `package.json`
- `.env.example` with required variables
- Demonstrates: SDK init, error capture, bundle retrieval via CLI

---

## 6. Test Coverage

- Enforced: **80% minimum per file** for statements, lines, functions, and branches on source files that remain in Vitest coverage scope.
- Measured with V8 coverage via Vitest.
- Coverage reports generated in CI and displayed via badge.
- Critical paths (ingestion, bundle generation, auth) must have **>90% coverage**.

---

## 7. Telemetry Policy

- DebugBundle SDKs do NOT collect anonymous usage data in V1.
- If telemetry is added post-V1, it must be opt-in only.
- AnalyticsBundle product analytics is customer-owned telemetry for the customer's own project. It must still be disabled by default, consent-aware where configured, privacy-documented, and separate from DebugBundle's own product telemetry.
- AnalyticsBundle releases must document collected fields, retained fields, retention windows, custom dimension limits, identity/hash behavior, self-host behavior, and how analytics differs from incident/debug capture.
- Telemetry decisions must be documented in `PRIVACY.md`.
- Self-hosted instances never phone home.

---

## 8. Status Page

- Cloud service health should be exposed at `status.debugbundle.com`.
- Health check endpoints: `GET /healthz` (API), `GET /readyz` (Worker).
- Downtime notifications via status page and optional webhook.

### Distribution-service license requirements

Apache-2.0 is the public product default. Honor mandatory service-specific license
requirements through narrowly scoped, documented artifact exceptions; see
`spec/licensing.md`. The portable ClawHub/Smithery skill folder uses MIT-0, and
the WordPress plugin uses GPL-2.0-or-later. Verify both metadata and the bundled
license before publication. A license-only correction to an immutable portable
skill version may use a separate patch version without republishing MCP or SDKs.

After a skill-only patch, do not re-upload its immutable version during the next
MCP release. If the portable folder is unchanged, exclude `clawhub` from the
publish target list and still include it in verification. If it changed, publish
a fresh portable-skill version with the pinned ClawHub CLI and immutable source
commit, then verify its actual license, files, moderation, and discovery. The
MCP package version and portable-skill patch version need not match.

For a ClawHub-only skill patch, use `TARGETS=clawhub` with
`CLAWHUB_VERSION=<next-skill-patch>` on the plan, publish, and verify Make targets.
The release driver keeps the current MCP package version for source validation,
uses a separate report directory for the skill patch, and checks that ClawHub's
latest version matches the requested skill version. Publish only from a committed
source path; after publication, inspect the new ClawHub security audit because
local skill folders cannot receive a ClawHub scan.

## Verified legacy dependency security backport

Before the 1 November 2026 SDK adoption, DebugBundle core and site retained
transitive Zod 3.25.76 through their published dogfooding SDK dependencies. The
registry-adopted core/site graphs now contain no legacy Zod 3, so their unused
patch registrations are removed. Historical patch files and negative audit
fixtures remain to reject unverified legacy graphs. The maintained
pnpm-managed patch moves bounded array/set checks ahead of element work and
protects the package's bundled v4 bounded array/set/map entry points. Standalone
maintained Zod 4 paths use upstream 4.6.7. This is a maintained compatibility backport for
GHSA-mrhx-c7xc-m3w5; it does not bound schemas that intentionally omit limits.
The upstream registry still reports the legacy version as affected.

Run `make audit` in each repository. The shared, identically vendored
`scripts/dependency-audit.mjs` invokes native pnpm audit without an ignore list.
The legacy Zod lane accounts for only that exact advisory/module/version after verifying the
patch hash, all four installed compiled-file hashes in every active legacy
instance, and bounded-collection semantic probes. Missing dependencies, drift,
malformed audit data and command failures fail closed. All other advisories use
the caller's original severity threshold. Core CI/canonical release and site CI use high; site's local
Make audit retains low. The matching policy and original MIT license live in
`patches/`. Auditor regression tests run in both repositories. The owner approved
this precise core/site exception on 24 October 2026; it does not authorise
exceptions or changes in consumer products or independently published SDKs.

### Verified picomatch repeated-extglob security patch

The owner approved the targeted core/site patch for GHSA-fc5q-39xc-vjpf on
17 November 2026. Both workspaces resolve their affected picomatch 4.x instances
to 4.0.7 with the same pnpm-managed patch. Existing safe nested rewrites run first;
other wildcard-bearing repeated branches use the parser's conservative literal
fallback. Escaped, quoted and character-class literals remain distinct.

The shared auditor accounts for this exact advisory/module/version only after
checking the patch hash, every active installed parser hash and bounded child
probes for direct/nested attacks and ordinary glob compatibility. The registry
still reports the upstream version as affected; this is a verified local patch,
not a claimed upstream fixed release. Missing, modified and mixed-version
installations fail closed. Other advisories keep their original thresholds.
The patch, hash policy and upstream MIT licence are retained in `patches/` in
both repos. No consumer repository or independent SDK adoption is authorised.

Local-processing releases must exercise project/environment isolation through the
compiled CLI and OpenClaw artifact gates, including a reused trace ID across
scopes and useful same-scope full-stack grouping. Source-only grouping tests do
not establish that a published bundle contains the correction. Retained mixed
caches must fail closed on reads and ordinary processing until an explicit
capture-preset rebuild from preserved events.
