import { describe, expect, it } from "vitest";
import { canReleaseAccess, stagesReached, visibleConfidentiality } from "@/security/stage-permissions";
import { actionLabel, decisionKind } from "@/modules/governance/register";

describe("stage permissions", () => {
  it("counts a stage reached from the current stage or the recorded history", () => {
    expect(stagesReached("DUE_DILIGENCE")).toEqual({ spaSigned: false, completed: false });
    expect(stagesReached("SPA_SIGNED")).toEqual({ spaSigned: true, completed: false });
    expect(stagesReached("ON_HOLD", ["SPA_SIGNED"])).toEqual({ spaSigned: true, completed: false });
    expect(stagesReached("POST_CLOSE")).toEqual({ spaSigned: true, completed: true });
  });

  it("gives each role the documents it may see at each stage", () => {
    const before = stagesReached("LOI");
    const after = stagesReached("SPA_SIGNED");
    expect(visibleConfidentiality("INTEGRATION_MANAGER", before)).toEqual(["RESTRICTED", "CONTROLLED", "PEOPLE", "SHARED"]);
    for (const stage of [before, after]) expect(visibleConfidentiality("HR_LEAD", stage)).toEqual(["PEOPLE", "SHARED"]);
    expect(visibleConfidentiality("FUNCTIONAL_LEAD", before)).toEqual(["SHARED"]);
    expect(visibleConfidentiality("FUNCTIONAL_LEAD", after)).toEqual(["CONTROLLED", "SHARED"]);
    expect(visibleConfidentiality("ACQUIRED_LEADERSHIP", stagesReached("COMPLETED"))).toEqual(["SHARED"]);
    expect(canReleaseAccess(after)).toBe(false);
    expect(canReleaseAccess(stagesReached("COMPLETED"))).toBe(true);
  });
});

describe("decision register", () => {
  it("sorts audit actions into kinds of decision, leaving routine activity out", () => {
    expect(decisionKind("fact.approved")).toBe("Approval");
    expect(decisionKind("risk.edited_and_approved")).toBe("Approval");
    expect(decisionKind("obligation.validated")).toBe("Approval");
    expect(decisionKind("fact.rejected")).toBe("Rejection");
    expect(decisionKind("risk.accepted")).toBe("Risk acceptance");
    expect(decisionKind("member.role_changed")).toBe("Permission");
    expect(decisionKind("document.confidentiality_changed")).toBe("Permission");
    expect(decisionKind("plan.date_change_accepted")).toBe("Other decision");
    expect(decisionKind("document.uploaded")).toBeNull();
    expect(decisionKind("auth.signed_in")).toBeNull();
    expect(actionLabel("fact.edited_and_approved")).toBe("Fact edited and approved");
  });
});
