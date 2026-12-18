// Evidence or it didn't happen: a quote counts only if the source really says it.

const SAME: Record<string, string> = { "“": '"', "”": '"', "‘": "'", "’": "'", "–": "-", "—": "-", " ": " " };

/** Lower-cases, evens out quotes and spacing, and remembers where each character came from. */
function flatten(text: string) {
  let flat = "";
  const at: number[] = [];
  for (let i = 0; i < text.length; i++) {
    let ch = SAME[text[i]] ?? text[i];
    if (/\s/.test(ch)) {
      if (flat.endsWith(" ") || flat === "") continue;
      ch = " ";
    }
    const lower = ch.toLowerCase();
    flat += lower.length === 1 ? lower : ch;
    at.push(i);
  }
  return { flat, at };
}

/** Returns the matching words exactly as the source has them, or null if they are not there. */
export function findQuote(source: string, quote: string | null | undefined): string | null {
  const wanted = flatten(quote ?? "").flat.trim();
  const meaning = wanted.replaceAll("[removed]", "").replace(/[^\p{L}\p{N}]/gu, "");
  if (meaning.length < 4) return null;
  const { flat, at } = flatten(source);
  const start = flat.indexOf(wanted);
  return start < 0 ? null : source.slice(at[start], at[start + wanted.length - 1] + 1);
}
