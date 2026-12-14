# Agent distribution ledger

## Unified 14-day trial and pricing release — 14 December 2026

[Shared types 3.12.0](https://github.com/debugbundle/debugbundle/actions/runs/49242015611),
[CLI 1.33.0](https://github.com/debugbundle/debugbundle/actions/runs/49242021370),
and [MCP 1.33.0](https://github.com/debugbundle/debugbundle/actions/runs/49242027038)
passed fresh npm installs from `51ac418a`. `@debugbundle/redaction@2.9.0`
retained its existing archive with matching integrity. All developer plugins
use published MCP `1.33.0` with 244 ordinary tools including `switch_trial_plan`;
the hosted OpenAI catalog retains its existing read-only surface.
[Release ledger](release-1.35.0.md)

The Official MCP Registry resolves `com.debugbundle/mcp` `1.33.0`, and both
the ClawHub portable skill `debugbundle` and `@debugbundle/openclaw-plugin`
resolve `1.33.0` with clean final ClawScan reviews (`benign`), clean skill
moderation, and 6 of 7 top-10 discovery queries (`"incident response"` ranked
17th). `@debugbundle/openclaw-plugin` `1.33.0` also passed Docker OpenClaw
`2026.12.2` validation, native Node 22/24/26 runtime checks, clean OpenClaw
`2026.6.9` host installation, ClawHub Plugin Inspector (`0 breakages, 0 warnings, 0 findings`), and TruffleHog (`clean`).

Fresh Codex `0.153.1`, Claude Code `2.1.277` (`1.27.0`), and Gemini CLI
`0.61.0` clients discovered 244 tools with published `@debugbundle/mcp@1.33.0`.
The [Gemini 1.10.0 release](https://github.com/debugbundle/debugbundle-gemini/releases/tag/v1.10.0)
at `4a0a2a2ac6acae6d0b82103af1628a68dd0e1697` matches all five core source files
and archive SHA-256 `78eee63e704e5b78f9bda81236760eca59f3bffa25fa329f76b4f413e0b7b317`.

## Application Security — 13 December 2026

[CLI](https://github.com/debugbundle/debugbundle/actions/runs/49142971464)
and [MCP](https://github.com/debugbundle/debugbundle/actions/runs/49142974616)
1.32.0 passed fresh npm installs from `9da5b5a1`. Both archives matched the
registry integrity values. The developer plugins use MCP 1.32.0 and cover
project security triage. The hosted OpenAI catalog stays on its existing
read-only surface. [Release ledger](release-1.34.0.md)

The official Registry, ClawHub skill and OpenClaw plugin resolve 1.32.0.
Both final ClawScan reviews and skill moderation are clean. The skill review
classified three scanner alerts as consistent with its stated purpose.
Six of seven searches placed DebugBundle in the top ten. The remaining
query, "incident response", ranked 17th. The public plugin passed native
scoped requests on OpenClaw 2026.12.10 with normal installation checks.

Fresh Codex, Claude Code and Gemini clients discovered 243 tools with the
published MCP. The [Gemini 1.9.0 release](https://github.com/debugbundle/debugbundle-gemini/releases/tag/v1.9.0)
at `05500dda` matches all five source files. The downloaded ZIP matched
SHA-256 `787f3d8ccbb747ab2b5baa5a2b727db011eaf25bf8cf64944d2c224506e565ae`.
Public Git installation, MCP connection, update and removal passed. Gallery
indexing and Core marketplace publication have separate checks.

## Page-load triage and managed guidance repair — 6 December 2026

CLI and MCP 1.31.1 publish from `f4f52abec04da640f7288587bdf0f9b341d99f10`.
Fresh-registry installs pass, and the downloaded archives match npm integrity
metadata. The Official MCP Registry, ClawHub skill and OpenClaw plugin resolve
1.31.1. Both final ClawScan reviews are clean, skill moderation is clean, and
six of seven capability queries pass discovery. The normal public OpenClaw
2026.12.3 installation matches the qualified entry and passes scoped requests.

The standalone Gemini 1.8.3 release matches all five Core source files, and
public installation, MCP discovery, update and removal pass. The gallery was
still reporting 1.8.2 at release verification.
[Release ledger](release-1.33.2.md)

## Monitoring and evidence release — 29 November 2026

CLI/MCP 1.31.0 publish from `b2ed14d5`; core public marketplace source
`afe5f215` has the identical qualified tree. Codex 1.9.2, Claude Code 1.25.2
and Gemini 1.8.2 adopt exact public MCP 1.31.0 and executable notification
coverage guidance. Fresh public installs pass 241-tool discovery, local evidence,
saved-login/credential boundaries, update/reinstall commands and removal.
Native clients are Codex 0.153.1, Claude Code 2.1.277 and Gemini CLI 0.61.0.
Gemini's public Git smoke runs Node 24; candidate compatibility passes 22/24/26.
Its public update command is a same-version check; source fixtures cover the
version-change path.

Standalone Gemini `acf591ac8497dcae3eeec1fc358529c3efea9ac2`, tag and Release ZIP
match all five core files. Downloaded ZIP SHA-256 is
`cde8445722e6439ca3cdb08d35cb85bdb95f8db050c83f255894170d6cff44c8`.
Official Registry and both ClawHub distributions resolve 1.31.0, with clean final
ClawScan reviews and unblocked skill moderation. Three skill heuristic warnings
are retained and adjudicated benign by the platform review, with its medium
confidence and partial local-reference limitation preserved. Discovery is 6/7
against the minimum five; incident response remains rank 17. Normal public
OpenClaw 2026.11.11 installation passes exact entry-byte and native scope checks.
Smithery and VirusTotal remain retired.

Managed repository guidance/profile validation passes. The installed read-only
Work plugin skill 1.0.1 and operator CLI 1.30.0 retain their existing artifacts.
OpenAI candidate 1.1.0 only refreshes local source/live-image evidence; the
frozen 23-tool base, report supplement and registered connection remain unchanged.
No portal action is selected. [Complete release receipts](release-1.33.0.md)

## GitHub status client patch — 1.30.1

CLI and ordinary MCP 1.30.1 are live on npm. Official MCP Registry, ClawHub
skill and OpenClaw plugin resolve the same patch version. Clean public installs
exercise the corrected GitHub status path. Both ClawHub final reviews and skill
moderation pass, and skill discovery passes six of seven queries. Existing
developer marketplaces retain their independent versions and MCP 1.30.0 pins.
[Exact publication and verification receipts](github-status-client-release-1.30.1.md#publication-receipts)

## Browser resource controls — 25 November 2026

CLI and MCP 1.30.0 are live on npm from `d3505b12d3413e5ba11e048620b93b4283f45bf6`. Fresh registry installs exercise both packages on Node 22, 24, and 26. The official MCP Registry resolves `com.debugbundle/mcp` at 1.30.0. [CLI workflow](https://github.com/debugbundle/debugbundle/actions/runs/45666347848) · [MCP workflow](https://github.com/debugbundle/debugbundle/actions/runs/45666347355)

The ClawHub skill and OpenClaw plugin resolve publicly at 1.30.0 with clean final ClawScan reviews. The skill passes moderation and six of seven discovery queries. The final ClawScan review adjudicates three retained SkillSpector warnings as benign. A clean public install on OpenClaw 2026.11.10 matches the qualified plugin entry bytes and passes scoped requests. The installed local archive passes on the supported minimum 2026.6.9 as well. The OpenAI 1.1.0 candidate archive uses the live API digest with the existing registered connection, tool declarations, and scopes. [Skill](https://clawhub.ai/debugbundle/skills/debugbundle) · [Plugin security audit](https://clawhub.ai/debugbundle/plugins/openclaw-plugin/security-audit?version=1.30.0)

Codex 1.9.1 and Claude Code 1.25.1 serve from core main at `f035d08ba45e046954da0963f3b66c7f69062241`. Gemini 1.8.1 serves from standalone commit `c24d04a3e3bd817cf284cc514efbe6cb8ba15c0d`, its matching tag, and the GitHub Release ZIP. All three pin MCP 1.30.0 and pass public native installation and removal. Codex and Gemini also pass the public update checks. Gemini’s five source files and downloaded ZIP match the exact qualified artifact. [Core marketplace PR](https://github.com/debugbundle/debugbundle/pull/25) · [Gemini release](https://github.com/debugbundle/debugbundle-gemini/releases/tag/v1.8.1)

## Programme and People release — 19 November 2026

CLI/MCP 1.28.0 are published from qualified core `e29549e3`, merged as `cfff75b6`
with an identical tree. Their exact downloaded archives match npm SHA-512
integrity and source identity; packed/native and genuinely fresh-cache registry
installs pass. Optional promotion-code, revision-inventory and People-avatar
inputs retain prior defaults. Shared-types 3.8.0 ships the additive avatar schema;
redaction 2.7.1 and all capture SDKs retain their existing artifacts.

The portable skill and OpenClaw companion 1.28.0 are public with clean final
ClawScan reviews and clean skill moderation. Three skill heuristic warnings are
retained and adjudicated benign by the final platform review; individual scanners
are not all claimed clean. Capability discovery passes six of seven queries
against the five-query minimum. A normal current-OpenClaw exact-version install
passes without a force override, and the public portable skill body matches the
qualified installer pins. Existing Codex 1.9.0, Claude Code 1.25.0 and Gemini 1.8.0
retain their compatible MCP 1.26.0 pins. Smithery remains retired. See
[release receipts](release-1.30.0.md) and the private hosted runbook for exact
source, security, installation and production evidence.

## Offer comparison release — npm clients published 19 November 2026

CLI/MCP 1.27.0 are published from qualified core `92f97427`, merged through PR21
with an identical tree. Packed installs, clean npm installs and native client
checks pass; both downloaded artifacts match their registry SHA-512 integrity.
The new optional offer inputs preserve installed-client defaults. Codex 1.9.0,
Claude Code 1.25.0 and Gemini 1.8.0 retain their compatible MCP 1.26.0 pins and
are not republished. The restricted hosted OpenAI distribution is unchanged.

The portable skill and OpenClaw companion select 1.27.0 independently. Their
exact-version platform security, normal installation and capability discovery
remain separate from npm acceptance; see [the release record](release-20261119.md)
and the private cloud execution receipts rather than treating npm publication
as a platform-security pass. Smithery publication remains retired.

## Affiliate release - published 18 November 2026, discovery accepted

CLI and MCP 1.26.0 are published with registry-install and native client checks.
Codex 1.9.0 and Claude Code 1.25.0 are public on core main with the exact published
MCP pin. Fresh public marketplace installation, upgrade, auth, local retrieval
and removal checks pass with 232 ordinary tools. The core 1.28.1 runtime correction
does not change these package bytes or the restricted hosted OpenAI catalogue.
Gemini 1.8.0 is public from standalone
`0272dabccf92e177c55041683418740bb7c9af3c`, its matching tag and GitHub Release
ZIP. All five public files and the downloaded archive match core; native Gemini
Node 22/24/26 checks pass. The official Registry resolves MCP 1.26.0.

ClawHub companion 1.26.0 passes final security review and normal public-host
installation. The separate description-only skill patch 1.26.1 passes final
ClawScan review; bounded discovery is 6/7, with incident response at rank 17.
The owner approved this release and a permanent minimum of five of the seven
queries in the top 10 on 18 November. All individual ranks remain recorded;
security and installation gates are unchanged. These are separate from core CI and hosted promotion.
See [the coordinated release record](referral-release-20261117.md).

## Rust release - published 14 November 2026

Codex 1.8.1 and Claude Code 1.24.1 are public from core `356461ed`; Gemini 1.7.1
is public from standalone `8e3715d73ec8e0b474a3e34e575ff778e229d579`, its matching
tag and GitHub Release ZIP. All pin published MCP 1.25.0. Native candidate and
public marketplace/Git install, update, local evidence, auth and removal checks
pass with 200 tools; Gemini retains Node 22/24/26 qualification and exact five-file
and downloaded-archive parity. CLI 1.25.1 is a separate README correction; MCP
bundled bytes are unchanged. Current ClawScan and normal public OpenClaw install
pass; strict search discovery remains 5/7. See [the release record](release-20261114.md).

## Guidance release - published 12 November 2026

Codex 1.8.0 and Claude Code 1.24.0 are public from core `3fb2a321`; Gemini 1.7.0
is public from standalone `b48665da744f199f84f5eacc25e7d69e9bbb339e`, its matching
tag and GitHub Release ZIP. All pin published MCP 1.24.0. Native candidate and
public install/update/auth/local-evidence/removal checks pass with 200 tools;
MCP and Gemini retain their Node 22/24/26 qualification. All five Gemini files
match core and the downloaded archive hash matches the deterministic candidate.
Current ClawScan security passes for both distributions after the provider's
verified VirusTotal retirement; capability discovery remains 5/7. Gallery
indexing and the independently gated OpenAI candidate are separate. See
[the release record](release-20261112.md).

## Smart Products pin adoption - 11 November 2026

MCP 1.23.0 has passed npm publication, fresh registry installation and native Codex
checks. Codex 1.7.0 and Claude Code 1.23.0 publish from core `5a1c3eb0`; Gemini 1.6.0
publishes from standalone `bfba800993d5e4a0f8e57a8765c1b9524a6c4a4c` with a matching
tag and release archive. All adopt exact MCP 1.23.0 with explicit report/review
consent guidance. Package contracts, public installs, 199-tool discovery, local
evidence, authentication boundaries, updates and removal pass; Gemini also passes
Node 22/24/26 and exact public-file/archive parity. ClawHub antivirus/discovery
acceptance remains incomplete and gallery indexing is separate. See
[the release record](smart-products-release-20261111.md).

## Analytics choices pin review - 10 November 2026

CLI/MCP 1.22.0 add the optional observed-filter read. Codex 1.6.0, Claude Code
1.21.0 and Gemini 1.5.0 retain their verified MCP 1.21.0 pins; existing calls and
installations remain compatible, so no developer-package republish is required.
Direct npm CLI/MCP 1.22.0 and the optional OpenClaw tool expose the new capability.
The official Registry resolves 1.22.0. ClawHub exact versions are public and a
normal public plugin install passes, but strict antivirus/card/discovery acceptance
is incomplete. See [release evidence](smart-report-release-20261110.md).

## Business release - 9 November 2026

Codex 1.6.0 and Claude Code 1.21.0 are public from core
`7917ec35bc8058bafbdbde0760f2d956ff062597`, pinning published MCP 1.21.0.
Fresh public Git marketplace installs pass 192-tool discovery, local evidence,
authentication boundaries, update/reinstallation and removal. Gemini 1.5.0 is
public from standalone `fbec2285e02330af752ad91ccf91980c054cc3c9`; its exact
release ZIP and native Node 22/24/26 checks pass. External gallery indexing and
ClawHub antivirus/discovery acceptance remain separate; see the
[release record](business-release-20261109.md).

## Alert-scope pin review — 5 November 2026

MCP/CLI 1.20.0 add an optional alert-scope read. Codex 1.5.1, Claude Code
1.19.4 and Gemini 1.4.4 retain their verified MCP 1.19.4 pins: existing calls and
installation workflows remain compatible, so no developer-package republish is
required for this additive capability. The portable skill and OpenClaw plugin
are published at 1.20.0. See [release evidence](alert-scope-release-20261105.md).

## Installation-guidance patch — 5 November 2026

Codex 1.5.1 and Claude Code 1.19.4 are public from core merge `e77cca52`;
Gemini CLI 1.4.4 is public from standalone main/tag
`b6b2fc208b2b0339c6b3d855fd3d9db5a7b9f0ad`. All pin published MCP 1.19.4
and share the one-project-per-system guidance. Native public installation,
149-tool discovery, authentication, local evidence, updates and removal pass.
The actual Gemini release ZIP matches SHA-256
`2b5c0ffb6f382c86288791c92b68a559472d82c822dcbc06f8c85e2591b271ec`.
See [the release receipt](project-guidance-release-20261105.md), including the
separate ClawHub antivirus gates. These developer packages are published;
OpenAI 1.0.3 remains a sealed local candidate under its separate portal process.

## Project/service release — 4 November 2026

Codex 1.5.0, Claude Code 1.19.1 and Gemini CLI 1.4.1 are public and pin verified
MCP 1.19.1. Core marketplace source is `3292618b`; standalone Gemini source is
`ed7d95232d0c5c51dfa22a15ff115bc8b30a66f0` / tag `v1.4.1`. Exact package,
source/native/public Git install/update/auth/removal and production reads pass.
Gemini's real public 1.4.0-to-1.4.1 update also passes. Its ZIP SHA-256 is
`32b16dc8a0e484d4d88e5d30b6f4adcd332650f420a96465eca9c19a08aab3cc`.
See [the final release receipt](project-service-release-20261104.md). Historical
identities below remain prior-release evidence, not current candidate versions.

## Current release inventory

This is the maintained inventory for first-party developer agent packages that bundle the local DebugBundle MCP server and a workflow skill. It complements the [MCP ecosystem release manifest](../apps/mcp/ecosystem-release-manifest.json), which tracks the npm server, MCP Registry, Smithery, ClawHub, OpenClaw, and downstream discovery. That pipeline does not publish Codex, Claude Code, or Gemini CLI packages. The hosted, read-only [OpenAI plugin](../apps/mcp/openai/release-manifest.json) has its own release gate.

| Host        | Package version | MCP pin  | Maintained source                                                           | Public channel                                                                                                  | Release and update route                                                                                               |
| ----------- | --------------- | -------- | --------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Codex       | `1.11.0`        | `1.33.0` | [`plugins/debugbundle-codex/`](../plugins/debugbundle-codex/)               | core Git marketplace in [`debugbundle/debugbundle`](https://github.com/debugbundle/debugbundle)                 | Publish through the qualified Core default branch. Verify fresh install, discovery and removal.                        |
| Claude Code | `1.27.0`        | `1.33.0` | [`apps/mcp/claude-code/debugbundle/`](../apps/mcp/claude-code/debugbundle/) | core Git marketplace in [`debugbundle/debugbundle`](https://github.com/debugbundle/debugbundle)                 | Publish through the qualified Core default branch. Verify the marketplace with a fresh Claude client.                  |
| Gemini CLI  | `1.10.0`        | `1.33.0` | [`plugins/debugbundle-gemini/`](../plugins/debugbundle-gemini/)             | standalone Git repository [`debugbundle/debugbundle-gemini`](https://github.com/debugbundle/debugbundle-gemini) | Match all five Core files to the public tag and ZIP. Verify install, update and removal. Gallery indexing is separate. |

## Earlier release evidence

## Published developer packages — 3 November 2026

Current diagnostic adoption is public and verified: Codex 1.4.3 and Claude Code 1.18.2 from core `e4b9b47e9a2689d4c68907b0f5359a6a5077a3be`, and Gemini CLI 1.3.3 from standalone `8178c633f431ec315f0a41847ab2ae28fce05814` / tag `v1.3.3`, all pin published MCP 1.18.3. All 28 developer contracts and native public install/discovery/auth/update/removal checks pass, along with developer CI 41647357939. The downloaded Gemini ZIP SHA-256 is `16824b42b073ec3c40a282c7d45c493c8fcb7920220dc7df359c0fbb8921f1e3`; all five source files match. Qualified runtime 751474ec passes full CI, npm provenance/integrity and actual scoped production list/doctor reads. See [final corrective evidence](openclaw-runtime-scope-remediation-20261103.md).

Earlier 3 November public evidence: Codex 1.4.2 and Claude 1.18.1 are served from core `3c4486aedd47d39b378f1d7f8cef4f9e47c7b49d`; Gemini 1.3.2 is served from standalone `ba6fb5e2cb1eecebf4b4acc4664b7d5df1fe70be` and tag `v1.3.2`. All use published MCP 1.18.2. Native public install/update/removal, tool discovery and credential-boundary checks pass; the released Gemini ZIP matches SHA-256 `fdd127f595f209262c1dfe5268c68996807f822ee9cf2f80db70cf6863fe0e9f`. The diagnostic follow-up will advance pins only after its new npm publication.

Historical 1 November evidence: The Codex and Claude Code marketplaces are directories inside the public core repository. Gemini CLI installs from its separate root-manifest Git repository. These are three independent package versions and release actions; none is an npm package publish. All three target the published `@debugbundle/mcp@1.18.0`. MCP 1.18.0 registry artifacts are independently verified. The new pins are public: Codex and Claude marketplace source is `88a9a42c1762bab1f5bb7e73f908d67eeb67b99a`; Gemini standalone source is `d2b99d9d98ee4e909714f3728d443fbab5d260b1`, tag `v1.3.1`. Native public GitHub install, 139-tool discovery, auth boundaries, update/reinstall and removal pass with Codex 0.153.1, Claude Code 2.1.277 and Gemini CLI 0.61.0. Gemini passes a real public 1.3.0-to-1.3.1 GitHub Release upgrade; the deterministic ZIP SHA-256 is `5dda204c1e85053b24c0603257024240a858196d9cec1bdd855dd6960470bffb`. External gallery indexing is separate. See [release evidence](bundle-evidence-quality-release-20261101.md). The generated project skill from `debugbundle setup` is another installation path, not a fourth package release.

## Release evidence and discovery

The 2026-10-19 notification release verifies core marketplace source
`a4e0ffcab75346818bbab06b0386cb9bffc48a56` and Gemini standalone source
`51b1c33643d47e4db742778796bb42f50830d742`, tag `v1.3.0`, and its published ZIP.
Native Codex/Claude/Gemini install, 138-tool discovery, local evidence, credential
boundaries, updates/reinstallation and removal pass. The downloaded Gemini ZIP
matches `c629a96cf4a928408d47a391672f432f43ae3c31c9a416c02dd62de92c38f635`.
External gallery indexing remains separate; see the [release evidence](notification-release-20261019.md).

The 2026-10-17 resource-controls release verifies public Codex/Claude source
`47ae20ec64e0847d372ff3d0fcc419d5303aac43` and Gemini standalone source
`ef26fcbd79916d06973461c820fc7a3a4ae0f7e8`, tag `v1.2.1`, and its
[published release](https://github.com/debugbundle/debugbundle-gemini/releases/tag/v1.2.1).
Codex 0.153.1, Claude Code 2.1.277 and Gemini CLI 0.61.0 pass public install,
134-tool discovery, local evidence, credential boundaries, updates and removal.
The downloaded Gemini ZIP matches SHA-256
`338f917f7ef39e39e6c2a792859102a4a11330ef75dd0033d90bf3cd17c7eea4`.
Full CI passes native Gemini on Node 22/24/26. Public installation is verified;
external gallery indexing remains separate. See the [release evidence](browser-resource-release-20261017.md).

The 2026-10-10 public status release verifies Codex 0.153.1 and Claude Code 2.1.277
against public core marketplace source `62b9950be74b39f184a3c0ce54d2f170de709790`.
Gemini CLI 0.61.0 verifies standalone source `40657ee64257a3108926c64a49fedabe810e779f`,
tag `v1.2.0`, and its [published release](https://github.com/debugbundle/debugbundle-gemini/releases/tag/v1.2.0).
The downloaded ZIP matches SHA-256
`631bf9b9b97e4245d613bb3de484ae23dd881b3bbceba7ae5767e15e5edd7468`.
Fresh native installation, 134-tool discovery, local evidence, authentication
boundaries, update/reinstall and removal pass. Public source/archive parity and
native Gemini Node 22/24/26 checks pass. These are public installation and exact
artifact checks; third-party gallery indexing remains separate.

The 2026-10-07 parity release verified Codex 0.153.1 and Claude Code 2.1.277 against
the public core marketplace at `589a56dbda82e116a33840b12b5e6b8cf0cf67ad`; subsequent
core commits change only release-test fixtures and evidence. Gemini CLI 0.61.0 verified
the public standalone repository at `b941b7e786183c2214b1eb430f4ce755948adab3`, tag
`v1.1.0`, and [GitHub Release](https://github.com/debugbundle/debugbundle-gemini/releases/tag/v1.1.0).
Its downloaded ZIP exactly matches the deterministic package, SHA-256
`86aa4fba06a8df6a8a0be181057452004edf18052e13ee6e0df1de9bfff1ceec`.
All 130 tools, local evidence, auth boundaries, updates and removal pass. The
[core CI matrix](https://github.com/debugbundle/debugbundle/actions/runs/37663189497)
passes native Gemini checks on Node 22/24/26. Gallery indexing remains a separate
external check; these results establish public installation and artifact integrity.

The 2026-10-05 native public-install checks verified the published packages below. Full release status is recorded in [the analytics release evidence](analytics-public-flows-release-20261005.md).

| Channel     | Public source checked                                                                                                                                                                                                                                                                 | Installation/discovery evidence                                                                                                                                                                                                                                                                                                                                                               |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Codex       | Core `main` at [`15f80d2fceb4c4d87478f69a89aee590b1382b86`](https://github.com/debugbundle/debugbundle/commit/15f80d2fceb4c4d87478f69a89aee590b1382b86)                                                                                                                               | Codex 0.153.1 public marketplace install, 127-tool discovery, authentication boundary, local retrieval, upgrade and removal passed. The [Codex integration record](codex-developer-integration.md) records native/public-install acceptance; the current package version and pin are checked by source contracts. This does not imply OpenAI directory listing.                               |
| Claude Code | Same core `main` commit                                                                                                                                                                                                                                                               | Claude Code 2.1.277 public marketplace install, 127-tool discovery, authentication precedence/denial and removal passed. The [Claude Code guide](https://debugbundle.com/docs/mcp/claude-code/) documents installation and update; the current catalog, package version, and pin are checked by source contracts. This does not imply Anthropic community marketplace listing.                |
| Gemini CLI  | Standalone `main` at [`5c3e8964a0569fec1601bbb3a87fd8f7c14946b7`](https://github.com/debugbundle/debugbundle-gemini/commit/5c3e8964a0569fec1601bbb3a87fd8f7c14946b7), tag `v1.0.1`, [published GitHub Release](https://github.com/debugbundle/debugbundle-gemini/releases/tag/v1.0.1) | Public Git install, local evidence, update and removal passed with Gemini CLI 0.61.0; [core CI](https://github.com/debugbundle/debugbundle/actions/runs/37287814803) passed the Node 22/24/26 native matrix. The release ZIP was downloaded and matched SHA-256 `61ae3f8de6a6e43ca463f36e8bba6e278a7195010f2379ca0ec406790e858499`. Gallery indexing is not asserted by these install checks. |

## Patch compatibility review (2026-10-07)

MCP 1.13.1 changes bundled retrieval and local incident processing without changing tool names, authentication, configuration or the developer plugin contract. Codex 1.1.2, Claude Code 1.13.0 and Gemini 1.0.1 retain their independently published MCP 1.13.0 pins. Their manifests and bundled skills are unchanged; no new developer plugin release is required. The portable ClawHub skill and OpenClaw companion follow the MCP 1.13.1 release. The hosted OpenAI version and frozen catalog remain independent; local core source provenance is refreshed for CI without a portal submission.

## When a package changes

MCP 1.16.1 compatibility review (2026-10-17): Codex 1.3.1, Claude Code 1.16.0 and Gemini 1.2.1 retain their verified MCP 1.16.0 pins. This correction enforces OpenClaw host approval and optional-tool policy and removes unused bundled imports without changing MCP names, schemas or authentication. The portable ClawHub skill and OpenClaw companion follow the 1.16.1 patch. The hosted OpenAI plugin and runtime remain independent and are not republished or deployed.

1. Review an MCP npm release against each pinned version. A new `@debugbundle/mcp` version does not silently change any of these packages. If a package should adopt it, publish and smoke-test that exact npm version first.
2. For a changed package manifest, MCP pin, bundled skill, or behavior, bump that package's own version, update its changelog, keep shared skill guidance in sync, and run its contract and native-client smoke checks. Update this ledger's version and pin from the candidate source in the same change. A documentation-only edit outside a package does not require republishing the package.
3. Publish Codex and Claude Code changes through their reviewed core marketplace source. For Gemini, publish the validated five-file package to the standalone repository's default branch, create a matching version tag, publish a GitHub Release on that tag with the deterministic ZIP, and run `make gemini-extension-verify-public`. A tag alone does not create a GitHub Release. The core source remains authoritative; do not edit the public copy independently.
4. Verify a fresh install and update from the exact public source, then update the public setup guide and this evidence table. Record gallery or third-party directory visibility only after checking it directly. An accepted package or tag alone is not evidence of indexing.

Gemini Git installs compare the public branch commit for updates; users run `gemini extensions update debugbundle-gemini` and restart Gemini. Its gallery crawls tagged public repositories and lists extensions that pass validation. There is no separate manual gallery submission. See [Gemini's release guide](https://geminicli.com/docs/extensions/releasing/) and [DebugBundle's Gemini setup guide](https://debugbundle.com/docs/mcp/gemini/).
