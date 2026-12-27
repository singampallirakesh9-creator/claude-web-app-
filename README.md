# Claude-style AI Web App

A small, mobile-friendly chat app that calls the Anthropic Messages API from the server. The API key is never sent to the browser.

## Deploy to Render

1. Create a new **private GitHub repository** and upload these files.
2. In Render, choose **New + → Web Service** and connect that repository.
3. Runtime: **Node**. Build command: `npm install`. Start command: `npm start`.
4. In Render → service → **Environment**, add:
   - `ANTHROPIC_API_KEY` = your Anthropic API key
   - `ANTHROPIC_MODEL` = `claude-3-5-haiku-latest` (or another model available to your API account)
5. Deploy. Open the generated `onrender.com` URL.

## Important

- This is an independent Claude-style interface, not the official Claude app or Claude Pro.
- Anthropic API usage is billed separately from Claude Pro and requires API account billing/credits.
- Never put your API key in `public/`, frontend JavaScript, GitHub, or chat messages.
- The default model is configurable using `ANTHROPIC_MODEL` in Render Environment.
