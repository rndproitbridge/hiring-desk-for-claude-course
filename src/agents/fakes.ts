import { fakeInterviewer } from "./interviewer/fake";
import { fakeJdWriter } from "./jd_writer/fake";
import type { Model } from "./model";
import { fakeOfferWriter } from "./offer_writer/fake";
import { fakeBuddy } from "./onboarding_buddy/fake";
import type { AgentName } from "./runtime";
import { fakeScreener } from "./screener/fake";

const fakes: Record<AgentName, Model> = {
  jd_writer: fakeJdWriter, screener: fakeScreener, interviewer: fakeInterviewer, offer_writer: fakeOfferWriter, onboarding_buddy: fakeBuddy,
};

/** Used only by tests: every agent answers from its own fake.ts. */
export const fakeModel: Model = (request) => fakes[request.agent](request);
