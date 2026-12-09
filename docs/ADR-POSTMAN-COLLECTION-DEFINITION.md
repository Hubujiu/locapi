# Independent Postman Collection v2.1 definition export

## Source, destination and explicit contract

Source is a selected canonical Workbench project snapshot, not a remembered original Postman file. Destination is one Postman Collection v2.1 JSON definition. This does not claim original application parity, full project round trip, independent replay, or a complete Postman exporter.

Only existing owner POST `export-preview` / `export-selection` and MCP `preview_project_export` / `export_project_selection` accept the new explicit format `postman-collection-v2.1`. Existing owner authentication, MCP read/project scopes, dependency confirmation, configuration revision, content digest, 4 MiB artifact and 8 MiB MCP frame limits remain. GET project export and ordinary MCP export_project formats are unchanged. There is no fallback to full backup.

The implementation is independent from cURL/code-example literal-body preparation and empty multipart or empty JSON code exports. No PR128/129 integration, source path changes or ADR copying is included.

## Positive subset

- HTTP GET/HEAD/POST/PUT/PATCH/DELETE/OPTIONS with literal HTTP(S) URLs or a leading base URL variable. Structured URLs can carry query rows and path parameters such as `/{id}`. Inline query strings and separate query rows are supported individually.
- Preserve request order within each folder. Insert populated folders at their first request and append selected empty folders in project order. Collection folders keep their names and descriptions.
- Unique ordinary header names, values and disabled state; no framing/connection-control headers. Literal Authorization/Cookie headers may contain saved credentials.
- Empty requests, JSON, raw text with explicit media or an imported Postman raw media policy, URL-encoded forms and multipart text fields. Static JSON is validated and its text is preserved. Empty JSON uses the request runner's default object.
- No-auth, Basic, Bearer and API key authentication. Export preserves credential strings and placeholders without acquisition, interpolation, script execution, remote requests or local file reads.

The converter rejects configured inheritance and shared settings, unsupported auth helpers, scripts and tasks, dynamic transforms and builtins, cookie tables, service bindings, schemas, assertions, extractions, examples, mocks, protocol resources, custom TLS/proxy/timeout, binary bodies, file uploads, ambiguous URLs, duplicate header names and unknown definitions. It accepts canonical defaults and inert inheritance switches when shared configuration is empty.

## Credentials and omitted configuration

This is NOT a redacted sharing document. Selected URL, header and raw-body strings can contain saved credentials. Export returns those exact strings; preview omits the document and warns about credential exposure without echoing values.

The collection retains literal variable references. The recipient supplies their values separately. For all/HTTP selections, the dependency graph may include environments and global configuration for validation and confirmation. `omittedConfiguration.environments` identifies omitted environment IDs, `globalVariables` indicates omitted nonempty global values, and `independentlyReplayable` is always false. The preview lists these dependencies separately from the collection contents.

Plans, execution history, load receipts, protocol evidence, request history and trash are omitted by the existing definition selection projection, never copied from a backup. Configured unsupported resources are not silently serialized or discarded as successful conversion.

## Verification and provenance

Only ajv-draft-04 1.0.0 is added as a development/test dependency. No production dependency or execution budget is added. SDK documentation: https://learning.postman.com/docs/reference/developer-resources/collection-sdk .

The test schema is assembled from the unchanged parsed JSON/JSON5 source root and 23 named definitions at postmanlabs/schemas commit `c5fa20c6210207d09b06a23d700f9228c31ad703`, `schemas/draft-04/v2.1.0/collection.json` and `schemas/draft-04/v2.1.0/collection/*.json`. Assembly adds only the root `definitions` map, with file basenames as keys; JSON5 syntax is serialized as ordinary JSON. The source Apache-2.0 license is retained alongside the fixture. This is offline schema validation, not execution of original/vendor GUI binaries.

CI tests validate positive output using the official schema and compare owner and MCP selected exports, import the result into a fresh project, and execute synthetic requests on loopback. They cover externally supplied variable values, nonredacted literal credentials, source isolation, frozen requests across backup/restore/restart, stale confirmation, safe previews, accessors/proxies, unsupported policy and zero execution during export. This establishes the bounded definition workflow, not full Postman Runtime defaults or complete interoperability.


## Isolated SDK oracle, not a CI dependency

Official postman-collection 5.3.1 was tested in a separate temporary installation with install scripts disabled. Its dependency tree introduced two high audit entries (old @faker-js/faker and the affected SDK) plus a moderate uuid entry. Therefore the SDK and those dependencies are NOT included in this project package/lockfile or normal CI. No audit threshold was relaxed and no incompatible dependency override was used.

The optional `scripts/verify-postman-definition-sdk.mjs` accepts only an explicit absolute package-directory argument, checks package name/version, and exercises synthetic definition construction/serialization without requests or dynamic-variable evaluation. Example after independently installing the official package in an isolated scratch directory: `node scripts/verify-postman-definition-sdk.mjs /absolute/scratch/node_modules/postman-collection`. Package name/version checks are not cryptographic trust checks; never point it at untrusted code. This oracle is separate local evidence, not a permanently enforced CI gate and not a reason to ignore the dependency findings.


## Colon path round-trip correction

A literal colon-leading segment such as `/:id.json` changes meaning when Postman interprets it as a variable. The converter rejects these literal segments in the saved URL and emits Postman path variables only for explicitly bound segments such as `/{id}.json`. Loopback tests verify the refusal and confirm that an encoded colon such as `%3A` round-trips as a literal path.
