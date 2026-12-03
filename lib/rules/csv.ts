export type CsvValue = string | number | boolean | null | undefined;

/**
 * Escapes a single CSV cell per RFC 4180 and prefixes spreadsheet formula triggers.
 */
export function csvCell(value: CsvValue): string {
  let text = value === null || value === undefined ? "" : String(value);
  if (/^[\s]*[=+\-@]/.test(text)) {
    text = `'${text}`;
  }
  return `"${text.replaceAll('"', '""')}"`;
}

/**
 * Serializes headers and data rows into a UTF-8 BOM CSV string with CRLF endings.
 */
export function buildCsvDocument(headers: readonly string[], rows: readonly (readonly CsvValue[])[]): string {
  const headerLine = headers.map(csvCell).join(",");
  const bodyLines = rows.map((row) => row.map(csvCell).join(","));
  return `\uFEFF${[headerLine, ...bodyLines].join("\r\n")}\r\n`;
}
