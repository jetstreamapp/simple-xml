export interface ParseOptions {
  /** Trim whitespace from text content. Default: true */
  trimValues?: boolean;
  /** Skip attributes entirely. Default: false */
  ignoreAttributes?: boolean;
  /** Strip namespace prefixes from tag and attribute names (e.g. soap:Body -> Body). Default: false */
  removeNSPrefix?: boolean;
  /** Prefix prepended to attribute names in the output object. Default: '@_' */
  attributeNamePrefix?: string;
  /**
   * Coerce numeric/boolean text values to their JS types. Integers outside the safe integer range
   * are left as strings, since converting them would lose digits. Default: true
   */
  parseTagValue?: boolean;
  /** Decode XML entities (&amp; &lt; etc.). Default: true */
  processEntities?: boolean;
  /** Maximum nesting depth allowed. Throws if exceeded. Default: 256 */
  maxDepth?: number;
  /**
   * When true, throw on malformed XML: unclosed, mismatched or extra closing tags, unterminated
   * comments, CDATA sections, processing instructions and tags, more than one root element, text
   * outside the root element, invalid tag or attribute names, and malformed or duplicate
   * attributes. This is not a full well-formedness or schema validator. Default: false
   */
  strict?: boolean;
}

export interface BuildOptions {
  /** Pretty-print with indentation. Default: false */
  format?: boolean;
  /** Skip attributes when building XML. Default: false */
  ignoreAttributes?: boolean;
  /** Prefix used to identify attribute keys in the input object. Default: '@_' */
  attributeNamePrefix?: string;
  /** Indentation string used when format is true. Whitespace only. Default: '  ' (two spaces) */
  indentBy?: string;
  /** Prepend `<?xml version="1.0" encoding="UTF-8"?>` followed by a newline. Default: false */
  declaration?: boolean;
  /** Maximum nesting depth allowed. Throws if exceeded. Default: 256 */
  maxDepth?: number;
}
