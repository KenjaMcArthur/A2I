import "dotenv/config";

/**
 * Point every test at the separate test database, never your working data.
 * Runs before any test file imports the app's database client.
 */
const testUrl = process.env.DATABASE_URL_TEST;
if (!testUrl) throw new Error("DATABASE_URL_TEST is not set. Copy .env.example to .env (see README).");
if (testUrl === process.env.DATABASE_URL) throw new Error("DATABASE_URL_TEST must differ from DATABASE_URL.");
process.env.DATABASE_URL = testUrl;

// Uploaded files from tests go to a temporary folder, not the app's storage folder.
process.env.A2IK_STORAGE_DIR = (await import("node:path")).join((await import("node:os")).tmpdir(), "a2ik-test-storage");
process.env.A2IK_KEY_FILE = (await import("node:path")).join((await import("node:os")).tmpdir(), "a2ik-test-storage", "key", "document-key.txt");
// Tests never call a real AI model.
process.env.A2IK_AI_PROVIDER = "fixture";
