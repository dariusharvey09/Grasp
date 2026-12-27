import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const SUPABASE_URL = 'https://jnnluzfnzpzsubqgnmke.supabase.co';
const SUPABASE_KEY = 'sb_publishable_lXwwkOG5zpGbLhti0VCwhg_kIvOCaNh';
const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

const $ = (id) => document.getElementById(id);
function showMessage(text) {
	$('message').textContent = text;
}

async function signUp() {
	const displayName = $('display-name').value.trim() || 'friend';
	const email = $('email').value.trim();
	const password = $('password').value;

	if (!email) {
		showMessage('Please enter your email.');
		return;
	}
	if (password.length < 8) {
		showMessage('Password must be at least 8 characters.');
		return;
	}

	const { data, error } = await supabase.auth.signUp({
		email,
		password,
		options: { data: { display_name: displayName } },
	});

	if (error) {
		showMessage(error.message);
		return;
	}

	showMessage(data.session ? 'Signed up!' : 'Check your email to confirm your account.');
}

async function logIn() {
	const email = $('email').value.trim();
	const password = $('password').value;

	if (!email || !password) {
		showMessage('Please enter your email and password.');
		return;
	}

	const { error } = await supabase.auth.signInWithPassword({ email, password });
	showMessage(error ? error.message : '');
}

async function logOut() {
	await supabase.auth.signOut();
}

async function loadProfile(user) {

	const { data, error } = await supabase
		.from('profiles')
		.select('display_name')
		.eq('id', user.id)
		.single();


	$('welcome').textContent = error ? 'Welcome!' : `Welcome, ${data.display_name}!`;
}

// Saves one session, then its gaps. Returns the new session row.
async function saveSession(topic, summary, gaps, owner) {
	const { data: { user } } = await supabase.auth.getUser();

	if (!user || user.id !== owner) throw new Error('Account changed.');
	const { data: session, error } = await supabase
		.from('sessions')
		.insert({ user_id: user.id, topic, summary })
		.select()
		.single();
	if (error) throw error;

	if (gaps.length > 0) {
		const rows = gaps.map((g) => ({
		session_id: session.id,
		user_id: user.id,
		concept: g.concept,
		note: g.note,
		}));
		const { error: gapError } = await supabase.from('gaps').insert(rows);
		if (gapError) throw gapError;
	}
	return session;
}

async function loadHistory() {
	const { data, error } = await supabase
		.from('sessions')
		.select('id, topic, summary, started_at, gaps(concept, note)')
		.order('started_at', { ascending: false }).limit(50);
	if (error) throw error;
	return data;
}

supabase.auth.onAuthStateChange((event, session) => {
	const loggedIn = Boolean(session);
	$('account-link').textContent = loggedIn ? 'Practice' : 'Sign in';
	$('account-link').href = loggedIn ? '#tutor' : '#auth-panel';
	if (!loggedIn) {
		$('history').close();
		$('past').replaceChildren();
	}
	$('password').value = '';
	$('logged-out').hidden = loggedIn;
	$('logged-in').hidden = !loggedIn;
	showMessage(''); // clear any stale message when login state changes

	if (loggedIn) {
		setTimeout(() => loadProfile(session.user), 0);
	}
});

$('signup-btn').addEventListener('click', signUp);
$('login-btn').addEventListener('click', logIn);
$('logout-btn').addEventListener('click', logOut);
export { supabase, saveSession };
$('password').addEventListener('keydown', event => {
	if (event.key === 'Enter') logIn();
});
$('history-btn').onclick = async () => {
	const list = $('past');
	list.textContent = 'Loading sessions…';
	$('history').showModal();
	try {
		const rows = await loadHistory();
		if (!$('history').open) return;
		list.textContent = rows.length ? '' : 'Your first completed session will appear here.';
		for (const row of rows) {
			const details = document.createElement('details');
			const title = document.createElement('summary');
			title.textContent = row.topic + ' · ' + new Date(row.started_at).toLocaleDateString();
			details.append(title);
			for (const text of [row.summary, ...row.gaps.map(g => g.concept + ' — ' + g.note)]) {
				const p = document.createElement('p');
				p.textContent = text;
				details.append(p);
			}
			list.append(details);
		}
	} catch {
		list.textContent = 'Could not load your sessions. Close history and try again.';
	}
};
