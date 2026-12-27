import Lenis from 'https://esm.sh/lenis@1.3.4';
import { animate, stagger } from 'https://esm.sh/motion@12.23.0';
import { createOrb } from './orb.js';

const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---- Smooth scroll (Lenis) ----
if (!reduce) new Lenis({ autoRaf: true, lerp: 0.1 });

// ---- The one authored moment: the hero entrance (Motion) ----
// Headline lines first, then the lede, panel and orb follow.
if (reduce) {
	document.documentElement.classList.remove('js');
} else {
	const ease = [0.23, 1, 0.32, 1];
	animate(
		'.h1-line',
		{ opacity: [0, 1], y: [28, 0], filter: ['blur(8px)', 'blur(0px)'] },
		{ duration: 0.9, ease, delay: stagger(0.12) }
	);
	animate(
		'[data-reveal]:not(.h1-line)',
		{ opacity: [0, 1], y: [16, 0] },
		{ duration: 0.7, ease, delay: stagger(0.07, { startDelay: 0.35 }) }
	);
}

// ---- Orb ----
const orb = createOrb(document.getElementById('orb'));
const stateLabel = document.getElementById('orb-state');
const buttons = document.querySelectorAll('[data-orb-state]');

// One place that changes the orb, the label and the preview buttons together.
function setOrbState(state) {
	orb.setState(state);
	stateLabel.textContent = state.charAt(0).toUpperCase() + state.slice(1);
	buttons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.orbState === state)));
}

buttons.forEach((btn) => {
	btn.addEventListener('click', () => setOrbState(btn.dataset.orbState));
});

// The tutor (tutor.js) announces what is happening and the orb follows.
document.addEventListener('grasp:orb', (e) => setOrbState(e.detail));

// Later: feed real audio into the orb with orb.setLevel(volume0to1) and
// orb.setState('listening' | 'thinking' | 'speaking') from the tutor loop.
document.addEventListener('grasp:level', e => orb.setLevel(e.detail));
