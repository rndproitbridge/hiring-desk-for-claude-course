// Writes the 30 demo CVs to seed/cvs/ for uploading by hand in class.
import { mkdirSync, writeFileSync } from "node:fs";
import { demoCvs, toPdf } from "./lib/cvs";

async function main() {
  mkdirSync("seed/cvs", { recursive: true });
  for (const cv of demoCvs()) writeFileSync(`seed/cvs/${cv.job}-${cv.file}.pdf`, await toPdf(cv.text));
  console.log("30 CVs saved in seed/cvs/");
}
main();
