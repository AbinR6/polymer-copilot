export interface ParsedCsv {
  headers: string[];
  rows: Array<Record<string, number>>;
  comments: string[];
}

export function parseScientificCsv(text: string): ParsedCsv {
  const cleaned = text.replace(/^\uFEFF/, '');
  const rawLines = cleaned.split(/\r?\n/);
  const comments: string[] = [];
  const dataLines: string[] = [];

  for (const line of rawLines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    if (trimmed.startsWith('#')) {
      comments.push(trimmed.slice(1).trim());
      continue;
    }
    dataLines.push(trimmed);
  }

  if (dataLines.length < 2) {
    throw new Error('CSV must contain a header row and at least one data row.');
  }

  const headers = dataLines[0].split(',').map((h) => h.trim());
  if (headers.length < 2) {
    throw new Error('CSV must contain at least 2 comma-separated columns.');
  }

  const rows: Array<Record<string, number>> = [];
  for (let i = 1; i < dataLines.length; i++) {
    const parts = dataLines[i].split(',').map((p) => p.trim());
    if (parts.length !== headers.length) {
      throw new Error(`Row ${i + 1} has ${parts.length} columns, expected ${headers.length}.`);
    }
    const row: Record<string, number> = {};
    for (let j = 0; j < headers.length; j++) {
      const val = Number(parts[j]);
      if (!Number.isFinite(val)) {
        throw new Error(`Non-numeric value "${parts[j]}" in column "${headers[j]}" at row ${i + 1}.`);
      }
      row[headers[j]] = val;
    }
    rows.push(row);
  }

  return { headers, rows, comments };
}

export function detectTimeColumn(headers: string[]): string {
  const match = headers.find((h) => {
    const low = h.toLowerCase();
    return low.includes('time') || low === 't' || low === 'day' || low === 'days';
  });
  return match ?? headers[0];
}
