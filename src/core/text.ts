export function normalizeForCompare(value: string): string {
  return value.normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();
}

export function splitListField(value: string): string[] {
  if (!value) return [];
  return value
    .split(/[;|]/)
    .map((part) => part.normalize('NFC').trim())
    .filter((part) => part.length > 0);
}

export function splitTagsInput(value: string): string[] {
  if (!value) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of value.split(/[,;|]/)) {
    const clean = raw.normalize('NFC').trim().replace(/\s+/g, ' ');
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(clean);
  }
  return result;
}
