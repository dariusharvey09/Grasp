const URL = 'https://api.groq.com/openai/v1/chat/completions';

const cooldowns = new Map();

export async function callModel(options) {
	const primary = options.model || process.env.GROQ_MODEL;
	const models = new Set([primary, process.env.GROQ_MODEL, process.env.GROQ_ANALYST_MODEL].filter(Boolean));
	let earliest = Infinity;
	for (const model of models) {
		const until = cooldowns.get(model) || 0;
		if (until > Date.now()) {
			earliest = Math.min(earliest, until);
			continue;
		}
		try {
			return await requestModel({ ...options, model });
		} catch (err) {
			if (err.code !== 'GROQ_RATE_LIMIT') throw err;
			const retryAt = Date.now() + (err.retrySeconds ?? 30) * 1000;
			cooldowns.set(model, retryAt);
			earliest = Math.min(earliest, retryAt);
			console.warn('Groq rate limit reached for ' + model);
		}
	}
	const seconds = Math.max(1, Math.ceil((earliest - Date.now()) / 1000));
	const error = new Error('All configured Groq models are rate limited.');
	error.code = 'GROQ_RATE_LIMIT';
	error.retrySeconds = seconds;
	error.userMessage = 'The AI service is busy. Try again in ' + seconds + ' seconds.';
	throw error;
}

async function requestModel({ system, messages, maxTokens = 120, temperature = 0.7, model }) {
	const res = await fetch(URL, {
		method: 'POST',
		headers: {
			'Content-Type': 'application/json',
			Authorization: `Bearer ${process.env.GROQ_API_KEY}`,
		},
		body: JSON.stringify({
			model,
			messages: [{ role: 'system', content: system }, ...messages],
			max_tokens: maxTokens,
			temperature,
		}),
	});

	// Log only the status. Never log message content: it's the student's work.
	if (!res.ok) {
		if (res.status === 429) {
			const retry = res.headers.get('retry-after');
			const seconds = retry && /^\d+$/.test(retry) ? Number(retry) : null;
			const wait = seconds === null ? 'Try again later.' : 'Try again in ' + seconds + ' seconds.';
			const error = new Error('Groq rate limit reached for ' + (model || process.env.GROQ_MODEL) + '. ' + wait);
			error.code = 'GROQ_RATE_LIMIT';
			error.retrySeconds = seconds;
			error.userMessage = 'The AI service has reached its rate limit. ' + wait;
			throw error;
		}
		// 404 almost always means the model ID doesn't exist (or was retired).
		const hint = res.status === 404
			? ` (model "${model || process.env.GROQ_MODEL}" not found: run "node list-models.js" for valid IDs)`
			: '';
		throw new Error(`Model API returned ${res.status}${hint}`);
	}

	const data = await res.json();
	const choice = data.choices?.[0];
	// Some models print their reasoning in <think> tags (or run out of tokens mid-thought).
	// Remove it, including an unfinished one.
	const text = (choice?.message?.content ?? '').replace(/<think>[\s\S]*?(<\/think>|$)/g, '').trim();
	// Never log what was written, only why the reply was empty.
	if (!text) console.error(`Empty reply from ${model}. finish_reason: ${choice?.finish_reason}`);
	return text;
}