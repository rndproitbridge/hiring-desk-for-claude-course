import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { headers } from "next/headers";

// Only the hash is stored, so a copy of the database does not contain a single working link.
export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

export async function newInterviewLink() {
  const token = randomBytes(24).toString("base64url");
  return { hash: hashToken(token), url: `${(await headers()).get("origin") ?? ""}/i/${token}` };
}
