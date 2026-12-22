import typesJson from "../../../library/growth/opportunity-types.v1.json";

/** Starter list of initiative types (library/growth/opportunity-types.v1.json). People write the opportunity itself. */
export type OpportunityType = {
  key: string;
  category: string;
  title: string;
  benefitType: "REVENUE" | "COST_SAVING";
  workstream: string;
  description: string;
  measure: string;
};

export const OPPORTUNITY_TYPES_VERSION: string = typesJson.version;
export const OPPORTUNITY_TYPES = typesJson.types as OpportunityType[];
export const opportunityType = (key: string) => OPPORTUNITY_TYPES.find((t) => t.key === key);

export const SCENARIOS = ["DOWNSIDE", "BASE", "UPSIDE"] as const;
export type ScenarioKey = (typeof SCENARIOS)[number];
export const SCENARIO_LABEL: Record<ScenarioKey, string> = { DOWNSIDE: "Downside", BASE: "Base", UPSIDE: "Upside" };
export const BASIS_LABEL = { MANAGEMENT_ESTIMATE: "Management estimate", ASSUMPTION: "Assumption", ILLUSTRATIVE: "Illustrative scenario" } as const;
