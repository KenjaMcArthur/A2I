import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { createAcquisition } from "@/modules/acquisitions/service";
import { buildCorpus } from "@/modules/advisor/corpus";
import { getBoard } from "@/modules/board/queries";
import { getMyActions } from "@/modules/collaboration/service";
import { getDecisionRegister } from "@/modules/governance/register";
import { STATEMENTS } from "@/modules/people/change-plan";
import { addChange, approveChange, editChange, rateChange } from "@/modules/people/changes";
import { recordCheckIn, setCheckInAction } from "@/modules/people/check-ins";
import { addMessage, checkMessage, decideMessage, editMessage, getSharedMessages, removeMessage, shareMessage, type MessageInput } from "@/modules/people/messages";
import { getChangePlan } from "@/modules/people/queries";
import { addKeyRole, saveKeyRole } from "@/modules/people/roles";
import { getDeckPreview } from "@/modules/presentation/service";
import { addMember, removeMember } from "@/modules/team/service";
import { resetDatabase } from "../support/fixtures";

let users: Awaited<ReturnType<typeof resetDatabase>>;
let id: string;
/** `outsider` plays the HR lead, `target` the acquired company's leadership. */
let hr: string;

beforeEach(async () => {
  users = await resetDatabase();
  hr = users.outsider.id;
  id = (await createAcquisition(users.im.id, { codeName: "Project Brij", sector: "Retail Software", country: "GB", currency: "GBP" })).id;
  await addMember(users.im.id, id, users.pd.id, "PORTFOLIO_DIRECTOR");
  await addMember(users.im.id, id, users.lead.id, "FUNCTIONAL_LEAD");
  await addMember(users.im.id, id, hr, "HR_LEAD");
});
afterAll(async () => {
  await db.$disconnect();
});

const input = (over: Partial<MessageInput> = {}): MessageInput => ({ audience: "EMPLOYEES", title: "Welcome", body: "Zebra: your job and team stay the same.", likelyQuestions: "", senderRole: "Chief Executive Officer", day: 0, ...over });
const get = async (mid: string) => (await getChangePlan(users.im.id, id)).messages.find((m) => m.id === mid)!;
const draft = (over?: Partial<MessageInput>) => addMessage(users.im.id, id, input(over));
const complete = (date: string) => db.acquisition.update({ where: { id }, data: { stage: "COMPLETED", expectedCompletion: new Date(date) } });
async function approved(over?: Partial<MessageInput>) {
  const m = await draft(over);
  await checkMessage(hr, id, m.id, 1, "CHECKED", "");
  await decideMessage(users.pd.id, id, m.id, 1, "APPROVED", "");
  return m;
}

describe("communication plan", () => {
  it("can't be approved without both HR's check and an approver", async () => {
    const m = await draft();
    await expect(decideMessage(users.pd.id, id, m.id, 1, "APPROVED", "")).rejects.toThrow(/HR has to check/);
    await expect(checkMessage(users.im.id, id, m.id, 1, "CHECKED", "")).rejects.toThrow(/HR lead/);
    await checkMessage(hr, id, m.id, 1, "CHECKED", "");
    expect((await get(m.id)).status).toBe("CHECKED");
    await expect(decideMessage(hr, id, m.id, 1, "APPROVED", "")).rejects.toThrow(/Portfolio Director/);
    await expect(decideMessage(users.im.id, id, m.id, 1, "APPROVED", "")).rejects.toThrow(/Portfolio Director/);
    await decideMessage(users.pd.id, id, m.id, 1, "APPROVED", "");
    expect(await get(m.id)).toMatchObject({ status: "APPROVED", checkedBy: "Test outsider", approvedBy: "Test pd" });
  });

  it("with no HR lead, whoever did the HR check can't also approve", async () => {
    await removeMember(users.im.id, id, hr);
    const m = await draft({ day: 20 });
    await checkMessage(users.im.id, id, m.id, 1, "CHECKED", "");
    await expect(decideMessage(users.im.id, id, m.id, 1, "APPROVED", "")).rejects.toThrow(/someone else/);
    await decideMessage(users.pd.id, id, m.id, 1, "APPROVED", "");
  });

  it("an edit takes back the check, approval and sharing, and nobody approves wording they haven't seen", async () => {
    const m = await approved();
    await shareMessage(users.im.id, id, m.id, true);
    await editMessage(users.im.id, id, m.id, 1, input({ body: "New wording" }));
    expect(await get(m.id)).toMatchObject({ status: "DRAFT", version: 2, sharedAt: null, approvedBy: null, checkedBy: null });
    await expect(checkMessage(hr, id, m.id, 1, "CHECKED", "")).rejects.toThrow(/has changed/);
    await checkMessage(hr, id, m.id, 2, "RETURNED", "Too vague");
    expect((await get(m.id)).returnNote).toBe("Too vague");
    expect((await getMyActions(users.im.id)).map((a) => a.text)).toContain("1 message was sent back to you");
  });

  it("moving the completion date moves every message date and keeps the approvals", async () => {
    await approved({ day: 0 });
    await draft({ day: 10 });
    const dates = async (d: string) => {
      await db.acquisition.update({ where: { id }, data: { expectedCompletion: new Date(d) } });
      return (await getChangePlan(users.im.id, id)).messages.map((m) => [m.date!.toISOString().slice(0, 10), m.status]);
    };
    expect(await dates("2027-03-01")).toEqual([["2027-03-01", "APPROVED"], ["2027-03-11", "DRAFT"]]);
    expect(await dates("2027-04-15")).toEqual([["2027-04-15", "APPROVED"], ["2027-04-25", "DRAFT"]]);
  });

  it("acquired leadership reads only shared, approved messages, and only once released", async () => {
    await complete("2026-11-01");
    const m = await approved();
    await approved({ title: "Not shared" });
    await shareMessage(users.pd.id, id, m.id, true);
    await addMember(users.im.id, id, users.target.id, "ACQUIRED_LEADERSHIP");
    await expect(getSharedMessages(users.target.id, id)).rejects.toThrow();
    await db.acquisitionMember.update({ where: { acquisitionId_userId: { acquisitionId: id, userId: users.target.id } }, data: { accessReleasedAt: new Date() } });
    expect((await getSharedMessages(users.target.id, id)).messages.map((x) => x.title)).toEqual(["Welcome"]);
    await expect(getChangePlan(users.target.id, id)).rejects.toThrow();
    await expect(getSharedMessages(users.lead.id, id)).rejects.toThrow();
    const unshared = await draft();
    await expect(shareMessage(users.im.id, id, unshared.id, true)).rejects.toThrow(/approved/);
  });
});

describe("change list", () => {
  const change = { title: "New payroll system", teams: ["finance", "made-up"], startDay: 5, altersMandate: true, leadersConcern: "Month end" };
  it("HR rates, and the Portfolio Director approves only what alters the mandate; an edit takes both back", async () => {
    const c = await addChange(users.im.id, id, change);
    expect(c.teams).toEqual(["finance"]);
    await expect(addChange(hr, id, change)).rejects.toThrow(/Integration Manager/);
    await expect(approveChange(users.pd.id, id, c.id, 1)).rejects.toThrow(/rate/);
    await expect(rateChange(users.im.id, id, c.id, 1, { difficulty: "HIGH", support: "Training" })).rejects.toThrow(/HR lead/);
    await rateChange(hr, id, c.id, 1, { difficulty: "HIGH", support: "Training" });
    await expect(approveChange(users.im.id, id, c.id, 2)).rejects.toThrow(/Portfolio Director/);
    await approveChange(users.pd.id, id, c.id, 2);
    const minor = await addChange(users.im.id, id, { ...change, altersMandate: false });
    await rateChange(hr, id, minor.id, 1, { difficulty: "LOW", support: "None needed" });
    await expect(approveChange(users.pd.id, id, minor.id, 2)).rejects.toThrow(/needs no approval/);
    expect((await getChangePlan(users.pd.id, id)).busy).toHaveLength(1);
    await editChange(users.im.id, id, c.id, 2, { ...change, startDay: 50 });
    expect((await getChangePlan(users.pd.id, id)).changes.find((x) => x.id === c.id)).toMatchObject({ difficulty: null, approvedAt: null, startDay: 50 });
  });
});

describe("staff check-ins", () => {
  const totals = (agree: number, neutral: number, disagree: number) => Object.fromEntries(STATEMENTS.map((s) => [s.key, { agree, neutral, disagree }]));
  const today = new Date("2027-04-15");
  it("opens on its day after completion, keeps totals only, and the Integration Manager says what happens next", async () => {
    const first = { day: 30, responses: 40, totals: totals(30, 6, 4) };
    await expect(recordCheckIn(hr, id, first, today)).rejects.toThrow(/not due/);
    await complete("2027-03-01"); // Day 30 is 30 March, Day 60 is 29 April
    await expect(recordCheckIn(hr, id, first, new Date("2027-03-29"))).rejects.toThrow(/not due/);
    await expect(recordCheckIn(users.im.id, id, first, today)).rejects.toThrow(/HR lead/);
    const withComment = { ...first.totals, informed: { ...first.totals.informed, comment: "Sam is unhappy" }, extra: { agree: 1, neutral: 0, disagree: 0 } };
    await recordCheckIn(hr, id, { ...first, totals: withComment }, today);
    expect((await db.staffCheckIn.findFirstOrThrow()).totals).toEqual(first.totals);
    await expect(recordCheckIn(hr, id, first, today)).rejects.toThrow(/recorded already/);
    await expect(recordCheckIn(hr, id, { ...first, day: 60 }, today)).rejects.toThrow(/not due/);
    await expect(recordCheckIn(hr, id, { ...first, day: 45 }, today)).rejects.toThrow(/30, 60 and 100/);
    const plan = await getChangePlan(users.pd.id, id);
    expect(plan.trend[0].results).toEqual([{ day: 30, agree: 75, change: null }]);
    await expect(setCheckInAction(hr, id, plan.checkIns[0].id, "x")).rejects.toThrow(/Integration Manager/);
    await setCheckInAction(users.im.id, id, plan.checkIns[0].id, "Weekly questions session");
    expect((await getChangePlan(hr, id)).checkIns[0].action).toBe("Weekly questions session");
  });
});

describe("who sees it", () => {
  it("a functional lead sees no page, card, register line, action or slide row; Ask A2IK doesn't either", async () => {
    await approved({ title: "Zebra welcome" });
    await draft({ title: "Zebra draft" });
    await addChange(users.im.id, id, { title: "Zebra change", teams: ["sales"], startDay: 1, altersMandate: false, leadersConcern: "" });
    await expect(getChangePlan(users.lead.id, id)).rejects.toThrow();
    await expect(draftAs(users.lead.id)).rejects.toThrow();
    const lead = users.lead.id;
    const seen = JSON.stringify([await getBoard(lead, id, new Date()), await getDecisionRegister(lead, id), await getMyActions(lead), await getDeckPreview(lead, id), await buildCorpus(users.im.id, id)]);
    expect(seen).not.toMatch(/Zebra|message for HR|change for HR/);
    const board = await getBoard(hr, id, new Date());
    expect(board.cards.filter((c) => c.kind === "people").map((c) => [c.title, c.mine])).toEqual([["1 message for HR to check", true], ["1 change for HR to rate", true]]);
    expect(JSON.stringify(await getDecisionRegister(users.pd.id, id))).toContain("Zebra welcome");
  });
  const draftAs = (user: string) => addMessage(user, id, input());

  it("slide 15 shows approved People records only, by job and never by name", async () => {
    const role = { title: "Chief Technology Officer", workstream: "WS08", holderName: null, vacant: false, critical: true, why: "Runs the platform", noticeMonths: null, standIn: null, leavesAfterMonths: 9, handoverMonths: 6, retention: "UNKNOWN" as const };
    const from = { kind: "statement" as const, statedBy: "Chief Executive Officer", statedOn: new Date("2026-12-01") };
    await addKeyRole(hr, id, role, from);
    await addKeyRole(hr, id, { ...role, title: "Unreviewed role" }, from);
    const cto = await db.keyRole.findFirstOrThrow({ where: { title: "Chief Technology Officer" } });
    await saveKeyRole(hr, id, cto.id);
    await approved();
    const waiting = await draft({ title: "Not yet approved" });
    const slide15 = async (user: string) => (await getDeckPreview(user, id)).find((s) => s.number === 15)!;
    const before = await slide15(users.pd.id);
    expect(before.isDraft).toBe(true);
    expect(before.table!.rows.map((r) => r.cells[2])).toEqual(["Chief Technology Officer", "Welcome"]);
    expect(JSON.stringify(before)).not.toMatch(/Unreviewed role|Not yet approved|9 months|leave after/);
    await removeMessage(users.im.id, id, waiting.id);
    await db.keyRole.deleteMany({ where: { title: "Unreviewed role" } });
    expect((await slide15(users.pd.id)).isDraft).toBe(false);
    expect(JSON.stringify(await slide15(users.lead.id))).not.toMatch(/Chief Technology Officer|Welcome/);
  });
});
