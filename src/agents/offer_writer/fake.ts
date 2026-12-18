import { scripted } from "../model";

/** Used only by tests. */
export const fakeOfferWriter = scripted((_, turn) =>
  turn === 0 ? [{ tool: "get_offer_context", input: {} }] : [{
    tool: "save_offer_letter",
    input: { letter: "Dear {{candidate}},\n\nWe enjoyed our conversation and would like you to join {{company}} as {{job_title}}.\n\nYour salary will be {{salary}}, and your first day will be {{joining_date}}.\n\nYou can accept or decline from your HireDesk page.\n\nThe {{company}} team" },
  }]);
