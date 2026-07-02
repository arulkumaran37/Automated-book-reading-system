const VALID_ACTIONS = new Set([
  "navigate_home", "navigate_library", "navigate_settings",
  "navigate_profile", "navigate_search", "continue_reading",
  "scan_book", "upload_book", "play", "pause", "resume", "stop",
  "search", "open_book", "none",
]);

function normalizeIntent(parsed) {
  if (!parsed || typeof parsed !== "object") return null;
  if (typeof parsed.action !== "string" || !VALID_ACTIONS.has(parsed.action)) return null;
  return {
    action: parsed.action,
    target: typeof parsed.target === "string" ? parsed.target : null,
  };
}

export async function askAI(command) {
  const response = await fetch(
    "https://openrouter.ai/api/v1/chat/completions",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${import.meta.env.VITE_OPENROUTER_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "cohere/north-mini-code:free",
        max_tokens: 100,
        temperature: 0,
        messages: [
          {
            role: "system",
            content: `
You are Book Vault AI, a voice assistant for a reading app.
Reply with ONLY a JSON object — no markdown, no code fences, no prose
before or after it.

Only use "target" for "search" and "open_book" — it holds the search
query or book title. Omit "target" for every other action.

Examples:
{"action":"navigate_library"}
{"action":"navigate_home"}
{"action":"navigate_settings"}
{"action":"navigate_profile"}
{"action":"navigate_search"}
{"action":"continue_reading"}
{"action":"scan_book"}
{"action":"upload_book"}
{"action":"play"}
{"action":"pause"}
{"action":"resume"}
{"action":"stop"}
{"action":"search","target":"harry potter"}
{"action":"open_book","target":"harry potter"}
{"action":"none"}
`,
          },
          {
            role: "user",
            content: command,
          },
        ],
      }),
    },
  );

  const data = await response.json();

  console.log("STATUS:", response.status);
  console.log("FULL RESPONSE:", data);

  if (!response.ok) {
    throw new Error(JSON.stringify(data));
  }

  const raw = data.choices[0].message.content.trim();
  const cleaned = raw.replace(/^```json\s*|\s*```$/g, "").trim();

  let parsed;
  try {
    parsed = JSON.parse(cleaned);
  } catch (err) {
    console.warn("[askAI] Model did not return valid JSON:", cleaned);
    throw new Error("Model did not return valid JSON");
  }

  const intent = normalizeIntent(parsed);
  if (!intent) {
    console.warn("[askAI] Model returned unrecognized action:", parsed);
    throw new Error("Model returned an unrecognized action");
  }

  console.log("AI intent:", intent);
  return intent;
}
