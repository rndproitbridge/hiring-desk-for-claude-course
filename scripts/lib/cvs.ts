import { readFileSync } from "node:fs";
import { PDFDocument, StandardFonts } from "pdf-lib";

export type DemoCv = { file: string; job: string; note: string; name: string; email: string; phone: string; text: string };

export function demoCvs(): DemoCv[] {
  return readFileSync("seed/cvs.txt", "utf8").replaceAll("\r", "").split(/^=== /m).slice(1).map((block) => {
    const [head, ...lines] = block.trim().split("\n");
    const [file, job, note] = head.split("|").map((s) => s.trim());
    const text = lines.join("\n").trim();
    return { file, job, note, name: lines[0], email: text.match(/\S+@\S+/)![0], phone: text.match(/\d{5} \d{5}/)![0], text };
  });
}

/** A plain one-page CV: name, headings in capitals, and wrapped lines. */
export async function toPdf(text: string): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setCreationDate(new Date(0)); // the same CV always gives the same file
  pdf.setModificationDate(new Date(0));
  const page = pdf.addPage([595, 842]);
  const plain = await pdf.embedFont(StandardFonts.Helvetica), bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  let y = 785;
  text.split("\n").forEach((line, i) => {
    const heading = /^[A-Z ]+$/.test(line);
    const font = i === 0 || heading ? bold : plain, size = i === 0 ? 20 : 10.5;
    if (heading) y -= 12;
    let row = "";
    const draw = () => { page.drawText(row, { x: 55, y, font, size }); y -= size * 1.5; row = ""; };
    for (const word of line.split(" ")) {
      if (row && font.widthOfTextAtSize(`${row} ${word}`, size) > 485) draw();
      row = row ? `${row} ${word}` : word;
    }
    draw();
  });
  return pdf.save();
}
