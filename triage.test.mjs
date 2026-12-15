import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createApp } from "./server.mjs";

const server = createApp();
let url;

before(async () => {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  url = `http://127.0.0.1:${server.address().port}/api/triage`;
});

after(() => new Promise((resolve) => server.close(resolve)));

async function post(body, expectedStatus = 200) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
  });
  assert.equal(response.status, expectedStatus);
  return response.json();
}

test("invalid JSON or text returns 400", async () => {
  const invalid = ["", "{", "null", "[]", "{}"];
  for (const text of ["", "  \t\n", null, 42, false, [], {}]) {
    invalid.push(JSON.stringify({ text }));
  }
  for (const body of invalid) {
    assert.deepEqual(await post(body, 400), { status: "invalid_input" }, body);
  }
});

for (const [text, topic] of [
  ["Когда доставка?", "delivery"],
  ["Сколько стоит? Цена?", "pricing"],
  ["Есть ли гарантия?", "other"],
]) {
  test(`ready: ${topic}`, async () => {
    assert.deepEqual(await post(JSON.stringify({ text })), {
      status: "ready", topic, draft: "Спасибо за обращение. Уточним детали заявки.",
    });
  });
}

for (const text of ["[timeout]", "[error]", "[bad-json]", "[bad-topic]", "[empty-draft]"]) {
  test(`manual review: ${text}`, async () => {
    const start = performance.now();
    const result = await post(JSON.stringify({ text }));
    assert.deepEqual(result, { status: "manual_review", topic: null, draft: null });
    if (text === "[timeout]") {
      // Allow for HTTP and CI scheduling overhead, but not the mock's full 1.2 s delay.
      assert.ok(performance.now() - start < 800, "request waited too long for the model");
    }
  });
}
