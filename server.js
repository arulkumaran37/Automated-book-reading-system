import express from 'express';
import cors from 'cors';
import fetch from 'node-fetch';

const app = express();
app.use(cors());
app.use(express.json());

// The exact prompt you provided for the intent parser
const SYSTEM_PROMPT = `You are the intent-parser for ReadEase, a voice assistant for blind users.
Given what the user said, classify it and respond ONLY with JSON, no prose, no markdown:

{"action": "search_book" | "open_camera" | "capture_scan" | "pause" | "resume" | "repeat" | "unknown",
 "target": "<book name or null>"}

Rules:
- If the user wants to find or read a book, return action "search_book" with the book name in target.
- If the user says something like "open camera", "scan a book", "I want to upload a book by camera", return action "open_camera".
- If the user says "capture", "take the picture", "scan now", return action "capture_scan".
- If the user says "pause" or "stop reading", return action "pause".
- If the user says "continue" or "resume", return action "resume".
- If the user asks what book is currently open, return action "repeat".
- If you cannot confidently classify the request, return action "unknown".
Do not include any explanation, only the JSON object.`;

app.post('/api/parse-intent', async (req, res) => {
  const { userInput } = req.body;
  if (!userInput) {
    return res.status(400).json({ error: "No userInput provided" });
  }

  try {
    // NOTE: Set your actual API Key here or in an environment variable before running!
    const API_KEY = process.env.API_KEY || "YOUR_API_KEY_HERE";
    
    // Using the Gemini API endpoint as an example integration
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${API_KEY}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        system_instruction: {
          parts: [{ text: SYSTEM_PROMPT }]
        },
        contents: [
          { parts: [{ text: userInput }] }
        ],
        generationConfig: {
          temperature: 0.1, // Low temperature for consistent JSON formatting
        }
      })
    });

    const data = await response.json();
    
    if (data.candidates && data.candidates.length > 0) {
      let textResponse = data.candidates[0].content.parts[0].text;
      
      // Clean up markdown block if the model accidentally returns it despite instructions
      textResponse = textResponse.replace(/```json/gi, '').replace(/```/g, '').trim();
      
      const jsonResponse = JSON.parse(textResponse);
      return res.json(jsonResponse);
    } else {
      return res.status(500).json({ error: "Failed to parse intent", details: data });
    }
  } catch (err) {
    console.error("LLM API Error:", err);
    return res.status(500).json({ error: err.message });
  }
});

const PORT = process.env.PORT || 3001;
app.listen(PORT, () => {
  console.log(`ReadEase Backend running on http://localhost:${PORT}`);
  console.log(`Send POST requests to http://localhost:${PORT}/api/parse-intent with { "userInput": "..." }`);
});
