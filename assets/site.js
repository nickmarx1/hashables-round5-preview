/* Hashables redesign - interactions. No dependencies. Every effect respects prefers-reduced-motion. */
(() => {
  const d = document, w = window, root = d.documentElement;
  const qs = (s, r = d) => r.querySelector(s), qsa = (s, r = d) => [...r.querySelectorAll(s)];
  const reduce = w.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const touch = w.matchMedia('(hover: none), (pointer: coarse)').matches;
  const fine = w.matchMedia('(hover: hover) and (pointer: fine)').matches;
  const params = new URLSearchParams(location.search);
  const sess = { get(k) { try { return sessionStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { sessionStorage.setItem(k, v); } catch (e) {} } };
  root.classList.add('js');
  const still = params.has('static');   // QA: everything visible, no reveal. It keeps html.js, so the menus behave as for a visitor
  if (still) root.classList.add('static');

  /* ---------- focus trap helper ---------- */
  const focusables = (el) => qsa('a[href], button:not([disabled]), input, select, textarea, [tabindex]:not([tabindex="-1"])', el).filter((x) => x.offsetParent !== null || x === d.activeElement);
  function trap(el, e) {
    if (e.key !== 'Tab') return;
    const f = focusables(el); if (!f.length) return;
    const first = f[0], last = f[f.length - 1];
    if (e.shiftKey && (d.activeElement === first || !el.contains(d.activeElement))) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && (d.activeElement === last || !el.contains(d.activeElement))) { e.preventDefault(); first.focus(); }
  }
  // everything outside an open dialog is inert, so neither Tab nor a screen reader can wander behind it
  const outside = (el) => [...d.body.children].filter((c) => c !== el && !c.contains(el) && c.tagName !== 'SCRIPT');
  const setInert = (el, on) => outside(el).forEach((c) => { if (on) c.setAttribute('inert', ''); else c.removeAttribute('inert'); });

  /* ---------- age gate: answered once per browser session ---------- */
  const gate = qs('[data-gate]');
  const remember = () => { sess.set('hsh-21', '1'); try { d.cookie = 'hsh21=1; path=/; SameSite=Lax'; } catch (e) {} };
  if (params.get('age') === 'ok') remember();
  const passed = sess.get('hsh-21') === '1' || /(^|; )hsh21=1/.test(d.cookie);
  if (gate && !passed) {
    gate.hidden = false; d.body.classList.add('gate-open'); setInert(gate, true);
    const yes = qs('[data-gate-yes]', gate);
    yes && yes.focus();
    gate.addEventListener('keydown', (e) => trap(gate, e));
    yes && yes.addEventListener('click', () => {
      remember(); root.classList.remove('gate-on');
      gate.hidden = true; d.body.classList.remove('gate-open'); setInert(gate, false);
      const m = qs('#main'); m && m.focus({ preventScroll: true });
    });
  } else root.classList.remove('gate-on');

  /* ---------- header ---------- */
  const hdr = qs('[data-hdr]');
  // phones and tablets (round 5, the client's HSH27 v4 PDF: "SCROLL UP: Header Vanishes", "SCROLL DOWN: Header with Block
  // Appears"): moving down the page the header slides away, moving up it slides back on its block. It never leaves while
  // the menu is open, while keyboard focus is inside it, after an anchor jump (until a scroll by hand), or within its own height
  // of the top; a move under 6px changes nothing.
  // Desktops keep round 4's fixed bar (owner, 10 Dec: "we keep desktop lookin like desktop")
  const narrow = w.matchMedia('(max-width: 1023.98px)');
  let lastY = w.scrollY;
  // focus inside keeps the header only where the browser shows that focus (a keyboard): after a tap, closing the menu puts
  // focus back on Menu without a ring, and that must not pin the header (final review). Without :focus-visible, any focus
  const focusShown = () => { try { return !!hdr.querySelector(':focus-visible'); } catch (e) { return hdr.contains(d.activeElement); } };
  // an anchor jump (a same-page # link, a hash change, or arriving with a #) moves the page without the visitor moving it:
  // the header shows and stays until they scroll by hand (wheel, touch or keys), since the smooth scroll and any re-scroll
  // while the page settles read as moving down (final review; the plan: "on a page jump it must be visible and usable")
  let jumped = !!location.hash;
  const jump = () => { jumped = true; hdr && hdr.classList.remove('is-hidden'); };
  ['wheel', 'touchmove', 'keydown'].forEach((t) => w.addEventListener(t, () => { jumped = false; }, { passive: true }));
  w.addEventListener('hashchange', jump);
  d.addEventListener('click', (e) => {
    const a = e.target.closest && e.target.closest('a[href*="#"]');
    if (a && a.hash && a.origin === location.origin && a.pathname === location.pathname) jump();
  });
  const onScrollHdr = () => {
    if (!hdr) return;
    const y = w.scrollY, dy = y - lastY, near = y <= hdr.offsetHeight;
    hdr.classList.toggle('is-scrolled', y > 24);
    if (Math.abs(dy) < 6 && !near) return;
    lastY = y;
    const keep = jumped || near || !narrow.matches || d.body.classList.contains('menu-open') || focusShown();
    if (keep || dy < 0) hdr.classList.remove('is-hidden');
    else if (dy > 0) hdr.classList.add('is-hidden');
  };
  if (hdr) hdr.addEventListener('focusin', () => hdr.classList.remove('is-hidden'));
  onScrollHdr();
  // current page: aria-current on the exact link; the trigger of the panel holding it marks the section, unless the page has a
  // top-level link of its own (the mega menu's "Find a stack near you" must not light Gummies up next to Find us)
  const here = location.pathname.replace(/index\.html$/, '');
  const pathOf = (a) => a.pathname.replace(/index\.html$/, '');
  const topPaths = qsa('.hdr .nav > li > a[href]').map(pathOf);
  qsa('.hdr .nav a[href], .drawer a[href]').forEach((a) => {
    if (a.origin !== location.origin) return;
    const p = pathOf(a);
    if (p === here && !a.hash) a.setAttribute('aria-current', 'page');
    const li = a.closest('[data-nav-item]');
    if (li && p.length > 1 && here.startsWith(p) && !topPaths.includes(p)) qs('[data-nav-btn]', li).classList.add('is-current');
  });

  /* ---------- desktop nav: Gummies mega menu, Learn dropdown (disclosure buttons, not ARIA menus) ---------- */
  const navItems = qsa('[data-nav-item]');
  let openItem = null, byHoverOpen = false;
  const btnOf = (li) => qs('[data-nav-btn]', li), panelOf = (li) => qs('[data-nav-panel]', li);
  const warm = (el) => el && qsa('img[loading="lazy"]', el).forEach((i) => { i.loading = 'eager'; });   // fetch thumbnails on intent
  function setPanel(li, on, { focus = false, byHover = false } = {}) {
    if (on && openItem && openItem !== li) setPanel(openItem, false);
    const b = btnOf(li), p = panelOf(li);
    if (on) { warm(p); p.hidden = false; }
    li.classList.toggle('is-open', on);
    b.setAttribute('aria-expanded', String(on));
    if (!on) p.hidden = true;
    if (on) openItem = li; else if (openItem === li) openItem = null;
    byHoverOpen = on && byHover;
    hdr && hdr.classList.toggle('has-panel', !!openItem);
    if (!on && focus) b.focus();
  }
  navItems.forEach((li) => {
    btnOf(li).addEventListener('click', () => {
      const open = li.classList.contains('is-open');
      if (open && byHoverOpen) { byHoverOpen = false; return; }   // the mouse holds it open: a click must not snap it shut under the pointer
      setPanel(li, !open);
    });
    // keyboard: leaving the item closes it (a click on blank panel space blurs to nothing and is not a leave)
    li.addEventListener('focusout', (e) => { if (li.classList.contains('is-open') && e.relatedTarget && !li.contains(e.relatedTarget)) setPanel(li, false); });
    // arrow keys move between the links of an open panel
    li.addEventListener('keydown', (e) => {
      if (!li.classList.contains('is-open') || !['ArrowDown', 'ArrowUp'].includes(e.key)) return;
      const links = qsa('a[href]', panelOf(li)); if (!links.length) return;
      e.preventDefault();
      const i = links.indexOf(d.activeElement);
      (links[e.key === 'ArrowDown' ? (i + 1) % links.length : (i - 1 + links.length) % links.length] || links[0]).focus();
    });
  });
  // mouse: one timer settles the open panel onto the item under the pointer. On its way down into an open panel the pointer may
  // cross other items, so while it keeps heading for the panel the switch or close waits (menu-aim, turned on its side)
  if (fine) {
    let under = null, pt = null, movedAt = 0, apex = null, settleT = 0;
    const heading = () => {
      if (!openItem || !apex || apex.li !== openItem || !pt || performance.now() - movedAt > 180) return false;
      const r = panelOf(openItem).getBoundingClientRect();
      if (pt[1] >= r.top) return false;
      const a = [apex.x, apex.y - 2], b = [r.left - 40, r.top], c = [r.right + 40, r.top];
      const side = (p, q) => (q[0] - p[0]) * (pt[1] - p[1]) - (q[1] - p[1]) * (pt[0] - p[0]);
      const s = [side(a, b), side(b, c), side(c, a)];
      return !(s.some((v) => v < 0) && s.some((v) => v > 0));
    };
    const settle = () => {
      if (under === openItem) return;
      if (heading()) { settleT = setTimeout(settle, 110); return; }
      if (under) setPanel(under, true, { byHover: true }); else if (openItem) setPanel(openItem, false);
    };
    const aim = () => { clearTimeout(settleT); settleT = setTimeout(settle, !openItem ? 80 : under ? 150 : 350); };
    const track = (e) => { if (e.pointerType !== 'mouse') return false; pt = [e.clientX, e.clientY]; movedAt = performance.now(); return true; };
    d.addEventListener('pointermove', track, { passive: true });
    navItems.forEach((li) => {
      li.addEventListener('pointerenter', (e) => { if (!track(e)) return; warm(panelOf(li)); under = li; aim(); });
      li.addEventListener('pointerleave', (e) => { if (!track(e)) return; if (li === openItem) apex = { li, x: pt[0], y: pt[1] }; if (under === li) under = null; aim(); });
    });
  }
  d.addEventListener('pointerdown', (e) => { if (openItem && !openItem.contains(e.target)) setPanel(openItem, false); });
  d.addEventListener('keydown', (e) => { if (e.key === 'Escape' && openItem) setPanel(openItem, false, { focus: openItem.contains(d.activeElement) }); });

  /* ---------- phone + tablet menu: a full-screen dialog with accordions ---------- */
  const drawer = qs('[data-drawer]'), opener = qs('[data-menu-open]');
  const panel = drawer && qs('.drawer__panel', drawer);
  let lastFocus = null;
  // round 5 ("HAMBURGER MENU: Animated Reveal", 10-chrome.css): .is-open runs the curtain and the rows; closing takes it off
  // and hides the dialog when the curtain is up (its transitionend, or 650 ms at most). A re-open in between calls that off
  let hideLater = null;
  const cancelHide = () => { if (!hideLater) return; clearTimeout(hideLater.timer); panel && panel.removeEventListener('transitionend', hideLater.onEnd); hideLater = null; };
  function openDrawer() {
    if (!drawer) return;
    cancelHide();
    if (drawer.classList.contains('is-open')) return;
    lastFocus = d.activeElement; warm(drawer); drawer.hidden = false; d.body.classList.add('menu-open'); setInert(drawer, true);
    opener && opener.setAttribute('aria-expanded', 'true');
    void drawer.offsetWidth;   // the closed state is laid out first, so the reveal runs from it
    drawer.classList.add('is-open');
    const c = qs('.drawer__close', drawer); c && c.focus();
  }
  function closeDrawer() {
    if (!drawer || drawer.hidden || !drawer.classList.contains('is-open')) return;
    drawer.classList.remove('is-open'); d.body.classList.remove('menu-open'); setInert(drawer, false);
    opener && opener.setAttribute('aria-expanded', 'false');
    // back to the control that opened it (Safari never focuses a clicked button, so the last focus may be <body>)
    const back = lastFocus && lastFocus !== d.body && lastFocus.isConnected && !drawer.contains(lastFocus) ? lastFocus : opener;
    back && back.focus && back.focus();
    const hide = () => { cancelHide(); drawer.hidden = true; };
    if (reduce || still || !panel) { hide(); return; }
    const onEnd = (e) => { if (e.target === panel && e.propertyName === 'clip-path') hide(); };
    hideLater = { onEnd, timer: setTimeout(hide, 650) };
    panel.addEventListener('transitionend', onEnd);
  }
  opener && opener.addEventListener('click', openDrawer);
  qsa('[data-menu-close]').forEach((b) => b.addEventListener('click', closeDrawer));
  drawer && drawer.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeDrawer(); trap(drawer, e); });
  drawer && qsa('a', drawer).forEach((a) => a.addEventListener('click', () => { if (a.hash && a.pathname === location.pathname) closeDrawer(); }));
  qsa('[data-dacc]').forEach((b) => b.addEventListener('click', () => {
    const on = b.getAttribute('aria-expanded') !== 'true';
    b.setAttribute('aria-expanded', String(on));
    const p = d.getElementById(b.getAttribute('aria-controls')); if (p) p.hidden = !on;
  }));
  // the dialog is the phone menu and the split nav the desktop one: crossing the breakpoint closes whichever was open. If that
  // hid the control holding focus (the desktop nav below 1024, the menu button above), focus moves to its counterpart
  const desk = w.matchMedia('(min-width: 1024px)');
  let dropped = null, droppedAt = 0;
  d.addEventListener('focusout', (e) => { if (!e.relatedTarget) { dropped = e.target; droppedAt = performance.now(); } });
  const onBreak = () => {
    let a = d.activeElement;
    if ((!a || a === d.body) && performance.now() - droppedAt < 500) a = dropped;
    if (openItem) setPanel(openItem, false);
    if (desk.matches) closeDrawer();
    if (!a || !((hdr && hdr.contains(a)) || (drawer && drawer.contains(a)))) return;
    const now = d.activeElement;
    if (now && now !== d.body && now.getClientRects().length) return;
    const to = desk.matches ? hdr && focusables(hdr)[0] : opener;
    to && to.focus();
  };
  desk.addEventListener ? desk.addEventListener('change', onBreak) : desk.addListener(onBreak);

  /* ---------- sticky phone bar: steps aside while the hero's own buttons are on screen or a field has the keyboard ---------- */
  const mbar = qs('[data-mbar]');
  if (mbar) {
    const state = { hero: false, field: false };
    const paint = () => mbar.classList.toggle('is-away', state.hero || state.field);
    // the hero draws its buttons twice (poster on phones, strip on desktops; one is display:none), so every group is
    // watched and the bar steps aside while any of them is on screen
    const heroCtas = qsa('[data-hero-cta]'), seen = new Set();
    if (heroCtas.length && 'IntersectionObserver' in w) {
      const io = new IntersectionObserver((ens) => { ens.forEach((en) => (en.isIntersecting ? seen.add(en.target) : seen.delete(en.target))); state.hero = seen.size > 0; paint(); });
      heroCtas.forEach((el) => io.observe(el));
    }
    d.addEventListener('focusin', (e) => { state.field = touch && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName); paint(); });
    d.addEventListener('focusout', () => { state.field = false; setTimeout(paint, 80); });
    paint();
  }

  /* ---------- background motion and its pause controls (WCAG 2.2.2): the home film, and the CSS motion (the surfer) ---------- */
  // one preference for the whole visit: any control pauses every moving background, the film included, and all controls
  // show the same state
  const motionBtns = qsa('[data-motion-toggle]');
  let paused = sess.get('hsh-motion-paused') === '1';
  // the home film (round 5, the client's "HOME: Video Background"): never with reduced motion, in the QA static mode, with
  // Save-Data on or on a 2G/3G connection; there the still under it stays
  const vids = qsa('video[data-bgvideo]');
  const conn = navigator.connection || {};
  const filmOff = !vids.length || reduce || still || conn.saveData || /(^|-)(2g|3g)$/.test(conn.effectiveType || '');
  let syncFilms = () => {};
  if (!filmOff) {
    // portrait phones and tablets get the portrait cut framed on the surfer, everything else the 1920x1080 loop: the same
    // split as the still's <picture>
    const portrait = w.matchMedia('(max-width: 900px) and (orientation: portrait)');
    const pick = (v) => (portrait.matches ? v.dataset.srcSm : v.dataset.srcLg);
    const near = new Set();
    // it plays while on screen (or nearly) and not paused; the file is requested the first time it should play
    const run = (v) => {
      if (paused || !near.has(v)) { v.pause(); return; }
      if (!v.getAttribute('src')) v.src = pick(v);
      v.play().catch(() => {});
    };
    vids.forEach((v) => { v.muted = true; v.addEventListener('playing', () => v.classList.add('is-playing')); });
    const io = new IntersectionObserver((ents) => ents.forEach((en) => { if (en.isIntersecting) near.add(en.target); else near.delete(en.target); run(en.target); }), { rootMargin: '200px 0px' });
    // about a second after load, so the still and the copy are the first things painted
    const start = () => setTimeout(() => vids.forEach((v) => io.observe(v)), 1000);
    if (d.readyState === 'complete') start(); else w.addEventListener('load', start, { once: true });
    // a window that turns (portrait to landscape or back) swaps to the other cut, as the still does
    const swap = () => vids.forEach((v) => { if (!v.getAttribute('src') || v.getAttribute('src') === pick(v)) return; v.src = pick(v); run(v); });
    portrait.addEventListener ? portrait.addEventListener('change', swap) : portrait.addListener(swap);
    syncFilms = () => vids.forEach(run);
  }
  if (motionBtns.length) {
    // a text toggle (the phone menu's) is hidden in the markup and shown only where a film will run
    const isText = (b) => b.hasAttribute('data-motion-text');
    motionBtns.filter(isText).forEach((b) => { b.hidden = filmOff; });
    // with reduced motion (or the QA static mode) nothing moves, so there is nothing to pause
    if (reduce || still) motionBtns.forEach((b) => { b.hidden = true; });
    else {
      // the hero's control pauses the film: where no film will run, it is hidden, not left dead
      if (filmOff) qsa('.hero [data-motion-toggle]').forEach((b) => { b.hidden = true; });
      const showMotion = () => { root.classList.toggle('motion-paused', paused); motionBtns.forEach((b) => { if (isText(b)) { b.textContent = `${paused ? 'Play' : 'Pause'} background video`; return; } b.setAttribute('aria-pressed', String(paused)); b.innerHTML = `<svg class="ico" aria-hidden="true" focusable="false"><use href="#i-${paused ? 'play' : 'pause'}"></use></svg>`; }); };
      showMotion();
      motionBtns.forEach((b) => b.addEventListener('click', () => { paused = !paused; sess.set('hsh-motion-paused', paused ? '1' : '0'); showMotion(); syncFilms(); }));
    }
  }

  /* ---------- reveal on scroll: a short fade and slide, once ---------- */
  const reveals = qsa('[data-reveal]');
  // only what starts below the first screen is held back (and fades in when reached): nothing on screen waits for this
  // script, so the first paint and the opening copy never depend on it
  const show = (el) => el.classList.remove('is-pending');
  if (!still && !reduce && 'IntersectionObserver' in w) {
    const rio = new IntersectionObserver((ents) => ents.forEach((en) => { if (en.isIntersecting) { show(en.target); rio.unobserve(en.target); } }), { threshold: 0.12, rootMargin: '0px 0px -6% 0px' });
    // a block taller than the screen is never held back: 12% of a long article body can be more than a phone shows at
    // once, so it would stay blank until the failsafe (round 2 review, blog-01)
    reveals.forEach((el) => { if (el.closest('[hidden]')) return; const r = el.getBoundingClientRect(); if (r.top > innerHeight && r.height <= innerHeight) { el.classList.add('is-pending'); rio.observe(el); } });
    setTimeout(() => reveals.forEach(show), 6000);   // failsafe: nothing stays hidden if the observer never fires
  }

  /* ---------- parallax depth: backgrounds only, desktop pointers only ---------- */
  // round 2: the home hero is a still poster (the film it moved is retired), so nothing inside .hero drifts
  const px = reduce || touch ? [] : qsa('[data-parallax]').filter((el) => !el.closest('.hero'));
  let ticking = false;
  function paint() {
    ticking = false;
    const vh = innerHeight;
    for (const el of px) {
      const host = el.parentElement || el;
      const r = host.getBoundingClientRect();
      if (r.bottom < -200 || r.top > vh + 200) continue;
      const f = parseFloat(el.dataset.parallax) || 0;
      el.style.transform = `translate3d(0, ${((r.top + r.height / 2 - vh / 2) * -f).toFixed(1)}px, 0)`;
    }
  }
  const onScroll = () => { onScrollHdr(); if (!ticking && px.length) { ticking = true; requestAnimationFrame(paint); } };
  w.addEventListener('scroll', onScroll, { passive: true });
  w.addEventListener('resize', onScroll);
  paint();

  /* ---------- in-page links on a page with a <base> (the 404): stay on this page, focus the target ---------- */
  if (qs('base[href]')) d.addEventListener('click', (e) => {
    const a = e.target.closest && e.target.closest('a[href^="#"]'); if (!a) return;
    const t = a.getAttribute('href').length > 1 && d.getElementById(a.getAttribute('href').slice(1)); if (!t) return;
    e.preventDefault(); t.scrollIntoView({ block: 'start', behavior: reduce ? 'auto' : 'smooth' }); if (!t.hasAttribute('tabindex')) t.setAttribute('tabindex', '-1'); t.focus({ preventScroll: true });
  });

  /* ---------- swipe rails (flavor cards on phones): peek + counter + arrows; plain grids where nothing overflows ---------- */
  const rails = qsa('[data-rail]').map((box) => {
    const track = qs('[data-rail-track]', box), ctl = qs('[data-rail-ctl]', box), count = qs('[data-rail-count]', box);
    const prev = qs('[data-rail-prev]', box), next = qs('[data-rail-next]', box);
    const items = () => [...track.children];
    const maxLeft = () => track.scrollWidth - track.clientWidth;
    const pad = () => parseFloat(getComputedStyle(track).scrollPaddingLeft) || 0;
    // a card's snap position: its left edge at the scroll-padding line, never past the end
    const leftOf = (it) => Math.max(0, Math.min(it.offsetLeft - track.offsetLeft - pad(), maxLeft()));
    // the cards fully inside the scrollport right now: [first, last] (0-based)
    const visible = () => {
      const its = items(), a = track.scrollLeft, b = a + track.clientWidth;
      const inside = its.map((it, k) => [k, it.offsetLeft - track.offsetLeft, it.offsetLeft - track.offsetLeft + it.offsetWidth]).filter(([, l, r]) => l >= a - 2 && r <= b + 2).map(([k]) => k);
      return inside.length ? [inside[0], inside[inside.length - 1]] : [0, 0];
    };
    const update = () => {
      const on = track.scrollWidth > track.clientWidth + 4;
      ctl.hidden = !on; box.classList.toggle('is-rail', on); track.tabIndex = on ? 0 : -1;
      if (!on) return;
      const [f, l] = visible(), n = items().length;
      const shown = l > f ? `${f + 1}–${l + 1} / ${n}` : `${f + 1} / ${n}`, said = l > f ? `Flavors ${f + 1} to ${l + 1} of ${n}` : `Flavor ${f + 1} of ${n}`;
      count.innerHTML = `<span aria-hidden="true">${shown}</span><span class="sr">${said}</span>`;
      const atStart = track.scrollLeft <= leftOf(items()[0]) + 2, atEnd = track.scrollLeft >= maxLeft() - 2;
      if (atStart && d.activeElement === prev) next.focus();
      if (atEnd && d.activeElement === next) prev.focus();
      prev.disabled = atStart; next.disabled = atEnd;
    };
    // every press moves about one card: a snap position that is only a sliver away is skipped
    const go = (dir) => {
      const its = items(), [f] = visible();
      let k = Math.max(0, Math.min(its.length - 1, f + dir));
      while (k > 0 && k < its.length - 1 && Math.abs(leftOf(its[k]) - track.scrollLeft) < its[k].offsetWidth / 2) k += dir;
      let left = leftOf(its[k]);
      if (dir > 0 && maxLeft() - left < its[k].offsetWidth / 2) left = maxLeft();
      if (dir < 0 && left < its[k].offsetWidth / 2) left = 0;
      track.scrollTo({ left, behavior: reduce ? 'auto' : 'smooth' });
    };
    prev.addEventListener('click', () => go(-1)); next.addEventListener('click', () => go(1));
    let t = 0; track.addEventListener('scroll', () => { cancelAnimationFrame(t); t = requestAnimationFrame(update); }, { passive: true });
    // keyboard: a card that takes focus scrolls to its own snap position, fully in view, and the counter follows
    track.addEventListener('focusin', (e) => {
      const card = e.target.closest('.fcard'); if (!card) return;
      const its = items(), p = pad(), a = track.scrollLeft + p, b = track.scrollLeft + track.clientWidth - p;
      const l = card.offsetLeft - track.offsetLeft, r = l + card.offsetWidth;
      let left = null;
      if (l < a) left = leftOf(card);
      // moving right: the first snap position that shows the focused card whole (snap positions only, so x-mandatory keeps it)
      else if (r > b) left = its.map(leftOf).find((x) => x + track.clientWidth - p >= r) ?? maxLeft();
      if (left !== null) track.scrollTo({ left, behavior: 'auto' });
      requestAnimationFrame(update);
    });
    return update;
  });
  const updateRails = () => rails.forEach((f) => f());
  // the other phone swipe rows say where you are too ("1 / 3" under the row), only while they scroll
  qsa('.lineup--moment .lineup__bags, .blogrow .bgrid').forEach((row) => {
    const out = d.createElement('p'); out.className = 'rowcount'; out.setAttribute('aria-hidden', 'true'); row.after(out);
    const upd = () => {
      const on = row.scrollWidth > row.clientWidth + 4; out.hidden = !on; if (!on) return;
      const its = [...row.children].filter((c) => !c.hidden), rr = row.getBoundingClientRect();
      const vis = its.map((c, k) => [k + 1, c.getBoundingClientRect()]).filter(([, r]) => r.left >= rr.left - 2 && r.right <= rr.right + 2).map(([k]) => k);
      if (!vis.length) return;
      out.textContent = vis.length > 1 ? `${vis[0]}–${vis[vis.length - 1]} / ${its.length}` : `${vis[0]} / ${its.length}`;
    };
    let t = 0; row.addEventListener('scroll', () => { cancelAnimationFrame(t); t = requestAnimationFrame(upd); }, { passive: true });
    w.addEventListener('resize', upd); upd();
  });
  d.addEventListener('focusin', (e) => {
    const row = e.target.closest && e.target.closest('.prow, .ftr__stacks, .lineup--moment .lineup__bags, .bgrid, .v6-rows'); if (!row || row.scrollWidth <= row.clientWidth + 4) return;
    // Home's flavor line (owner, 16 Dec) holds whole rows, each a label and its tiles, so there the item is the focused link
    // itself: without this, Chrome's own scroll into view left the 5th Core tile and Sleep's tile cut at the screen's edge
    const it = row.matches('.v6-rows') ? e.target : [...row.children].find((c) => c.contains(e.target)); if (!it) return;
    const cs = getComputedStyle(row), pl = parseFloat(cs.scrollPaddingLeft) || 0, pr = parseFloat(cs.scrollPaddingRight) || 0;
    const rr = row.getBoundingClientRect(), ir = it.getBoundingClientRect();
    if (ir.left >= rr.left + pl - 1 && ir.right <= rr.right - pr + 1) return;
    // its own snap position (start-aligned), which shows it whole and which mandatory snapping keeps
    row.scrollTo({ left: Math.max(0, Math.min(row.scrollLeft + ir.left - rr.left - pl, row.scrollWidth - row.clientWidth)), behavior: 'auto' });
  });
  w.addEventListener('resize', updateRails); updateRails();

  /* ---------- tabs ---------- */
  qsa('[data-tabs]').forEach((box) => {
    const tabs = qsa('[role="tab"]', box);
    const panelOfTab = (t) => d.getElementById(t.getAttribute('aria-controls'));
    const select = (t, focus) => {
      tabs.forEach((x) => { const on = x === t; x.setAttribute('aria-selected', String(on)); x.tabIndex = on ? 0 : -1; const p = panelOfTab(x); if (p) p.hidden = !on; });
      if (focus) t.focus();
      const p = panelOfTab(t);
      if (p) { warm(p); qsa('[data-reveal]', p).forEach(show); const tr = qs('[data-rail-track]', p); tr && (tr.scrollLeft = 0); }
      updateRails(); paint();
    };
    tabs.forEach((t, i) => {
      t.addEventListener('click', () => select(t));
      t.addEventListener('pointerenter', () => warm(panelOfTab(t)), { passive: true });
      t.addEventListener('focus', () => warm(panelOfTab(t)));
      t.addEventListener('keydown', (e) => {
        const k = e.key; let n = null;
        if (k === 'ArrowRight' || k === 'ArrowDown') n = tabs[(i + 1) % tabs.length];
        if (k === 'ArrowLeft' || k === 'ArrowUp') n = tabs[(i - 1 + tabs.length) % tabs.length];
        if (k === 'Home') n = tabs[0]; if (k === 'End') n = tabs[tabs.length - 1];
        if (n) { e.preventDefault(); select(n, true); }
      });
    });
    // the hidden panels' pack shots load once the page is idle, so a tab never opens onto empty cards
    const idle = w.requestIdleCallback || ((f) => setTimeout(f, 1500));
    w.addEventListener('load', () => setTimeout(() => idle(() => tabs.forEach((t) => warm(panelOfTab(t)))), 2500), { once: true });
  });

  /* ---------- FAQ search ---------- */
  const fs = qs('[data-faq-search]');
  if (fs) {
    const items = qsa('[data-faq-item]'), topics = qsa('[data-faq-topic]'), none = qs('[data-faq-none]');
    items.forEach((it) => { const sum = qs('summary', it); sum && sum.addEventListener('click', () => { delete it.dataset.auto; }); });
    fs.addEventListener('input', () => {
      const q = fs.value.trim().toLowerCase();
      let shown = 0;
      items.forEach((it) => { const hit = !q || it.textContent.toLowerCase().includes(q); it.hidden = !hit; if (hit) shown++; if (q && hit && q.length > 2 && !it.open) { it.open = true; it.dataset.auto = '1'; } if (!q && it.dataset.auto) { it.open = false; delete it.dataset.auto; } });
      topics.forEach((t) => { t.hidden = !qsa('[data-faq-item]', t).some((it) => !it.hidden); });
      // the topic list follows the search: a topic with no match leaves the list, the others show their match count;
      // an empty search puts every topic and its full count back
      qsa('.help__topics a').forEach((a) => {
        const t = d.getElementById((a.getAttribute('href') || '').slice(1)), n = qs('small', a);
        if (!t) return;
        a.hidden = !!q && t.hidden;
        if (n) { if (!n.dataset.all) n.dataset.all = n.textContent; n.textContent = q ? String(qsa('[data-faq-item]', t).filter((it) => !it.hidden).length) : n.dataset.all; }
      });
      if (none) none.hidden = shown > 0;
      const cnt = qs('[data-faq-count]'), side = fs.closest('.help__side');
      if (cnt) cnt.textContent = !q ? '' : shown ? `${shown} answer${shown === 1 ? '' : 's'} match “${fs.value.trim()}”` : 'No answers match that search. Try another word, or ask us directly.';
      // no match: the visible message is the panel below (with its link); the status line still announces it
      if (cnt) cnt.classList.toggle('sr', !!q && !shown);
      if (side) side.classList.toggle('is-searching', !!q);
    });
    // the topic list marks the topic being read
    const links = qsa('.help__topics a');
    if (links.length && 'IntersectionObserver' in w) {
      const io = new IntersectionObserver((ents) => ents.forEach((en) => { if (!en.isIntersecting) return; links.forEach((a) => { const on = a.getAttribute('href') === '#' + en.target.id; a.classList.toggle('is-on', on); if (on) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current'); }); }), { rootMargin: '-30% 0px -60% 0px' });
      topics.forEach((t) => io.observe(t));
    }
  }

  /* ---------- blog filter ---------- */
  const fb = qs('[data-filter]');
  if (fb) {
    const btns = qsa('button', fb), cells = qsa('.bgrid__cell');
    btns.forEach((b) => b.addEventListener('click', () => {
      btns.forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      const c = b.dataset.cat;
      cells.forEach((cell) => { cell.hidden = !(c === '*' || cell.dataset.cat === c); });
      qsa('[data-reveal]').forEach(show);
      const st = qs('[data-filter-status]'), n = cells.filter((cell) => !cell.hidden).length;
      if (st) st.textContent = `Showing ${n} article${n === 1 ? '' : 's'}`;
    }));
  }

  /* ---------- YouTube facade (no request to YouTube until asked) ---------- */
  qsa('[data-yt]').forEach((box) => {
    const btn = qs('button', box);
    btn && btn.addEventListener('click', () => {
      const f = d.createElement('iframe');
      f.src = `https://www.youtube-nocookie.com/embed/${box.dataset.yt}?autoplay=1&rel=0`;
      f.title = 'What are Hashables? (YouTube video)';
      f.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture';
      f.allowFullscreen = true;
      box.replaceChildren(f);
      f.focus();
    });
  });

  /* ---------- mailto forms (no backend, nothing stored) ---------- */
  qsa('form[data-mailto]').forEach((form) => form.addEventListener('submit', (e) => {
    e.preventDefault();
    const fd = new FormData(form);
    const lines = []; let subject = form.dataset.subject || 'Hashables';
    for (const [k, v] of fd.entries()) { if (String(v).trim()) lines.push(`${k}: ${v}`); }
    const first = [...fd.values()].find((v) => String(v).trim());
    if (first) subject += ': ' + String(first).slice(0, 60);
    location.href = `mailto:${form.dataset.mailto}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(lines.join('\n') + '\n\nSent from hashables.com')}`;
    // say what just happened, and give a way through if no mail app opened
    let st = qs('[data-form-status]', form);
    if (!st) { st = d.createElement('p'); st.className = 'form__status'; st.setAttribute('role', 'status'); st.setAttribute('aria-live', 'polite'); st.dataset.formStatus = ''; form.appendChild(st); }
    st.textContent = `Your email app should open with the message filled in. Nothing opened? Write to ${form.dataset.mailto}.`;
  }));

  /* ---------- store finder: location first, a town (or a ZIP) as the fallback, every state spelled out ----------
     The Lit Alerts map searches by ZIP only and cannot be pre-filled from this page (docs/AUDIT-R8.md, item 8), so telling
     a visitor to type their town into it was a dead end. The finder page now answers a typed town with its ZIP (#town-zips:
     Massachusetts towns, written by src/pages/info.mjs), big, with what to do with it, "Copy the ZIP" and the map full
     screen (the frame is small on a phone); a typed ZIP is used as it is. A town not in the table gets a plain way on
     (spelling, its ZIP, the location button). Other pages' forms hand the town to the finder page (?town=), as before. */
  const HINT_ME = 'Tap the location button on the map and allow location access. Shops near you will appear on the map and in the list.';
  const map = qs('[data-map]');
  const onFinderPage = !!map;
  const hint = qs('[data-town-hint]');
  const ico = (n) => `<svg class="ico" aria-hidden="true" focusable="false"><use href="#i-${n}"></use></svg>`;
  const el = (tag, cls, text) => { const e = d.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const showHint = (msg) => { if (!hint) return; hint.classList.remove('is-miss', 'is-zip'); hint.replaceChildren(el('p', 'finder__hint-do', msg)); hint.hidden = false; };
  const toMap = () => { const m = map || qs('#finder'); m && m.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' }); };
  // one spelling for a typed town and for the table's names: lower case, no accents or punctuation, a trailing state ("MA",
  // "Mass.", "Massachusetts") dropped, Mt / N / S / E / W spelled out, "-borough" as "-boro" (Foxborough = Foxboro)
  const SPELL = { mt: 'mount', n: 'north', s: 'south', e: 'east', w: 'west' };
  const normTown = (s) => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim()
    .replace(/(^| )(ma|mass|massachusetts)( usa?)?$/, '').trim().split(' ').map((x) => SPELL[x] || x.replace(/borough$/, 'boro')).join(' ');
  let towns = null, townSrc = '';
  const townTable = () => {
    if (towns) return towns;
    towns = new Map();
    const src = qs('#town-zips');
    try { const t = JSON.parse(src ? src.textContent : '{}'); townSrc = t.src || ''; String(t.towns || '').split(',').forEach((p) => { const i = p.lastIndexOf(':'); if (i > 0) towns.set(normTown(p.slice(0, i)), { name: p.slice(0, i), zip: p.slice(i + 1) }); }); } catch (e) { /* no table: every town is a miss, ZIPs still work */ }
    return towns;
  };
  const edits = (a, b) => { let prev = Array.from({ length: b.length + 1 }, (_, j) => j); for (let i = 1; i <= a.length; i++) { const cur = [i]; for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = cur; } return prev[b.length]; };
  // a typed ZIP or town -> { zip, name? }, { choices: [towns] } or null. A slip of the thumb ("Framingam") still finds the
  // town within one edit (two for long names); when two or three are that close ("Worchester": Worcester, Dorchester)
  // the visitor picks
  const findZip = (raw) => {
    const z = String(raw).match(/(?:^|\D)(\d{5})(?:-\d{4})?(?:\D|$)/);
    if (z) return { zip: z[1] };
    const k = normTown(raw), T = townTable();
    if (!k) return null;
    if (T.has(k)) return T.get(k);
    const max = k.length < 5 ? 0 : k.length < 9 ? 1 : 2;
    let best = [], bestD = max + 1;
    if (max) T.forEach((v, key) => { if (Math.abs(key.length - k.length) > max) return; const n = edits(key, k); if (n < bestD) { best = [v]; bestD = n; } else if (n === bestD) best.push(v); });
    return best.length === 1 ? best[0] : best.length > 1 && best.length <= 3 ? { choices: best } : null;
  };
  const copyZip = (zip, node, st) => {
    const pick = () => { const r = d.createRange(); r.selectNodeContents(node); const s = w.getSelection(); s.removeAllRanges(); s.addRange(r); let ok = false; try { ok = d.execCommand('copy'); } catch (e) { /* selected for a manual copy */ } return ok; };
    const done = (ok) => { st.textContent = ok ? `Copied ${zip}. Paste it into the map’s search box.` : `${zip} is selected: copy it, then paste it into the map’s search box.`; };
    if (navigator.clipboard && w.isSecureContext) navigator.clipboard.writeText(zip).then(() => done(true), () => done(pick()));
    else done(pick());
  };
  // the answer box: the town and its ZIP (or the ZIP typed), what to do with it, Copy the ZIP and the map full screen;
  // `pick` answers a chosen town when the spelling was close to two or three
  const showZip = (typed, r, pick) => {
    if (!hint) return;
    hint.hidden = false;
    hint.classList.toggle('is-miss', !r || !!r.choices); hint.classList.toggle('is-zip', !!r && !r.choices);
    if (!r) { hint.replaceChildren(el('p', 'finder__hint-k', `No match for “${typed}”`), el('p', 'finder__hint-do', 'We look up Massachusetts towns. Check the spelling, type the town’s 5-digit ZIP code instead, or use your location.')); return; }
    if (r.choices) {
      const row = el('div', 'finder__hint-btns');
      r.choices.forEach((c) => { const b = el('button', 'btn btn--sm', c.name); b.type = 'button'; b.addEventListener('click', () => pick(c)); row.appendChild(b); });
      hint.replaceChildren(el('p', 'finder__hint-k', `Did you mean…`), row);
      return;
    }
    const big = el('p', 'finder__hint-zip', r.zip), st = el('p', 'finder__hint-st');
    st.setAttribute('role', 'status');
    const copy = el('button', 'btn btn--sm finder__copy', 'Copy the ZIP'); copy.type = 'button';
    copy.addEventListener('click', () => copyZip(r.zip, big, st));
    const open = el('a', 'btn btn--sm finder__full'); open.href = hint.dataset.locator || (qs('.finder__open') || {}).href || '#finder'; open.target = '_blank'; open.rel = 'noopener';
    open.innerHTML = `Open the map full screen ${ico('out')}`;
    const row = el('div', 'finder__hint-btns'); row.append(copy, open);
    const kids = [el('p', 'finder__hint-k', r.name ? `${r.name}, MA` : 'Your ZIP code'), big, el('p', 'finder__hint-do', `Type ${r.zip} into the search box on the map, then pick a shop from the list.`), row, st];
    if (r.name && townSrc) kids.push(el('p', 'finder__hint-src', `ZIP lookup: ${townSrc}`));
    hint.replaceChildren(...kids);
  };
  qsa('[data-finder-mini]').forEach((form) => {
    const loc = qs('[data-locate]', form), label = qs('[data-locate-label]', form), input = qs('input[name="town"]', form), msg = qs('[data-finder-msg]', form);
    // `quiet`: the answer box below says it on screen, so the status line only speaks to screen readers
    const say = (text, kind = 'info', quiet = false) => { if (!msg) return; msg.textContent = text; msg.dataset.kind = kind; msg.classList.toggle('sr', quiet && !!text); form.classList.toggle('is-error', kind === 'error'); };
    const base = form.getAttribute('action').split('#')[0];
    // the finder page's own form answers in place; every other form hands over to the finder page
    const here = onFinderPage && !!hint && !!form.closest('#finder');
    const go = (q) => { if (onFinderPage) { showHint(HINT_ME); if (hint) hint.scrollIntoView({ block: 'center', behavior: reduce ? 'auto' : 'smooth' }); else toMap(); return; } location.assign(base + '?' + new URLSearchParams(q) + '#finder'); };
    const answer = (typed, arrived, chosen) => {
      const r = chosen || findZip(typed);
      showZip(typed, r, (c) => { if (input) input.value = c.name; answer(c.name, false, c); });
      if (r && r.choices) say(`Did you mean ${r.choices.map((c) => c.name).join(' or ')}? Pick one below.`, 'info', true);
      else if (r) say(`${r.name ? r.name + ', MA: ' : ''}ZIP ${r.zip}. Type it into the map’s search box.`, 'ok', true);
      else say(`No match for “${typed}”. Check the spelling, type the town’s ZIP code, or use your location.`, 'error', true);
      if (arrived) return;
      // a match: the keyboard steps down (focus moves to the answer) and the answer and the map top share the screen. Where
      // the map stands beside the answer (980px and up) the page only moves enough to show the answer, so the map's own
      // search box stays in view
      const found = r && !r.choices;
      const beside = !!map && map.getBoundingClientRect().left >= hint.getBoundingClientRect().right - 1;
      if (found) hint.focus({ preventScroll: true });
      hint.scrollIntoView({ block: found && !beside ? 'start' : 'nearest', behavior: reduce ? 'auto' : 'smooth' });
    };
    const idleLabel = label ? label.textContent : '';
    const busy = (on) => { if (!loc) return; loc.setAttribute('aria-disabled', String(on)); loc.setAttribute('aria-busy', String(on)); if (label) label.textContent = on ? 'Finding you…' : idleLabel; };
    loc && loc.addEventListener('click', () => {
      if (loc.getAttribute('aria-disabled') === 'true') return;
      if (!('geolocation' in navigator)) { say('Location isn’t available on this device. Type the town you’re in instead.', 'error'); input && input.focus(); return; }
      busy(true); say('Asking your browser for your location…');
      navigator.geolocation.getCurrentPosition(() => { busy(false); say(onFinderPage ? 'Got it. Now tap the location button on the map.' : 'Got it. Opening the store finder…', 'ok'); go({ near: 'me' }); },
        (err) => { busy(false); say(err && err.code === 1 ? 'Location access is off. Type the town you’re in instead.' : 'We couldn’t find your location. Type the town you’re in instead.', 'error'); input && input.focus(); },
        { timeout: 10000, maximumAge: 600000 });
    });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const town = (input && input.value || '').trim().slice(0, 60);
      if (!town) { say('Type a town or city to search, or use your location.', 'error'); input && input.focus(); return; }
      if (here) { answer(town, false); return; }
      say(`Opening the store finder for ${town}…`, 'ok'); location.assign(base + '?' + new URLSearchParams({ town }) + '#finder');
    });
    input && input.addEventListener('input', () => { if (form.classList.contains('is-error') && input.value.trim()) say(''); });
    // arriving from another page's form (?town= or ?near=me): the town is already in the field, answered the same way
    if (here) {
      const town = (params.get('town') || '').trim().slice(0, 60);
      if (town) { if (input) input.value = town; answer(town, true); }
      else if (params.get('near') === 'me') showHint(HINT_ME);
    }
  });
  qsa('[data-locate-scroll]').forEach((b) => b.addEventListener('click', () => { showHint(HINT_ME); toMap(); }));
  // the map is a third-party frame: a loading state until it reports in, and a way out if it never does
  if (map) {
    const frame = qs('iframe', map), status = qs('[data-map-status]', map);
    let done = false;
    const set = (s) => { map.dataset.state = s; if (status) status.hidden = s === 'ready'; };
    set('loading');
    frame && frame.addEventListener('load', () => { done = true; set('ready'); });
    // the frame is lazy: its clock starts when it comes into view, not at page load
    const arm = () => setTimeout(() => { if (!done) set('error'); }, 15000);
    if ('IntersectionObserver' in w) { const io = new IntersectionObserver(([en]) => { if (en.isIntersecting) { io.disconnect(); arm(); } }, { rootMargin: '300px 0px' }); io.observe(map); } else arm();
  }
})();
