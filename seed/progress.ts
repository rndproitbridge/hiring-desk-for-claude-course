import type { ScreeningDraft } from "../src/lib/rules/screening";

// Example results for applicants who start further along, written by hand rather than by Claude.
// The seed script checks every quote with the same code the app uses.

type Line = [score: number | null, quote: string | null, reason: string];
const draft = (recommendation: ScreeningDraft["recommendation"], summary: string, mustHave: string | null, lines: Line[], transferable: ScreeningDraft["transferable"] = null): ScreeningDraft => ({
  recommendation, summary, transferable,
  must_haves: [{ text: "", met: !!mustHave, quote: mustHave }],
  criteria: lines.map(([score, quote, reason], i) => ({ id: `c${i + 1}`, score, quote, reason })),
});

export const screened: Record<string, ScreeningDraft> = {
  "rahul-verma": draft("shortlist", "Runs a small store today, with daily ordering and cash. The team is smaller than ours.", "Manage 5 staff across two shifts", [
    [4, "Order stock daily based on the last four weeks of sales", "Orders from sales data and handles cash every day."],
    [3, "Manage 5 staff across two shifts in a 1,500 sq ft store", "Leads people now, but a smaller team than this job."],
    [3, "Served about 200 customers a day", "Plenty of customer contact. No complaint handling shown."],
    [null, null, "The CV does not mention busy periods."],
  ]),
  "joseph-dsouza": draft("hold", "Leads a bigger team than this job needs, in a restaurant rather than a store.", "Run a 70-seat restaurant with 16 staff", [
    [3, "Order fresh stock daily and keep food waste under 4%", "Controls stock and waste, in food service."],
    [5, "Run a 70-seat restaurant with 16 staff", "Leads a larger team than ours."],
    [4, "Reply to every online review within 24 hours", "A steady habit of answering customers."],
    [null, null, "The CV does not mention planning for peaks."],
  ], { reason: "Running restaurant shifts uses the same skills as running a store.", quote: "Restaurant manager with 6 years of running busy shifts" }),
  "neha-kulkarni": draft("shortlist", "Already stands in for a store manager and leads 10 people.", "Stand in for the store manager two days a week and lead 10 people", [
    [4, "Run the weekly stock count for the kitchen section", "Counts stock every week."],
    [4, "Stand in for the store manager two days a week and lead 10 people", "Leads a full team two days a week."],
    [4, "Set up a token system at returns that halved the queue", "Fixed a customer problem, with a result."],
    [null, null, "The CV does not mention planning for peaks."],
  ]),
  "meera-iyer": draft("reject", "A skilled writer, but the CV shows nothing about running a store or leading a team.", null, [
    [null, null, "No stock or cash work in the CV."], [null, null, "No team leadership in the CV."], [null, null, "No customer work in the CV."],
    [2, "Plan the content calendar with two editors", "Plans ahead, but not for a store."],
  ]),
  "ritu-singh": draft("shortlist", "New to paid work, but has real helpdesk experience as a volunteer.", "Answered student questions by email and at the desk", [
    [4, "Made a one-page guide that cut repeat questions", "Found the cause of repeat questions and fixed it."],
    [4, "Answered student questions by email and at the desk for two admission seasons", "Explained things in person and in writing."],
    [null, null, "The CV does not show how open questions were tracked."],
  ]),
  "karthik-subramanian": draft("shortlist", "Builds React checkout pages and cares about small phones. Testing is not mentioned.", "Build checkout pages in React", [
    [4, "Build checkout pages in React", "Ships an important part of a shop. TypeScript is not mentioned."],
    [null, null, "The CV does not mention tests."],
    [3, "Fixed 40 layout bugs on small phones before a festival sale", "Usability work on phones. No speed or accessibility results."],
    [4, "Review pull requests for two junior developers", "Helps others with their code."],
  ]),
  "nisha-agarwal": draft("shortlist", "Strong on every part of the job, with results to show for it.", "File GST returns every month", [
    [5, "File GST returns every month and have not missed a date in 4 years", "Four years without a missed date."],
    [5, "Close the books within 4 working days of month end", "Fast, regular month end."],
    [4, "Match bank statements with Tally each week", "Uses Tally every week."],
    [5, "cut average payment time from 52 to 34 days", "A clear result from follow-up."],
  ]),
};

type Talk = { criterion: string; question: string; answer: string; score: number | null; quote: string | null; reason: string };
export const talks: Record<string, Talk[]> = {
  "joseph-dsouza": [
    { criterion: "c1", question: "Tell me about a time stock was going wrong. What did you do?", answer: "Our fish waste went up to 9% in the monsoon. I started ordering twice a day instead of once and put the daily catch on a board first. In five weeks we were back to 4%.", score: 4, quote: "I started ordering twice a day instead of once", reason: "A specific fix with a measured result, in food stock." },
    { criterion: "c2", question: "How did you handle a person in your team who was struggling?", answer: "One waiter was always late. I sat with him and learned he had two buses to catch. I moved him to the later shift. He has not been late since March.", score: 5, quote: "I moved him to the later shift. He has not been late since March.", reason: "Listened first, then fixed the cause. The result lasted." },
    { criterion: "c3", question: "Tell me about an upset customer. What happened in the end?", answer: "A family waited an hour on a Sunday. I gave them their starters free and called them the next day. They still come every month.", score: 4, quote: "called them the next day. They still come every month", reason: "Followed up the next day and kept the customer." },
    { criterion: "c4", question: "How do you prepare for your busiest days?", answer: "I look at last year's bookings and add people. Mostly it works.", score: 3, quote: "I look at last year's bookings and add people", reason: "Uses past data. Few details about the outcome." },
  ],
  "neha-kulkarni": [
    { criterion: "c1", question: "Tell me how you keep stock counts accurate.", answer: "I count ten items every morning and the whole kitchen section on Fridays. If a number is off by more than two, we look at the camera and the bills the same day.", score: 5, quote: "I count ten items every morning and the whole kitchen section on Fridays", reason: "A clear routine, and a rule for what to do next." },
    { criterion: "c2", question: "Tell me about leading the team on a day the manager was away.", answer: "Two people called in sick on a Saturday. I closed the third till, moved one person to the floor, and took the returns desk myself.", score: 4, quote: "I closed the third till, moved one person to the floor", reason: "Quick, practical decisions." },
    { criterion: "c3", question: "How did you shorten the queue at returns?", answer: "People queued twice, once to ask and once to return. I gave a token at the door and checked the bill while they waited. The queue went from 20 minutes to about 10.", score: 5, quote: "The queue went from 20 minutes to about 10", reason: "Found the cause and measured the change." },
    { criterion: "c4", question: "How do you plan for a festival week?", answer: "Three weeks before, I ask each person which days they need off. Then I fill the gaps with part-time staff from last year's list.", score: 4, quote: "Three weeks before, I ask each person which days they need off", reason: "Plans early and fairly." },
  ],
  "nisha-agarwal": [
    { criterion: "c1", question: "Tell me about a tax return that was difficult. What did you do?", answer: "A supplier had filed the wrong GST number, so our credit did not match. I called them on the 5th, they corrected it, and we still filed on the 10th.", score: 5, quote: "I called them on the 5th, they corrected it, and we still filed on the 10th", reason: "Found the error early and still met the date." },
    { criterion: "c2", question: "How do you close a month in four days?", answer: "I match the bank every Friday, so month end has only one week left in it. I keep a list of 18 steps and tick them off.", score: 5, quote: "I match the bank every Friday, so month end has only one week left in it", reason: "Spreads the work through the month." },
    { criterion: "c3", question: "What have you built in Excel that others use?", answer: "A sheet that colours invoices by how late they are. The sales team opens it every Monday.", score: 4, quote: "A sheet that colours invoices by how late they are", reason: "Simple, and others rely on it." },
    { criterion: "c4", question: "How did you get invoices paid sooner?", answer: "I started calling three days before the due date, not after it. Most delays were missing purchase order numbers, so I now ask for them first.", score: 5, quote: "I started calling three days before the due date", reason: "Acts before the problem, and found the usual cause." },
  ],
};
