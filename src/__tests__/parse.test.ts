import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it, expect } from 'vitest';
import { build } from '../build.js';
import { parse } from '../parse.js';
import type { ParseOptions } from '../types.js';

const fixturesDir = dirname(fileURLToPath(import.meta.url));

function strict(xml: string, options: ParseOptions = {}): Record<string, unknown> {
  return parse(xml, { ...options, strict: true });
}

describe('parse', () => {
  describe('basic parsing', () => {
    it('parses a simple element with text content', () => {
      const result = parse('<root>hello</root>');
      expect(result).toEqual({ root: 'hello' });
    });

    it('parses nested elements', () => {
      const result = parse('<root><child>value</child></root>');
      expect(result).toEqual({ root: { child: 'value' } });
    });

    it('parses deeply nested elements', () => {
      const result = parse('<a><b><c>deep</c></b></a>');
      expect(result).toEqual({ a: { b: { c: 'deep' } } });
    });

    it('parses multiple children into an array', () => {
      const result = parse('<root><item>a</item><item>b</item><item>c</item></root>');
      expect(result).toEqual({ root: { item: ['a', 'b', 'c'] } });
    });

    it('parses self-closing tags', () => {
      const result = parse('<root><empty/></root>');
      expect(result).toEqual({ root: { empty: '' } });
    });

    it('parses empty elements', () => {
      const result = parse('<root><empty></empty></root>');
      expect(result).toEqual({ root: { empty: '' } });
    });

    it('handles XML declaration', () => {
      const result = parse('<?xml version="1.0" encoding="UTF-8"?><root>hello</root>');
      expect(result).toEqual({ root: 'hello' });
    });

    it('handles comments', () => {
      const result = parse('<root><!-- a comment --><child>val</child></root>');
      expect(result).toEqual({ root: { child: 'val' } });
    });

    it('handles CDATA sections', () => {
      const result = parse('<root><![CDATA[some <raw> content]]></root>');
      expect(result).toEqual({ root: 'some <raw> content' });
    });
  });

  describe('attributes', () => {
    it('parses attributes with default prefix', () => {
      const result = parse('<root id="1" name="test">value</root>');
      expect(result).toEqual({ root: { '#text': 'value', '@_id': '1', '@_name': 'test' } });
    });

    it('parses attributes on nested elements', () => {
      const result = parse('<root><child type="a">text</child></root>');
      expect(result).toEqual({ root: { child: { '#text': 'text', '@_type': 'a' } } });
    });

    it('parses self-closing tag with attributes', () => {
      const result = parse('<root><item id="1"/></root>');
      expect(result).toEqual({ root: { item: { '@_id': '1' } } });
    });

    it('ignores attributes when ignoreAttributes is true', () => {
      const result = parse('<root id="1"><child type="a">text</child></root>', {
        ignoreAttributes: true,
      });
      expect(result).toEqual({ root: { child: 'text' } });
    });

    it('uses custom attribute prefix', () => {
      const result = parse('<root id="1">text</root>', {
        attributeNamePrefix: '@',
      });
      expect(result).toEqual({ root: { '#text': 'text', '@id': '1' } });
    });

    it('handles attributes with single quotes', () => {
      const result = parse("<root id='42'>text</root>");
      expect(result).toEqual({ root: { '#text': 'text', '@_id': '42' } });
    });
  });

  describe('namespace handling', () => {
    it('removes namespace prefixes when enabled', () => {
      const result = parse('<soap:Envelope><soap:Body><sf:result>ok</sf:result></soap:Body></soap:Envelope>', { removeNSPrefix: true });
      expect(result).toEqual({ Envelope: { Body: { result: 'ok' } } });
    });

    it('preserves namespace prefixes by default', () => {
      const result = parse('<soap:Envelope><soap:Body>ok</soap:Body></soap:Envelope>');
      expect(result).toEqual({ 'soap:Envelope': { 'soap:Body': 'ok' } });
    });

    it('removes namespace prefix from attributes', () => {
      const result = parse('<root xmlns:sf="http://example.com" sf:id="1">text</root>', {
        removeNSPrefix: true,
      });
      // xmlns:sf is stripped entirely, sf:id -> removeNS -> id
      expect(result).toEqual({ root: { '#text': 'text', '@_id': '1' } });
    });
  });

  describe('trimValues', () => {
    it('trims whitespace by default', () => {
      const result = parse('<root>  hello  </root>');
      expect(result).toEqual({ root: 'hello' });
    });

    it('preserves whitespace when trimValues is false', () => {
      const result = parse('<root>  hello  </root>', { trimValues: false });
      expect(result).toEqual({ root: '  hello  ' });
    });
  });

  describe('parseTagValue', () => {
    it('coerces numbers by default', () => {
      const result = parse('<root><num>42</num><float>3.14</float></root>');
      expect(result).toEqual({ root: { num: 42, float: 3.14 } });
    });

    it('coerces booleans by default', () => {
      const result = parse('<root><a>true</a><b>false</b></root>');
      expect(result).toEqual({ root: { a: true, b: false } });
    });

    it('keeps values as strings when parseTagValue is false', () => {
      const result = parse('<root><num>42</num><bool>true</bool></root>', {
        parseTagValue: false,
      });
      expect(result).toEqual({ root: { num: '42', bool: 'true' } });
    });
  });

  describe('entity handling', () => {
    it('decodes entities by default', () => {
      const result = parse('<root>&amp; &lt; &gt; &quot; &apos;</root>');
      expect(result).toEqual({ root: '& < > " \'' });
    });

    it('leaves entities as-is when processEntities is false', () => {
      const result = parse('<root>&amp; &lt;</root>', { processEntities: false });
      expect(result).toEqual({ root: '&amp; &lt;' });
    });
  });

  describe('SOAP response parsing (real-world use case)', () => {
    it('parses a typical Salesforce SOAP response', () => {
      const xml = `<?xml version="1.0" encoding="UTF-8"?>
<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:sf="urn:partner.soap.sforce.com">
  <soapenv:Body>
    <sf:loginResponse>
      <sf:result>
        <sf:metadataServerUrl>https://example.salesforce.com/services/Soap/m/50.0/00D000000000000</sf:metadataServerUrl>
        <sf:passwordExpired>false</sf:passwordExpired>
        <sf:sandbox>true</sf:sandbox>
        <sf:serverUrl>https://example.salesforce.com/services/Soap/u/50.0/00D000000000000</sf:serverUrl>
        <sf:sessionId>ABC123!session.id.here</sf:sessionId>
        <sf:userId>005000000000000</sf:userId>
      </sf:result>
    </sf:loginResponse>
  </soapenv:Body>
</soapenv:Envelope>`;

      const result = parse(xml, {
        trimValues: true,
        ignoreAttributes: false,
        removeNSPrefix: true,
        attributeNamePrefix: '@_',
        processEntities: false,
      });

      const loginResult = (result as any).Envelope.Body.loginResponse.result;
      expect(loginResult.sessionId).toBe('ABC123!session.id.here');
      expect(loginResult.sandbox).toBe(true);
      expect(loginResult.passwordExpired).toBe(false);
    });
  });

  describe('package manifest parsing (real-world use case)', () => {
    it('parses a Salesforce package.xml manifest', () => {
      const xml = `<?xml version="1.0" encoding="UTF-8"?>
<Package xmlns="http://soap.sforce.com/2006/04/metadata">
  <types>
    <members>MyClass</members>
    <members>OtherClass</members>
    <name>ApexClass</name>
  </types>
  <types>
    <members>MyTrigger</members>
    <name>ApexTrigger</name>
  </types>
  <version>50.0</version>
</Package>`;

      const result = parse(xml, {
        trimValues: true,
        ignoreAttributes: true,
        removeNSPrefix: true,
        parseTagValue: false,
        processEntities: false,
      });

      const pkg = result.Package as any;
      expect(pkg.version).toBe('50.0');
      expect(pkg.types).toEqual([
        { members: ['MyClass', 'OtherClass'], name: 'ApexClass' },
        { members: 'MyTrigger', name: 'ApexTrigger' },
      ]);
    });

    it('parses manifest with a single type (no array coalescing)', () => {
      const xml = `<Package xmlns="http://soap.sforce.com/2006/04/metadata">
  <types>
    <members>MyClass</members>
    <name>ApexClass</name>
  </types>
  <version>50.0</version>
</Package>`;

      const result = parse(xml, {
        trimValues: true,
        ignoreAttributes: true,
        removeNSPrefix: true,
        parseTagValue: false,
        processEntities: false,
      });

      const pkg = result.Package as any;
      // Single type is NOT wrapped in an array (matches fast-xml-parser behavior)
      expect(pkg.types).toEqual({ members: 'MyClass', name: 'ApexClass' });
    });
  });

  describe('mixed content', () => {
    it('handles mixed text and child elements', () => {
      const result = parse('<root>text<child>val</child></root>');
      expect(result).toEqual({ root: { '#text': 'text', child: 'val' } });
    });
  });

  describe('maxDepth', () => {
    it('allows nesting up to the default maxDepth (256)', () => {
      const depth = 256;
      const open = Array.from({ length: depth }, (_, i) => `<d${i}>`).join('');
      const close = Array.from({ length: depth }, (_, i) => `</d${depth - 1 - i}>`).join('');
      expect(() => parse(open + 'val' + close)).not.toThrow();
    });

    it('throws when nesting exceeds default maxDepth', () => {
      const depth = 257;
      const open = Array.from({ length: depth }, (_, i) => `<d${i}>`).join('');
      const close = Array.from({ length: depth }, (_, i) => `</d${depth - 1 - i}>`).join('');
      expect(() => parse(open + 'val' + close)).toThrow('Maximum nesting depth of 256 exceeded');
    });

    it('respects custom maxDepth', () => {
      const xml = '<a><b><c><d>deep</d></c></b></a>';
      expect(() => parse(xml, { maxDepth: 3 })).toThrow('Maximum nesting depth of 3 exceeded');
      expect(() => parse(xml, { maxDepth: 4 })).not.toThrow();
    });

    it('does not count self-closing tags toward depth', () => {
      const xml = '<a><b/></a>';
      expect(() => parse(xml, { maxDepth: 2 })).not.toThrow();
    });
  });

  describe('strict mode', () => {
    it('throws on unclosed tags', () => {
      expect(() => parse('<a><b>text</b>', { strict: true })).toThrow('Unclosed tag(s): a');
    });

    it('throws on multiple unclosed tags', () => {
      expect(() => parse('<a><b><c>text</c>', { strict: true })).toThrow('Unclosed tag(s): b, a');
    });

    it('throws on mismatched closing tags', () => {
      expect(() => parse('<a><b>text</c></a>', { strict: true })).toThrow('Mismatched closing tag: expected </b> but found </c>');
    });

    it('does not throw for well-formed XML in strict mode', () => {
      expect(() => parse('<a><b>text</b></a>', { strict: true })).not.toThrow();
    });

    it('throws on extra closing tags in strict mode', () => {
      expect(() => parse('<root>text</root></extra>', { strict: true })).toThrow('Unexpected closing tag </extra>');
    });

    it('silently ignores unclosed tags when strict is false (default)', () => {
      const result = parse('<a><b>text</b>');
      expect(result).toEqual({});
    });
  });

  describe('DOCTYPE handling', () => {
    it('skips a simple DOCTYPE declaration', () => {
      const xml = '<!DOCTYPE html><root>hello</root>';
      expect(parse(xml)).toEqual({ root: 'hello' });
    });

    it('skips DOCTYPE with internal subset', () => {
      const xml = `<!DOCTYPE root [
        <!ENTITY greeting "hello">
        <!ELEMENT root (#PCDATA)>
      ]><root>value</root>`;
      expect(parse(xml)).toEqual({ root: 'value' });
    });

    it('ignores delimiters inside DOCTYPE literals, comments and processing instructions', () => {
      for (const subset of ['<!ENTITY bracket "[">', "<!ENTITY bracket ']>'>", '<!-- [ -->', '<?pi [?>']) {
        expect(parse(`<!DOCTYPE a [${subset}]><a/>`, { strict: true })).toEqual({ a: '' });
      }
    });

    it('skips DOCTYPE with SYSTEM identifier', () => {
      const xml = '<!DOCTYPE root SYSTEM "root.dtd"><root>hello</root>';
      expect(parse(xml)).toEqual({ root: 'hello' });
    });
  });

  describe('Anonymous Apex', () => {
    it('parses an Anonymous Apex SOAP response', () => {
      const xml = readFileSync(join(fixturesDir, 'anonymous-apex-soap-response.xml'), 'utf-8');
      const expectedLog = readFileSync(join(fixturesDir, 'anonymous-apex-response-body.log'), 'utf-8');

      const result = parse(xml, {
        trimValues: true,
        ignoreAttributes: false,
        removeNSPrefix: true,
        attributeNamePrefix: '@_',
        processEntities: true,
      });

      const envelope = result.Envelope as any;

      // Verify debug log in header
      const debugLog = envelope.Header.DebuggingInfo.debugLog;
      expect(debugLog).toBe(expectedLog);

      // Verify execution result in body
      const execResult = envelope.Body.executeAnonymousResponse.result;
      expect(execResult.column).toBe(-1);
      expect(execResult.compiled).toBe(true);
      expect(execResult.success).toBe(true);
      expect(execResult.line).toBe(-1);
      // xsi:nil="true" self-closing tags have the nil attribute (ns-prefix stripped)
      expect(execResult.compileProblem).toEqual({ '@_nil': 'true' });
      expect(execResult.exceptionMessage).toEqual({ '@_nil': 'true' });
      expect(execResult.exceptionStackTrace).toEqual({ '@_nil': 'true' });
    });
  });

  describe('numeric entity handling', () => {
    it('decodes decimal numeric entities', () => {
      expect(parse('<root>&#72;&#101;&#108;&#108;&#111;</root>')).toEqual({ root: 'Hello' });
    });

    it('decodes hex numeric entities', () => {
      expect(parse('<root>&#x48;&#x65;&#x6C;&#x6C;&#x6F;</root>')).toEqual({ root: 'Hello' });
    });

    it('decodes mixed named and numeric entities', () => {
      expect(parse('<root>&lt;div class=&#34;test&#34;&gt;</root>')).toEqual({ root: '<div class="test">' });
    });

    it('leaves numeric entities as-is when processEntities is false', () => {
      expect(parse('<root>&#72;ello</root>', { processEntities: false })).toEqual({ root: '&#72;ello' });
    });

    it('handles numeric entities in attribute values', () => {
      const result = parse('<root title="&#72;ello">text</root>');
      expect(result).toEqual({ root: { '#text': 'text', '@_title': 'Hello' } });
    });

    it('leaves invalid numeric entities as-is instead of crashing', () => {
      expect(parse('<root>&#99999999999;</root>')).toEqual({ root: '&#99999999999;' });
      expect(parse('<root>&#xFFFFFFFF;</root>')).toEqual({ root: '&#xFFFFFFFF;' });
    });
  });

  describe('malformed XML handling', () => {
    it('handles unclosed tags gracefully in non-strict mode', () => {
      expect(() => parse('<root><unclosed>text')).not.toThrow();
    });

    it('handles extra closing tags gracefully in non-strict mode', () => {
      const result = parse('<root>text</root></extra>');
      expect(result).toEqual({ root: 'text' });
    });

    it('handles completely empty input', () => {
      expect(parse('')).toEqual({});
    });

    it('handles whitespace-only input', () => {
      expect(parse('   \n\t  ')).toEqual({});
    });

    it('handles XML with only a declaration', () => {
      expect(parse('<?xml version="1.0"?>')).toEqual({});
    });

    it('handles XML with only comments', () => {
      expect(parse('<!-- just a comment -->')).toEqual({});
    });

    it('handles unescaped ampersand in text content without crashing', () => {
      expect(() => parse('<root>AT&T</root>')).not.toThrow();
    });
  });

  describe('whitespace edge cases', () => {
    it('handles whitespace-only text nodes between elements', () => {
      const result = parse('<root>\n  <a>1</a>\n  <b>2</b>\n</root>');
      expect(result).toEqual({ root: { a: 1, b: 2 } });
    });

    it('preserves significant whitespace in text content with trimValues false', () => {
      const result = parse('<root>  line1\n  line2  </root>', { trimValues: false });
      expect(result).toEqual({ root: '  line1\n  line2  ' });
    });

    it('does not crash on malformed tags with whitespace in names', () => {
      // < root > is not valid XML — just verify no crash
      const result = parse('< root >value</ root >');
      expect(result).toEqual({ '': 'value' });
    });
  });

  describe('CDATA edge cases', () => {
    it('handles multiple adjacent CDATA sections', () => {
      const result = parse('<root><![CDATA[part1]]><![CDATA[part2]]></root>');
      expect(result).toEqual({ root: 'part1part2' });
    });

    it('handles CDATA mixed with regular text', () => {
      const result = parse('<root>before<![CDATA[<middle>]]>after</root>');
      expect(result).toEqual({ root: 'before<middle>after' });
    });

    it('handles empty CDATA', () => {
      const result = parse('<root><![CDATA[]]></root>');
      expect(result).toEqual({ root: '' });
    });

    it('handles CDATA with newlines and special characters', () => {
      const result = parse('<root><![CDATA[line1\nline2\t& <special>]]></root>');
      expect(result).toEqual({ root: 'line1\nline2\t& <special>' });
    });
  });

  describe('attribute edge cases', () => {
    it('handles attributes with empty values', () => {
      const result = parse('<root attr="">text</root>');
      expect(result).toEqual({ root: { '#text': 'text', '@_attr': '' } });
    });

    it('handles attributes with encoded entities in values', () => {
      const result = parse('<root title="a &amp; b">text</root>');
      expect(result).toEqual({ root: { '#text': 'text', '@_title': 'a & b' } });
    });

    it('handles attributes with encoded entities when processEntities is false', () => {
      const result = parse('<root title="a &amp; b">text</root>', { processEntities: false });
      expect(result).toEqual({ root: { '#text': 'text', '@_title': 'a &amp; b' } });
    });

    it('handles many attributes on one element', () => {
      const result = parse('<root a="1" b="2" c="3" d="4" e="5">text</root>');
      expect(result).toEqual({
        root: { '#text': 'text', '@_a': '1', '@_b': '2', '@_c': '3', '@_d': '4', '@_e': '5' },
      });
    });

    it('handles duplicate attributes (last wins)', () => {
      const result = parse('<root attr="first" attr="second">text</root>');
      expect(result).toEqual({ root: { '#text': 'text', '@_attr': 'second' } });
    });
  });

  describe('large payloads', () => {
    it('handles XML with many sibling elements', () => {
      const items = Array.from({ length: 1000 }, (_, i) => `<item>${i}</item>`).join('');
      const xml = `<root>${items}</root>`;
      const result = parse(xml);
      const arr = (result.root as any).item as number[];
      expect(arr).toHaveLength(1000);
      expect(arr[0]).toBe(0);
      expect(arr[999]).toBe(999);
    });

    it('handles XML with very long text content', () => {
      const longText = 'x'.repeat(100_000);
      const xml = `<root>${longText}</root>`;
      const result = parse(xml);
      expect(result.root).toBe(longText);
    });
  });
  describe('hostile input', () => {
    it('parses a tag with a very long attribute-like token and no "=" in linear time', () => {
      const start = performance.now();
      const result = parse(`<a ${'x'.repeat(200_000)}>text</a>`);
      expect(result).toEqual({ a: 'text' });
      expect(performance.now() - start).toBeLessThan(1000);
    });

    it('keeps long digit sequences with a nonnumeric suffix as text', () => {
      const text = '1'.repeat(50000) + 'x';
      expect(parse(`<a>${text}</a>`)).toEqual({ a: text });
    });

    it('parses long text interrupted by many comments in linear time', () => {
      const start = performance.now();
      const result = parse(`<a>${'&amp;'.repeat(100_000)}${'<!---->'.repeat(20_000)}</a>`);
      expect(result).toEqual({ a: '&'.repeat(100_000) });
      expect(performance.now() - start).toBeLessThan(1000);
    });

    it('decodes entities exactly once when comments interrupt the text', () => {
      expect(parse('<a>&amp;lt;<!---->x</a>')).toEqual({ a: '&lt;x' });
    });

    it('keeps whitespace between text segments split by a comment', () => {
      expect(parse('<a> x <!--c--> y </a>')).toEqual({ a: 'x y' });
    });

    it('stores elements named after Object.prototype members as plain data', () => {
      const result = parse('<r><__proto__>x</__proto__><constructor>y</constructor><hasOwnProperty>1</hasOwnProperty></r>');
      const r = result.r as Record<string, unknown>;
      expect(Object.getPrototypeOf(r)).toBe(Object.prototype);
      expect(Object.getOwnPropertyDescriptor(r, '__proto__')?.value).toBe('x');
      expect(r.constructor).toBe('y');
      expect(r.hasOwnProperty).toBe(1);
    });

    it('collects repeated elements with a prototype-member name into an array', () => {
      const result = parse('<r><toString>a</toString><toString>b</toString></r>');
      expect((result.r as Record<string, unknown>).toString).toEqual(['a', 'b']);
    });

    it('does not let a __proto__ attribute change the prototype', () => {
      const result = parse('<r __proto__="x">v</r>', { attributeNamePrefix: '' });
      const r = result.r as Record<string, unknown>;
      expect(Object.getPrototypeOf(r)).toBe(Object.prototype);
      expect(Object.getOwnPropertyDescriptor(r, '__proto__')?.value).toBe('x');
    });
  });

  describe('attribute scanning', () => {
    it('parses single-quoted, double-quoted and spaced attributes', () => {
      const result = parse(`<a b = "1" c='2' d="3"/>`);
      expect(result).toEqual({ a: { '@_b': '1', '@_c': '2', '@_d': '3' } });
    });

    it('skips a name with no value and keeps scanning', () => {
      const result = parse('<a disabled b="1" c=oops d="2"/>');
      expect(result).toEqual({ a: { '@_b': '1', '@_d': '2' } });
    });

    it('skips an unquoted value and keeps scanning', () => {
      const result = parse('<a b=x"y" c="1"/>');
      expect(result).toEqual({ a: { '@_c': '1' } });
    });
  });

  describe('CDATA is literal', () => {
    it('does not decode entity references inside CDATA', () => {
      expect(parse('<a><![CDATA[&lt;]]></a>')).toEqual({ a: '&lt;' });
      expect(parse('<a><![CDATA[&amp;&#65;&#x41;]]></a>')).toEqual({ a: '&amp;&#65;&#x41;' });
    });

    it('still decodes the ordinary text around a CDATA section', () => {
      expect(parse('<a>&lt;<![CDATA[&lt;]]>&gt;</a>')).toEqual({ a: '<&lt;>' });
    });

    it('trims CDATA at markup boundaries but keeps spaces before ordinary text', () => {
      for (const suffix of ['<!-- c -->y', '<![CDATA[y]]>', '  <!-- c -->y']) {
        const xml = `<a><![CDATA[x ]]>${suffix}</a>`;
        expect(parse(xml)).toEqual({ a: 'xy' });
        expect(parse(xml, { trimValues: false })).toEqual({ a: suffix.startsWith(' ') ? 'x   y' : 'x y' });
      }
      expect(parse('<a><![CDATA[x ]]>&amp;</a>')).toEqual({ a: 'x &' });
    });

    it('keeps whitespace handling around CDATA unchanged', () => {
      expect(parse('<a> x <![CDATA[y]]> z </a>')).toEqual({ a: 'xy z' });
      expect(parse('<a><![CDATA[ y ]]></a>')).toEqual({ a: 'y' });
      expect(parse('<a><![CDATA[ y ]]></a>', { trimValues: false })).toEqual({ a: ' y ' });
    });

    it('round-trips text that looks like an entity', () => {
      const parsed = parse('<a><![CDATA[&lt;b&gt;]]></a>');
      expect(parse(build(parsed))).toEqual(parsed);
    });
  });

  describe('numeric coercion', () => {
    it('keeps integers outside the safe range as strings', () => {
      expect(parse('<a><id>9007199254740993</id><id>9007199254740992</id></a>')).toEqual({
        a: { id: ['9007199254740993', '9007199254740992'] },
      });
      expect(parse('<a>-9007199254740993</a>')).toEqual({ a: '-9007199254740993' });
      expect(parse('<a>0x20000000000001</a>')).toEqual({ a: '0x20000000000001' });
    });

    it('still coerces safe integers, decimals, exponents and hex', () => {
      expect(parse('<a>9007199254740991</a>')).toEqual({ a: 9007199254740991 });
      expect(parse('<a>-42</a>')).toEqual({ a: -42 });
      expect(parse('<a>50.0</a>')).toEqual({ a: 50 });
      expect(parse('<a>.5</a>')).toEqual({ a: 0.5 });
      expect(parse('<a>1e3</a>')).toEqual({ a: 1000 });
      expect(parse('<a>0x1A</a>')).toEqual({ a: 26 });
      expect(parse('<a>007</a>')).toEqual({ a: 7 });
    });

    it('does not treat binary, octal or whitespace-only text as numbers', () => {
      expect(parse('<a>0b101</a>')).toEqual({ a: '0b101' });
      expect(parse('<a>0o17</a>')).toEqual({ a: '0o17' });
      expect(parse('<a>  </a>', { trimValues: false })).toEqual({ a: '  ' });
      expect(parse('<a>Infinity</a>')).toEqual({ a: 'Infinity' });
    });
  });

  describe('strict mode well-formedness', () => {
    it.each([
      ['<a><!-- never closed</a>', 'Unterminated comment'],
      ['<a><?pi never closed</a>', 'Unterminated processing instruction'],
      ['<a><![CDATA[never closed</a>', 'Unterminated CDATA section'],
      ['<a>text</a', 'Unterminated closing tag'],
      ['<a>ok</a><b attr="1"', 'Unterminated opening tag'],
      ['<!DOCTYPE a [ <!ELEMENT a ANY>', 'Unterminated DOCTYPE'],
    ])('throws on a truncated construct: %s', (xml, message) => {
      expect(() => strict(xml)).toThrow(message);
      expect(() => parse(xml)).not.toThrow();
    });

    it('does not return a partial result when the document is cut off after a complete element', () => {
      expect(() => strict('<a>ok</a><!-- trailing')).toThrow('Unterminated comment');
    });

    it('throws on more than one root element', () => {
      expect(() => strict('<a/><b/>')).toThrow('Multiple root elements');
      expect(() => strict('<a>1</a><a>2</a>')).toThrow('Multiple root elements');
    });

    it('throws on text or CDATA outside the root element', () => {
      expect(() => strict('junk<a/>')).toThrow('Text is not allowed outside the root element');
      expect(() => strict('<a/>junk')).toThrow('Text is not allowed outside the root element');
      expect(() => strict('<a/><![CDATA[x]]>')).toThrow('CDATA is not allowed outside the root element');
    });

    it('throws when there is no root element', () => {
      expect(() => strict('')).toThrow('No root element found');
      expect(() => strict('<?xml version="1.0"?>\n<!-- nothing -->')).toThrow('No root element found');
    });

    it('allows a declaration, comments, a DOCTYPE and whitespace around the root', () => {
      const xml = '﻿<?xml version="1.0"?>\n<!DOCTYPE a>\n<!-- c -->\n<a x="1">t</a>\n<!-- c -->\n';
      expect(strict(xml)).toEqual({ a: { '@_x': '1', '#text': 't' } });
    });

    it('throws on invalid tag names', () => {
      expect(() => strict('<1a/>')).toThrow('Invalid tag name: "1a"');
      expect(() => strict('< a/>')).toThrow('Invalid tag name: ""');
      expect(() => strict('<a><b$>x</b$></a>')).toThrow('Invalid tag name: "b$"');
    });

    it('compares the closing tag with the name as written, before prefix removal', () => {
      expect(() => strict('<a:x>1</b:x>', { removeNSPrefix: true })).toThrow('Mismatched closing tag: expected </a:x> but found </b:x>');
      expect(() => strict('<x>1</b:x>', { removeNSPrefix: true })).toThrow('Mismatched closing tag: expected </x> but found </b:x>');
      expect(strict('<a:x>1</a:x >', { removeNSPrefix: true })).toEqual({ x: 1 });
    });

    it.each([
      ['<a x="1" x="2"/>', 'Duplicate attribute: "x"'],
      ['<a x/>', 'Malformed attribute: "x" has no value'],
      ['<a x=1/>', 'Malformed attribute: the value of "x" is not quoted'],
      ['<a x="1"y="2"/>', 'Malformed attribute: whitespace is required between attributes'],
      ['<a ="1"/>', 'Malformed attribute: "=" without an attribute name'],
      ['<a 1x="1"/>', 'Invalid attribute name: "1x"'],
      ['<a x="<"/>', 'Malformed attribute: the value of "x" contains "<"'],
    ])('throws on a malformed attribute: %s', (xml, message) => {
      expect(() => strict(xml)).toThrow(message);
      expect(() => strict(xml, { ignoreAttributes: true })).toThrow(message);
      expect(() => parse(xml)).not.toThrow();
    });

    it('accepts well-formed attributes', () => {
      expect(strict(`<a x = "1"\n\ty='2' xml:lang="en" />`)).toEqual({ a: { '@_x': '1', '@_y': '2', '@_xml:lang': 'en' } });
      expect(strict('<a x="1"/>', { ignoreAttributes: true })).toEqual({ a: '' });
    });

    it('parses the SOAP fixture in strict mode', () => {
      const soapResponse = readFileSync(join(fixturesDir, 'anonymous-apex-soap-response.xml'), 'utf8');
      expect(strict(soapResponse, { removeNSPrefix: true })).toEqual(parse(soapResponse, { removeNSPrefix: true }));
    });
  });
});
