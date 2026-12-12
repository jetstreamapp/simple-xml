# @jetstreamapp/simple-xml

A minimal, zero-dependency XML parser and builder. Built as a lightweight replacement for `fast-xml-parser` when you only need simple XML parsing and building — no DTD, no schema validation, no streaming, no complex entity processing.

100% browser compatible. No Node.js APIs.

> Built with [Claude Code](https://claude.ai/claude-code)

## Why?

- **Zero dependencies** — nothing to audit, nothing to break
- **Tiny footprint** — ~600 lines of code total
- **Browser compatible** — works anywhere JavaScript runs
- **Fast-xml-parser compatible output** — same object shape, drop-in replacement for simple use cases

## Installation

```bash
npm install @jetstreamapp/simple-xml
```

## Quick Start

```typescript
import { parse, build } from '@jetstreamapp/simple-xml';

// Parse XML to a JavaScript object
const result = parse('<root><name>hello</name><count>42</count></root>');
// { root: { name: 'hello', count: 42 } }

// Build XML from a JavaScript object
const xml = build({ root: { name: 'hello', count: 42 } });
// '<root><name>hello</name><count>42</count></root>'
```

## API

### `parse(xml: string, options?: ParseOptions): Record<string, unknown>`

Parses an XML string into a JavaScript object.

```typescript
const result = parse(soapResponse, {
  trimValues: true,
  ignoreAttributes: false,
  removeNSPrefix: true,
  attributeNamePrefix: '@_',
  processEntities: false,
});
```

#### ParseOptions

| Option                | Type      | Default | Description                                                      |
| --------------------- | --------- | ------- | ---------------------------------------------------------------- |
| `trimValues`          | `boolean` | `true`  | Trim whitespace from text content                                |
| `ignoreAttributes`    | `boolean` | `false` | Skip attributes entirely                                         |
| `removeNSPrefix`      | `boolean` | `false` | Strip namespace prefixes (`soap:Body` → `Body`)                  |
| `attributeNamePrefix` | `string`  | `'@_'`  | Prefix prepended to attribute names in the output object         |
| `parseTagValue`       | `boolean` | `true`  | Coerce numeric/boolean text values to their JS types (see below) |
| `processEntities`     | `boolean` | `true`  | Decode XML entities (`&amp;` → `&`, `&lt;` → `<`, etc.)          |
| `maxDepth`            | `number`  | `256`   | Maximum nesting depth allowed. Throws if exceeded                |
| `strict`              | `boolean` | `false` | Throw on malformed XML (see below)                               |

**`parseTagValue`** turns `true`/`false` and decimal or `0x` hexadecimal text into booleans and
numbers, so `<v>007</v>` is `7` and `<v>50.0</v>` is `50`. An integer outside
`Number.MAX_SAFE_INTEGER` stays a string, because converting it would change its digits. If a value
is an identifier rather than a quantity - an account number, a zip code, a version - set
`parseTagValue: false` and convert the fields you know to be numeric yourself.

**`strict`** is off by default: the parser then recovers from malformed input by skipping what it
cannot read and returning what it has, which suits trusted, machine-generated XML. With
`strict: true` it throws instead on:

- unclosed, mismatched or extra closing tags (names are compared as written, before
  `removeNSPrefix` is applied)
- an unterminated comment, CDATA section, processing instruction, DOCTYPE or tag
- more than one root element, no root element, or text outside the root element
- invalid tag or attribute names, and malformed or duplicate attributes

### `build(obj: Record<string, unknown>, options?: BuildOptions): string`

Builds an XML string from a JavaScript object.

```typescript
const xml = build(
  {
    Package: {
      '@xmlns': 'http://soap.sforce.com/2006/04/metadata',
      types: [{ members: ['MyClass', 'OtherClass'], name: 'ApexClass' }],
      version: '50.0',
    },
  },
  { format: true, ignoreAttributes: false, attributeNamePrefix: '@' },
);
```

#### BuildOptions

| Option                | Type      | Default | Description                                                    |
| --------------------- | --------- | ------- | -------------------------------------------------------------- |
| `format`              | `boolean` | `false` | Pretty-print with indentation                                  |
| `ignoreAttributes`    | `boolean` | `false` | Skip attributes when building XML                              |
| `attributeNamePrefix` | `string`  | `'@_'`  | Prefix used to identify attribute keys in the input object     |
| `indentBy`            | `string`  | `'  '`  | Indentation string used when `format` is `true`                |
| `declaration`         | `boolean` | `false` | Prepend `<?xml version="1.0" encoding="UTF-8"?>` and a newline |
| `maxDepth`            | `number`  | `256`   | Maximum nesting depth allowed. Throws if exceeded              |

Text and attribute values are escaped. Element and attribute names cannot be escaped, so `build()`
throws on a key that is not a valid XML name rather than writing it into the markup, and on an
`indentBy` that is not whitespace. It also throws on a circular reference.

## Output Shape

The parser produces the same object shape as `fast-xml-parser`:

- **Single child element** → value directly on parent: `{ parent: { child: 'value' } }`
- **Multiple same-name children** → array: `{ parent: { item: ['a', 'b', 'c'] } }`
- **Attributes** → prefixed keys: `{ element: { '@_id': '1', '#text': 'content' } }`
- **Text-only leaf** → string/number/boolean value: `{ element: 'hello' }`
- **Empty/self-closing** → empty string: `{ element: '' }`

## Supported XML Features

- Elements, attributes, text content
- Namespace prefix stripping
- CDATA sections
- Comments (skipped)
- Processing instructions (skipped)
- Self-closing tags
- XML declaration (skipped)
- XML entities: named (`&amp;`, `&lt;`, `&gt;`, `&quot;`, `&apos;`) and numeric (`&#123;`, `&#x7B;`)

## Untrusted input

- **Use `strict: true`** when the document comes from somewhere you do not control. The default
  mode is lenient by design and will return a partial result for a truncated or malformed document.
- **Strict mode is not a validator.** It rejects the malformed input listed above, but it does not
  check a DTD or schema, resolve namespaces, or reject every document a conforming XML processor
  would. Do not rely on it to agree with another parser about a security decision, such as checking
  a signed document with one parser and reading it with another.
- **Limit the input size before calling `parse()`.** Parsing is synchronous and takes time and
  memory proportional to the input. `maxDepth` bounds nesting, not size: a large, shallow document
  is parsed in full. Cap the request body or file size at whatever your application expects.
- **DTDs are skipped, not processed**, so there are no external entities and no entity expansion.
- **Do not build element or attribute names from untrusted input** without an allowlist. `build()`
  rejects names that are not well-formed, but a well-formed name the receiver gives meaning to is
  still injection.

## License

[MIT](LICENSE.txt)
