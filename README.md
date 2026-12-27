# Grasp

**How well do you know a topic when you have to explain it to someone else?**

Grasp is a study app that puts the student in the teacher’s seat. A curious AI beginner listens to an explanation, asks one question at a time and helps the student find the point where their reasoning gets fuzzy.

## A moment from a real session

In a Cambridge IGCSE Biology session on photosynthesis, a student explained how chlorophyll absorbs light. Then the conversation turned to glucose.

> **Student** — It provides energy for the plant to make glucose. I think the glucose comes from water in the soil.
>
> **Grasp** — How does water in the soil become glucose?
>
> **Student** — The roots absorb water and it travels to the leaves. I’m not sure where the carbon comes from.

The student could trace water from the roots to the leaves. The question exposed a different gap — where the carbon in glucose comes from. That gives the student something specific to revisit before explaining photosynthesis again.

## The learning loop

1. **Choose a topic.** The exam board, qualification level and subject give Grasp context for the conversation.
2. **Explain it aloud or in writing.** Students can dictate an answer, edit the transcript before sending and hear questions read aloud in supported browsers.
3. **Follow the questions.** Grasp draws on earlier answers to ask for a missing step, a concrete example or a prediction.
4. **Review and retry.** A recap highlights strengths and gaps. Students can explain the same topic again or return to saved summaries and gaps in their session history.

The **Try a demo** option offers a short, scripted exercise about how an Undo stack works. It’s available without an account. Signed-in sessions use live AI responses.

## How it works

Grasp uses two AI roles with different jobs.

| Role | Task | Default model |
| --- | --- | --- |
| [Beginner](grasp-server/prompts/beginner.txt) | Asks a short follow-up while leaving the reasoning to the student. | GPT-OSS 20B |
| [Analyst](grasp-server/prompts/analyst.txt) | Reviews the transcript and returns a structured summary, gaps and strengths. | GPT-OSS 120B |

The [Node.js and Express server](grasp-server/server.js) verifies Supabase sessions, validates course choices and sends requests to Groq. If a model reaches its rate limit, the [model client](grasp-server/llm.js) tries the other configured model and gives the first one time to recover.

The [browser app](Grasp/) uses HTML, CSS and vanilla JavaScript. The Web Speech API handles dictation and read-aloud. A [Canvas particle sphere](Grasp/orb.js) changes motion as Grasp listens, thinks and speaks. Supabase Auth and PostgreSQL support accounts and session history.

## Course coverage and limitations

The [course catalogue](grasp-server/courses.js) includes selected subjects from Cambridge, Pearson Edexcel, International Baccalaureate, AQA, OCR, CBSE, College Board AP and Singapore-Cambridge.

Course choices guide the AI’s questions. Grasp can still suggest material beyond the selected syllabus or make factual errors. The recap is a starting point for revision, and students should check uncertain points against their course materials.

<details>
<summary><strong>Developer setup</strong></summary>

### Requirements

- Node.js 22 and npm
- A Groq API key
- A Supabase project with email authentication and the database tables below

### Local development

```sh
git clone https://github.com/dariusharvey09/Grasp.git
cd Grasp/grasp-server
npm ci
```

Copy [`.env.example`](grasp-server/.env.example) to `.env` in the server directory. Set `GROQ_API_KEY`, `SUPABASE_URL` and `SUPABASE_ANON_KEY`. The browser client in [app.js](Grasp/app.js) needs the same Supabase project URL and its publishable key. The Groq key belongs exclusively on the server.

The database is provisioned separately. The current client expects these tables.

| Table | Columns used by Grasp |
| --- | --- |
| `profiles` | `id`, `display_name` |
| `sessions` | `id`, `user_id`, `topic`, `summary`, `started_at` |
| `gaps` | `session_id`, `user_id`, `concept`, `note` |

A signup trigger creates the profile for each authenticated user. Session IDs and timestamps need database defaults. The `gaps.session_id` foreign key references `sessions.id`. Row-level security policies must restrict records to their owner.

```sh
npm start
```

Express serves both the API and the frontend at [localhost:3000](http://localhost:3000). The development command `npm run dev` restarts the server when source files change.

</details>
