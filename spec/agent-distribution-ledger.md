# Agent distribution ledger

Current independently versioned developer plugin packages, exact `@debugbundle/mcp` pins, maintained source locations, and public channels. Release-by-release historical receipts live in `CHANGELOG.md`, GitHub Releases, and private release archives in `debugbundle-cloud`.

| Host        | Package version | MCP pin  | Maintained source                                                           | Public channel                                                                                                  | Release and update route                                                                                               |
| ----------- | --------------- | -------- | --------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Codex       | `1.14.0`        | `1.36.0` | [`plugins/debugbundle-codex/`](../plugins/debugbundle-codex/)               | core Git marketplace in [`debugbundle/debugbundle`](https://github.com/debugbundle/debugbundle)                 | Publish through the qualified Core default branch. Verify fresh install, discovery and removal.                        |
| Claude Code | `1.30.0`        | `1.36.0` | [`apps/mcp/claude-code/debugbundle/`](../apps/mcp/claude-code/debugbundle/) | core Git marketplace in [`debugbundle/debugbundle`](https://github.com/debugbundle/debugbundle)                 | Publish through the qualified Core default branch. Verify the marketplace with a fresh Claude client.                  |
| Gemini CLI  | `1.13.0`        | `1.36.0` | [`plugins/debugbundle-gemini/`](../plugins/debugbundle-gemini/)             | standalone Git repository [`debugbundle/debugbundle-gemini`](https://github.com/debugbundle/debugbundle-gemini) | Match all five Core files to the public tag and ZIP. Verify install, update and removal. Gallery indexing is separate. |

## Update protocol

1. Review each `@debugbundle/mcp` release against pinned versions; a new npm MCP release does not silently change any developer package. Publish and smoke-test the target npm MCP version before adopting it.
2. When a package manifest, MCP pin, bundled skill, or behavior changes, bump that package's version, update its changelog, keep shared skill guidance in sync, run contract and native-client smoke checks, and update the table above in the same change.
3. Publish Codex and Claude Code updates through the reviewed core marketplace source. For Gemini, publish the validated five-file package to the standalone repository's default branch, create a matching version tag and GitHub Release with the deterministic ZIP, and run `make gemini-extension-verify-public`.
4. Verify fresh install, update, and removal from the exact public source. Keep historical release logs out of this table.
