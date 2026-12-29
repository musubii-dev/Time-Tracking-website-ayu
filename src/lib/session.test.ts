import { test } from "node:test";
import assert from "node:assert/strict";
import { createToken, staffId, verifyToken } from "./session";

process.env.SESSION_SECRET = "test-secret-at-least-16"; // read when signing, not at import

test("staff tokens carry the employee id and are not admin tokens", () => {
  const t = createToken("staff-7", 60);
  assert.equal(staffId(t), 7);
  assert.equal(verifyToken(t, "admin"), false);
  assert.equal(staffId(createToken("admin", 60)), null);
});

test("tampered or expired staff tokens are refused", () => {
  const t = createToken("staff-7", 60);
  const [, exp, sig] = t.split(".");
  assert.equal(staffId(`staff-8.${exp}.${sig}`), null);
  assert.equal(staffId(createToken("staff-7", -1)), null);
});
