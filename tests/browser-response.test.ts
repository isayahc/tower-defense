import assert from "node:assert/strict";
import { test } from "node:test";
import type { Response } from "playwright";
import { auditedBody, expectedRestartRead } from "../scripts/browser-response.js";

function response(body: string | Error): Response {
  return {
    body: async () => {
      if (body instanceof Error) throw body;
      return Buffer.from(body);
    },
  } as Response;
}

test("restart auditing distinguishes an interrupted body from invalid server JSON", async () => {
  const interrupted = await auditedBody(response(new Error("navigation aborted")), () => true);
  assert.equal(
    expectedRestartRead("/api/runtime", 503, "astra.game_read_match", true, interrupted),
    true,
  );
  for (const body of ["", "not json", "null", '{"error":{"code":"OTHER"}}']) {
    const result = await auditedBody(response(body), () => true);
    assert.equal(
      expectedRestartRead("/api/runtime", 503, "astra.game_read_match", true, result),
      false,
    );
  }
  const unrelated = await auditedBody(response(new Error("body unavailable")), () => false);
  assert.equal(
    expectedRestartRead("/api/runtime", 503, "astra.game_read_match", true, unrelated),
    false,
  );
  for (const code of ["UNAVAILABLE", "SCHEDULER_UNAVAILABLE"]) {
    const result = await auditedBody(response(JSON.stringify({ error: { code } })), () => false);
    assert.equal(
      expectedRestartRead("/api/runtime", 503, "astra.game_read_match", true, result),
      true,
    );
  }
  assert.equal(
    expectedRestartRead("/api/runtime", 503, "astra.game_read_match", false, interrupted),
    false,
  );
  assert.equal(
    expectedRestartRead("/api/runtime", 503, "astra.game_command", true, interrupted),
    false,
  );
  assert.equal(
    expectedRestartRead("/api/runtime", 500, "astra.game_read_match", true, interrupted),
    false,
  );
  assert.equal(
    expectedRestartRead("/api/session", 503, "astra.game_read_match", true, interrupted),
    false,
  );
});
