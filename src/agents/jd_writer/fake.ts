import { scripted } from "../model";

/** Used only by tests. */
export const fakeJdWriter = scripted((_, turn) =>
  turn === 0
    ? [{ think: "I will read the company profile before writing." }, { tool: "get_company_profile", input: {} }]
    : [{
        tool: "save_job_draft",
        input: {
          title: "Store Manager", location: "Bengaluru",
          jd_text: "Run our Indiranagar store from opening to close.\n\nWhat you will do:\n- Manage stock and daily cash\n- Lead and roster a team of eight\n- Sort out customer complaints\n\nWhat you need:\n- Two or more years running a shop, branch or similar site",
          must_haves: ["2+ years running a shop, branch or similar site"],
          criteria: [
            { name: "Store operations", description: "Stock, cash, opening and closing", weight: 40 },
            { name: "Team leadership", description: "Rosters, training, managing people", weight: 35 },
            { name: "Customer service", description: "Handling complaints well", weight: 25 },
          ],
        },
      }]);
