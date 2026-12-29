const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const root = document.documentElement;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const svgEl = (parent, tag, attrs = {}) => {
  const n = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const k in attrs) n.setAttribute(k, attrs[k]);
  return parent.appendChild(n);
};

/* Failover model: data centre, security and cloud as three layers. Traffic takes the
   shortest path from users to services and is recalculated as nodes go down. */
{
  const svg = $('#net'), status = $('#net-status'), restore = $('#restore'), motion = $$('.motion');
  const names = ['Data centre', 'Security', 'Cloud'];
  const spots = [[-.6, .62], [.62, .6], [.6, -.62], [-.62, -.58], [.03, .02]]; // left, front, right, back, centre
  const nodes = [0, 1, 2].flatMap(layer => spots.map(([x, y]) => ({ x, y, layer })));
  const U = nodes.length, S = U + 1;
  const fixed = { [U]: [84, 598], [S]: [560, 42] };
  const links = [];
  for (const l of [0, 1, 2]) {
    const n = i => l * 5 + i, cost = l === 1 ? .9 : 1;
    for (const [a, b] of [[0, 1], [1, 2], [2, 3], [3, 0]]) links.push([n(a), n(b), 1.22 * cost]);
    for (const a of [0, 1, 2, 3]) links.push([n(a), n(4), .86 * cost]);
    if (l < 2) spots.forEach((_, i) => links.push([n(i), n(i) + 5, .95]));
  }
  links.push([U, 0, 1], [U, 1, 1.1], [U, 4, 2], [S, 12, 1], [S, 13, 1.1], [S, 14, 2]);
  const down = new Set();

  const findRoute = () => {
    const dist = Array(S + 1).fill(Infinity), prev = [], open = new Set(dist.keys());
    dist[U] = 0;
    while (open.size) {
      const u = [...open].reduce((a, b) => (dist[b] < dist[a] ? b : a));
      if (dist[u] === Infinity) return null;
      if (u === S) break;
      open.delete(u);
      for (const [a, b, w] of links) {
        const v = a === u ? b : b === u ? a : -1;
        if (v < 0 || down.has(v)) continue;
        if (dist[u] + w < dist[v]) { dist[v] = dist[u] + w; prev[v] = u; }
      }
    }
    const path = [S];
    while (path[0] !== U) path.unshift(prev[path[0]]);
    return path;
  };

  /* Draw order: planes, links, traffic, nodes */
  const planes = names.map((name, l) => {
    const g = svgEl(svg, 'g', { class: 'k' + l });
    const poly = svgEl(g, 'polygon', { class: 'plane' });
    const text = svgEl(g, 'text', { class: 'label' });
    text.textContent = name;
    return { poly, text };
  });
  const lines = links.map(() => svgEl(svg, 'line', { class: 'edge' }));
  const traffic = svgEl(svg, 'g');
  const route = svgEl(traffic, 'path', { class: 'route', pathLength: 100 });
  const flow = svgEl(traffic, 'path', { class: 'flow', pathLength: 100 });
  for (const [id, name, dy] of [[U, 'Users', 36], [S, 'Services', -22]]) {
    const [x, y] = fixed[id], g = svgEl(svg, 'g', { class: 'end' });
    svgEl(g, 'rect', { x: x - 11, y: y - 11, width: 22, height: 22, rx: 5 });
    svgEl(g, 'text', { x, y: y + dy }).textContent = name;
  }
  /* One Tab stop for the whole diagram; the arrow keys move between nodes */
  const tabTo = i => marks.forEach((g, n) => g.setAttribute('tabindex', n === i ? 0 : -1));
  const marks = nodes.map((n, i) => {
    const g = svgEl(svg, 'g', { class: 'node k' + n.layer, role: 'button', tabindex: i ? -1 : 0 });
    svgEl(g, 'circle', { class: 'hit', r: 29 });
    svgEl(g, 'circle', { class: 'box', r: 13 });
    svgEl(g, 'path', { class: 'x', d: 'M-5-5l10 10m0-10l-10 10' });
    const toggle = () => { down.has(i) ? down.delete(i) : down.add(i); update(down.has(i) ? 'down' : 'up'); };
    g.addEventListener('click', () => { tabTo(i); toggle(); });
    g.addEventListener('keydown', e => {
      const by = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
      if (by) { e.preventDefault(); const n = (i + by + U) % U; tabTo(n); marks[n].focus({ preventScroll: true }); }
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (!e.repeat) toggle(); }
    });
    return g;
  });

  /* Projection. yaw and pitch follow the pointer; gap opens the layers on load */
  const rest = { yaw: 1, pitch: .5, gap: 1 };
  const view = calm ? { ...rest } : { yaw: .3, pitch: .62, gap: .12 };
  const want = { ...rest };
  const project = (x, y, l) => {
    const c = Math.cos(view.yaw), s = Math.sin(view.yaw), up = Math.sqrt(1 - view.pitch ** 2);
    return [320 + (x * c - y * s) * 186, 322 + (x * s + y * c) * 186 * view.pitch - (l - 1) * 184 * view.gap * up];
  };
  let path;
  const draw = () => {
    const at = nodes.map(n => project(n.x, n.y, n.layer));
    at[U] = fixed[U]; at[S] = fixed[S];
    planes.forEach(({ poly, text }, l) => {
      const c = [[-1, 1], [1, 1], [1, -1], [-1, -1]].map(([x, y]) => project(x, y, l));
      poly.setAttribute('points', c.join(' '));
      const [a, b] = c, len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      text.setAttribute('transform', 'matrix(' + [(b[0] - a[0]) / len, (b[1] - a[1]) / len, 0, 1, a[0] + 4, a[1] + 25] + ')');
    });
    lines.forEach((n, i) => {
      const [a, b] = links[i];
      n.setAttribute('x1', at[a][0]); n.setAttribute('y1', at[a][1]);
      n.setAttribute('x2', at[b][0]); n.setAttribute('y2', at[b][1]);
    });
    marks.forEach((g, i) => g.setAttribute('transform', 'translate(' + at[i] + ')'));
    if (path) {
      const d = 'M' + path.map(i => at[i].join(' ')).join('L');
      route.setAttribute('d', d); flow.setAttribute('d', d);
    }
  };
  let frame = 0;
  const step = () => {
    let far = 0;
    for (const k in view) { const d = want[k] - view[k]; view[k] += d * .065; far = Math.max(far, Math.abs(d)); }
    draw();
    frame = far > .0008 ? requestAnimationFrame(step) : 0;
  };
  const wake = () => { if (!frame && !calm) frame = requestAnimationFrame(step); };

  let current = '';
  function update(change) {
    path = findRoute();
    const key = path ? path.join() : 'none', moved = key !== current;
    current = key;
    marks.forEach((g, i) => {
      const off = down.has(i), on = !!path?.includes(i);
      g.classList.toggle('down', off);
      g.classList.toggle('on', on);
      g.setAttribute('aria-label', names[nodes[i].layer] + ' node ' + (i % 5 + 1) + ', ' + (off ? 'offline' : on ? 'online, carrying traffic' : 'online'));
    });
    lines.forEach((n, i) => n.classList.toggle('off', down.has(links[i][0]) || down.has(links[i][1])));
    traffic.style.display = path ? '' : 'none';
    draw();
    if (path && moved) {
      traffic.style.setProperty('--wait', change ? '0s' : '.7s');
      traffic.classList.remove('go');
      traffic.getBoundingClientRect();
      traffic.classList.add('go');
    }
    restore.disabled = down.size === 0;
    if (!change) return;
    status.textContent =
      !path ? 'No path left. Bring a node back.' :
      !down.size ? 'Everything is back online.' :
      change === 'up' ? 'Node back online.' :
      moved ? 'Node down. Traffic rerouted.' : 'Node down. Traffic unaffected.';
  }

  restore.addEventListener('click', () => {
    down.clear();
    update('up');
    status.focus({ preventScroll: true });
  });
  const still = () => root.classList.contains('still');
  motion.forEach(b => b.addEventListener('click', () => {
    root.classList.toggle('still');
    motion.forEach(m => { m.textContent = still() ? 'Play motion' : 'Pause motion'; });
  }));
  const area = $('.net');
  area.addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse' || still()) return;
    const b = area.getBoundingClientRect();
    want.yaw = rest.yaw + ((e.clientX - b.left) / b.width - .5) * .3;
    want.pitch = rest.pitch + ((e.clientY - b.top) / b.height - .5) * .14;
    wake();
  });
  area.addEventListener('pointerleave', () => { Object.assign(want, rest); wake(); });
  new IntersectionObserver(([e]) => { svg.classList.toggle('away', !e.isIntersecting); if (e.isIntersecting) wake(); }, { threshold: .25 }).observe(svg);
  $('.net').hidden = false;
  update();
}

/* Walk-through: scroll drives the camera and the captions. The 3D code loads after the page. */
if (root.classList.contains('live')) {
  const track = $('.journey'), canvas = $('#hall'), captions = $$('.ch'), stops = $$('.rail li button');
  const spans = [[-1, .12], [.13, .37], [.38, .62], [.63, 2]];
  let world, visible = true, last = 0, frame = 0, p = 0;
  const layout = () => {
    if (!root.classList.contains('live')) return; // the 3D failed: the captions read as plain text
    const r = track.getBoundingClientRect();
    p = clamp(-r.top / (r.height - innerHeight));
    captions.forEach((c, i) => {
      const [a, b] = spans[i], o = Math.min(clamp((p - a) / .05), clamp((b - p) / .05));
      c.style.opacity = o;
      if (!i) c.style.visibility = o > .02 ? 'visible' : 'hidden'; // only this one holds links
      c.style.transform = 'translateY(' + (p < a + .05 ? 1 - o : o - 1) * 28 + 'px)';
    });
    const here = p < .125 ? -1 : p < .375 ? 0 : p < .625 ? 1 : 2;
    stops.forEach((s, i) => (i === here ? s.setAttribute('aria-current', 'true') : s.removeAttribute('aria-current')));
    world?.set(p);
    run();
  };
  const tick = now => {
    const dt = Math.min(.1, (now - last) / 1000 || .016);
    last = now;
    const moving = !root.classList.contains('still');
    const settling = world.frame(dt, moving);
    frame = visible && (moving || settling) ? requestAnimationFrame(tick) : 0;
  };
  function run() { if (world && visible && !frame) { last = performance.now(); frame = requestAnimationFrame(tick); } }
  addEventListener('scroll', layout, { passive: true });
  addEventListener('resize', () => { world?.resize(); layout(); });
  new IntersectionObserver(([e]) => { visible = e.isIntersecting && !document.hidden; run(); }).observe(track);
  document.addEventListener('visibilitychange', () => { visible = !document.hidden && track.getBoundingClientRect().bottom > 0; run(); });
  $$('.motion').forEach(b => b.addEventListener('click', run));
  track.addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse' || root.classList.contains('still')) return;
    world?.point(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2);
  });
  stops.forEach(s => s.addEventListener('click', () => {
    scrollTo({ top: track.offsetTop + s.dataset.to * (track.offsetHeight - innerHeight), behavior: 'smooth' });
  }));
  layout();
  const plain = () => { cancelAnimationFrame(frame); world = null; root.classList.remove('live'); captions.forEach(c => c.removeAttribute('style')); };
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); plain(); });
  import('./scene.js').then(({ createScene }) => {
    world = createScene(canvas, { small: matchMedia('(max-width:700px)').matches });
    world.jump(p);
    run();
    track.classList.add('ready');
  }).catch(plain);
}

/* The menu bar turns solid once the opening starts to leave */
{
  const header = $('.bar'), journey = $('.journey');
  const paint = () => header.classList.toggle('solid', journey.getBoundingClientRect().bottom < innerHeight - 2 || (!root.classList.contains('live') && scrollY > 40));
  addEventListener('scroll', paint, { passive: true });
  addEventListener('resize', paint);
  paint();
}

/* Career: a chosen role highlights its skills */
{
  const box = $('.skills'), skills = $$('[data-skill]'), roles = $$('.roles > li');
  const select = role => {
    const wanted = role?.dataset.skills.split(' ') ?? [];
    box.classList.toggle('filter', !!role);
    skills.forEach(s => s.classList.toggle('lit', wanted.includes(s.dataset.skill)));
    roles.forEach(r => {
      r.classList.toggle('sel', r === role);
      $('button', r).setAttribute('aria-pressed', r === role);
    });
  };
  roles.forEach(role => {
    const h = $('h3', role), b = document.createElement('button');
    b.type = 'button';
    b.append(...h.childNodes);
    h.append(b);
    const used = document.createElement('p');
    used.className = 'used';
    used.textContent = 'Skills: ' + skills.filter(s => role.dataset.skills.split(' ').includes(s.dataset.skill)).map(s => s.textContent).join(', ');
    h.parentElement.append(used);
    b.addEventListener('click', () => select(role.classList.contains('sel') ? null : role));
  });
  select(null);
}

/* Copy email */
{
  const btn = $('#copy'), link = $('#email'), status = $('#copy-status');
  let timer;
  btn.addEventListener('click', async () => {
    let message = 'Copied';
    try { await navigator.clipboard.writeText(link.textContent); }
    catch { getSelection().selectAllChildren(link); message = 'Selected'; }
    btn.textContent = message;
    status.textContent = message;
    clearTimeout(timer);
    timer = setTimeout(() => { btn.textContent = 'Copy'; status.textContent = ''; }, 2500);
  });
}

/* Theme switch: dark unless the visitor chose light */
{
  const btn = $('#theme');
  btn.setAttribute('aria-checked', root.dataset.theme === 'dark');
  btn.addEventListener('click', () => {
    root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
    btn.setAttribute('aria-checked', root.dataset.theme === 'dark');
    try { localStorage.setItem('theme', root.dataset.theme); } catch {}
  });
}

/* Mark the section being read in the menu */
{
  const links = $$('nav a[href^="#"]');
  const seen = new IntersectionObserver(entries => entries.forEach(e => {
    const a = links.find(l => l.hash === '#' + e.target.id);
    e.isIntersecting ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current');
  }), { rootMargin: '-45% 0px -54% 0px' });
  links.forEach(l => seen.observe($(l.hash)));
}
