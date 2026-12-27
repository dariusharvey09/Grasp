import 'dotenv/config';

const res = await fetch('https://api.groq.com/openai/v1/models', {
	headers: { Authorization: `Bearer ${process.env.GROQ_API_KEY}` },
});

if (!res.ok) {
	console.error(`Groq returned ${res.status}. Check GROQ_API_KEY in .env.`);
	process.exit(1);
}

const { data } = await res.json();
console.log(data.map((model) => model.id).sort().join('\n'));