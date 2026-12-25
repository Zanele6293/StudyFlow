// Client-side privacy redaction mirror so users can preview what leaves the browser
export function redactSensitiveText(text: string): { sanitized: string; count: number } {
  let count = 0;
  let result = text;

  const patterns: Array<{ regex: RegExp; replacement: string }> = [
    { regex: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, replacement: '[EMAIL_REDACTED]' },
    { regex: /\b(?:\+?\d{1,3}[-.\s]?)?(?:\(?\d{3}\)?[-.\s]?)\d{3}[-.\s]?\d{4}\b/g, replacement: '[PHONE_REDACTED]' },
    { regex: /\b\d{3}-\d{2}-\d{4}\b/g, replacement: '[ID_REDACTED]' },
    { regex: /\b\d{13,19}\b/g, replacement: '[NUMBER_REDACTED]' },
  ];

  for (const { regex, replacement } of patterns) {
    result = result.replace(regex, () => {
      count += 1;
      return replacement;
    });
  }

  return { sanitized: result, count };
}
