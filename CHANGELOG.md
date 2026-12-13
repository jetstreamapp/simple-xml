# Changelog

All notable changes to this project will be documented in this file.

## [Unreleased]

## [1.3.0] - 2026-12-13

### Security

- **`build()` rejects element and attribute names that are not valid XML names.** Names were
  written into the markup verbatim, so an object key such as `a b="1"` or `x><injected/` added
  attributes or elements of its own to the output. `build()` now throws
  `Invalid XML element name` / `Invalid XML attribute name` instead. Text and attribute values were
  already escaped and are unchanged
- **`build()` rejects an `indentBy` that is not whitespace**, which was likewise written between
  tags as-is
- **`build()` throws on a circular reference** instead of recursing until the stack overflows, for
  objects and arrays alike
- **`strict: true` now rejects the malformed input it used to let through.** A document cut off
  inside a comment, CDATA section, processing instruction, DOCTYPE or tag was returned as far as it
  had been parsed, with no error. Strict mode now also throws on more than one root element, no
  root element, text or CDATA outside the root element, invalid tag and attribute names, and
  malformed or duplicate attributes, and it compares a closing tag with the opening tag as written
  rather than after `removeNSPrefix`, so `<a:x>` is no longer closed by `</b:x>`. The default,
  lenient mode is unchanged. See "Untrusted input" in the README for what strict mode does and does
  not promise
- **The release workflow validates its inputs before any credential is created.** The `version`
  input was passed to release-it as a bare argument, and release-it runs `--hooks.*=<command>`
  options in a shell, so anyone able to dispatch the workflow could run commands with the release
  token. The input must now be `auto`, `major`, `minor`, `patch` or `x.y.z`, and is passed as
  `--increment=<value>`. The workflow also refuses to run from any ref but the default branch

### Added

- **`maxDepth` option for `build()`**, default `256` to match `parse()`. Deeper input throws
  `Maximum nesting depth of 256 exceeded` rather than overflowing the stack

### Fixed

- **Entity references inside CDATA are no longer decoded.** `<![CDATA[&lt;]]>` is the four
  characters `&lt;`, but was returned as `<`, which corrupted the value and broke round trips
- **Integers outside the safe integer range are left as strings by `parseTagValue`.**
  `9007199254740993` and `9007199254740992` both became the number `9007199254740992`, silently
  merging distinct identifiers
- **`parseTagValue` no longer coerces binary (`0b101`) and octal (`0o17`) literals or
  whitespace-only text** (which became `0` with `trimValues: false`). Decimal, exponent and `0x`
  hexadecimal text is coerced as before
- **`npm run release` releases the commit it verified.** The branch could move while the
  confirmation prompt was open, and the workflow would then publish the newer commit under a
  version derived from the older changelog. The branch is now re-checked after the prompt and the
  commit is passed to the workflow, which fails if the branch has moved past it
- **`npm run release` watches its own run.** It took the newest run that appeared after
  dispatching, which could be someone else's. Each dispatch now carries a correlation id that is
  shown in the run name and matched exactly. Releases are also limited to one at a time
- **A heading inside a fenced code block or HTML comment in `[Unreleased]` is no longer read as a
  changelog section**, so an entry that shows a heading in an example cannot change the bump. An
  unclosed fence or comment is an error

### Changed

- **`npm run release` always releases from `main`.** The `RELEASE_BRANCH` environment override is
  gone, since the release workflow only runs on `main` anyway
- The `pre-commit` hook cleans up its snapshot directory when `TMPDIR` is a relative path

## [1.2.1] - 2026-10-31

### Fixed

- **`parse()` no longer takes quadratic time on a tag with a long run of name characters and no
  `=`.** The attribute regex retried from every offset in the run, so a ~100 KB tag could block the
  event loop for tens of seconds. Attributes are now read with a single linear scan that accepts
  exactly the same `name = "value"` / `name = 'value'` pairs
- **`parse()` no longer re-decodes accumulated text at every `<`.** Text interrupted by many
  comments, processing instructions, CDATA sections or child tags was re-trimmed and re-decoded
  each time, quadratic in the text length. Only the new text is processed now. This also fixes
  double decoding: `<a>&amp;lt;<!---->x</a>` now yields `&lt;x`, as it already did without the
  comment, rather than `<x`
- **Element and attribute names such as `__proto__`, `constructor` and `toString` are stored as
  ordinary own properties.** Previously `parse()` swapped the result's prototype for `__proto__`,
  dropped its value, or wrapped the inherited `constructor` or `toString` in an array, which could
  make consumers throw or misbehave. Duplicate detection now checks own properties only

### Changed

- **Replaced Prettier with [oxfmt](https://oxc.rs/docs/guide/usage/formatter.html) and added
  [oxlint](https://oxc.rs/docs/guide/usage/linter) as the project linter**, matching
  sf-formula-parser, soql-parser-js and simple-excel. Settings live in `.oxfmtrc.json` and
  `.oxlintrc.json`, with `npm run format`, `format:check`, `lint` and `lint:fix`. oxlint runs the
  `correctness`, `suspicious` and `perf` categories as errors
- **The `pre-commit` hook blocks a commit unless the whole codebase, as staged, is formatted and
  passes lint.** `npm install` wires it up by pointing `core.hooksPath` at `.githooks/`. Emergency
  bypass: `git commit --no-verify`
- **CI now gates on `format:check` and `lint`**, since the pre-commit hook can be bypassed
- Internal cleanups surfaced by oxlint, with no behaviour change: `addChild` moved to module scope
  so it is no longer recreated on every `parse()` call, and `parseAttributes` dropped a `coerce`
  parameter left unused since attribute values stopped being coerced in 1.1.0

## [1.2.0] - 2026-09-30

### Added

- `declaration` build option to prepend the `<?xml version="1.0" encoding="UTF-8"?>` declaration

## [1.1.1] - 2026-04-02

### Added

- Numeric XML entity support (`&#123;`, `&#x7B;`) in parser and attribute values
- Edge case resilience: extra closing tags no longer crash in non-strict mode
- Strict mode now throws on unexpected extra closing tags

### Fixed

- `String.fromCodePoint` crash on invalid numeric entities (e.g. `&#99999999999;`) — now falls back to raw text

## [1.1.0] - 2026-04-02

### Added

- `maxDepth` option to prevent OOM from deeply nested XML (default: 256)
- `strict` mode that throws on unclosed or mismatched tags
- Explicit `<!DOCTYPE>` skipping, including internal subsets

### Changed

- Attribute values are no longer coerced to numbers/booleans (always strings, matching XML spec and fast-xml-parser)
- `removeNSPrefix` now strips `xmlns` and `xmlns:*` declarations from output
- Builder: empty string produces open/close tags, `null` produces self-closing tags

### Fixed

- Text accumulation performance: scan ahead to next `<` instead of char-by-char append

## [1.0.0] - 2026-04-02

### Added

- XML parser with configurable options (trimValues, ignoreAttributes, removeNSPrefix, attributeNamePrefix, parseTagValue, processEntities)
- XML builder with configurable options (format, ignoreAttributes, attributeNamePrefix, indentBy)
- Full support for CDATA sections, comments, processing instructions, and self-closing tags
- Zero runtime dependencies
- 100% browser compatible

[Unreleased]: https://github.com/jetstreamapp/simple-xml/compare/1.3.0...HEAD
[1.3.0]: https://github.com/jetstreamapp/simple-xml/compare/1.2.1...1.3.0
[1.2.1]: https://github.com/jetstreamapp/simple-xml/compare/1.2.0...1.2.1
[1.2.0]: https://github.com/jetstreamapp/simple-xml/compare/1.1.1...1.2.0
[1.1.1]: https://github.com/jetstreamapp/simple-xml/compare/1.1.0...1.1.1
[1.1.0]: https://github.com/jetstreamapp/simple-xml/compare/1.0.0...1.1.0
[1.0.0]: https://github.com/jetstreamapp/simple-xml/releases/tag/1.0.0
