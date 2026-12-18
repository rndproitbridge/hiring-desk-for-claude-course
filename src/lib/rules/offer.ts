import type { Checked } from "./screening";

export type OfferFacts = { candidate: string; jobTitle: string; company: string; annualSalary: number; currency: string; joiningDate: string };

export const money = (amount: number, currency = "INR") =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency, maximumFractionDigits: 0 }).format(amount);
export const longDate = (iso: string) =>
  new Date(`${iso.slice(0, 10)}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

const FIELDS = ["{{candidate}}", "{{job_title}}", "{{company}}", "{{salary}}", "{{joining_date}}"];

/** The AI writes around these blanks. Code fills them in, so a figure can never be invented. */
export function fillLetter(template: string, f: OfferFacts): Checked<string> {
  const errors = FIELDS.filter((x) => !template.includes(x)).map((x) => `The letter must contain ${x}.`);
  const rest = FIELDS.reduce((t, x) => t.replaceAll(x, ""), template);
  if (/\{\{/.test(rest)) errors.push(`Use only these blanks: ${FIELDS.join(", ")}.`);
  if (/[₹$€£]|\b(?:INR|USD|lakhs?|LPA|CTC)\b|\d/.test(rest)) errors.push("Do not write any numbers, amounts or dates. Use the blanks.");
  if (errors.length) return { ok: false, errors };
  const values: Record<string, string> = {
    "{{candidate}}": f.candidate, "{{job_title}}": f.jobTitle, "{{company}}": f.company,
    "{{salary}}": `${money(f.annualSalary, f.currency)} a year`, "{{joining_date}}": longDate(f.joiningDate),
  };
  return { ok: true, value: template.replace(/\{\{\w+\}\}/g, (x) => values[x]).trim() };
}

/** Run again before sending, because HR may have edited the letter or the figures. */
export function checkLetter(letter: string, f: OfferFacts): string[] {
  const problems: string[] = [];
  if (!letter.includes(money(f.annualSalary, f.currency))) problems.push(`The letter does not say ${money(f.annualSalary, f.currency)}, the salary you entered.`);
  if (!letter.includes(longDate(f.joiningDate))) problems.push(`The letter does not say ${longDate(f.joiningDate)}, the joining date you entered.`);
  if (!letter.includes(f.candidate)) problems.push("The letter does not name the candidate.");
  return problems;
}
