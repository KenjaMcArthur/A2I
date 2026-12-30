/** The password in .env.example. Everyone can read it there, so a real copy of A2IK replaces it (decision D-33). */
export const DEFAULT_PASSWORD = "a2ik_local_only";

/**
 * Pure: the contents of .env with the new password in both database addresses, and in POSTGRES_PASSWORD, which
 * Docker uses if the database is ever created again.
 */
export function withNewPassword(env: string, password: string): string {
  const eol = env.includes("\r\n") ? "\r\n" : "\n";
  const swapped = env.replace(/^(DATABASE_URL(?:_TEST)?=.*:)a2ik_local_only(@localhost)/gm, (_, before: string, after: string) => before + password + after);
  const line = `POSTGRES_PASSWORD=${password}`;
  if (/^POSTGRES_PASSWORD=/m.test(swapped)) return swapped.replace(/^POSTGRES_PASSWORD=[^\r\n]*/m, () => line);
  return `${swapped.replace(/\s*$/, "")}${eol}${eol}# The local database's own password, created by A2IK. Keep it the same as in the addresses above.${eol}${line}${eol}`;
}
