import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { chromium } from "playwright";
import { auditedBody, expectedRestartRead } from "./browser-response.js";

// A deliberate reload can discard a response before the asynchronous auditor reads its body.
const server = createServer((request, response) => {
  if (request.url === "/api/runtime") {
    response.writeHead(503, { "Content-Type": "application/json" });
    response.end('{"error":{"code":"UNAVAILABLE"}}');
  } else {
    response.writeHead(200, { "Content-Type": "text/html" });
    response.end("<!doctype html><title>Restart audit regression</title>");
  }
});
server.listen(0, "127.0.0.1");
await once(server, "listening");
const address = server.address();
assert(address && typeof address === "object");
const browser = await chromium.launch({
  headless: true,
  ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH
    ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH }
    : {}),
});
try {
  const page = await browser.newPage();
  await page.goto(`http://127.0.0.1:${address.port}`);
  const pending = page.waitForResponse((response) => response.url().endsWith("/api/runtime"));
  await page.evaluate(() => {
    return fetch("/api/runtime", { method: "POST" }).then((response) => response.text());
  });
  const response = await pending;
  let reloaded = false;
  reloaded = true;
  await page.reload();
  const result = await auditedBody(response, () => reloaded);
  assert.equal(result.interruptedByReload, true);
  assert.equal(
    expectedRestartRead("/api/runtime", 503, "astra.game_read_match", true, result),
    true,
  );
  assert.equal(expectedRestartRead("/api/runtime", 503, "astra.game_command", true, result), false);
  console.log(
    "PASS real Chromium navigation interrupts a 503 read body; mutation failures remain unexpected",
  );
} finally {
  await browser.close();
  server.closeAllConnections();
  await new Promise<void>((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
}
