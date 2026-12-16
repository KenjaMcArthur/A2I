import catalogueJson from "../../../library/profile-fields/company-profile.v1.json";

/**
 * The company profile field catalogue: the list of facts A2IK expects about an acquired company.
 * It lives in /library as data (not code) so the methodology can change without touching the app.
 * "Missing information" is computed against this list.
 */
export type FieldType = "text" | "integer" | "year" | "money" | "percent";

export type ProfileField = {
  key: string;
  label: string;
  group: string;
  type: FieldType;
  required: boolean;
  periodic?: boolean;
  slides: number[];
};

export const CATALOGUE_VERSION: string = catalogueJson.version;
export const PROFILE_FIELDS = catalogueJson.fields as ProfileField[];
export const FIELD_KEYS = PROFILE_FIELDS.map((f) => f.key) as [string, ...string[]];

const byKey = new Map(PROFILE_FIELDS.map((f) => [f.key, f]));

export function getField(key: string): ProfileField | undefined {
  return byKey.get(key);
}

/** Field groups in catalogue order, for displaying the profile. */
export const FIELD_GROUPS = [...new Set(PROFILE_FIELDS.map((f) => f.group))];
