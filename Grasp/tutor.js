import { stopVoice, speak } from './voice.js';
import { sample, review } from './sample.js';
import { supabase, saveSession } from './app.js';

const SERVER_URL = location.port === '5500' ? 'http://localhost:3000' : '';
const $ = (id) => document.getElementById(id);

let topic = '';
let messages = [];
let busy = false;
const fields = ['board', 'level', 'subject'];
const cards = [...fields.map(id => $(id + '-card')), $('topic-form')];
let courses;
let step = 0;
const track = $('course-track');
const deck = $('course-deck');
function course() {
	return Object.fromEntries(fields.map(id => [id, $(id).value]));
}
function populate(id, choices) {
	$(id).replaceChildren(new Option('Choose a ' + id, ''), ...choices.map(text => new Option(text, text)));
}
async function loadCourses() {
	try {
		const response = await fetch(SERVER_URL + '/api/courses');
		if (!response.ok) throw new Error();
		courses = await response.json();
		populate('board', Object.keys(courses));
		setStatus('');
	} catch {
		setStatus('Could not load courses. Start the Grasp server and select Retry.');
	}
	$('board-card').querySelector('button').textContent = courses ? 'Continue' : 'Retry';
	$('board').required = Boolean(courses);
}
function position(offset = 0) {
	track.style.transform = `translateX(calc(${-100 * step}% + ${offset}px))`;
}

function go(next, focus = true) {
	step = next;
	deck.hidden = false;
	deck.inert = false;
	cards.forEach((card, index) => {
		card.hidden = false;
		card.inert = index !== step;
	});
	position();
	if (focus) cards[step].querySelector('select,input,textarea')?.focus({ preventScroll: true });
}

let drag;
deck.addEventListener('pointerdown', event => {
	if (!event.isPrimary || event.button !== 0 || step === 4 ||
		event.target.closest('button,input,select,textarea,label')) return;
	const startOffset = new DOMMatrix(getComputedStyle(track).transform).m41 + step * track.clientWidth;
	drag = { id: event.pointerId, x: event.clientX, offset: startOffset, time: performance.now() };
	track.classList.add('dragging');
	deck.setPointerCapture(event.pointerId);
	position(startOffset);
});
deck.addEventListener('pointermove', event => {
	if (drag?.id !== event.pointerId) return;
	const travel = event.clientX - drag.x + drag.offset;
	const capped = Math.min(track.clientWidth, Math.max(-track.clientWidth, travel));
	position(step === 0 && capped > 0 ? capped * .2 : capped);
});
function release(event) {
	if (drag?.id !== event.pointerId) return;
	const distance = event.clientX - drag.x;
	const speed = Math.abs(distance) / Math.max(1, performance.now() - drag.time);
	drag = null;
	track.classList.remove('dragging');
	if (event.type === 'pointerup' && Math.abs(distance) > 12 &&
		(Math.abs(distance) > track.clientWidth * .22 || speed > .5)) {
		if (distance > 0 && step > 0) go(step - 1);
		if (distance < 0) cards[step].requestSubmit();
	}
	position();
}
deck.addEventListener('pointerup', release);
deck.addEventListener('pointercancel', release);
go(0, false);
fields.forEach((id, index) => {
	cards[index].addEventListener('submit', async event => {
		event.preventDefault();
		if (!courses) return loadCourses();
		if (index !== step) return;
		if (index === 0) populate('level', Object.keys(courses[$('board').value]));
		if (index === 1) populate('subject', courses[$('board').value][$('level').value]);
		await go(index + 1);
	});
});
document.querySelectorAll('[data-back]').forEach(button => button.addEventListener('click', () => go(step - 1)));
loadCourses();
let owner;
let generation = 0;
let demo = false;
const stage = document.querySelector('.stage');
// Keep the controls visible when a new turn makes the panel taller.
const chatPanel = $('chat');
const transcript = $('messages');
let lastHeight = 0;
let scrollFrame;

function revealChatBottom() {
	cancelAnimationFrame(scrollFrame);
	scrollFrame = requestAnimationFrame(() => {
		if (chatPanel.hidden) return;
		const bounds = chatPanel.getBoundingClientRect();
		const viewport = window.visualViewport;
		const bottom = viewport ? viewport.offsetTop + viewport.height : window.innerHeight;
		const overflow = bounds.bottom - bottom;
		if (overflow <= 0) return;
		window.scrollBy({
			top: Math.ceil(overflow) + 16,
			behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
		});
	});
}

new ResizeObserver(() => {
	const height = chatPanel.offsetHeight;
	if (height > lastHeight) revealChatBottom();
	lastHeight = height;
}).observe(chatPanel);

window.visualViewport?.addEventListener('resize', () => {
	if (chatPanel.contains(document.activeElement)) revealChatBottom();
});

function openChat(title, label) {
	$('tutor').hidden = false;
	$('results').hidden = true;
	$('chat').hidden = false;
	$('chat-heading').textContent = title;
	$('course-name').textContent = label;
	$('live-orb').append(stage);
	$('reply-form').hidden = demo;
	$('choices').hidden = !demo;
	$('chat').focus({ preventScroll: true });

	revealChatBottom();
}
function startDemo() {
	if (step === 4 && !$('chat').hidden && !confirm('Leave this session to try the demo?')) return;
	resetSession();
	demo = true;
	step = 4;
	deck.hidden = true;
	openChat('How Undo works', 'Guided demo · Computer Science');
	const answers = [];
	function ask() {
		revealChatBottom();
		const turn = sample[answers.length];
		addMessage('assistant', turn.question);
		const diagram = el('div', '', 'stack-diagram');
		const edits = answers.length === 2 ? ['A', 'B', 'D'] : ['A', 'B', 'C'];
		diagram.append(el('small', answers.length === 2 ? 'After Undo, then typing D' : 'Edits in order'));
		for (const edit of edits) diagram.append(el('span', edit));
		$('choices').before(diagram);
		$('choices').replaceChildren();
		turn.answers.forEach((answer, index) => {
			const button = el('button', answer, 'btn btn-quiet');
			button.onclick = () => {
				diagram.remove();
				answers.push(index);
				addMessage('user', answer);
				if (answers.length < sample.length) ask();
				else {
					$('chat').hidden = true;
					showResults(review(answers));
				}
			};
			$('choices').append(button);
		});
	}
	ask();
}
$('sample').onclick = startDemo;
$('retry').onclick = () => getReply();
$('exit').onclick = () => {
	if (!demo && messages.length > 1 && !confirm('Leave without saving this explanation?')) return;
	finish();
};
function finish() {
	resetSession();
	$('tutor').hidden = !owner;
	(owner ? deck : $('auth-panel')).scrollIntoView({ block: 'center' });
}
$('again').onclick = () => {
	if (demo) return startDemo();
	resetSession(true);
	go(3);
	$('topic-form').requestSubmit();
};

const setOrb = (state) => document.dispatchEvent(new CustomEvent('grasp:orb', { detail: state }));

function setStatus(text) { const target = $('chat').hidden ? 'tutor-status' : 'chat-status';
	$(target).textContent = text; }

function setBusy(flag) {
	busy = flag;
	for (const id of ['reply', 'send-btn', 'end-btn', 'mic', 'read']) $(id).disabled = flag;
	if (!flag && step === 4 && !$('chat').hidden && !$('reply-form').hidden) $('reply').focus({ preventScroll: true });
}

function el(tag, text, className) {
	const node = document.createElement(tag);
	node.textContent = text;
	if (className) node.className = className;
	return node;
}

async function api(path, body) {
	const { data: { session } } = await supabase.auth.getSession();
	if (!session) throw new Error('Please log in again.');

	const res = await fetch(`${SERVER_URL}${path}`, {
		method: 'POST',
		headers: {
			'Content-Type': 'application/json',
			Authorization: `Bearer ${session.access_token}`,
		},
		body: JSON.stringify({ ...body, course: course() }),
	});
	const data = await res.json().catch(() => ({}));
	if (!res.ok) throw new Error(data.error || 'Something went wrong.');
	return data;
}

function addMessage(role, text) {
	const item = el('li', text, `msg msg-${role}`);
	$('messages').append(item);
	transcript.scrollTop = transcript.scrollHeight;
}

async function getReply() {
	if (busy) return;
	const run = generation;
	stopVoice();
	$('retry').hidden = true;
	let full = false;
	setBusy(true);
	setOrb('thinking');
	setStatus('Grasp is thinking...');
	try {
		const data = await api('/api/chat', { topic, messages });
		if (run !== generation) return;
		if (data.sessionFull) {
			full = true;
			setStatus("That's the longest a session can be. End it to see your gaps.");
			setOrb('idle');
			return;
		}
		messages.push({ role: 'assistant', content: data.reply });
		addMessage('assistant', data.reply);
		setStatus('');

		setOrb('idle');
		speak(data.reply);
	} catch (err) {
		if (run !== generation) return;
		$('retry').hidden = false;
		setStatus(err.message);
		setOrb('idle');
	} finally {
		if (run !== generation) return;
		if (full || !$('retry').hidden) {
			busy = false;
			$('end-btn').disabled = false;
		} else {
			setBusy(false);
		}
	}
}

async function startSession(event) {
	event.preventDefault();
	topic = $('topic').value.trim();
	if (!topic || step !== 3) return;
	messages = [];
	$('messages').replaceChildren();
	step = 4;
	deck.inert = true;
	openChat(topic, Object.values(course()).join(' · '));
	await getReply();
}

async function sendReply(event) {
	event.preventDefault();
	const text = $('reply').value.trim();
	if (!text || busy) return;
	messages.push({ role: 'user', content: text });
	addMessage('user', text);
	$('reply').value = '';
	await getReply();
}

async function endSession() {
	const run = generation;
	if (busy) return;
	if (messages.filter((m) => m.role === 'user').length < 2) {
		setStatus('Explain a bit more before ending the session.');
		return;
	}
	setBusy(true);
	stopVoice();
	setOrb('thinking');
	setStatus('Finding your gaps...');
	try {
		const result = await api('/api/end', { topic, messages });
		if (run !== generation) return;
		deck.hidden = true;
		$('chat').hidden = true;
		showResults(result);
		setOrb('idle');
		try {
			await saveSession(topic, result.summary, result.gaps, owner);
			if (run !== generation) return;
			setStatus('Saved to your history.');
		} catch (err) {
			if (run !== generation) return;
			setStatus(`Could not save to your history: ${err.message}`);
		}
	} catch (err) {
		if (run !== generation) return;
		setStatus(err.message);
		setOrb('idle');
	} finally {
		if (run === generation) setBusy(false);
	}
}

function fillList(listId, items, renderItem, emptyText) {
	const list = $(listId);
	list.replaceChildren();
	if (items.length === 0) list.append(el('li', emptyText));
	for (const item of items) list.append(renderItem(item));
}

function showResults({ summary, gaps, strengths }) {
	$('result-summary').textContent = summary;
	fillList('result-gaps', gaps, (g) => {
		const li = document.createElement('li');
		li.append(el('span', g.concept, 'gap-concept'), el('span', g.note));
		return li;
	}, 'No gaps found this time.');
	fillList('result-strengths', strengths, (s) => el('li', s), 'Nothing to report yet.');
	$('preview').append(stage);
	$('review-title').textContent = demo ? 'Your demo recap' : topic;
	$('results').hidden = false;
	$('results').scrollIntoView({ block: 'center' });
}

function resetSession(keepCourse = false) {
	generation++;
	demo = false;
	document.querySelector('.stack-diagram')?.remove();
	$('preview').append(stage);
	$('retry').hidden = true;
	$('chat-status').textContent = '';
	stopVoice();
	topic = '';
	messages = [];
	$('messages').replaceChildren();
	if (!keepCourse) $('topic').value = '';
	$('reply').value = '';
	$('chat').hidden = true;
	$('results').hidden = true;
	go(0, false);
	if (!keepCourse) $('board').value = '';
	setStatus('');
	setOrb('idle');
	setBusy(false);
}

$('topic-form').addEventListener('submit', startSession);
$('reply-form').addEventListener('submit', sendReply);
$('end-btn').addEventListener('click', endSession);
$('new-session-btn').addEventListener('click', finish);

$('reply').addEventListener('keydown', (event) => {
	if (event.key === 'Enter' && !event.shiftKey) {
		event.preventDefault();
		$('reply-form').requestSubmit();
	}
});

supabase.auth.onAuthStateChange((event, session) => {
	const next = session?.user.id;
	if (owner !== next) resetSession();
	owner = next;
	$('tutor').hidden = !session && !demo;
});
