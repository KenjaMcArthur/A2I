import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { withNewPassword } from "@/lib/database-password";
import { decrypt, encrypt } from "@/modules/documents/vault";

/** Encryption of stored documents and the database password (decision D-33). */
const key = randomBytes(32);
const data = Buffer.from("Project Atlas: revenue £5,200,000");

describe("the document vault", () => {
  it("gives back exactly what was stored, and hides it on disk", () => {
    const file = encrypt(data, key, "a.pdf");
    expect(file.includes("Atlas")).toBe(false);
    expect(decrypt(file, key, "a.pdf").equals(data)).toBe(true);
    expect(encrypt(data, key, "a.pdf").equals(file)).toBe(false); // the same document never looks the same twice
  });

  it("refuses a file changed by one byte, wherever the byte is", () => {
    const file = encrypt(data, key, "a.pdf");
    for (let i = 0; i < file.length; i++) {
      const changed = Buffer.from(file);
      changed[i] ^= 1;
      expect(() => decrypt(changed, key, "a.pdf")).toThrow();
    }
    expect(() => decrypt(file.subarray(0, 20), key, "a.pdf")).toThrow("damaged");
  });

  it("refuses the wrong key, and one file put in another's place", () => {
    const file = encrypt(data, key, "a.pdf");
    expect(() => decrypt(file, randomBytes(32), "a.pdf")).toThrow("different key");
    expect(() => decrypt(file, key, "b.pdf")).toThrow("altered");
  });
});

describe("the database password", () => {
  it("replaces the example password in both addresses and leaves the rest of .env alone", () => {
    const env = 'DATABASE_URL="postgresql://a2ik:a2ik_local_only@localhost:5432/a2ik?schema=public"\r\nDATABASE_URL_TEST="postgresql://a2ik:a2ik_local_only@localhost:5432/a2ik_test"\r\nA2IK_AI_PROVIDER=fixture\r\n';
    const after = withNewPassword(env, "n3w-Secret");
    expect(after).not.toContain("a2ik_local_only");
    expect(after.match(/a2ik:n3w-Secret@localhost/g)).toHaveLength(2);
    expect(after).toContain("A2IK_AI_PROVIDER=fixture\r\n");
    expect(after).toContain("\r\nPOSTGRES_PASSWORD=n3w-Secret\r\n");
    expect(withNewPassword(after, "other").match(/POSTGRES_PASSWORD/g)).toHaveLength(1);
  });
});
