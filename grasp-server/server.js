import 'dotenv/config';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { courses } from './courses.js';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'node:fs';
import { callModel } from './llm.js';

const {
	SUPABASE_URL, SUPABASE_ANON_KEY, GROQ_API_KEY, GROQ_MODEL, GROQ_ANALYST_MODEL,
	ALLOWED_ORIGIN = 'http://127.0.0.1:5500',
	PORT = 3000,
	DAILY_CAP = '500',
} = process.env;

// Stop immediately if the setup is incomplete, instead of failing later.
for (const [name, value] of Object.entries({ SUPABASE_URL, SUPABASE_ANON_KEY, GROQ_API_KEY, GROQ_MODEL })) {
	if (!value || value.startsWith('PASTE')) {
		console.error(`Missing ${name} in .env`);
		process.exit(1);
	}
}

const beginnerPrompt = readFileSync(new URL('./prompts/beginner.txt', import.meta.url), 'utf8');
const analystPrompt = readFileSync(new URL('./prompts/analyst.txt', import.meta.url), 'utf8');

const MAX_MESSAGES = 30;      // messages kept in one session
const MAX_CHARS = 2000;       // characters in one message
const MAX_STUDENT_TURNS = 15; // after this, the session must end

const app = express();
app.disable('x-powered-by');
// Serve only the public app files from the sibling Grasp folder.
const webRoot = fileURLToPath(new URL('../Grasp/', import.meta.url));
for (const file of ['index.html', 'styles.css', 'app.js', 'orb.js', 'site.js', 'tutor.js', 'voice.js', 'sample.js']) {
	app.get('/' + file, (req, res) => res.sendFile(file, { root: webRoot }));
}
app.get('/', (req, res) => res.sendFile('index.html', { root: webRoot }));
app.use(cors({ origin: ALLOWED_ORIGIN }));
app.use(express.json({ limit: '200kb' }));

// ---------- Helpers ----------

// Keep only letters, numbers and basic punctuation. Used for anything that
// goes inside the system prompt (topic, name) so it can't smuggle in instructions.
const clean = (text, max) =>
	String(text ?? '').replace(/[^\p{L}\p{N} .,'&()+\-:/]/gu, '').trim().slice(0, max);

function validMessages(messages) {
	return (
		Array.isArray(messages) &&
		messages.length <= MAX_MESSAGES &&
		messages.every(
			(m) =>
				m && (m.role === 'user' || m.role === 'assistant') &&
				typeof m.content === 'string' && m.content.length <= MAX_CHARS
		)
	);
}

// Guard: keep only ONE question. Cut at the first question mark, and also cut a
// second question joined on with "and"/"or" ("..., and what does that mean?").
function oneQuestion(text) {
	let t = text.trim();
	const first = t.indexOf('?');
	if (first !== -1) t = t.slice(0, first + 1);
	const joined = t.search(/,?\s+(and|or)\s+(what|how|why|which|where|when|who|does|do|did|is|are|can|could|would)\b/i);
	if (joined > 15) t = t.slice(0, joined).trimEnd() + '?';
	return t;
}

// Guard: parse the analyst's JSON safely and trim every field.
function parseAnalysis(raw) {
	const cleaned = raw.replace(/```json|```/g, '');
	const obj = JSON.parse(cleaned.slice(cleaned.indexOf('{'), cleaned.lastIndexOf('}') + 1));
	const str = (value, max) => String(value ?? '').slice(0, max);
	return {
		summary: str(obj.summary, 600),
		gaps: (Array.isArray(obj.gaps) ? obj.gaps : [])
			.slice(0, 6)
			.map((g) => ({
				concept: str(g.concept, 80),
				// Safety net: Grasp never asserts that a student is wrong, so "Incorrect:" becomes "Check:".
				note: str(g.note, 200).replace(/^\s*Incorrect:/i, 'Check:'),
			}))
			.filter((g) => g.concept),
		strengths: (Array.isArray(obj.strengths) ? obj.strengths : [])
			.slice(0, 3)
			.map((s) => str(s, 200)),
	};
}

// Daily cap across ALL users, to protect the free quota. Resets at midnight (UTC)
// and whenever the server restarts.
let capDay = new Date().toISOString().slice(0, 10);
let capUsed = 0;
function underDailyCap() {
	const today = new Date().toISOString().slice(0, 10);
	if (today !== capDay) { capDay = today; capUsed = 0; }
	return capUsed++ < Number(DAILY_CAP);
}

// ---------- Auth: every tutor route requires a logged-in user ----------

async function requireUser(req, res, next) {
	const token = (req.headers.authorization || '').replace(/^Bearer /, '');
	if (!token) return res.status(401).json({ error: 'Please log in.' });

	// A Supabase client that acts AS this user, so row-level security still applies.
	const db = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
		global: { headers: { Authorization: `Bearer ${token}` } },
		auth: { persistSession: false },
	});
	const { data, error } = await db.auth.getUser(token);
	if (error || !data.user) return res.status(401).json({ error: 'Please log in again.' });

	req.user = data.user;
	req.db = db;
	next();
}

const perUserLimit = rateLimit({
	windowMs: 10 * 60 * 1000,
	limit: 50, // requests per user per 10 minutes
	keyGenerator: (req) => req.user.id,
	message: { error: 'Slow down a little and try again soon.' },
});

// ---------- Routes ----------

app.get('/api/courses', (req, res) => res.json(courses));

function modelFailure(res, err, fallback) {
	console.error(err.message);
	if (err.code === 'GROQ_RATE_LIMIT') {
		if (err.retrySeconds !== null) res.set('Retry-After', String(err.retrySeconds));
		return res.status(429).json({ error: err.userMessage });
	}
	return res.status(502).json({ error: fallback });
}

function requireCourse(req, res, next) {
	const { board, level, subject } = req.body?.course || {};
	if (!Object.hasOwn(courses, board) || !Object.hasOwn(courses[board], level) ||
		!courses[board][level].includes(subject)) {
		return res.status(400).json({ error: 'Choose a listed board, level and subject.' });
	}
	req.scope = 'Selected course: ' + [board, level, subject].join(', ') +
		'. Stay on the chosen topic. Judge clarity using the student’s own claims. Never infer required content from a course label. Omit speculative omissions, including from the summary. A tutor question does not establish a requirement.';
	if (subject === 'Biology · 0610') {
		// Cambridge 0610, 2026–28, sections 6.1 and 12.2. Use shared Core depth.
		req.scope += ' For photosynthesis focus on how light enables plants to make carbohydrates from water and carbon dioxide. For aerobic respiration focus on oxygen and energy released from nutrients. Never require the Calvin cycle, NADPH, glycolysis, Krebs cycle, oxidative phosphorylation or ATP mechanisms. A student mentioning ATP is not an invitation to probe it. Return to photosynthesis if respiration becomes a tangent.';
	}
	next();
}

app.get('/health', (req, res) => res.json({ ok: true }));

// One beginner reply. Body: { topic, messages: [{ role, content }, ...] }
app.post('/api/chat', requireUser, perUserLimit, requireCourse, async (req, res) => {
	const { topic, messages = [] } = req.body ?? {};
	const cleanTopic = clean(topic, 80);
	if (!cleanTopic) return res.status(400).json({ error: 'Pick a topic first.' });
	if (!validMessages(messages)) return res.status(400).json({ error: 'That session is too long or malformed.' });

	const studentTurns = messages.filter((m) => m.role === 'user').length;
	if (studentTurns >= MAX_STUDENT_TURNS) return res.json({ reply: null, sessionFull: true });
	if (!underDailyCap()) return res.status(429).json({ error: 'Grasp is busy today. Try again tomorrow.' });

	// The display name comes from the database (not from the browser), read as this user.
	const { data: profile } = await req.db.from('profiles').select('display_name').eq('id', req.user.id).single();
	const name = clean(profile?.display_name, 30) || 'friend';

	const system = beginnerPrompt.replaceAll('{{name}}', name).replaceAll('{{topic}}', cleanTopic) + '\n\n' + req.scope;
	const history = messages.length ? messages : [{ role: 'user', content: 'Begin.' }];

	try {
		// Generous token limit: reasoning models spend tokens thinking before they answer.
		// The prompt keeps replies short, so this doesn't make them longer.
		const reply = oneQuestion(await callModel({ system, messages: history, maxTokens: 1024 }));
		if (!reply) throw new Error('Empty reply');
		res.json({ reply, sessionFull: false });
	} catch (err) {
		modelFailure(res, err, 'The tutor could not reply. Try again.');
	}
});

// End of session. Body: { topic, messages }. Returns { summary, gaps, strengths }.
app.post('/api/end', requireUser, perUserLimit, requireCourse, async (req, res) => {
	const { topic, messages = [] } = req.body ?? {};
	if (!validMessages(messages)) return res.status(400).json({ error: 'That session is too long or malformed.' });

	// Drop a trailing beginner question that never got an answer.
	const done = [...messages];
	if (done.at(-1)?.role === 'assistant') done.pop();
	if (done.filter((m) => m.role === 'user').length < 2) {
		return res.status(400).json({ error: 'Explain a bit more before ending the session.' });
	}
	if (!underDailyCap()) return res.status(429).json({ error: 'Grasp is busy today. Try again tomorrow.' });

	const transcript = done
		.map((m) => `${m.role === 'user' ? 'Student' : 'Beginner'}: ${m.content}`)
		.join('\n\n');

	try {
		const raw = await callModel({
			system: analystPrompt + '\n\n' + req.scope,
			messages: [{ role: 'user', content: `Topic: ${clean(topic, 80)}\n\nTranscript:\n\n${transcript}` }],
			maxTokens: 2000,
			model: GROQ_ANALYST_MODEL, // optional: a stronger model for the once-per-session analysis
			temperature: 0.2,
		});
		res.json(parseAnalysis(raw));
	} catch (err) {
		modelFailure(res, err, 'Could not analyse the session. Try again.');
	}
});

app.listen(PORT, () => console.log(`Grasp server running on http://localhost:${PORT}`));
