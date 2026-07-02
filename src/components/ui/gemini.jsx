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
You are Book Vault AI.

Return ONLY JSON.

Examples:
{"action":"navigate_library"}
{"action":"navigate_home"}
{"action":"scan_book"}
{"action":"continue_reading"}
{"action":"upload_book"}
`
    },
    {
      role: "user",
      content: command
    }
  ]
}),
    }
  );

  const data = await response.json();

  console.log("STATUS:", response.status);
  console.log("FULL RESPONSE:", data);

  if (!response.ok) {
    throw new Error(JSON.stringify(data));
  }

  return data.choices[0].message.content;
}