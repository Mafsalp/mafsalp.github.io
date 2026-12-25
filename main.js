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
  const svg = $('#net'), status = $('#net-status'), restore = $('#restore'), motion = $('#motion');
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
  const marks = nodes.map((n, i) => {
    const g = svgEl(svg, 'g', { class: 'node k' + n.layer, role: 'button', tabindex: 0 });
    svgEl(g, 'circle', { class: 'hit', r: 29 });
    svgEl(g, 'circle', { class: 'box', r: 13 });
    svgEl(g, 'path', { class: 'x', d: 'M-5-5l10 10m0-10l-10 10' });
    const toggle = () => { down.has(i) ? down.delete(i) : down.add(i); update(down.has(i) ? 'down' : 'up'); };
    g.addEventListener('click', toggle);
    g.addEventListener('keydown', e => {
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
    marks[0].focus({ preventScroll: true });
  });
  const still = () => root.classList.contains('still');
  motion.addEventListener('click', () => {
    root.classList.toggle('still');
    motion.setAttribute('aria-pressed', still());
  });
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
  const spans = [[-1, .1], [.15, .31], [.36, .56], [.77, 2]];
  let world, visible = true, last = 0, frame = 0, p = 0;
  const layout = () => {
    const r = track.getBoundingClientRect();
    p = clamp(-r.top / (r.height - innerHeight));
    captions.forEach((c, i) => {
      const [a, b] = spans[i], o = Math.min(clamp((p - a) / .05), clamp((b - p) / .05));
      c.style.opacity = o;
      c.style.visibility = o > .02 ? 'visible' : 'hidden';
      c.style.transform = 'translateY(' + (p < a + .05 ? 1 - o : o - 1) * 28 + 'px)';
    });
    const here = p < .12 ? -1 : p < .33 ? 0 : p < .66 ? 1 : 2;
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
  $('#motion').addEventListener('click', run);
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

/* Project drawings, built from one isometric box */
{
  const iso = (u, cx, cy) => (x, y, z) => [cx + (x - y) * .866 * u, cy + (x + y) * .5 * u - z * u];
  const poly = (g, cls, pts) => svgEl(g, 'polygon', { class: cls, points: pts.join(' ') });
  const box = (parent, P, [x, y, z, w, d, h], cls = '', n = 0) => {
    const g = svgEl(parent, 'g', { class: cls, style: '--n:' + n }), X = x + w, Y = y + d, Z = z + h;
    poly(g, 'f2', [P(x, Y, z), P(X, Y, z), P(X, Y, Z), P(x, Y, Z)]);
    poly(g, 'f3', [P(X, y, z), P(X, Y, z), P(X, Y, Z), P(X, y, Z)]);
    poly(g, 'f1', [P(x, y, Z), P(X, y, Z), P(X, Y, Z), P(x, Y, Z)]);
    return g;
  };
  const draw = {
    /* Workloads land on one shared platform */
    strategy(svg) {
      const P = iso(46, 260, 146);
      box(svg, P, [0, 0, -.4, 5.4, 5.4, .4], 'slab');
      const heights = [1.9, 1.2, .7, 1.4, 2.3, 1, .8, 1.1, .5];
      heights.forEach((h, i) => box(svg, P, [.45 + (i / 3 | 0) * 1.6, .45 + i % 3 * 1.6, 0, 1.3, 1.3, h], 'part' + (i === 4 || i === 6 ? ' hot' : ''), i));
    },
    /* One blueprint, repeated */
    rollout(svg) {
      const P = iso(33, 260, 92);
      for (let i = 0; i < 9; i++) {
        const x = (i / 3 | 0) * 2.75, y = i % 3 * 2.75;
        poly(svg, 'ghost', [P(x, y, 0), P(x + 2.2, y, 0), P(x + 2.2, y + 2.2, 0), P(x, y + 2.2, 0)]);
        const g = svgEl(svg, 'g', { class: 'part', style: '--n:' + i * 1.6 });
        box(g, P, [x, y, 0, 2.2, 2.2, .18]);
        box(g, P, [x + .25, y + .25, .18, .55, 1.7, 1.1], i === 0 ? 'hot' : '');
        box(g, P, [x + 1.2, y + .3, .18, .5, .6, .45], i === 0 ? 'hot' : '');
        box(g, P, [x + 1.2, y + 1.25, .18, .5, .6, .45], i === 0 ? 'hot' : '');
      }
    },
    /* Rings of defence around the core, under constant watch */
    security(svg) {
      const cx = 260, cy = 232, k = .577;
      const rings = [['Network', 250], ['Endpoint', 192], ['Identity', 134], ['Detection', 76]];
      rings.forEach(([, r], i) => svgEl(svg, 'ellipse', { class: 'ring part', style: '--n:' + i * 2, cx, cy, rx: r, ry: r * k }));
      const flat = svgEl(svg, 'g', { transform: 'translate(' + cx + ' ' + cy + ') scale(1 ' + k + ')' });
      svgEl(flat, 'path', { class: 'sweep', d: 'M0 0L250 0A250 250 0 0 0 177 -177Z' });
      box(svg, iso(34, cx, cy - 17), [0, 0, 0, 1, 1, 1.5], 'part hot', 9);
      rings.forEach(([name, r]) => { svgEl(svg, 'text', { x: cx, y: cy + r * k - 11 }).textContent = name; });
    },
    /* Redundant racks that stay lit */
    racks(svg) {
      const P = iso(42, 238, 186);
      box(svg, P, [-.4, -.4, -.3, 5.6, 4.6, .3], 'slab');
      let n = 0;
      for (const y of [0, 2.3]) for (const x of [0, 1.7, 3.4]) {
        const g = box(svg, P, [x, y, 0, 1.35, 1.35, 3.1], 'part', n++), Y = y + 1.35;
        for (let r = 0; r < 7; r++) for (const c of [0, 1, 2]) {
          const a = x + .2 + c * .36, z = .32 + r * .38;
          const led = poly(g, 'led' + ((r + c + n) % 4 ? '' : ' b'), [P(a, Y, z), P(a + .22, Y, z), P(a + .22, Y, z + .13), P(a, Y, z + .13)]);
          led.style.setProperty('--n', r * 3 + c + n);
        }
      }
    },
  };
  const seen = new IntersectionObserver(entries => entries.forEach(e => {
    e.target.classList.toggle('live', e.isIntersecting);
    if (e.intersectionRatio > .35) e.target.classList.remove('wait');
  }), { threshold: [0, .4] });
  $$('.art').forEach(svg => {
    draw[svg.dataset.art](svg);
    if (!calm) svg.classList.add('wait');
    seen.observe(svg);
  });
}

/* Entrances: headings lift out of a mask, figures count up. Both run once. */
if (!calm) {
  const count = el => {
    const end = +el.dataset.count, start = performance.now();
    const tick = now => {
      const t = clamp((now - start) / 1300);
      el.textContent = Math.round(end * (1 - (1 - t) ** 4)).toLocaleString('en');
      if (t < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  };
  const once = new IntersectionObserver(entries => entries.forEach(e => {
    if (!e.isIntersecting) return;
    once.unobserve(e.target);
    e.target.dataset.count ? count(e.target) : e.target.firstElementChild.classList.remove('wait');
  }), { rootMargin: '0px 0px -12% 0px' });
  $$('section:not(.journey) h2').forEach(h => {
    const s = document.createElement('span');
    s.style.display = 'block';
    s.append(...h.childNodes);
    h.append(s);
    s.className = 'mask wait';
    once.observe(h);
  });
  $$('[data-count]').forEach(n => once.observe(n));
}

/* Scroll-linked: progress line, the statement filling in, the career line, stacked panels */
{
  const bar = $('.progress'), header = $('.bar'), line = $('.statement'), roles = $('.roles'), panels = $$('.panel');
  const words = calm ? [] : line.textContent.split(' ').map((w, i) => {
    const s = document.createElement('span');
    s.textContent = w;
    return s;
  });
  if (words.length) line.replaceChildren(...words.flatMap((w, i) => (i ? [' ', w] : [w])));
  const roleItems = $$('.roles > li'), wide = matchMedia('(min-width:901px)');
  let role = -1;
  const stacked = matchMedia('(min-width:900px) and (min-height:700px)');
  let queued = false;
  const paint = () => {
    queued = false;
    const vh = innerHeight;
    bar.style.setProperty('--p', clamp(scrollY / (root.scrollHeight - vh)));
    header.classList.toggle('solid', $('.journey').getBoundingClientRect().bottom < vh - 2 || (!root.classList.contains('live') && scrollY > 40));
    if (calm) return;
    const l = line.getBoundingClientRect(), fill = clamp((vh * .88 - l.top) / (vh * .5));
    words.forEach((w, i) => w.classList.toggle('wait', i / words.length >= fill));
    const r = roles.getBoundingClientRect();
    roles.style.setProperty('--p', clamp((vh * .6 - r.top - 44) / (r.height - 134)));
    if (wide.matches) {
      const next = roleItems.findLastIndex(li => li.getBoundingClientRect().top + 30 < vh * .6);
      if (next !== role) { role = next; chooseRole(role); }
    }
    const tops = panels.map(p => p.getBoundingClientRect().top);
    panels.forEach((p, i) => {
      const cover = stacked.matches && i < panels.length - 1 ? clamp(1 - (tops[i + 1] - tops[i]) / p.offsetHeight) : 0;
      p.style.scale = 1 - cover * .04;
    });
  };
  const queue = () => { if (!queued) { queued = true; requestAnimationFrame(paint); } };
  addEventListener('scroll', queue, { passive: true });
  addEventListener('resize', queue);
  paint();
}

/* Career: a chosen role highlights its skills. On wide screens the scroll chooses. */
let chooseRole;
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
    used.textContent = 'Skills: ' + skills.filter(s => role.dataset.skills.split(' ').includes(s.dataset.skill)).map(s => s.textContent).join('\u00a0· ');
    h.parentElement.append(used);
    b.addEventListener('click', () => select(role.classList.contains('sel') ? null : role));
  });
  select(null);
  chooseRole = i => select(roles[i] ?? null);
}

/* Copy email */
{
  const btn = $('#copy'), link = $('#email'), status = $('#copy-status');
  let timer;
  btn.addEventListener('click', async () => {
    let message = 'Copied';
    try { await navigator.clipboard.writeText(link.textContent); }
    catch { getSelection().selectAllChildren(link); message = 'Selected, now copy'; }
    btn.textContent = message;
    status.textContent = message;
    clearTimeout(timer);
    timer = setTimeout(() => { btn.textContent = 'Copy email'; status.textContent = ''; }, 2500);
  });
}

/* Theme switch: dark unless the visitor chose light. The new theme opens from the switch. */
{
  const btn = $('#theme');
  const isDark = () => root.dataset.theme === 'dark';
  const sync = () => btn.setAttribute('aria-checked', isDark());
  const flip = () => {
    root.dataset.theme = isDark() ? 'light' : 'dark';
    try { localStorage.setItem('theme', root.dataset.theme); } catch {}
    sync();
  };
  btn.addEventListener('click', async () => {
    if (calm || !document.startViewTransition) return flip();
    const b = btn.getBoundingClientRect(), x = b.left + 20, y = b.top + b.height / 2;
    try {
      await document.startViewTransition(flip).ready;
      root.animate(
        { clipPath: ['circle(0 at ' + x + 'px ' + y + 'px)', 'circle(' + Math.hypot(innerWidth, innerHeight) + 'px at ' + x + 'px ' + y + 'px)'] },
        { duration: 700, easing: 'cubic-bezier(.16,1,.3,1)', pseudoElement: '::view-transition-new(root)' });
    } catch {}
  });
  sync();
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

/* Contact: turn the sentence into an email in the visitor's own mail app. Nothing is sent from here. */
$('#note').addEventListener('submit', e => {
  e.preventDefault();
  const f = new FormData(e.target), get = k => f.get(k).trim();
  const who = [get('name'), get('company')].filter(Boolean);
  const subject = 'Talking about ' + get('topic') + (who.length ? ' (' + who.join(', ') + ')' : '');
  const intro = get('name') ? "I'm " + get('name') + (get('company') ? ' from ' + get('company') : '') + '. ' : get('company') ? "I'm from " + get('company') + '. ' : '';
  const body = 'Hello Afsal,\n\n' + intro + "I'd like to talk about " + get('topic') + '.\n\n';
  location.href = 'mailto:mail@afsal.tech?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(body);
});

/* Local time in Abu Dhabi */
{
  const clock = $('#clock'), format = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Dubai' });
  const show = () => { clock.textContent = format.format(new Date()); };
  show();
  setInterval(show, 15000);
  clock.parentElement.hidden = false;
}
