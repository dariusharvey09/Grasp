// Particle-sphere orb. createOrb(canvas) returns { setState, setLevel }.
//   setState('idle' | 'listening' | 'thinking' | 'speaking')
//   setLevel(0..1)  real audio volume later; setLevel(null) goes back to simulated.
const PINK = '216, 57, 149';
const STATES = {
	idle:      { spin: 0.12, pulse: 0.02, jitter: 0.01 },
	listening: { spin: 0.25, pulse: 0.10, jitter: 0.03 },
	thinking:  { spin: 1.10, pulse: 0.03, jitter: 0.02 },
	speaking:  { spin: 0.35, pulse: 0.12, jitter: 0.04 },
};

export function createOrb(canvas) {
	const ctx = canvas.getContext('2d');
	const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
	const N = 520;

	// spread points evenly over a sphere (fibonacci spiral)
	const pts = [];
	const golden = Math.PI * (3 - Math.sqrt(5));
	for (let i = 0; i < N; i++) {
		const y = 1 - (i / (N - 1)) * 2;
		const r = Math.sqrt(1 - y * y);
		pts.push({ x: Math.cos(golden * i) * r, y, z: Math.sin(golden * i) * r, ph: Math.random() * 6.283 });
	}

	const links = [];
	for (let i = 0; i < N; i++) {
		const d = [];
		for (let j = 0; j < N; j++) {
			if (i === j) continue;
			const dx = pts[i].x - pts[j].x, dy = pts[i].y - pts[j].y, dz = pts[i].z - pts[j].z;
			d.push([dx * dx + dy * dy + dz * dz, j]);
		}
		d.sort((a, b) => a[0] - b[0]);
		for (let k = 0; k < 3; k++) links.push([i, d[k][1]]);
	}

	let state = 'idle', manualLevel = null, angle = 0, last = 0, w = 0, h = 0, dpr = 1;
	const cur = { ...STATES.idle, level: 0 };

	function resize() {
		dpr = Math.min(devicePixelRatio || 1, 2);
		w = canvas.clientWidth * dpr;
		h = canvas.clientHeight * dpr;
		canvas.width = w;
		canvas.height = h;
		if (reduce) frame(performance.now());
	}

	function simulatedLevel(t) {
		if (state === 'listening') return 0.5 + 0.5 * Math.sin(t * 0.007) * Math.sin(t * 0.0023 + 1);
		if (state === 'speaking') return 0.5 + 0.5 * Math.sin(t * 0.011) * Math.sin(t * 0.0041);
		if (state === 'thinking') return 0.35;
		return 0;
	}

	function frame(now) {
		const dt = Math.min((now - last) / 1000, 0.05);
		last = now;

		const target = STATES[state];
		const k = 1 - Math.pow(0.001, dt);
		cur.spin += (target.spin - cur.spin) * k;
		cur.pulse += (target.pulse - cur.pulse) * k;
		cur.jitter += (target.jitter - cur.jitter) * k;
		const lv = manualLevel ?? simulatedLevel(now);
		cur.level += (lv - cur.level) * (1 - Math.pow(0.0001, dt));

		if (!reduce) angle += cur.spin * dt;
		const ca = Math.cos(angle), sa = Math.sin(angle), tilt = 0.35;
		const ct = Math.cos(tilt), st = Math.sin(tilt);
		const R = Math.min(w, h) * 0.36;
		const cx = w / 2, cy = h / 2;
		const t = reduce ? 0 : now * 0.003;

		ctx.clearRect(0, 0, w, h);
		const proj = new Array(N);
		for (let i = 0; i < N; i++) {
			const p = pts[i];
			const rad = 1 + cur.pulse * cur.level + cur.jitter * cur.level * Math.sin(t * 3 + p.ph);
			let x = p.x * rad, y = p.y * rad, z = p.z * rad;
			const x1 = x * ca + z * sa, z1 = -x * sa + z * ca;   // spin around Y
			const y2 = y * ct - z1 * st, z2 = y * st + z1 * ct;  // fixed tilt
			const persp = 3 / (3 - z2);
			proj[i] = { x: cx + x1 * R * persp, y: cy + y2 * R * persp, d: (z2 + 1) / 2 };
		}

		ctx.lineWidth = Math.max(1, dpr * 0.6);
		for (const [a, b] of links) {
			const pa = proj[a], pb = proj[b];
			ctx.strokeStyle = `rgba(${PINK}, ${0.06 + 0.3 * ((pa.d + pb.d) / 2)})`;
			ctx.beginPath();
			ctx.moveTo(pa.x, pa.y);
			ctx.lineTo(pb.x, pb.y);
			ctx.stroke();
		}
		for (const p of proj) {
			ctx.fillStyle = `rgba(${PINK}, ${0.25 + 0.75 * p.d})`;
			const s = (1 + p.d * 1.8) * dpr;
			ctx.fillRect(p.x - s / 2, p.y - s / 2, s, s);
		}
	}

	let running = false, raf = 0;
	function loop(now) { frame(now); raf = requestAnimationFrame(loop); }
	function start() { if (!running && !reduce) { running = true; last = performance.now(); raf = requestAnimationFrame(loop); } }
	function stop() { running = false; cancelAnimationFrame(raf); }

	new ResizeObserver(resize).observe(canvas);

	new IntersectionObserver(([e]) => (e.isIntersecting ? start() : stop())).observe(canvas);
	document.addEventListener('visibilitychange', () => (document.hidden ? stop() : start()));
	resize();

	return {
		setState(s) { if (STATES[s]) { state = s; if (reduce) frame(performance.now()); } },
		setLevel(v) { manualLevel = v; },
	};
}