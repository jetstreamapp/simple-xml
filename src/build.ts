import { isValidName } from './names.js';
import type { BuildOptions } from './types.js';

const ESCAPE_MAP: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&apos;',
};

const ESCAPE_RE = /[&<>"']/g;

// The `S` production of XML 1.0: space, tab, carriage return and line feed
const XML_WHITESPACE_RE = /^[ \t\r\n]*$/;

const XML_DECLARATION = '<?xml version="1.0" encoding="UTF-8"?>\n';

function escapeXml(str: string): string {
  return str.replace(ESCAPE_RE, ch => ESCAPE_MAP[ch] || ch);
}

export function build(obj: Record<string, unknown>, options?: BuildOptions): string {
  const format = options?.format ?? false;
  const ignoreAttributes = options?.ignoreAttributes ?? false;
  const attrPrefix = options?.attributeNamePrefix ?? '@_';
  const indentBy = options?.indentBy ?? '  ';
  const maxDepth = options?.maxDepth ?? 256;

  // Written between tags as-is, so anything other than whitespace would be injected markup or text
  if (!XML_WHITESPACE_RE.test(indentBy)) {
    throw new Error('indentBy must contain only whitespace (spaces, tabs, carriage returns, line feeds)');
  }

  const parts: string[] = [];
  // Names are written into the markup verbatim - there is no way to escape one - so a key such as
  // `a b="1"` or `x><injected/` would add attributes or elements of its own. Reject instead.
  // Valid names are remembered so an array of ten thousand records checks each key once.
  const validNames = new Set<string>();
  // Arrays and objects on the path from the root to the value being written, to detect cycles
  const ancestors = new Set<object>();

  function assertName(name: string, kind: 'element' | 'attribute'): void {
    if (validNames.has(name)) return;
    if (!isValidName(name)) {
      throw new Error(`Invalid XML ${kind} name: ${JSON.stringify(name)}`);
    }
    validNames.add(name);
  }

  function enter(value: object): void {
    if (ancestors.has(value)) {
      throw new Error('Circular reference: cannot build XML from a value that contains itself');
    }
    ancestors.add(value);
  }

  function checkDepth(level: number): void {
    if (level > maxDepth) {
      throw new Error(`Maximum nesting depth of ${maxDepth} exceeded`);
    }
  }

  // `depth` is the element depth, used for indentation. `level` is checked against `maxDepth` and
  // also counts an array nested directly in an array, which adds recursion without adding depth.
  function serialize(key: string, value: unknown, depth: number, level: number): void {
    if (value === undefined) return;

    if (Array.isArray(value)) {
      checkDepth(level);
      enter(value);
      for (const item of value) {
        serialize(key, item, depth, Array.isArray(item) ? level + 1 : level);
      }
      ancestors.delete(value);
      return;
    }

    assertName(key, 'element');

    const indent = format ? indentBy.repeat(depth) : '';
    const nl = format ? '\n' : '';

    if (value === null) {
      parts.push(`${indent}<${key}/>${nl}`);
      return;
    }

    if (typeof value === 'object') {
      enter(value);
      const record = value as Record<string, unknown>;
      const attrParts: string[] = [];
      const childEntries: [string, unknown][] = [];
      let textContent: string | undefined;

      for (const [k, v] of Object.entries(record)) {
        if (k.startsWith(attrPrefix)) {
          if (!ignoreAttributes) {
            const attrName = k.slice(attrPrefix.length);
            assertName(attrName, 'attribute');
            attrParts.push(` ${attrName}="${escapeXml(String(v))}"`);
          }
        } else if (k === '#text') {
          textContent = String(v);
        } else {
          childEntries.push([k, v]);
        }
      }

      const attrStr = attrParts.join('');
      if (childEntries.length || textContent !== undefined) checkDepth(level + 1);

      if (childEntries.length === 0 && textContent === undefined) {
        // Self-closing tag
        parts.push(`${indent}<${key}${attrStr}/>${nl}`);
      } else if (childEntries.length === 0 && textContent !== undefined) {
        // Tag with only text content
        parts.push(`${indent}<${key}${attrStr}>${escapeXml(textContent)}</${key}>${nl}`);
      } else {
        // Tag with children
        parts.push(`${indent}<${key}${attrStr}>${nl}`);
        if (textContent !== undefined) {
          parts.push(`${format ? indentBy.repeat(depth + 1) : ''}${escapeXml(textContent)}${nl}`);
        }
        for (const [childKey, childVal] of childEntries) {
          serialize(childKey, childVal, depth + 1, level + 1);
        }
        parts.push(`${indent}</${key}>${nl}`);
      }
      ancestors.delete(value);
    } else {
      // Primitive value
      checkDepth(level + 1);
      const str = String(value);
      parts.push(`${indent}<${key}>${escapeXml(str)}</${key}>${nl}`);
    }
  }

  for (const [key, value] of Object.entries(obj)) {
    serialize(key, value, 0, 0);
  }

  const xml = parts.join('');
  return options?.declaration ? XML_DECLARATION + xml : xml;
}
