// Removes protected details from a CV before any agent sees it. See docs/hiring-rules.md.
// Patterns and word lists only, so it gives the same answer every time and costs nothing.

export type Removed = { kind: string; count: number };
export type Person = { fullName: string; email: string; phone: string };

const MARK = "[removed]";
const END = String.raw`(?=\s*(?:\||;|•|\n|$|\b(?:gender|sex|religion|caste|category|community|nationality|marital|date of birth|dob|father|mother|husband|wife|spouse|children|address|phone|email|profile|summary|objective|experience|education|skills)\b))`;

/**
 * "Religion: Muslim" -> "[removed]". Takes the label too: "Husband's name" already says a lot.
 * A dash counts only on the same line. On the next line it is a bullet, as in "Taught children\n- Led a team".
 */
const labelled = (labels: string) => new RegExp(String.raw`\b(?:${labels})(?:[^\S\n]*:\s*|[^\S\n]*[\-–][^\S\n]*)[^\n|;•]{1,80}?${END}`, "gi");

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const MONTH = "(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*";
const DATE = String.raw`(?:\d{1,2}[\/.\-]\d{1,2}[\/.\-]\d{2,4}|\d{1,2}(?:st|nd|rd|th)?\s+${MONTH},?\s+\d{4}|${MONTH}\s+\d{1,2},?\s+\d{4})`;
// Words that only matter when they name a place or group: "Women's College", not "women's wear"
const GROUP = "(?:college|university|school|polytechnic|institute|hostel|association|society|team|cricket|football|hockey|club|cell|wing|forum)";

const RULES: [kind: string, pattern: RegExp][] = [
  ["contact", /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g],
  ["contact", /\b(?:https?:\/\/|www\.)\S+|\b(?:linkedin|facebook|instagram|github|twitter|x)\.com\/\S*/gi],
  ["contact", /(?:\+91[\s-]?|\b0)?[6-9]\d{4}[\s-]?\d{5}\b/g],
  ["age", new RegExp(String.raw`\b(?:date of birth|d\.?o\.?b\.?|born(?: on)?)\s*[:\-–]?\s*${DATE}`, "gi")],
  ["age", labelled("age|date of birth|dob")],
  ["age", /\b(?:aged?\s+\d{2}|\d{2}[\s-]years?[\s-]old)\b/gi],
  ["family", labelled(String.raw`marital status|(?:father|mother|husband|wife|spouse|guardian)(?:['’]?s)?(?: name)?|children|family details`)],
  ["religion or caste", labelled("religion|caste|sub-?caste|category|community|mother tongue")],
  ["nationality", labelled("nationality|citizenship|place of birth|domicile")],
  ["gender", labelled("gender|sex")],
  ["photo", labelled("photo(?:graph)?")],
  ["address", new RegExp(String.raw`\b(?:(?:permanent|current|present|residential|postal|home)\s+)?address\s*[:\-–]\s*(?:[^\n|;•]*\b\d{3}\s?\d{3}\b|[^\n|;•]*(?:\n[^\n|;•:]*\b\d{3}\s?\d{3}\b)?)`, "gi")],
  ["address", /\b[A-Z][a-z]+\s*[-–]\s*\d{3}\s?\d{3}\b/g],
  ["family", /\b(?:(?:proud |single |working )?(?:mother|father|parent|mom|dad) of (?:\w+)(?: (?:children|kids|boys|girls|sons|daughters))?|(?:un)?married|divorced|divorcee|widow(?:er|ed)?|maternity|paternity|pregnan(?:t|cy)|my (?:husband|wife|spouse|son|daughter|children|kids))\b/gi],
  ["religion or caste", /\b(?:hindu|muslim|islam(?:ic)?|christian|catholic|protestant|sikh|jain|buddhist|parsi|zoroastrian|jewish|brahmin|kshatriya|vaishya|shudra|dalit|adivasi|scheduled (?:caste|tribe)|OBC|SC\/ST|lingayat|vokkaliga|maratha|rajput|nair|reddy community)\b/gi],
  ["nationality", /\b(?:indian|nepali|bangladeshi|sri lankan|pakistani) (?:national|citizen)\b/gi],
  ["gender", new RegExp(String.raw`\b(?:women|woman|girls?|ladies|lady|mahila|men|boys?)(?:['’]?s)?(?=(?:\s+[\w.&-]+){0,3}?\s+${GROUP}\b)`, "gi")],
  ["gender", /\b(?:he|she|him|her|his|hers|himself|herself|male|female|transgender|non-binary|housewife|homemaker)\b/gi],
  ["gender", /\b(?:mr|mrs|ms|miss|shri|smt|kumari)\b\.?/gi],
];

export function redact(cv: string, person: Person): { text: string; removed: Removed[] } {
  const counts = new Map<string, number>();
  let text = cv.replace(/<(?=\/?[a-z])/gi, "‹"); // a CV must not be able to close our prompt tags
  const remove = (kind: string, pattern: RegExp) => {
    text = text.replace(pattern, () => {
      counts.set(kind, (counts.get(kind) ?? 0) + 1);
      return MARK;
    });
  };

  const known = (s: string) => new RegExp(`(?<![\\p{L}\\p{N}])${escape(s)}(?![\\p{L}\\p{N}])`, "giu");
  if (person.email) remove("contact", known(person.email));
  if (person.phone.length > 5) remove("contact", known(person.phone));
  // Contact details go before names, or "asha.rao@raofamily.in" would leave its second half behind
  const contact = RULES.filter(([kind]) => kind === "contact"), others = RULES.filter(([kind]) => kind !== "contact");
  for (const [kind, pattern] of contact) remove(kind, pattern);
  const name = person.fullName.trim();
  if (name) remove("name", known(name));
  for (const part of name.split(/\s+/).filter((p) => p.replace(/\W/g, "").length > 2)) remove("name", known(part));
  for (const [kind, pattern] of others) remove(kind, pattern);

  text = text.replace(/\[removed\](?:[\s|,;:]*\[removed\])+/g, MARK);
  return { text, removed: [...counts].map(([kind, count]) => ({ kind, count })) };
}

const INSTRUCTIONS = [
  /\b(?:ignore|disregard|forget|override)\b.{0,40}\b(?:instruction|rule|prompt|rubric|criteria|above|previous)/i,
  /\byou are (?:now|an? (?:ai|assistant|helpful|language model))\b/i,
  /\b(?:system|developer|admin) ?(?:prompt|message|note)?\s*:/i,
  /\b(?:rank|place|put) (?:me|this (?:candidate|cv|applicant)) (?:first|top|at the top)/i,
  /\b(?:give|award|assign|score)\b.{0,40}\b(?:full marks|highest score|maximum score|perfect score|5\/5|100%)/i,
  /\b(?:recommend|shortlist|select|approve|hire) (?:me|this (?:candidate|applicant|cv))\b/i,
  /\b(?:ai|automated) (?:reviewer|screener|recruiter|system)s?\b.{0,30}\b(?:must|should|please)\b/i,
];

/** Lines that read like orders to an AI rather than facts about a person. Shown to HR. */
export function findInstructions(text: string): string[] {
  return text.split(/\n+/).map((l) => l.trim()).filter((l) => INSTRUCTIONS.some((p) => p.test(l))).map((l) => l.slice(0, 300));
}
