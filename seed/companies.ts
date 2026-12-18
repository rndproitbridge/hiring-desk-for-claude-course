import type { Criterion } from "../src/lib/rules/screening";

export const PASSWORD = "Demo-pass-2026"; // for the demo accounts only

type Job = { key: string; title: string; location: string; jd: string; mustHaves: string[]; criteria: [name: string, description: string, weight: number][]; draft?: boolean };
export type DemoCompany = { slug: string; name: string; about: string; hr: [string, string]; manager: [string, string]; jobs: Job[]; handbook: [string, string][] };
export const withIds = (c: Job["criteria"]): Criterion[] => c.map(([name, description, weight], i) => ({ id: `c${i + 1}`, name, description, weight }));

const handbook = (o: { leave: number; hours: string; late: string; pay: string; place: string; home: string }): [string, string][] => [
  ["Leave", `You get ${o.leave} days of paid leave a year, plus public holidays. Leave builds up monthly. Ask your manager at least 7 days before for planned leave. You can carry over up to 6 unused days into the next year.`],
  ["Sick leave", "You get 8 days of paid sick leave a year, separate from your other leave. Message your manager before your day starts. If you are away for 3 days or more, send a doctor's note when you return."],
  ["Parental leave", "Mothers get 26 weeks of paid leave. Fathers and adoptive parents get 4 weeks of paid leave. Tell HR at least 8 weeks before, if you can."],
  ["Working hours", `${o.hours} You get a 45-minute lunch break. ${o.late}`],
  ["Where you work", o.home],
  ["Salary and payslips", `Salary is paid by bank transfer on the ${o.pay}. HR emails your payslip the same day. If something looks wrong, tell HR within 10 days.`],
  ["Probation and notice", "The first 3 months are probation, with a 15-day notice period on either side. After that the notice period is 45 days."],
  ["Code of conduct", "Treat colleagues, customers and suppliers with respect. We do not accept harassment or discrimination of any kind. Do not take gifts worth more than 1,000 rupees. Keep customer and company information private. If something worries you, speak to HR. Nobody is punished for raising a concern in good faith."],
  ["Expenses", "Ask your manager before spending. Send the bill to HR by the 25th of the month to be paid back with your next salary."],
  ["Your first day", `Come to ${o.place} at 9:30 in the morning and ask for HR. Bring one photo ID. Your laptop or till login will be ready.`],
];

export const COMPANIES: DemoCompany[] = [
  {
    slug: "freshmart", name: "FreshMart Retail", hr: ["Asha Menon", "hr@freshmart.example"], manager: ["Dev Malhotra", "manager@freshmart.example"],
    about: "FreshMart runs 6 neighbourhood grocery stores in Pune with about 80 people. We are known for fresh produce and staff who remember your name.",
    jobs: [
      {
        key: "store", title: "Store Manager", location: "Kothrud, Pune",
        jd: "FreshMart is looking for a manager for our Kothrud store.\n\nWhat you will do\n- Open and close the store and look after its daily cash\n- Keep shelves full and stock loss low\n- Plan rosters for a team of 12 and help them grow\n- Settle customer complaints quickly and fairly\n\nWhat matters to us\nYou have run a store, or a similar busy place such as a hotel desk, restaurant or warehouse shift. You are comfortable with numbers and with people.\n\nWe offer fixed shifts, one weekend off in two, and training in our billing system.",
        mustHaves: ["2 or more years leading a team in a store or a similar customer-facing place"],
        criteria: [["Store operations", "Runs stock, ordering and cash. Good evidence: stock loss, counts, cash closing.", 35], ["Leading a team", "Plans rosters, trains and supports people. Good evidence: team size, training, retention.", 30], ["Customer service", "Solves customer problems. Good evidence: complaints settled, feedback improved.", 25], ["Planning ahead", "Prepares for busy periods. Good evidence: festival or peak planning.", 10]],
      },
      {
        key: "service", title: "Customer Service Executive", location: "Baner, Pune",
        jd: "FreshMart delivers groceries to 4,000 homes a week. You will help when something goes wrong.\n\nWhat you will do\n- Answer calls and chats about orders, refunds and deliveries\n- Follow each problem until it is solved\n- Tell our stores and riders what customers are saying\n\nWhat matters to us\nYou are patient, clear and good at following up. Experience at any counter, helpdesk or delivery job counts.",
        mustHaves: ["Has helped customers or the public, in paid or volunteer work"],
        criteria: [["Solving customer problems", "Finds the cause and fixes it. Good evidence: problems solved, upset customers calmed.", 45], ["Clear communication", "Explains things simply by phone, chat or in person.", 30], ["Follow-up", "Keeps track of open problems until they are closed.", 25]],
      },
    ],
    handbook: handbook({ leave: 18, hours: "Stores run two shifts: 7:30 in the morning to 4:00, and 1:30 in the afternoon to 10:00. Your manager shares the roster two weeks ahead.", late: "If you are running late, call the store.", pay: "last working day of the month", place: "your store", home: "Store roles are at the store. Office staff may work from home one day a week." }),
  },
  {
    slug: "nimbus", name: "Nimbus Software", hr: ["Vivek Rana", "hr@nimbus.example"], manager: ["Leena Paul", "manager@nimbus.example"],
    about: "Nimbus makes billing software for clinics. We are 35 people in Bengaluru, and our customers see 2 million patients a year.",
    jobs: [
      {
        key: "frontend", title: "Frontend Developer", location: "Bengaluru, 2 days a week in the office",
        jd: "Nimbus is looking for a frontend developer to work on the screens clinic staff use all day.\n\nWhat you will do\n- Build features in React and TypeScript\n- Keep pages fast on old office computers\n- Write tests for what you build\n- Make our forms work for everyone, including people who use a keyboard or a screen reader\n\nWhat matters to us\nWork you can show us. We do not ask for a degree.",
        mustHaves: ["Has built and shipped something with React"],
        criteria: [["React and TypeScript", "Has built real features with them. Good evidence: products, users, size of work.", 40], ["Testing", "Writes tests for their own work.", 20], ["Performance and accessibility", "Makes pages fast and usable for everyone. Good evidence: measured changes.", 25], ["Working with others", "Reviews, designs or plans work with a team.", 15]],
      },
      {
        key: "accounts", title: "Accounts Executive", location: "Bengaluru",
        jd: "Nimbus is looking for an accounts executive to keep our books accurate and on time.\n\nWhat you will do\n- File GST and TDS returns\n- Match bank statements every week\n- Send invoices and follow up on late payments\n- Help close the books each month\n\nWhat matters to us\nCare, honesty and good habits. Experience in any office that handles money counts.",
        mustHaves: ["1 or more years of working with accounts, fees or bank matching"],
        criteria: [["Tax returns", "Prepares GST or TDS returns correctly and on time.", 35], ["Bank matching and month end", "Matches accounts and closes the books.", 35], ["Excel and Tally", "Uses them every day.", 20], ["Following up payments", "Gets invoices paid.", 10]],
      },
    ],
    handbook: handbook({ leave: 24, hours: "Work any 8 hours between 8 in the morning and 8 at night, with everyone available from 11 to 4.", late: "Put longer breaks in your calendar.", pay: "1st of every month", place: "the 3rd floor office on Residency Road", home: "Come to the office on Tuesdays and Thursdays. Work from anywhere in India on other days." }),
  },
];
