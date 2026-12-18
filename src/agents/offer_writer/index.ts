import type { SupabaseClient } from "@supabase/supabase-js";
import type { OfferFacts } from "@/lib/rules/offer";
import type { Model } from "../model";
import { Run, runLoop } from "../runtime";
import { loadPrompt } from "../setup";
import { offerTools } from "./tools";

export async function writeOffer(o: {
  db: SupabaseClient; model: Model; companyId: string; applicationId: string; facts: OfferFacts; about: string; teaching?: boolean; onOpen?: () => void;
}) {
  const run = await Run.open(o.db, { ...o, agent: "offer_writer" });
  try {
    await runLoop({
      agent: "offer_writer", run, model: o.model, system: await loadPrompt("offer_writer"),
      prompt: "Write the offer letter. Start with get_offer_context.", tools: offerTools(o.db, o.applicationId, o.facts, o.about),
    });
    await run.done();
    return { ok: true as const, runId: run.id };
  } catch (error) {
    await run.fail(error);
    return { ok: false as const, runId: run.id };
  }
}
