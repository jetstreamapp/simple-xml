// The `Name` production of XML 1.0 (Fifth Edition), section 2.3. A colon is a name character, so
// qualified names such as `soap:Body` and `xmlns:xsi` match.
const NAME_START_CHAR =
  ':A-Z_a-z\\u00C0-\\u00D6\\u00D8-\\u00F6\\u00F8-\\u02FF\\u0370-\\u037D\\u037F-\\u1FFF\\u200C\\u200D\\u2070-\\u218F\\u2C00-\\u2FEF\\u3001-\\uD7FF\\uF900-\\uFDCF\\uFDF0-\\uFFFD\\u{10000}-\\u{EFFFF}';
const NAME_CHAR = `${NAME_START_CHAR}\\-.0-9\\u00B7\\u0300-\\u036F\\u203F\\u2040`;

const NAME_RE = new RegExp(`^[${NAME_START_CHAR}][${NAME_CHAR}]*$`, 'u');

/** Whether `name` is a well-formed XML element or attribute name. */
export function isValidName(name: string): boolean {
  return NAME_RE.test(name);
}
