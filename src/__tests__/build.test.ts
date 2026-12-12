import { describe, it, expect } from 'vitest';
import { build } from '../build.js';
import { parse } from '../parse.js';

/** `levels` objects nested inside one another, as `{ a: { a: ... 'leaf' } }` */
function nested(levels: number): Record<string, unknown> {
  let value: unknown = 'leaf';
  for (let n = 0; n < levels; n++) value = { a: value };
  return value as Record<string, unknown>;
}

describe('build', () => {
  describe('basic building', () => {
    it('builds a simple element', () => {
      expect(build({ root: 'hello' })).toBe('<root>hello</root>');
    });

    it('builds nested elements', () => {
      expect(build({ root: { child: 'value' } })).toBe('<root><child>value</child></root>');
    });

    it('builds deeply nested elements', () => {
      expect(build({ a: { b: { c: 'deep' } } })).toBe('<a><b><c>deep</c></b></a>');
    });

    it('builds arrays as repeated elements', () => {
      expect(build({ root: { item: ['a', 'b', 'c'] } })).toBe('<root><item>a</item><item>b</item><item>c</item></root>');
    });

    it('builds empty string as open/close tags', () => {
      expect(build({ root: { empty: '' } })).toBe('<root><empty></empty></root>');
    });

    it('builds null as self-closing tag', () => {
      expect(build({ root: { nullField: null, version: '1.0' } })).toBe('<root><nullField/><version>1.0</version></root>');
    });

    it('skips undefined values', () => {
      expect(build({ root: { undef: undefined, kept: 'val' } })).toBe('<root><kept>val</kept></root>');
    });

    it('builds numeric values', () => {
      expect(build({ root: { num: 42 } })).toBe('<root><num>42</num></root>');
    });

    it('builds boolean values', () => {
      expect(build({ root: { flag: true } })).toBe('<root><flag>true</flag></root>');
    });
  });

  describe('attributes', () => {
    it('builds attributes with default prefix', () => {
      expect(build({ root: { '@_id': '1', child: 'val' } })).toBe('<root id="1"><child>val</child></root>');
    });

    it('builds attributes with custom prefix', () => {
      expect(build({ root: { '@id': '1', child: 'val' } }, { attributeNamePrefix: '@' })).toBe('<root id="1"><child>val</child></root>');
    });

    it('ignores attributes when ignoreAttributes is true', () => {
      expect(build({ root: { '@_id': '1', child: 'val' } }, { ignoreAttributes: true })).toBe('<root><child>val</child></root>');
    });

    it('builds #text content alongside attributes', () => {
      expect(build({ root: { '@_id': '1', '#text': 'hello' } })).toBe('<root id="1">hello</root>');
    });
  });

  describe('pretty printing', () => {
    it('formats with indentation', () => {
      const result = build({ root: { child: 'value' } }, { format: true });
      expect(result).toBe('<root>\n  <child>value</child>\n</root>\n');
    });

    it('formats nested elements', () => {
      const result = build({ root: { a: { b: 'val' } } }, { format: true });
      expect(result).toBe('<root>\n  <a>\n    <b>val</b>\n  </a>\n</root>\n');
    });

    it('formats arrays', () => {
      const result = build({ root: { item: ['a', 'b'] } }, { format: true });
      expect(result).toBe('<root>\n  <item>a</item>\n  <item>b</item>\n</root>\n');
    });

    it('uses custom indent string', () => {
      const result = build({ root: { child: 'val' } }, { format: true, indentBy: '\t' });
      expect(result).toBe('<root>\n\t<child>val</child>\n</root>\n');
    });
  });

  describe('xml declaration', () => {
    it('omits the declaration by default', () => {
      expect(build({ root: 'hello' })).toBe('<root>hello</root>');
    });

    it('prepends the declaration followed by a newline', () => {
      expect(build({ root: 'hello' }, { declaration: true })).toBe('<?xml version="1.0" encoding="UTF-8"?>\n<root>hello</root>');
    });

    it('prepends the declaration when pretty printing', () => {
      expect(build({ root: { child: 'value' } }, { declaration: true, format: true })).toBe(
        ['<?xml version="1.0" encoding="UTF-8"?>', '<root>', '  <child>value</child>', '</root>', ''].join('\n'),
      );
    });

    it('does not break parsing of the output', () => {
      const xml = build({ root: { child: 'value' } }, { declaration: true });
      expect(parse(xml)).toEqual({ root: { child: 'value' } });
    });
  });

  describe('XML escaping', () => {
    it('escapes special characters in text content', () => {
      expect(build({ root: 'a & b < c > d' })).toBe('<root>a &amp; b &lt; c &gt; d</root>');
    });

    it('escapes special characters in attribute values', () => {
      expect(build({ root: { '@_title': 'a & "b"' } })).toBe('<root title="a &amp; &quot;b&quot;"/>');
    });
  });

  describe('Salesforce package manifest (real-world use case)', () => {
    it('builds a package.xml manifest', () => {
      const result = build(
        {
          Package: {
            '@xmlns': 'http://soap.sforce.com/2006/04/metadata',
            types: [
              {
                members: ['MyClass', 'OtherClass'],
                name: 'ApexClass',
              },
              {
                members: 'MyTrigger',
                name: 'ApexTrigger',
              },
            ],
            version: '50.0',
          },
        },
        { format: true, ignoreAttributes: false, attributeNamePrefix: '@' },
      );

      expect(result).toContain('<Package xmlns="http://soap.sforce.com/2006/04/metadata">');
      expect(result).toContain('<name>ApexClass</name>');
      expect(result).toContain('<members>MyClass</members>');
      expect(result).toContain('<members>OtherClass</members>');
      expect(result).toContain('<members>MyTrigger</members>');
      expect(result).toContain('<name>ApexTrigger</name>');
      expect(result).toContain('<version>50.0</version>');
    });
  });

  describe('builder edge cases', () => {
    it('builds elements with special characters in text that need escaping', () => {
      expect(build({ root: 'Tom & Jerry <"friends">' })).toBe('<root>Tom &amp; Jerry &lt;&quot;friends&quot;&gt;</root>');
    });

    it('handles deeply nested objects', () => {
      const deep = { a: { b: { c: { d: { e: 'val' } } } } };
      expect(build(deep)).toBe('<a><b><c><d><e>val</e></d></c></b></a>');
    });

    it('handles arrays of objects with mixed content', () => {
      const obj = {
        root: {
          item: [{ '@_id': '1', '#text': 'first' }, { '@_id': '2', child: 'nested' }, 'plain'],
        },
      };
      const result = build(obj);
      expect(result).toContain('<item id="1">first</item>');
      expect(result).toContain('<item id="2"><child>nested</child></item>');
      expect(result).toContain('<item>plain</item>');
    });

    it('handles numeric zero values', () => {
      expect(build({ root: { count: 0 } })).toBe('<root><count>0</count></root>');
    });

    it('handles false boolean values', () => {
      expect(build({ root: { flag: false } })).toBe('<root><flag>false</flag></root>');
    });

    it('handles empty object as self-closing', () => {
      expect(build({ root: {} })).toBe('<root/>');
    });

    it('handles empty array (no output for key)', () => {
      expect(build({ root: { items: [] } })).toBe('<root></root>');
    });
  });

  describe('round-trip', () => {
    it('parse -> build -> parse produces equivalent structure', () => {
      const xml = '<root><items><item id="1">first</item><item id="2">second</item></items></root>';
      const parsed1 = parse(xml);
      const built = build(parsed1);
      const parsed2 = parse(built);
      expect(parsed2).toEqual(parsed1);
    });
  });

  describe('name validation', () => {
    it.each(['a b="1"', 'a><injected/', 'a/', '', '1a', 'a"b', '?xml', 'a\nb'])('rejects the element name %j', name => {
      expect(() => build({ [name]: 'x' })).toThrow(`Invalid XML element name: ${JSON.stringify(name)}`);
      expect(() => build({ root: { [name]: null } })).toThrow('Invalid XML element name');
      expect(() => build({ root: { [name]: [{ a: 1 }] } })).toThrow('Invalid XML element name');
    });

    it.each(['x="1" y', 'x"', '', 'on load', 'x>'])('rejects the attribute name %j', name => {
      expect(() => build({ a: { [`@_${name}`]: 'v' } })).toThrow(`Invalid XML attribute name: ${JSON.stringify(name)}`);
    });

    it('does not check attribute names that are being ignored', () => {
      expect(build({ a: { '@_x y': 'v' } }, { ignoreAttributes: true })).toBe('<a/>');
    });

    it('accepts qualified, dotted, hyphenated and non-ASCII names', () => {
      expect(build({ 'soap:Body': { '@_xmlns:xsi': 'u', '@_xml:lang': 'en', 'a-b.c_1': 1, élément: 2 } })).toBe(
        '<soap:Body xmlns:xsi="u" xml:lang="en"><a-b.c_1>1</a-b.c_1><élément>2</élément></soap:Body>',
      );
    });
  });

  describe('indentBy validation', () => {
    it('accepts whitespace', () => {
      expect(build({ a: { b: 1 } }, { format: true, indentBy: '\t' })).toBe('<a>\n\t<b>1</b>\n</a>\n');
    });

    it('rejects anything else', () => {
      expect(() => build({ a: { b: 1 } }, { format: true, indentBy: '<x/>' })).toThrow('indentBy must contain only whitespace');
      expect(() => build({ a: 1 }, { indentBy: '--' })).toThrow('indentBy must contain only whitespace');
    });
  });

  describe('cycles and depth', () => {
    it('throws on a circular object instead of overflowing the stack', () => {
      const node: Record<string, unknown> = { name: 'x' };
      node.self = node;
      expect(() => build({ root: node })).toThrow('Circular reference');
    });

    it('throws on a circular array', () => {
      const list: unknown[] = [];
      list.push(list);
      expect(() => build({ root: list })).toThrow('Circular reference');
    });

    it('allows the same object to appear more than once when it is not its own ancestor', () => {
      const shared = { v: 1 };
      expect(build({ root: { a: shared, b: shared, c: [shared, shared] } })).toBe(
        '<root><a><v>1</v></a><b><v>1</v></b><c><v>1</v></c><c><v>1</v></c></root>',
      );
    });

    it('builds anything parse() accepts by default', () => {
      const xml = '<a>'.repeat(256) + 'leaf' + '</a>'.repeat(256);
      expect(build(parse(xml))).toBe(xml);
    });

    it('throws past the default depth of 256', () => {
      expect(() => build(nested(300))).toThrow('Maximum nesting depth of 256 exceeded');
    });

    it('honours a custom maxDepth', () => {
      expect(() => build(nested(10), { maxDepth: 5 })).toThrow('Maximum nesting depth of 5 exceeded');
      expect(() => build(nested(300), { maxDepth: 500 })).not.toThrow();
    });

    it('counts paired elements including text and array items, but skips self-closing tags', () => {
      for (const b of ['x', { '#text': 'x' }, ['x'], { c: null }]) {
        const input = { a: { b } };
        expect(() => build(input, { maxDepth: 1 })).toThrow('Maximum nesting depth of 1 exceeded');
        expect(() => build(input, { maxDepth: 2 })).not.toThrow();
      }
      expect(build({ a: { b: [null, {}] } }, { maxDepth: 1 })).toBe('<a><b/><b/></a>');
    });

    it('bounds arrays nested directly in arrays', () => {
      let value: unknown = 'leaf';
      for (let n = 0; n < 5000; n++) value = [value];
      expect(() => build({ a: value })).toThrow('Maximum nesting depth of 256 exceeded');
    });
  });
});
