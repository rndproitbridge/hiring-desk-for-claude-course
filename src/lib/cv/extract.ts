import "server-only";
import mammoth from "mammoth";
import { extractText } from "unpdf";

export const MAX_BYTES = 5 * 1024 * 1024;
const MAX_CHARS = 40_000; // about 15 pages

export type Cv = { ok: true; text: string; ext: "pdf" | "docx"; type: string } | { ok: false; error: string };

/** Reads the text out of a PDF or DOCX. Looks at the bytes, not just the file name. */
export async function readCv(file: File): Promise<Cv> {
  if (!file.size) return { ok: false, error: "Please choose your CV." };
  if (file.size > MAX_BYTES) return { ok: false, error: "Your CV is larger than 5 MB. Please upload a smaller file." };
  const bytes = new Uint8Array(await file.arrayBuffer());
  const start = String.fromCharCode(...bytes.slice(0, 4));
  const ext = start === "%PDF" ? "pdf" : start === "PK\x03\x04" && /\.docx$/i.test(file.name) ? "docx" : null;
  if (!ext) return { ok: false, error: "Please upload a PDF or Word (.docx) file." };
  let text: string;
  try {
    text = ext === "pdf" ? (await extractText(bytes.slice(), { mergePages: true })).text : (await mammoth.extractRawText({ buffer: Buffer.from(bytes) })).value;
  } catch {
    return { ok: false, error: "We could not open this file. It may be damaged or protected by a password." };
  }
  text = text.replace(/\u0000/g, "").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
  if (text.length < 80) return { ok: false, error: "We could not find any text in this file. If it is a scan or a photo, please export your CV as a PDF from Word or Google Docs." };
  if (text.length > MAX_CHARS) return { ok: false, error: "This file is too long for a CV. Please upload a shorter one." };
  return { ok: true, text, ext, type: ext === "pdf" ? "application/pdf" : "application/vnd.openxmlformats-officedocument.wordprocessingml.document" };
}
