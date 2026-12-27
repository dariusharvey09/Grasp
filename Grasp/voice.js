const $ = id => document.getElementById(id);
const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
let active;
let enabled = false;
let utterance;
const state = detail => document.dispatchEvent(new CustomEvent('grasp:orb', { detail }));

export function stopVoice() {
	const previous = active;
	active = null;
	previous?.abort();
	if (utterance) window.speechSynthesis.cancel();
	utterance = null;
	$('mic').textContent = 'Dictate';
	$('mic').setAttribute('aria-pressed', 'false');
	state('idle');
}

export function speak(text) {
	if (!enabled || !text) return;
	stopVoice();
	const speech = new SpeechSynthesisUtterance(text);
	utterance = speech;
	speech.onstart = () => { if (utterance === speech) state('speaking'); };
	speech.onend = speech.onerror = () => {
		if (utterance !== speech) return;
		utterance = null;
		state('idle');
	};
	window.speechSynthesis.speak(speech);
}

$('read').hidden = !window.speechSynthesis;
$('read').onclick = () => {
	enabled = !enabled;
	$('read').setAttribute('aria-pressed', String(enabled));
	$('read').textContent = enabled ? 'Read aloud on' : 'Read aloud';
	if (enabled) speak(document.querySelector('.msg-assistant:last-child')?.textContent);
	else stopVoice();
};
$('mic').hidden = !Recognition;
$('mic').onclick = () => {
	if (active) return active.stop();
	stopVoice();
	const recognition = new Recognition();
	active = recognition;
	const input = $('reply');
	const status = $('chat-status');
	const draft = input.value.trim();
	recognition.lang = 'en-US';
	recognition.continuous = true;
	recognition.interimResults = true;
	recognition.onresult = event => {
		if (active !== recognition) return;
		const words = Array.from(event.results, result => result[0].transcript).join(' ');
		const text = (draft + ' ' + words).trim();
		input.value = text.slice(0, input.maxLength);
		if (text.length >= input.maxLength) {
			status.textContent = 'Message limit reached. Review your text before sending.';
			recognition.stop();
		}
	};
	recognition.onerror = () => {
		if (active === recognition) status.textContent = 'Dictation stopped. Check microphone access or type your reply.';
	};
	recognition.onend = () => {
		if (active !== recognition) return;
		active = null;
		stopVoice();
		if (status.textContent.startsWith('Listening')) status.textContent = 'Review your words, then send.';
	};
	try {
		recognition.start();
		state('listening');
		$('mic').textContent = 'Stop dictation';
		$('mic').setAttribute('aria-pressed', 'true');
		status.textContent = 'Listening… Stop dictation to review your answer.';
	} catch {
		stopVoice();
		status.textContent = 'Dictation unavailable. Type your reply instead.';
	}
};
window.addEventListener('pagehide', stopVoice);
