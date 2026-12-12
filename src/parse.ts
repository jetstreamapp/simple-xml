import { isValidName } from './names.js';
import type { ParseOptions } from './types.js';

const ENTITY_MAP: Record<string, string> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&apos;': "'",
};

const ENTITY_RE = /&(?:amp|lt|gt|quot|apos|#x[0-9a-fA-F]+|#[0-9]+);/g;

function decodeEntities(str: string): string {
  return str.replace(ENTITY_RE, match => {
    if (match in ENTITY_MAP) return ENTITY_MAP[match]!;
    try {
      if (match.startsWith('&#x')) return String.fromCodePoint(parseInt(match.slice(3, -1), 16));
      if (match.startsWith('&#')) return String.fromCodePoint(parseInt(match.slice(2, -1), 10));
    } catch {
      return match;
    }
    return match;
  });
}

function removeNS(name: string): string {
  const idx = name.indexOf(':');
  return idx >= 0 ? name.slice(idx + 1) : name;
}

// Decimal with an optional sign, fraction and exponent, or `0x` hexadecimal. `Number()` alone also
// accepts binary (`0b101`), octal (`0o17`) and whitespace-only strings, none of which are numbers
// in an XML document.
const DECIMAL_RE = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;
const INTEGER_RE = /^[+-]?\d+$/;
const HEX_RE = /^0x[0-9a-f]+$/i;

function parseValue(val: string, coerce: boolean): string | number | boolean {
  if (!coerce) return val;
  if (val === 'true') return true;
  if (val === 'false') return false;
  const trimmed = val.trim();
  const isHex = HEX_RE.test(trimmed);
  if (!isHex && !DECIMAL_RE.test(trimmed)) return val;
  const n = Number(trimmed);
  if (!Number.isFinite(n)) return val;
  // An integer past 2^53 no longer has a number of its own: 9007199254740993 and 9007199254740992
  // are the same double. Keep it as a string rather than silently merging distinct identifiers.
  if ((isHex || INTEGER_RE.test(trimmed)) && !Number.isSafeInteger(n)) return val;
  return n;
}

// Define the key as an own data property. A plain `obj[key] = value` would run the inherited
// `__proto__` setter for a document-controlled key, swapping the prototype (or silently dropping
// the value) instead of storing it.
function setOwn(obj: Record<string, unknown>, key: string, value: unknown): void {
  Object.defineProperty(obj, key, { value, writable: true, enumerable: true, configurable: true });
}

function addChild(parent: Record<string, unknown>, key: string, value: unknown): void {
  // Own properties only: `key in parent` is also true for inherited names such as `constructor`,
  // `toString` and `__proto__`, which would be wrapped into an array instead of stored.
  if (Object.hasOwn(parent, key)) {
    const existing = parent[key];
    if (Array.isArray(existing)) {
      existing.push(value);
    } else {
      setOwn(parent, key, [existing, value]);
    }
  } else {
    setOwn(parent, key, value);
  }
}

interface StackEntry {
  /** The key the element is stored under: the name with its namespace prefix removed if asked. */
  tagName: string;
  /** The name exactly as written in the opening tag, which the closing tag has to repeat. */
  rawTagName: string;
  children: Record<string, unknown>;
  /** Text already trimmed and entity-decoded. */
  textContent: string;
  /** Raw text seen since the last flush, not yet trimmed or decoded. */
  pendingText: string;
}

export function parse(xml: string, options?: ParseOptions): Record<string, unknown> {
  const trimValues = options?.trimValues ?? true;
  const ignoreAttributes = options?.ignoreAttributes ?? false;
  const rmNSPrefix = options?.removeNSPrefix ?? false;
  const attrPrefix = options?.attributeNamePrefix ?? '@_';
  const parseTagVal = options?.parseTagValue ?? true;
  const processEnt = options?.processEntities ?? true;
  const maxDepth = options?.maxDepth ?? 256;
  const strict = options?.strict ?? false;

  const len = xml.length;
  let i = 0;

  const root: Record<string, unknown> = {};
  const stack: StackEntry[] = [{ tagName: '', rawTagName: '', children: root, textContent: '', pendingText: '' }];
  // Strict mode only: whether the document element has been opened yet
  let rootSeen = false;

  function current(): StackEntry {
    return stack[stack.length - 1]!;
  }

  // Each markup token flushes the previous run, so only one CDATA prefix can be pending.
  let pendingCdata = '';

  // Move the raw text seen since the last flush into `textContent`, trimmed and decoded. Only the
  // new text is processed, so the cost stays linear however many comments, processing
  // instructions or child tags interrupt a long run of text.
  function flushText(entry: StackEntry): void {
    let text = entry.pendingText;
    if (pendingCdata) {
      // CDATA and the ordinary text after it share a trimming boundary. Only the latter
      // goes through entity decoding.
      if (trimValues && !text.trim()) pendingCdata = pendingCdata.trimEnd();
      entry.textContent += pendingCdata;
      pendingCdata = '';
    }
    if (!text) return;
    entry.pendingText = '';
    if (strict && stack.length === 1 && text.trim() !== '') {
      throw new Error('Text is not allowed outside the root element');
    }
    if (trimValues) text = entry.textContent === '' ? text.trim() : text.trimEnd();
    if (processEnt) text = decodeEntities(text);
    // Text will be set as the value when the tag closes, unless there are also child elements
    if (text) entry.textContent += text;
  }

  while (i < len) {
    if (xml[i] === '<') {
      flushText(current());

      // Check what kind of tag
      if (xml.startsWith('<!--', i)) {
        // Comment — skip to -->
        const end = xml.indexOf('-->', i + 4);
        if (end === -1) {
          if (strict) throw new Error('Unterminated comment');
          break;
        }
        i = end + 3;
        continue;
      }

      if (xml.startsWith('<?', i)) {
        // Processing instruction — skip to ?>
        const end = xml.indexOf('?>', i + 2);
        if (end === -1) {
          if (strict) throw new Error('Unterminated processing instruction');
          break;
        }
        i = end + 2;
        continue;
      }

      if (xml.startsWith('<!DOCTYPE', i)) {
        // DOCTYPE — skip entirely, handling internal subset brackets
        let j = i + 9;
        let bracketDepth = 0;
        while (j < len) {
          const ch = xml[j]!;
          if (ch === '"' || ch === "'" || xml.startsWith('<!--', j) || xml.startsWith('<?', j)) {
            const terminator = ch === '<' ? (xml[j + 1] === '!' ? '-->' : '?>') : ch;
            const end = xml.indexOf(terminator, j + 1);
            j = end === -1 ? len : end + terminator.length;
            continue;
          }
          if (ch === '[') {
            bracketDepth++;
          } else if (xml[j] === ']') {
            bracketDepth--;
          } else if (xml[j] === '>' && bracketDepth === 0) {
            break;
          }
          j++;
        }
        if (strict && j >= len) throw new Error('Unterminated DOCTYPE');
        i = j + 1;
        continue;
      }

      if (xml.startsWith('<![CDATA[', i)) {
        // CDATA section
        const end = xml.indexOf(']]>', i + 9);
        if (end === -1) {
          if (strict) throw new Error('Unterminated CDATA section');
          break;
        }
        if (strict && stack.length === 1) {
          throw new Error('CDATA is not allowed outside the root element');
        }
        // CDATA is literal: `&lt;` inside it is those four characters, not `<`. The text before it
        // was flushed above. Keep the literal prefix separate until the next flush.
        pendingCdata = xml.slice(i + 9, end);
        i = end + 3;
        continue;
      }

      if (xml.startsWith('</', i)) {
        // Closing tag
        const end = xml.indexOf('>', i + 2);
        if (end === -1) {
          if (strict) throw new Error('Unterminated closing tag');
          break;
        }

        // Guard against extra closing tags that would pop the root sentinel
        if (stack.length <= 1) {
          if (strict) {
            let closingName = xml.slice(i + 2, end).trim();
            if (rmNSPrefix) closingName = removeNS(closingName);
            throw new Error(`Unexpected closing tag </${closingName}>`);
          }
          i = end + 1;
          continue;
        }

        if (strict) {
          // Compared as written, before any prefix is removed: with removeNSPrefix, `<a:x>` and
          // `</b:x>` share a key but are not the same element.
          const closingName = xml.slice(i + 2, end).trimEnd();
          const open = stack[stack.length - 1]!;
          if (closingName !== open.rawTagName) {
            const sameKey = rmNSPrefix && removeNS(closingName) === open.tagName;
            const expected = sameKey || !rmNSPrefix ? open.rawTagName : open.tagName;
            const found = sameKey || !rmNSPrefix ? closingName : removeNS(closingName);
            throw new Error(`Mismatched closing tag: expected </${expected}> but found </${found}>`);
          }
        }

        const entry = stack.pop()!;
        // Decoding can introduce leading or trailing whitespace (e.g. `&#32;`), so trim the result
        if (trimValues && entry.textContent) entry.textContent = entry.textContent.trim();
        const parent = current();
        const childKeys = Object.keys(entry.children);

        let value: unknown;
        if (childKeys.length === 0) {
          // Leaf node — text content or empty string
          value = entry.textContent !== '' ? parseValue(entry.textContent, parseTagVal) : '';
        } else {
          // Node with children
          value = entry.children;
          if (entry.textContent !== '') {
            // Mixed content: add text as #text
            setOwn(value as Record<string, unknown>, '#text', parseValue(entry.textContent, parseTagVal));
          }
        }

        addChild(parent.children, entry.tagName, value);
        i = end + 1;
        continue;
      }

      // Opening tag
      const tagEnd = findTagEnd(xml, i + 1);
      if (tagEnd === -1) {
        if (strict) throw new Error('Unterminated opening tag');
        break;
      }

      const selfClosing = xml[tagEnd - 1] === '/';
      const tagContent = xml.slice(i + 1, selfClosing ? tagEnd - 1 : tagEnd);

      // Extract tag name and attributes
      const spaceIdx = tagContent.search(/[\s/]/);
      let rawTagName: string;
      let attrString: string;
      if (spaceIdx === -1) {
        rawTagName = tagContent;
        attrString = '';
      } else {
        rawTagName = tagContent.slice(0, spaceIdx);
        attrString = tagContent.slice(spaceIdx);
      }

      const tagName = rmNSPrefix ? removeNS(rawTagName) : rawTagName;

      if (strict) {
        if (!isValidName(rawTagName)) {
          throw new Error(`Invalid tag name: ${JSON.stringify(rawTagName)}`);
        }
        if (stack.length === 1) {
          if (rootSeen) throw new Error(`Multiple root elements: unexpected <${rawTagName}> after the root element closed`);
          rootSeen = true;
        }
      }

      // Parse attributes
      const attrs: Record<string, unknown> = {};
      // Strict mode checks the attributes even when they are being ignored
      if (attrString && (strict || !ignoreAttributes)) {
        parseAttributes(attrString, ignoreAttributes ? null : attrs, attrPrefix, rmNSPrefix, processEnt, strict);
      }

      if (selfClosing) {
        // Self-closing: add immediately
        const value = Object.keys(attrs).length > 0 ? attrs : '';
        addChild(current().children, tagName, value);
      } else {
        // Push onto stack
        if (stack.length > maxDepth) {
          throw new Error(`Maximum nesting depth of ${maxDepth} exceeded`);
        }
        stack.push({ tagName, rawTagName, children: attrs, textContent: '', pendingText: '' });
      }

      i = tagEnd + 1;
      continue;
    }

    // Text content — scan ahead to next '<' instead of char-by-char
    const nextTag = xml.indexOf('<', i);
    if (nextTag === -1) {
      current().pendingText += xml.slice(i);
      i = len;
    } else {
      current().pendingText += xml.slice(i, nextTag);
      i = nextTag;
    }
  }

  if (strict) {
    // Text after the last tag is never followed by a `<`, so it has not been checked yet
    flushText(current());
  }

  if (strict && stack.length > 1) {
    const unclosed = stack
      .slice(1)
      .map(e => e.tagName)
      // Reverses the fresh array from map(), so nothing shared is mutated. toReversed() is ES2023,
      // which esbuild does not polyfill for the ES2022 target.
      // oxlint-disable-next-line unicorn/no-array-reverse
      .reverse()
      .join(', ');
    throw new Error(`Unclosed tag(s): ${unclosed}`);
  }

  if (strict && !rootSeen) {
    throw new Error('No root element found');
  }

  return root;
}

function findTagEnd(xml: string, start: number): number {
  let inQuote: string | null = null;
  for (let i = start; i < xml.length; i++) {
    const ch = xml[i];
    if (inQuote) {
      if (ch === inQuote) inQuote = null;
    } else if (ch === '"' || ch === "'") {
      inQuote = ch;
    } else if (ch === '>') {
      return i;
    }
  }
  return -1;
}

const SPACE_RE = /\s/;

function isSpace(ch: string): boolean {
  return SPACE_RE.test(ch);
}

// Single left-to-right scan for `name = "value"` / `name = 'value'` pairs. This replaces the regex
// /([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g, which retried from every offset inside a long run of
// name characters with no `=` and so took quadratic time. When a name has no valid `= "value"`
// after it, every suffix of that name fails identically, so the scan resumes after the name.
//
// Anything that is not such a pair is skipped, or in strict mode rejected, along with invalid and
// repeated names. `attrs` is null when attributes are only being checked, not collected.
function parseAttributes(
  str: string,
  attrs: Record<string, unknown> | null,
  prefix: string,
  rmNS: boolean,
  processEnt: boolean,
  strict: boolean,
): void {
  const len = str.length;
  const seen = strict ? new Set<string>() : null;
  let i = 0;
  while (i < len) {
    const ch = str[i]!;
    if (isSpace(ch)) {
      i++;
      continue;
    }
    if (ch === '=') {
      if (strict) throw new Error('Malformed attribute: "=" without an attribute name');
      i++;
      continue;
    }
    if (strict && i > 0 && !isSpace(str[i - 1]!)) {
      throw new Error('Malformed attribute: whitespace is required between attributes');
    }

    const nameStart = i;
    while (i < len && str[i] !== '=' && !isSpace(str[i]!)) i++;
    const nameEnd = i;
    const rawName = str.slice(nameStart, nameEnd);

    let j = nameEnd;
    while (j < len && isSpace(str[j]!)) j++;
    if (str[j] !== '=') {
      if (strict) throw new Error(`Malformed attribute: ${JSON.stringify(rawName)} has no value`);
      continue;
    }
    j++;
    while (j < len && isSpace(str[j]!)) j++;
    const quote = str[j];
    if (quote !== '"' && quote !== "'") {
      if (strict) throw new Error(`Malformed attribute: the value of ${JSON.stringify(rawName)} is not quoted`);
      continue;
    }
    const close = str.indexOf(quote, j + 1);
    if (close === -1) {
      if (strict) throw new Error(`Malformed attribute: the value of ${JSON.stringify(rawName)} is not terminated`);
      continue;
    }

    let value = str.slice(j + 1, close);
    i = close + 1;
    if (seen) {
      if (!isValidName(rawName)) throw new Error(`Invalid attribute name: ${JSON.stringify(rawName)}`);
      if (seen.has(rawName)) throw new Error(`Duplicate attribute: ${JSON.stringify(rawName)}`);
      if (value.includes('<')) throw new Error(`Malformed attribute: the value of ${JSON.stringify(rawName)} contains "<"`);
      seen.add(rawName);
    }
    if (!attrs) continue;
    // When stripping namespace prefixes, drop xmlns and xmlns:* declarations entirely
    if (rmNS && (rawName === 'xmlns' || rawName.startsWith('xmlns:'))) continue;
    const name = rmNS ? removeNS(rawName) : rawName;
    if (processEnt) value = decodeEntities(value);
    // Attribute values are always strings — never coerce
    setOwn(attrs, prefix + name, value);
  }
}
