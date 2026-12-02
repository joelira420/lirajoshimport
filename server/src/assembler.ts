const TITLES = new Set(["mr", "mrs", "ms", "miss", "dr"]);

// Tidies a name for comparison: ignores capitals, full stops, commas, extra spaces and titles.
export function normalizeName(name: string): string {
  const words = name.toLowerCase().replace(/[.,]/g, " ").split(/\s+/).filter(Boolean);
  while (words.length > 0 && TITLES.has(words[0])) words.shift();
  return words.join(" ");
}

// True when the unit's assembler matches any of the names saved on the account.
export function nameMatches(assembler: string, names: string[]): boolean {
  const target = normalizeName(assembler);
  if (!target) return false;
  return names.some((n) => normalizeName(n) === target);
}