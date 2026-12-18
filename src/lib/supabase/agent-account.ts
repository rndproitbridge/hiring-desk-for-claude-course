import { createHmac } from "node:crypto";

// Each company has one AI agent account. Its password is worked out from a server secret,
// so there is nothing to store and nobody can sign in as it from a browser.
export const agentEmail = (companyId: string) => `ai-agent+${companyId}@hiredesk.local`;
export const agentPassword = (companyId: string, secret: string) =>
  createHmac("sha256", secret).update(companyId).digest("hex");
