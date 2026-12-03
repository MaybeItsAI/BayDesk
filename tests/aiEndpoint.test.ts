import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  buildChatCompletionsUrl,
  buildModelsUrl,
  isLikelyNonChatModel,
  isLikelyVisionModel,
  isLocalAiEndpoint,
  isReasoningStyleModel,
  isSameAiHost,
  normalizeAiBaseUrl,
  resolveAiEndpoint,
} from "../src/shared/aiEndpoint.ts";
import {
  callLlm,
  fetchAiModels,
  parseModelsPayload,
  testAiConnection,
} from "../src/main/aiEngine.ts";
import { BayDeskStore, type SecretCipher } from "../src/main/store.ts";

const NOOP_CIPHER: SecretCipher = {
  isAvailable: () => false,
  encrypt: (v) => v,
  decrypt: (v) => v,
};

function makeJsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

test("resolveAiEndpoint normalizes relay root URLs, full endpoints, custom version paths, and exact # mode", () => {
  const root = resolveAiEndpoint("https://relay.example.com///");
  assert.equal(root.valid, true);
  assert.equal(root.baseUrl, "https://relay.example.com/v1");
  assert.equal(root.chatCompletionsUrl, "https://relay.example.com/v1/chat/completions");
  assert.equal(root.modelsUrl, "https://relay.example.com/v1/models");
  assert.equal(root.autoAppendedV1, true);
  assert.equal(root.strippedSuffix, false);

  const pastedFull = resolveAiEndpoint("https://relay.example.com/v1/chat/completions");
  assert.equal(pastedFull.baseUrl, "https://relay.example.com/v1");
  assert.equal(pastedFull.chatCompletionsUrl, "https://relay.example.com/v1/chat/completions");
  assert.equal(pastedFull.modelsUrl, "https://relay.example.com/v1/models");
  assert.equal(pastedFull.strippedSuffix, true);
  assert.equal(pastedFull.autoAppendedV1, false);

  const pastedRootChat = resolveAiEndpoint("https://relay.example.com/chat/completions");
  assert.equal(pastedRootChat.baseUrl, "https://relay.example.com");
  assert.equal(pastedRootChat.chatCompletionsUrl, "https://relay.example.com/chat/completions");
  assert.equal(pastedRootChat.strippedSuffix, true);

  const pastedModels = resolveAiEndpoint("https://relay.example.com/v1/models/");
  assert.equal(pastedModels.baseUrl, "https://relay.example.com/v1");
  assert.equal(pastedModels.strippedSuffix, true);

  const customSubpath = resolveAiEndpoint("https://relay.example.com/api/v1/");
  assert.equal(customSubpath.baseUrl, "https://relay.example.com/api/v1");
  assert.equal(customSubpath.autoAppendedV1, false);

  const exact = resolveAiEndpoint("https://custom.example.com#");
  assert.equal(exact.valid, true);
  assert.equal(exact.exactMode, true);
  assert.equal(exact.baseUrl, "https://custom.example.com");
  assert.equal(exact.chatCompletionsUrl, "https://custom.example.com/chat/completions");
  assert.equal(exact.autoAppendedV1, false);

  assert.equal(normalizeAiBaseUrl("localhost:8080"), "http://localhost:8080/v1");
  assert.equal(buildChatCompletionsUrl("api.openai.com"), "https://api.openai.com/v1/chat/completions");
  assert.equal(buildModelsUrl("https://api.deepseek.com/v1"), "https://api.deepseek.com/v1/models");

  assert.equal(resolveAiEndpoint("javascript:alert(1)").valid, false);
  assert.equal(resolveAiEndpoint("").valid, false);
});

test("endpoint host helpers and model capability detectors classify OpenAI and DeepSeek models accurately", () => {
  assert.equal(isLocalAiEndpoint("http://localhost:8080/v1"), true);
  assert.equal(isLocalAiEndpoint("http://127.0.0.1:8080/v1"), true);
  assert.equal(isLocalAiEndpoint("https://api.openai.com/v1"), false);

  assert.equal(
    isSameAiHost("https://relay.example.com", "https://relay.example.com/v1/chat/completions"),
    true
  );
  assert.equal(
    isSameAiHost("https://api.deepseek.com/v1", "https://api.openai.com/v1"),
    false
  );

  assert.equal(isLikelyVisionModel("gpt-4o-mini"), true);
  assert.equal(isLikelyVisionModel("gpt-4.1"), true);
  assert.equal(isLikelyVisionModel("o4-mini"), true);
  assert.equal(isLikelyVisionModel("o3-mini"), false);
  assert.equal(isLikelyVisionModel("deepseek-chat"), false);
  assert.equal(isLikelyVisionModel("text-embedding-3-large"), false);

  assert.equal(isLikelyNonChatModel("text-embedding-3-large"), true);
  assert.equal(isLikelyNonChatModel("whisper-1"), true);
  assert.equal(isLikelyNonChatModel("dall-e-3"), true);
  assert.equal(isLikelyNonChatModel("gpt-4.1-mini"), false);
  assert.equal(isLikelyNonChatModel("deepseek-chat"), false);

  assert.equal(isReasoningStyleModel("deepseek-reasoner"), true);
  assert.equal(isReasoningStyleModel("o4-mini"), true);
  assert.equal(isReasoningStyleModel("gpt-5-mini"), true);
  assert.equal(isReasoningStyleModel("gpt-4o-mini"), false);
});

test("parseModelsPayload handles OpenAI data and string arrays cleanly", () => {
  const openaiStyle = parseModelsPayload({
    object: "list",
    data: [
      { id: "gpt-4o-mini", owned_by: "openai" },
      { id: "deepseek-chat", owned_by: "deepseek" },
      { id: "gpt-4o-mini", owned_by: "duplicate" },
    ],
  });
  assert.deepEqual(openaiStyle, [
    { id: "deepseek-chat", ownedBy: "deepseek" },
    { id: "gpt-4o-mini", ownedBy: "openai" },
  ]);

  const listStyle = parseModelsPayload(["gpt-4.1", "gpt-4.1-mini"]);
  assert.deepEqual(listStyle, [{ id: "gpt-4.1" }, { id: "gpt-4.1-mini" }]);
});

test("fetchAiModels supports standard relays, keyless localhost, HTML errors, and HTTP 200 error envelopes", async () => {
  let lastUrl = "";
  let lastAuth: string | null = null;
  const okFetch: typeof fetch = async (input, init) => {
    lastUrl = String(input);
    const headers = new Headers(init?.headers);
    lastAuth = headers.get("Authorization");
    return makeJsonResponse({
      data: [{ id: "gpt-4.1-mini" }, { id: "deepseek-chat" }],
    });
  };

  const res = await fetchAiModels(
    { baseUrl: "https://relay.example.com", apiKey: "sk-relay-123" },
    okFetch
  );
  assert.equal(res.ok, true);
  assert.equal(lastUrl, "https://relay.example.com/v1/models");
  assert.equal(lastAuth, "Bearer sk-relay-123");
  assert.deepEqual(
    res.models.map((m) => m.id),
    ["deepseek-chat", "gpt-4.1-mini"]
  );

  // Localhost works without Authorization header
  const localRes = await fetchAiModels(
    { baseUrl: "http://localhost:8080", apiKey: "" },
    okFetch
  );
  assert.equal(localRes.ok, true);
  assert.equal(lastUrl, "http://localhost:8080/v1/models");
  assert.equal(lastAuth, null);

  // HTML page detection
  const htmlFetch: typeof fetch = async () =>
    new Response("<!DOCTYPE html><html><body>Relay Dashboard</body></html>", {
      status: 200,
      headers: { "Content-Type": "text/html" },
    });
  const htmlRes = await fetchAiModels(
    { baseUrl: "https://relay.example.com/v1", apiKey: "sk-123" },
    htmlFetch
  );
  assert.equal(htmlRes.ok, false);
  assert.match(htmlRes.message ?? "", /HTML/);

  // HTTP 200 with error envelope
  const envelopeErrFetch: typeof fetch = async () =>
    makeJsonResponse({ error: { message: "令牌已失效" } }, 200);
  const envRes = await fetchAiModels(
    { baseUrl: "https://relay.example.com/v1", apiKey: "sk-123" },
    envelopeErrFetch
  );
  assert.equal(envRes.ok, false);
  assert.match(envRes.message ?? "", /令牌已失效/);

  // HTTP 404 friendly guidance
  const notFoundFetch: typeof fetch = async () =>
    new Response("not found", { status: 404 });
  const nfRes = await fetchAiModels(
    { baseUrl: "https://relay.example.com/v1", apiKey: "sk-123" },
    notFoundFetch
  );
  assert.equal(nfRes.ok, false);
  assert.match(nfRes.message ?? "", /手动输入模型名称/);
});

test("callLlm retries without response_format/temperature on 400 and skips them upfront for reasoning models", async () => {
  const bodies: Array<Record<string, unknown>> = [];
  const retryFetch: typeof fetch = async (_input, init) => {
    const parsed = JSON.parse(String(init?.body)) as Record<string, unknown>;
    bodies.push(parsed);
    if (bodies.length === 1) {
      return makeJsonResponse(
        { error: { message: "response_format json_object is not supported" } },
        400
      );
    }
    return makeJsonResponse({
      choices: [
        {
          message: {
            content: [{ type: "text", text: '{"status":"ok"}' }],
          },
        },
      ],
    });
  };

  const retried = await callLlm(
    {
      baseUrl: "https://relay.example.com",
      model: "gpt-4o-mini",
      apiKey: "sk-test",
    },
    "Return JSON",
    "hi",
    { fetchFn: retryFetch }
  );
  assert.equal(bodies.length, 2);
  assert.deepEqual(bodies[0].response_format, { type: "json_object" });
  assert.equal(bodies[0].temperature, 0);
  assert.equal("response_format" in bodies[1], false);
  assert.equal("temperature" in bodies[1], false);
  assert.equal(retried.content, '{"status":"ok"}');

  // Reasoning model omits response_format and temperature on first attempt
  const reasoningBodies: Array<Record<string, unknown>> = [];
  const reasoningFetch: typeof fetch = async (_input, init) => {
    reasoningBodies.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
    return makeJsonResponse({
      choices: [{ message: { content: "OK" } }],
    });
  };

  const testRes = await testAiConnection(
    {
      baseUrl: "https://api.deepseek.com/v1",
      model: "deepseek-reasoner",
      apiKey: "sk-ds",
    },
    reasoningFetch
  );
  assert.equal(testRes.ok, true);
  assert.equal(reasoningBodies.length, 1);
  assert.equal("response_format" in reasoningBodies[0], false);
  assert.equal("temperature" in reasoningBodies[0], false);

  // model_not_found 400 must NOT trigger useless retry
  let calls = 0;
  const missingModelFetch: typeof fetch = async () => {
    calls += 1;
    return makeJsonResponse(
      { error: { message: "The model `bad-model` does not exist", code: "model_not_found" } },
      400
    );
  };
  const failRes = await testAiConnection(
    {
      baseUrl: "https://relay.example.com/v1",
      model: "bad-model",
      apiKey: "sk-test",
    },
    missingModelFetch
  );
  assert.equal(failRes.ok, false);
  assert.equal(calls, 1);
  assert.match(failRes.message, /bad-model/);
});

test("BayDeskStore persists cached availableModels and clears them when switching baseUrl", () => {
  const dir = mkdtempSync(join(tmpdir(), "baydesk-ai-models-"));
  try {
    const store = new BayDeskStore(dir, NOOP_CIPHER);
    store.updateAiSettings({
      baseUrl: "https://relay-a.example.com/v1",
      model: "gpt-4.1-mini",
      availableModels: ["gpt-4.1-mini", "deepseek-chat", "gpt-4.1-mini"],
    });
    assert.deepEqual(store.getSnapshot().settings.ai.availableModels, [
      "gpt-4.1-mini",
      "deepseek-chat",
    ]);

    const reloaded = new BayDeskStore(dir, NOOP_CIPHER);
    assert.deepEqual(reloaded.getSnapshot().settings.ai.availableModels, [
      "gpt-4.1-mini",
      "deepseek-chat",
    ]);

    // Switching to another endpoint without passing availableModels clears stale cache
    reloaded.updateAiSettings({ baseUrl: "https://relay-b.example.com/v1" });
    assert.deepEqual(reloaded.getSnapshot().settings.ai.availableModels, []);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("BayDeskStore preserves independent OpenAI and DeepSeek API keys across provider switches and migrates legacy data", () => {
  const dir = mkdtempSync(join(tmpdir(), "baydesk-ai-profiles-"));
  const mockCipher: SecretCipher = {
    isAvailable: () => true,
    encrypt: (s) => Buffer.from(`ENC:${s}`).toString("base64"),
    decrypt: (b) => Buffer.from(b, "base64").toString("utf-8").replace(/^ENC:/, ""),
  };
  try {
    const store = new BayDeskStore(dir, mockCipher);

    // 1. Configure DeepSeek
    store.updateAiSettings({
      providerId: "deepseek",
      baseUrl: "https://api.deepseek.com/v1",
      model: "deepseek-reasoner",
      apiKey: "sk-deepseek-key-1111",
      availableModels: ["deepseek-chat", "deepseek-reasoner"],
    });
    assert.equal(store.getAiRuntimeConfig().apiKey, "sk-deepseek-key-1111");
    assert.equal(store.getSnapshot().settings.ai.activeProvider, "deepseek");

    // 2. Switch to OpenAI (custom relay) and save its own key
    store.updateAiSettings({
      providerId: "openai",
      baseUrl: "https://relay.example.com/v1",
      model: "gpt-4.1-mini",
      apiKey: "sk-openai-relay-2222",
      availableModels: ["gpt-4.1-mini", "gpt-4o"],
    });
    assert.equal(store.getAiRuntimeConfig().apiKey, "sk-openai-relay-2222");
    assert.equal(store.getAiRuntimeConfig("deepseek").apiKey, "sk-deepseek-key-1111");

    // 3. Switch back to DeepSeek WITHOUT re-entering apiKey -> DeepSeek key stays intact
    store.updateAiSettings({
      providerId: "deepseek",
      baseUrl: "https://api.deepseek.com/v1",
      model: "deepseek-chat",
      activate: true,
    });
    const reloaded = new BayDeskStore(dir, mockCipher);
    assert.equal(reloaded.getSnapshot().settings.ai.activeProvider, "deepseek");
    assert.equal(reloaded.getAiRuntimeConfig().apiKey, "sk-deepseek-key-1111");
    assert.equal(reloaded.getAiRuntimeConfig().model, "deepseek-chat");
    assert.equal(reloaded.getAiRuntimeConfig("openai").apiKey, "sk-openai-relay-2222");
    assert.equal(reloaded.getAiRuntimeConfig("openai").baseUrl, "https://relay.example.com/v1");
    assert.equal(reloaded.getSnapshot().settings.ai.profiles?.openai?.hasApiKey, true);
    assert.equal(reloaded.getSnapshot().settings.ai.profiles?.deepseek?.hasApiKey, true);

    // 4. Clearing OpenAI key only clears OpenAI, never DeepSeek
    reloaded.updateAiSettings({ providerId: "openai", apiKey: "", activate: false });
    assert.equal(reloaded.getAiRuntimeConfig("openai").apiKey, "");
    assert.equal(reloaded.getAiRuntimeConfig("deepseek").apiKey, "sk-deepseek-key-1111");
    assert.equal(reloaded.getSnapshot().settings.ai.activeProvider, "deepseek");

    // Ensure raw disk file never contains plaintext keys
    const rawDisk = readFileSync(join(dir, "baydesk-data.json"), "utf-8");
    assert.equal(rawDisk.includes("sk-deepseek-key-1111"), false);
    assert.equal(rawDisk.includes("sk-openai-relay-2222"), false);

    // 5. Legacy single-slot file without profiles migrates cleanly
    const legacyDir = mkdtempSync(join(tmpdir(), "baydesk-ai-legacy-"));
    try {
      writeFileSync(
        join(legacyDir, "baydesk-data.json"),
        JSON.stringify({
          version: 2,
          ai: {
            baseUrl: "https://api.deepseek.com/v1",
            model: "deepseek-chat",
            apiKeyEncrypted: mockCipher.encrypt("sk-legacy-ds-9999"),
            apiKeyPlainFallback: "",
          },
        }),
        "utf-8"
      );
      const migrated = new BayDeskStore(legacyDir, mockCipher);
      assert.equal(migrated.getSnapshot().settings.ai.activeProvider, "deepseek");
      assert.equal(migrated.getAiRuntimeConfig().apiKey, "sk-legacy-ds-9999");
      assert.equal(migrated.getSnapshot().settings.ai.profiles?.deepseek?.hasApiKey, true);
    } finally {
      rmSync(legacyDir, { recursive: true, force: true });
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
