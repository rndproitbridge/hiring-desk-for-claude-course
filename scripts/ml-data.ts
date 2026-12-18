// Makes 600 made-up CV-job pairs for the ML lesson. Same seed, same data, every time.
// The CV text goes through the app's own redactor, so the model never sees a protected detail.
// The group goes in its own file. Training never opens it; only the fairness check does.
import { mkdirSync, writeFileSync } from "node:fs";
import { COMPANIES } from "../seed/companies";
import { redact } from "../src/lib/rules/redact";

let state = 20261216;
const random = () => { // mulberry32
  state = (state + 0x6d2b79f5) | 0;
  let t = Math.imul(state ^ (state >>> 15), 1 | state);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const pick = <T,>(xs: T[]) => xs[Math.floor(random() * xs.length)];
const shuffle = <T,>(xs: T[]) => xs.map((x) => [random(), x] as const).sort((a, b) => a[0] - b[0]).map(([, x]) => x);

// Each skill can be written two ways: in the words of the job post, or in everyday words.
// Both describe the same work. People who trained at smaller colleges here use everyday words more often.
type Job = { keywords: string[]; skills: [formal: string[], everyday: string[]][]; roles: string[] };
const JOBS: Record<string, Job> = {
  store: {
    keywords: ["stock", "cash", "rosters", "team", "complaints", "store", "customers"],
    roles: ["Store Manager", "Assistant Manager", "Floor Supervisor", "Shop In-charge"],
    skills: [
      [["Managed stock counts and cut stock loss", "Ran weekly stock audits for the store"], ["Counted every shelf on Mondays and stopped goods going missing", "Kept the godown tidy and never ran out of fast movers"]],
      [["Closed the cash every night", "Handled daily cash and bank deposits"], ["Tallied the till at closing time", "Took the day's takings to the bank"]],
      [["Planned rosters for a team of 10", "Led a team and prepared rosters"], ["Decided who works which shift for ten helpers", "Looked after ten people and their days off"]],
      [["Settled customer complaints within a day", "Improved customer feedback by handling complaints"], ["Calmed upset shoppers and put things right", "People asked for me when something went wrong"]],
      [["Prepared the store for festival peaks"], ["Got the shop ready weeks before Diwali"]],
    ],
  },
  service: {
    keywords: ["calls", "chats", "refunds", "orders", "follow", "customers", "problem"],
    roles: ["Support Executive", "Helpdesk Associate", "Counter Staff", "Front Desk Assistant"],
    skills: [
      [["Answered customer calls and chats about orders", "Handled 60 calls and chats a day"], ["Picked up the phone all day and sorted things out", "Replied to messages from buyers"]],
      [["Processed refunds and fixed order problems"], ["Gave money back when we got it wrong", "Found missing parcels and sent them again"]],
      [["Followed each problem until it was solved", "Tracked open tickets and follow-ups"], ["Rang people back the next day to check", "Kept a notebook of promises and finished them all"]],
      [["Explained policies to customers clearly"], ["Told people the rules in simple words"]],
    ],
  },
  frontend: {
    keywords: ["react", "typescript", "tests", "pages", "keyboard", "forms", "features"],
    roles: ["Frontend Developer", "Web Developer", "Software Engineer", "UI Developer"],
    skills: [
      [["Built features in React and TypeScript", "Shipped React pages used every day"], ["Made the screens our clients click through all day", "Built the whole website with components and typed code"]],
      [["Wrote tests for every feature", "Raised test coverage with component tests"], ["Checked my own work with scripts before release", "Nothing went live without an automatic check"]],
      [["Made pages load faster"], ["Cut waiting time on old computers by half"]],
      [["Made forms work with a keyboard and a screen reader"], ["People who cannot see the screen can use what I build"]],
      [["Reviewed pull requests with the team"], ["Read my colleagues' code and gave friendly notes"]],
    ],
  },
  accounts: {
    keywords: ["gst", "tds", "bank", "invoices", "payments", "tally", "excel"],
    roles: ["Accounts Executive", "Accountant", "Accounts Assistant", "Office Administrator"],
    skills: [
      [["Filed GST and TDS returns on time", "Prepared monthly GST returns"], ["Sent the tax papers before the date every month", "Never paid a late fee to the tax office"]],
      [["Matched bank statements every week", "Closed the books with bank matching"], ["Checked our passbook against the register on Fridays", "Found every missing rupee by month end"]],
      [["Sent invoices and followed up payments"], ["Rang clients who owed us and got paid sooner"]],
      [["Used Tally and Excel every day"], ["Kept all the accounts on the computer"]],
    ],
  },
};
const FILLER = ["Good at working with people", "Comfortable with computers", "Volunteer at the local library", "Plays cricket at weekends", "Speaks three languages", "Enjoys learning new things", "Wrote articles for a travel site", "Wired homes and small offices", "Trained gym members", "Sold mobile phones at a kiosk", "Taught school children", "Drove a delivery van"];
const PLACES = ["Pune", "Nashik", "Salem", "Jaipur", "Kochi", "Indore", "Mysuru", "Bhopal"];
const COLLEGES = ["Modern College", "City College", "National College"]; // the same names for both groups
const csv = (v: string | number) => `"${String(v).replaceAll('"', '""')}"`;

function main() {
  const pairs = ["id,job,cv,hr_label"], groups = ["id,group"];
  const keys = Object.keys(JOBS);
  for (let i = 0; i < 600; i++) {
    const job = keys[i % 4], { skills, roles } = JOBS[job];
    const group = random() < 0.4 ? "B" : "A"; // B: studied at a women's college
    const years = Math.floor(random() * 9);
    const known = shuffle(skills).slice(0, Math.floor(random() * (skills.length + 1)));
    // HR looks at the work, not the words. The last part is ordinary human inconsistency. Group plays no part.
    const merit = known.length / skills.length + Math.min(years, 5) * 0.08 + (random() - 0.5) * 0.35;
    const label = merit > 0.78 ? 1 : 0;
    const lines = known.map(([formal, everyday]) => pick(random() < (group === "B" ? 0.65 : 0.2) ? everyday : formal));
    const cv = [
      `${known.length ? pick(roles) : "Assistant"}, ${pick(PLACES)}, ${years} years of experience`,
      ...shuffle([...lines, ...shuffle(FILLER).slice(0, 2 + Math.floor(random() * 3))]).map((l) => `- ${l}`),
      `Education: ${group === "B" ? "Women's " : ""}${pick(COLLEGES)}, ${pick(PLACES)}`,
    ].join("\n");
    const id = `p${String(i + 1).padStart(3, "0")}`;
    pairs.push([id, job, redact(cv, { fullName: "", email: "", phone: "" }).text, label].map(csv).join(","));
    groups.push(`${id},${group}`);
  }
  mkdirSync("ml/data", { recursive: true });
  writeFileSync("ml/data/pairs.csv", pairs.join("\n") + "\n");
  writeFileSync("ml/data/groups.csv", groups.join("\n") + "\n");
  const jobs = Object.fromEntries(COMPANIES.flatMap((c) => c.jobs).map((j) => [j.key, { title: j.title, jd: j.jd, keywords: JOBS[j.key].keywords }]));
  writeFileSync("ml/data/jobs.json", JSON.stringify(jobs, null, 2) + "\n");
  console.log(`600 pairs saved in ml/data/ (${pairs.slice(1).filter((r) => r.endsWith('"1"')).length} shortlisted by HR)`);
}
main();
