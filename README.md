# Grasp

Explain a topic to a curious AI beginner. Grasp asks one question at a time, then reviews the conversation for strengths and gaps worth revisiting.

## Try it

Choose **Try a demo** for a guided exercise about stacks and Undo. Sign in for live AI sessions. Pick an exam board, level, subject and topic, then type or dictate your explanation. After two answers, choose **End session** to review your feedback.

The guided exercise uses scripted choices. Live sessions use Groq. Course selections guide the prompts, and students should check feedback against their syllabus. Dictation and read-aloud depend on browser support.

## Run locally

Use Node.js 22 and npm. Keep the two folders together because Express serves the frontend from its sibling directory.

```sh
cd grasp-server
npm ci
```

Copy `.env.example` to `.env` inside `grasp-server`. Set the Supabase project URL, public client key and Groq API key. Keep the Groq key on the server. The Supabase project URL and publishable key in `Grasp/app.js` must match the server's project.

```sh
npm start
```

Open http://localhost:3000. Use `npm run dev` for automatic server reloads during development.

## Architecture

- **Grasp/** contains the HTML, CSS and JavaScript client, Canvas orb and browser speech controls.
- **grasp-server/** handles authentication, course validation, request limits and model fallback. The two prompts in `prompts/` handle questioning and session analysis separately.
- **Supabase** handles email authentication and stores session summaries and gaps. The app expects an existing database with `profiles(id, display_name)`, `sessions(id, user_id, topic, summary, started_at)` and `gaps(session_id, user_id, concept, note)`. Profiles should be created on signup, gaps should reference sessions, and row-level policies should restrict access to the owner. Database provisioning is external to this repository.

## Deploy as one web service

Use the repository root. Build with `cd grasp-server && npm ci` and start with `cd grasp-server && npm start`. Set the environment variables in the hosting dashboard, use the provider's port, and set `ALLOWED_ORIGIN` and the Supabase Auth site URL to the public origin. The health endpoint is `/health`.
