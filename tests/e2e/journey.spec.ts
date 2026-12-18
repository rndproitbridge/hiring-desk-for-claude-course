import { randomUUID } from "node:crypto";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { demoCvs, toPdf } from "../../scripts/lib/cvs";
import { makeCompany } from "../db/world";

const PASSWORD = "Test-password-1";
const shot = (page: Page, name: string) => page.screenshot({ path: `test-results/shots/${name}.png`, fullPage: true });
const pdf = async (name: string, text: string) => ({ name, mimeType: "application/pdf", buffer: Buffer.from(await toPdf(text)) });

async function staff(browser: Browser, email: string) {
  const page = await (await browser.newContext()).newPage();
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Today", exact: true })).toBeVisible(); // staff land on Today
  return page;
}

async function apply(page: Page, jobUrl: string, cv: { name: string; text: string }) {
  await page.goto(jobUrl);
  await page.getByLabel("Full name").fill(cv.name);
  await page.getByLabel("Phone").fill("90000 00101");
  await page.getByLabel("Email").fill(`e2e-${randomUUID().slice(0, 8)}@test.example`);
  await page.getByLabel("Choose a password").fill(PASSWORD);
  await page.getByLabel("Yes, you may").check();
  await page.getByLabel("CV", { exact: false }).last().setInputFiles(await pdf("cv.pdf", cv.text));
  await page.getByRole("button", { name: "Send application" }).click();
  await expect(page.getByTestId("status")).toBeVisible();
}

test("from job post to joined", async ({ browser }) => {
  test.slow();
  const co = await makeCompany();
  const hr = await staff(browser, `hr-${co.tag}@test.example`);

  // 1. Job post
  await hr.goto("/staff/jobs/new");
  await hr.getByLabel("Job title").fill("Store Manager");
  await hr.getByLabel(/notes/i).fill("Need a store manager for our Pune store. Team of 12, stock and cash, fixed shifts.");
  await hr.getByRole("button", { name: /draft/i }).click();
  await expect(hr.getByRole("heading", { name: "Store Manager" })).toBeVisible();
  expect(await hr.getByText("No draft yet").count()).toBe(0); // the page must already know the AI is busy
  await expect(hr.getByRole("button", { name: "Publish job" })).toBeVisible({ timeout: 30_000 });
  await expect(hr.getByLabel("Weight of criterion 1")).toHaveValue("40");
  await shot(hr, "1-job");
  await hr.getByRole("button", { name: "Publish job" }).click();
  const jobUrl = (await hr.getByRole("link", { name: "Public job page" }).getAttribute("href"))!;

  // 2. Apply, and 3. screening without a click
  const candidate = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  const cv = demoCvs().find((c) => c.file === "kavita-joshi")!;
  await apply(candidate, jobUrl, cv);
  await shot(candidate, "2-applied");
  await hr.goto("/staff/pipeline");
  await hr.getByRole("link", { name: /Kavita Joshi/ }).click();
  await expect(hr.getByTestId("stage")).toHaveText("Screened", { timeout: 30_000 });
  await hr.getByText("Why? Read the CV as the AI saw it").click();
  const seen = hr.getByRole("region", { name: "Screening" });
  await expect(seen).not.toContainText(/Kavita|Prakash|Women|Mother of/);
  await shot(hr, "3-screened");

  // Gate 1
  await hr.getByRole("button", { name: "Do not continue" }).click();
  await expect(hr.getByText("Write a short reason")).toBeVisible();
  await hr.getByLabel("Your reason").fill("Strong store experience");
  await hr.getByRole("button", { name: "Invite to interview" }).click();
  await hr.getByRole("button", { name: "Create the link" }).click();
  const link = (await hr.locator("a[href*='/i/']").getAttribute("href"))!;

  // 4. Interview: somebody else cannot open the link
  const stranger = await (await browser.newContext()).newPage();
  await apply(stranger, jobUrl, demoCvs().find((c) => c.file === "pooja-reddy")!);
  await stranger.goto(link);
  await expect(stranger.getByText("does not work for your account")).toBeVisible();
  await expect(stranger.locator("body")).not.toContainText("Kavita");

  await candidate.goto(link);
  await expect(candidate.getByRole("heading", { name: "You will be talking to an AI" })).toBeVisible();
  await shot(candidate, "4-interview-start");
  await candidate.getByRole("checkbox").check();
  await candidate.getByRole("button", { name: "Start the interview" }).click();
  for (let n = 1; n <= 8; n++) {
    const box = candidate.getByLabel("Your answer"), end = candidate.getByText("Your interview is finished");
    await expect(box.and(candidate.locator(":enabled")).or(end).first()).toBeVisible();
    if (await end.isVisible()) break;
    await expect(candidate.getByText("Request a human interview")).toBeVisible();
    await box.fill(`Answer ${n}: I planned the rosters two weeks ahead and counted stock every Monday.`);
    if (n === 2) await shot(candidate, "4-interview");
    const turns = await candidate.locator("ol > li").count();
    await candidate.getByRole("button", { name: "Send answer" }).click();
    await expect.poll(async () => (await end.isVisible()) || (await candidate.locator("ol > li").count()) >= turns + 2).toBe(true);
  }
  await expect(candidate.getByText("Your interview is finished")).toBeVisible();

  // Gate 2
  await expect(hr.getByTestId("stage")).toHaveText("Interviewed", { timeout: 30_000 });
  await shot(hr, "5-interviewed");
  await hr.getByRole("button", { name: "Prepare an offer" }).click();

  // 5. Offer and Gate 3
  await hr.getByLabel(/Salary/).fill("620000");
  await hr.getByLabel("Joining date").fill("2027-06-01");
  await hr.getByRole("button", { name: "Draft the letter" }).click();
  const letter = hr.locator("textarea[name=letter]");
  await expect(letter).toHaveValue(/₹6,20,000 a year/, { timeout: 30_000 });
  await shot(hr, "6-offer");
  const good = await letter.inputValue();
  await letter.fill(good.replace("6,20,000", "9,20,000"));
  await hr.getByRole("button", { name: "Approve and send" }).click();
  await expect(hr.getByText("the salary you entered")).toBeVisible();
  await letter.fill(good);
  await hr.getByRole("button", { name: "Approve and send" }).click();
  await expect(hr.getByTestId("stage")).toHaveText("Offer sent");

  await candidate.getByRole("link", { name: "My applications" }).click();
  await expect(candidate.getByText("₹6,20,000 a year")).toBeVisible();
  await shot(candidate, "6-offer-letter");
  await candidate.getByRole("button", { name: "Accept the offer" }).click();
  await expect(candidate.getByTestId("status")).toHaveText("Welcome aboard");

  // 6. Onboarding
  const item = (title: string) => candidate.locator(`[data-item="${title}"]`);
  for (const title of ["PAN card", "Aadhaar card", "Bank proof"]) {
    await item(title).getByLabel(/File/).setInputFiles(await pdf("scan.pdf", "SAMPLE"));
    await item(title).getByLabel(/Last 4/).fill("234F");
    await item(title).getByRole("button", { name: "Send" }).click();
    await expect(item(title)).toContainText("HR is checking it");
  }
  await item("Emergency contact").getByLabel("Their name").fill("Prakash");
  await item("Emergency contact").getByLabel("Relation").fill("Husband");
  await item("Emergency contact").getByLabel("Phone").fill("90000 00199");
  await item("Emergency contact").getByRole("button", { name: "Send" }).click();
  for (const title of ["Code of conduct", "Leave and working hours"]) {
    await item(title).getByRole("checkbox").check();
    await item(title).getByRole("button", { name: "Sign" }).click();
    await expect(item(title)).toContainText("Signed");
  }
  await item("Read the Day-1 plan").getByRole("button").click();
  await expect(candidate.getByText("3 of 7 done")).toBeVisible();
  await candidate.getByLabel("Your question").fill("What is the dress code?");
  await candidate.getByRole("button", { name: "Ask", exact: true }).click();
  await expect(candidate.getByText("Please ask HR.")).toBeVisible({ timeout: 30_000 });
  await shot(candidate, "7-onboarding");

  await hr.getByRole("link", { name: "Open their onboarding" }).click();
  for (const title of ["PAN card", "Aadhaar card", "Bank proof", "Emergency contact"]) {
    await hr.locator(`[data-item="${title}"]`).getByRole("button", { name: "Accept" }).click();
    await expect(hr.locator(`[data-item="${title}"]`)).toContainText("Done");
  }
  await shot(hr, "7-onboarding-hr");
  await hr.getByRole("button", { name: "Mark as joined" }).click();
  await expect(candidate.getByTestId("status")).toHaveText("You have joined");

  await hr.goto("/staff/audit");
  for (const gate of [1, 2, 3]) await expect(hr.getByText(`Gate ${gate}: approved`)).toBeVisible();
  await shot(hr, "8-audit");
  await hr.goto("/staff/pipeline");
  await expect(hr.locator("[data-stage=joined]")).toContainText("Kavita Joshi");
  await shot(hr, "8-pipeline");
});

test("a hiring manager can read but not decide, and a candidate cannot open staff pages", async ({ browser }) => {
  const co = await makeCompany();
  const manager = await staff(browser, `manager-${co.tag}@test.example`);
  for (const path of ["/staff/audit", "/staff/onboarding", "/staff/handbook", "/staff/jobs/new"]) {
    await manager.goto(path);
    await expect(manager.locator("body")).toContainText(/could not find|not found/i);
  }
  const candidate = await (await browser.newContext()).newPage();
  await apply(candidate, `/careers/${co.jobId}`, demoCvs()[0]);
  await candidate.goto("/staff/pipeline");
  await expect(candidate.locator("body")).toContainText(/could not find|not found/i);
  const id = (await manager.goto("/staff/pipeline"), await manager.getByRole("link", { name: /Sunita Patil/ }).getAttribute("href"))!;
  await manager.goto(id);
  await expect(manager.getByRole("heading", { name: "Sunita Patil" })).toBeVisible();
  await expect(manager.getByRole("button", { name: "Invite to interview" })).toHaveCount(0);
});
