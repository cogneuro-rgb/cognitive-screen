/*
 * app.js — Cognitive Screen (self-administered): learn 3 words + 3 pictures, grid game (Corsi-type span),
 * tapping game (Go/No-Go, 20 trials), delayed recall, results, debrief, PDF report and CSV export.
 * Test logic lives in cog.js, pictures in objects.js.
 */
(function () {
  'use strict';
  const C = window.Cog, OBJ = window.CogObjects;
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const DEBUG = /[?&]debug=1/.test(location.search);
  const FAST = DEBUG && /[?&]fast=1/.test(location.search);        // shortened timings for testing only
  const T = ms => FAST ? Math.round(ms / 8) : ms;
  const wait = ms => new Promise(r => setTimeout(r, ms));

  const UA = navigator.userAgent;
  const isIOS = /iPhone|iPad|iPod/.test(UA) || (/Macintosh/.test(UA) && navigator.maxTouchPoints > 1);
  const isMobile = isIOS || /Android|Mobile|Silk|Kindle/.test(UA);

  /* ---------------- generic UI ---------------- */
  function show(screen) {
    document.querySelectorAll('.screen').forEach(s => s.classList.toggle('active', s.id === screen));
    window.scrollTo(0, 0);
  }
  const STEPS = ['Words', 'Pictures', 'Grid game', 'Tapping game', 'Remember', 'Results'];
  function step(n) { $('step-label').textContent = n ? `Step ${n} of 6 · ${STEPS[n - 1]}` : ''; }
  let toastTimer = null;
  function toast(msg, ms) {
    const t = $('toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), ms || 2800);
  }
  let wakeLock = null;
  async function keepAwake(on) {
    try {
      if (on && navigator.wakeLock && !wakeLock) wakeLock = await navigator.wakeLock.request('screen');
      else if (!on && wakeLock) { await wakeLock.release(); wakeLock = null; }
    } catch (e) { /* not supported */ }
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden && running) { wakeLock = null; keepAwake(true); } });
  document.querySelectorAll('.seg').forEach(seg => seg.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    seg.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
    if (seg.dataset.name === 'think') $('think-go').disabled = false;
  }));
  const segValue = name => { const b = document.querySelector(`.seg[data-name="${name}"] button.on`); return b ? b.dataset.v : ''; };
  const clickOnce = el => new Promise(r => { el.onclick = () => { el.onclick = null; r(); }; });
  function overlay(id, on) {
    $(id).classList.toggle('hidden', !on);
    document.body.style.overflow = on ? 'hidden' : '';
  }

  /* ---------------- language & person ---------------- */
  const LKEY = 'cogScreen.lang.v1', CKEY = 'cogScreen.customWords.v1';
  (function fillLangs() {
    const sel = $('p-lang');
    sel.innerHTML = Object.entries(C.LANGS).map(([k, L]) => `<option value="${k}">${esc(L.name)}</option>`).join('') +
      '<option value="custom">Other language – type my own words…</option>';
    let saved = null; try { saved = localStorage.getItem(LKEY); $('p-custom').value = localStorage.getItem(CKEY) || ''; } catch (e) { /* private */ }
    const guess = (navigator.language || 'en').slice(0, 2);
    sel.value = saved || (C.LANGS[guess] ? guess : 'en');
    $('custom-box').classList.toggle('hidden', sel.value !== 'custom');
    sel.onchange = () => $('custom-box').classList.toggle('hidden', sel.value !== 'custom');
  })();

  function readPerson() {
    const err = [];
    const age = $('p-age').value.trim();
    const ageOk = age !== '' && +age >= 5 && +age <= 120;
    $('p-age').classList.toggle('invalid', !ageOk); if (!ageOk) err.push('Please enter your age.');
    const lang = $('p-lang').value;
    let words = null, langName = null;
    if (lang === 'custom') {
      const p = C.parseCustomWords($('p-custom').value);
      $('p-custom').classList.toggle('invalid', !!p.error);
      if (p.error) err.push(p.error);
      words = p.words; langName = 'Own word list';
    } else { words = C.LANGS[lang].words; langName = C.LANGS[lang].name; }
    if (err.length) { $('form-error').textContent = err.join(' '); return null; }
    $('form-error').textContent = '';
    try { localStorage.setItem(LKEY, lang); if (lang === 'custom') localStorage.setItem(CKEY, $('p-custom').value); } catch (e) { /* ignore */ }
    return { age: +age, name: $('p-name').value.trim(), edu: $('p-edu').value.trim(), id: $('p-id').value.trim(),
      gender: segValue('gender'), hand: segValue('hand') || 'Right hand', lang, langName, words };
  }

  /* ---------------- screening state ---------------- */
  let S = null, rand = Math.random, running = false;
  $('person-form').addEventListener('submit', e => {
    e.preventDefault();
    const p = readPerson(); if (!p) return;
    const seed = (Date.now() ^ Math.floor(Math.random() * 1e9)) >>> 0;
    rand = C.rng(seed);
    const words = p.words; delete p.words;
    S = { person: p, seed, start: new Date().toISOString(), t0: Date.now(),
      words: { set: C.memorySet(words, rand), checks: [], attempts: 0 },
      objects: { set: C.memorySet(C.OBJECTS, rand), checks: [], attempts: 0 },
      corsi: null, gng: null };
    runScreening().catch(err => { console.error(err); toast('Something went wrong: ' + err.message, 5000); });
  });
  window.addEventListener('beforeunload', e => { if (running) { e.preventDefault(); e.returnValue = ''; } });

  async function runScreening() {
    running = true; keepAwake(true);
    // 1 – words
    step(1);
    await intro('Learn 3 words', `<p>You will see <b>3 words</b>, one at a time, and then all three together.</p>
      <p>Read each word and <b>try to remember it</b>. It may help to picture it in your mind.</p>
      <p>You will be asked about these words <b>later</b>.</p>`, 'Show the words');
    await learnAndCheck('words');
    // 2 – pictures
    step(2);
    await intro('Learn 3 pictures', `<p>Now you will see <b>3 pictures</b>, one at a time, and then all three together.</p>
      <p>Try to remember them. You will be asked about them <b>later</b>.</p>`, 'Show the pictures');
    await learnAndCheck('objects');
    S.learnEnd = Date.now();
    // 3 – grid game
    step(3);
    await intro('Grid game', `<p>Some squares in a grid will <b>light up one after another</b>.</p>
      <p>When they stop, <b>tap the same squares in the same order</b>.</p>
      <p>It starts with 2 squares. Each time you get it right, the next one is <b>one square longer</b>.
      If you make a mistake you get another try at the same length; the game ends after <b>two mistakes in a row</b>.</p>
      <p>When it gets hard, just do your best – everyone reaches a limit.</p>
      <p class="muted">There is one practice first.</p>`, 'Start practice');
    S.corsi = await runCorsi();
    // 4 – tapping game
    step(4);
    await intro('Tapping game', `<p>Shapes will appear one at a time in the middle of the screen.</p>
      <div class="intro-pics"><div><div class="shape go"></div><b class="go-txt">Green circle</b><br>tap as fast as you can</div>
        <div><div class="shape nogo"></div><b class="nogo-txt">Red square</b><br>do <b>not</b> tap</div></div>
      <p>Tap anywhere on the screen${isMobile ? '' : ' or press the <b>space bar</b>'}. Be quick, but try not to tap for red.</p>
      <p class="muted">There are 6 practice shapes first.</p>`, 'Start practice');
    S.gng = await runGng();
    // 5 – delayed recall
    step(5);
    S.recallStart = Date.now();
    await delayedRecall('words');
    await delayedRecall('objects');
    S.end = Date.now();
    running = false; keepAwake(false);
    // 6 – results
    showResults();
  }

  function intro(title, html, go) {
    $('intro-title').textContent = title; $('intro-body').innerHTML = html; $('intro-go').textContent = go || 'Start';
    show('screen-intro');
    return clickOnce($('intro-go'));
  }
  function note(title, html, go) {
    $('note-title').textContent = title; $('note-body').innerHTML = html; $('note-go').textContent = go || 'Continue';
    show('screen-note');
    return clickOnce($('note-go'));
  }

  /* ---------------- learning and checking ---------------- */
  const langAttr = () => (S.person.lang !== 'custom' ? ` lang="${S.person.lang}"` : '');
  const itemHtml = (kind, x) => kind === 'words' ? `<div class="learn-word" dir="auto"${langAttr()}>${esc(x)}</div>` : `<div class="learn-pic">${OBJ.svg(x)}</div>`;
  async function bar(ms) {
    const b = $('learn-bar'); b.style.transition = 'none'; b.style.width = '0'; void b.offsetWidth;
    b.style.transition = `width ${ms}ms linear`; b.style.width = '100%';
    await wait(ms);
  }
  async function learn(kind, again) {
    const items = S[kind].set.targets, noun = kind === 'words' ? 'word' : 'picture';
    show('screen-learn');
    const box = $('learn-box');
    box.className = 'learn-box'; box.innerHTML = ''; $('learn-caption').textContent = again ? `Once more – remember these 3 ${noun}s` : 'Get ready…';
    await wait(T(again ? 1400 : 1000));
    for (let i = 0; i < items.length; i++) {
      $('learn-caption').textContent = `${noun[0].toUpperCase() + noun.slice(1)} ${i + 1} of 3 – remember it`;
      box.innerHTML = itemHtml(kind, items[i]);
      await bar(T(2500));
      box.innerHTML = ''; await wait(T(350));
    }
    $('learn-caption').textContent = `Remember all 3 ${noun}s`;
    box.className = 'learn-box all ' + kind;
    box.innerHTML = items.map(x => itemHtml(kind, x)).join('');
    await bar(T(6000));
    box.innerHTML = '';
  }
  function pick(kind, phase) {
    const set = S[kind].set, noun = kind === 'words' ? 'words' : 'pictures';
    const opts = C.choices(set, phase, rand);
    $('pick-title').textContent = phase === 'immediate' ? `Which ${noun} did you just see?` : `Which ${noun} did you learn at the start?`;
    $('pick-body').textContent = `Tap each of the ${noun} you ${phase === 'immediate' ? 'just saw' : 'learned'} – as many or as few as you think are right. Tap again to change your mind. Then tap Done.`;
    const grid = $('pick-grid');
    grid.className = 'pick-grid' + (opts.length > 9 ? ' n12' : '');
    grid.innerHTML = opts.map((x, i) => kind === 'words'
      ? `<button type="button" class="pick" data-i="${i}" dir="auto"${langAttr()}>${esc(x)}</button>`
      : `<button type="button" class="pick pic" data-i="${i}" aria-label="picture ${i + 1}">${OBJ.svg(x)}</button>`).join('');
    const sel = new Set(), done = $('pick-done');
    const upd = () => { $('pick-count').textContent = `${sel.size} chosen`; done.disabled = false; };
    upd();
    grid.onclick = e => {
      const b = e.target.closest('.pick'); if (!b) return;
      const i = +b.dataset.i;
      if (sel.has(i)) sel.delete(i); else sel.add(i);
      b.classList.toggle('on', sel.has(i)); upd();
    };
    show('screen-pick');
    const t0 = performance.now();
    return new Promise(r => {
      done.onclick = () => {
        if (!sel.size && !confirm(`You have not chosen any ${noun}. Go on anyway?`)) return;
        done.onclick = null; grid.onclick = null;
        const chosen = [...sel].map(i => opts[i]);
        const sc = C.scoreRecognition(chosen, set.targets, phase === 'delayed' ? set.foilsImm : null);
        r(Object.assign(sc, { choices: opts, rtMs: Math.round(performance.now() - t0) }));
      };
    });
  }
  async function learnAndCheck(kind) {
    const noun = kind === 'words' ? 'words' : 'pictures';
    for (let attempt = 1; attempt <= 2; attempt++) {
      await learn(kind, attempt > 1);
      S[kind].attempts = attempt;
      const sc = await pick(kind, 'immediate');
      S[kind].checks.push(sc);
      if (sc.hits === 3 && !sc.falseAlarms) {
        await note('Well done', `<p>You found all 3 ${noun}.</p><p><b>Keep them in mind</b> – you will be asked about them again later.</p>`);
        return;
      }
      const head = `You found ${sc.hits} of 3`, extra = sc.falseAlarms ? `<p>You also chose ${sc.falseAlarms} that ${sc.falseAlarms > 1 ? 'were' : 'was'} not shown.</p>` : '';
      if (attempt === 1) await note(head, extra + `<p>That's fine. Let's look at the ${noun} <b>once more</b> so you can learn them.</p>`, 'Show them again');
      else await note(head, extra + `<p>Thank you. We will carry on now. Try to keep the ${noun} in mind – you will be asked about them later.</p>`);
    }
  }
  async function delayedRecall(kind) {
    const noun = kind === 'words' ? 'words' : 'pictures';
    $('think-title').textContent = `Remember the 3 ${noun}`;
    $('think-body').innerHTML = `At the start you learned 3 ${noun}. <b>Try to remember them now</b>, before you see any choices – say or picture them to yourself.`;
    $('think-q').textContent = `How many of the 3 ${noun} could you remember without help?`;
    document.querySelectorAll('.seg[data-name="think"] button').forEach(b => b.classList.remove('on'));
    $('think-go').disabled = true;
    show('screen-think');
    await clickOnce($('think-go'));
    S[kind].selfRecall = +segValue('think');
    S[kind].delayed = await pick(kind, 'delayed');
    S[kind].delayMin = C.round((Date.now() - S.learnEnd) / 60000, 1);
  }

  /* ---------------- grid game (Corsi-type) ---------------- */
  let corsi = null;
  function corsiBoard() {
    const b = $('corsi-board');
    if (!b.children.length) b.innerHTML = [...Array(9).keys()].map(i => `<button type="button" class="cell" data-i="${i}" aria-label="square ${i + 1}"></button>`).join('');
    const size = Math.max(220, Math.min(innerWidth - 24, innerHeight - 200, 460));
    b.style.width = b.style.height = size + 'px';
    return b;
  }
  window.addEventListener('resize', () => { if (!$('run-corsi').classList.contains('hidden')) corsiBoard(); });
  async function present(seq) {
    const b = corsiBoard(); b.classList.add('locked');
    $('corsi-msg').textContent = 'Watch…'; $('corsi-sub').textContent = '';
    await wait(T(1000));
    for (const c of seq) {
      if (corsi.stop) return;
      b.children[c].classList.add('lit'); await wait(T(700));
      b.children[c].classList.remove('lit'); await wait(T(300));
    }
  }
  function collect(len) {
    const b = corsiBoard(); b.classList.remove('locked');
    $('corsi-msg').textContent = 'Your turn – tap the squares in the same order';
    const taps = [], t0 = performance.now();
    $('corsi-sub').textContent = `0 of ${len}`;
    return new Promise(res => {
      corsi.resolve = v => { b.onpointerdown = null; corsi.resolve = null; b.classList.add('locked'); res(v); };
      b.onpointerdown = e => {
        const cell = e.target.closest('.cell'); if (!cell) return;
        e.preventDefault();
        const i = +cell.dataset.i;
        cell.classList.add('tap'); setTimeout(() => cell.classList.remove('tap'), 260);
        taps.push(i); $('corsi-sub').textContent = `${taps.length} of ${len}`;
        if (taps.length >= len) setTimeout(() => corsi.resolve && corsi.resolve({ taps, rt: performance.now() - t0 }), 280);
      };
    });
  }
  $('corsi-stop').onclick = () => {
    if (!corsi || !confirm('Stop the grid game and go on to the next task?')) return;
    corsi.stop = true; if (corsi.resolve) corsi.resolve(null);
  };
  async function runCorsi() {
    corsi = { stop: false, resolve: null, test: new C.CorsiTest({ rand }) };
    overlay('run-corsi', true);
    $('corsi-label').textContent = 'Grid game · practice';
    // practice: up to 2 trials of length 2, with feedback
    for (let p = 0; p < 2 && !corsi.stop; p++) {
      const seq = corsi.test.makeSeq(2);
      await present(seq); if (corsi.stop) break;
      const r = await collect(2); if (!r) break;
      const ok = r.taps.every((c, i) => c === seq[i]);
      $('corsi-msg').textContent = ok ? '✓ Correct!' : 'Not quite – the order matters. ' + (p === 0 ? "Let's practise once more." : '');
      $('corsi-sub').textContent = '';
      await wait(T(1600));
      if (ok) break;
    }
    if (!corsi.stop) {
      $('corsi-label').textContent = 'Grid game';
      $('corsi-msg').textContent = 'Now the real game. Each correct answer adds one square.';
      await wait(T(2200));
    }
    let tr;
    while (!corsi.stop && (tr = corsi.test.next())) {
      $('corsi-label').textContent = `Grid game · ${tr.len} squares`;
      await present(tr.seq); if (corsi.stop) break;
      const r = await collect(tr.len); if (!r) break;
      corsi.test.respond(r.taps, r.rt);
      $('corsi-msg').textContent = ''; $('corsi-sub').textContent = '';
      await wait(T(700));
    }
    if (corsi.stop) corsi.test.stop();
    overlay('run-corsi', false);
    return corsi.test.result();
  }

  /* ---------------- tapping game (Go/No-Go) ---------------- */
  let gng = null;
  const G = C.GNG;
  function gngShow(type) {
    const s = $('gng-stim');
    s.className = 'gng-stim' + (type ? ' ' + type : ' hidden');
    $('gng-fix').classList.toggle('hidden', !!type);
  }
  function gngMsg(text, cls) { const m = $('gng-msg'); m.textContent = text || ''; m.className = 'gng-msg' + (cls ? ' ' + cls : '') + (text ? '' : ' hidden'); }
  function gngTap(e) {
    if (!gng) return;
    if (e && e.type === 'pointerdown' && e.target.closest('.run-head')) return;
    if (e && e.preventDefault) e.preventDefault();
    const now = performance.now();
    if (gng.waitTap) { const f = gng.waitTap; gng.waitTap = null; f(); return; }
    const c = gng.cur;
    if (c && c.active && c.rt == null) c.rt = now - c.onset;
    else if (gng.testing) gng.extraTaps++;
  }
  $('gng-area').addEventListener('pointerdown', gngTap);
  document.addEventListener('keydown', e => {
    if ((e.key === ' ' || e.code === 'Space') && !$('run-gng').classList.contains('hidden')) { if (!e.repeat) gngTap(e); else e.preventDefault(); }
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden && gng) gng.hiddenCount++; });
  const waitTap = () => new Promise(r => { gng.waitTap = r; });
  $('gng-stop').onclick = () => {
    if (!gng || !confirm('Stop the tapping game and go on?')) return;
    gng.stop = true; if (gng.waitTap) { const f = gng.waitTap; gng.waitTap = null; f(); }
  };
  async function gngTrial(t) {
    for (;;) {
      const hid0 = gng.hiddenCount;
      gngShow(null); await wait(t.isi);
      if (gng.stop) return null;
      gngShow(t.type);
      gng.cur = { onset: performance.now(), rt: null, active: true };          // open the window at once …
      await Promise.race([new Promise(r => requestAnimationFrame(r)), wait(40)]);
      if (gng.cur.rt == null) gng.cur.onset = Math.max(gng.cur.onset, performance.now() - 17);   // … and align onset with the painted frame
      await wait(G.stimMs); gngShow(null);
      await wait(G.windowMs - G.stimMs);
      gng.cur.active = false;
      const rt = gng.cur.rt; gng.cur = null;
      if (gng.hiddenCount === hid0 || gng.stop) return { type: t.type, rt: rt == null ? null : Math.round(rt), isi: t.isi };
      // the page was hidden during this trial: pause, then repeat the trial
      gngMsg('Paused. Tap to continue.'); await waitTap(); gngMsg('');
    }
  }
  async function runGng() {
    gng = { stop: false, cur: null, waitTap: null, testing: false, extraTaps: 0, hiddenCount: 0, trials: [], practice: [] };
    overlay('run-gng', true);
    $('gng-label').textContent = 'Tapping game · practice';
    gngShow(null); gngMsg('Tap anywhere to start the practice'); await waitTap(); gngMsg('');
    const prac = ['go', 'go', 'nogo', 'go', 'nogo', 'go'].map(type => ({ type, isi: Math.round(G.isiMin + rand() * (G.isiMax - G.isiMin)) }));
    for (const t of prac) {
      if (gng.stop) break;
      const r = await gngTrial(t); if (!r) break;
      gng.practice.push(r);
      const good = t.type === 'go' ? r.rt != null : r.rt == null;
      gngMsg(good ? (t.type === 'go' ? '✓ Good' : '✓ Well held back') : (t.type === 'go' ? 'Tap faster for green' : 'Do not tap for red'), good ? 'good' : 'bad');
      await wait(T(900)); gngMsg('');
    }
    if (!gng.stop) {
      $('gng-label').textContent = 'Tapping game';
      gngMsg('Now the real game: 20 shapes, no hints. Tap anywhere to start.'); await waitTap(); gngMsg('');
      gng.testing = true;
      const seq = C.makeGoNoGo(rand);
      for (const t of seq) {
        if (gng.stop) break;
        $('gng-label').textContent = `Tapping game · ${t.i} of ${seq.length}`;
        const r = await gngTrial(t); if (!r) break;
        gng.trials.push(Object.assign({ i: t.i }, r));
      }
      gng.testing = false;
      await wait(500);
    }
    overlay('run-gng', false);
    const res = C.scoreGoNoGo(gng.trials, gng.extraTaps);
    res.stopped = gng.stop || gng.trials.length < G.n;
    res.trials = gng.trials;
    res.practiceCorrect = gng.practice.filter(r => (r.type === 'go') === (r.rt != null)).length;
    return res;
  }

  /* ---------------- results ---------------- */
  const DOMAIN = { memory: 'Memory – words and pictures', grid: 'Grid game – spatial memory span', gng: 'Tapping game – attention and self-control' };
  const LEVEL = { ok: 'Usual range', borderline: 'Lower end of usual', low: 'Lower than expected', incomplete: 'Not completed' };
  const OVERALL = {
    ok: ['No difficulties were picked up', 'Your results were in the usual range in all three areas.'],
    borderline: ['Mostly in the usual range', 'One or more results were at the lower end of the usual range. This is common and is often due to tiredness, distraction or being new to the tasks.'],
    concern: ['Some results were lower than expected', 'This does not mean that something is wrong – many things can affect a single test. If you are worried about your memory or thinking, talk to a doctor and show them the saved report.']
  };
  function resultsObj() {
    return { memory: { words: { attempts: S.words.attempts, delayed: S.words.delayed }, objects: { attempts: S.objects.attempts, delayed: S.objects.delayed } },
      corsi: S.corsi, gng: S.gng };
  }
  function interp() { return C.interpret(resultsObj(), S.person.age); }
  const fmtDur = ms => { const s = Math.round(ms / 1000); return `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')} s`; };
  function detailRows() {
    const w = S.words, o = S.objects, c = S.corsi, g = S.gng;
    const chk = k => S[k].checks.map(x => `${x.hits}/3` + (x.falseAlarms ? ` (+${x.falseAlarms} not shown)` : '')).join(' → ');
    const cf = n => `${n} confabulation${n === 1 ? '' : 's'}`;
    const cfItems = d => { const it = d.confabulations || []; return it.length ? `${it.length}: ${it.join(', ')}` : 'none'; };
    return [
      ['sec', 'Memory'],
      ['Words – language', S.person.langName],
      ['Words – learning check (immediate)', chk('words') + (w.attempts > 1 ? ' (shown twice)' : '')],
      ['Words – remembered without help (self-rated)', `${w.selfRecall}/3`],
      ['Words – recognised after the delay', `${w.delayed.hits}/3 · ${cf(w.delayed.falseAlarms)}`],
      ['Words – confabulations (chosen but never learned)', cfItems(w.delayed)],
      ['Pictures – learning check (immediate)', chk('objects') + (o.attempts > 1 ? ' (shown twice)' : '')],
      ['Pictures – remembered without help (self-rated)', `${o.selfRecall}/3`],
      ['Pictures – recognised after the delay', `${o.delayed.hits}/3 · ${cf(o.delayed.falseAlarms)}`],
      ['Pictures – confabulations (chosen but never learned)', cfItems(o.delayed)],
      ['Delay between learning and recall', `${w.delayMin} min`],
      ['sec', 'Grid game'],
      ['Longest sequence repeated (span)', c.span],
      ['Sequences correct', `${c.totalCorrect} of ${c.nTrials}`],
      ['Span × correct (product score)', c.product],
      ['sec', 'Tapping game'],
      ['Green circles tapped', `${g.hits}/${g.nGo}`],
      ['Red squares held back', `${g.correctRejections}/${g.nNoGo}`],
      ['Average response time', g.meanRT == null ? '–' : `${g.meanRT} ms`],
      ['Response time variability (SD)', g.sdRT == null ? '–' : `${g.sdRT} ms`],
      ["Sensitivity d′", g.dprime],
      ['Very early taps (< 150 ms) / taps between shapes', `${g.anticipations} / ${g.extraTaps}`],
      ['sec', 'Session'],
      ['Date', new Date(S.start).toLocaleString()],
      ['Total time', fmtDur(S.end - S.t0)]
    ];
  }
  function personLine() {
    const p = S.person;
    return [p.name || null, `${p.age} y`, p.gender || null, p.edu !== '' ? `${p.edu} y schooling` : null, p.id ? `ID ${p.id}` : null, p.hand].filter(Boolean).join(' · ');
  }
  function showResults() {
    step(6);
    const I = interp();
    const [h, t] = OVERALL[I.overall];
    $('res-overall').className = 'card overall ' + I.overall;
    $('res-overall').innerHTML = `<h2>${esc(h)}</h2><p>${esc(t)}</p><p class="small">${esc(personLine())}</p>`;
    $('res-items').innerHTML = I.items.map(it => `<div class="card dom"><span class="dot ${it.level}"></span><div>
        <h2>${esc(DOMAIN[it.domain])}</h2><p><b>${esc(LEVEL[it.level])}.</b> ${esc(it.text)}</p><p class="muted small">${esc(it.detail)}</p></div>
        <span class="score">${esc(it.score)}</span></div>`).join('');
    $('res-table').innerHTML = detailRows().map(r => r[0] === 'sec' ? `<tr class="sec"><td colspan="2">${esc(r[1])}</td></tr>`
      : `<tr><td>${esc(r[0])}</td><td>${esc(r[1])}</td></tr>`).join('');
    $('save-msg').textContent = ''; $('save-msg2').textContent = '';
    try { sessionStorage.setItem('cogScreen.last.v1', JSON.stringify(S)); } catch (e) { /* ignore */ }
    show('screen-results');
  }
  $('btn-debrief').onclick = () => {
    const I = interp();
    $('db-items').innerHTML = S.words.set.targets.map(w => `<span class="w" dir="auto"${langAttr()}>${esc(w)}</span>`).join('') +
      S.objects.set.targets.map(o => OBJ.svg(o)).join('');
    $('db-summary').textContent = OVERALL[I.overall][0] + '. ' + OVERALL[I.overall][1];
    show('screen-debrief');
  };
  $('btn-back-res').onclick = () => show('screen-results');
  $('btn-finish').onclick = () => {
    if (!confirm('Finish and clear these results from the screen? Save the report first if you want to keep it.')) return;
    try { sessionStorage.removeItem('cogScreen.last.v1'); } catch (e) { /* ignore */ }
    S = null; step(0);
    $('p-age').value = ''; $('form-error').textContent = '';
    show('screen-start');
  };

  /* ---------------- report (PDF) and data (CSV) ---------------- */
  function baseName() {
    const p = S.person, d = new Date(S.start), z = n => String(n).padStart(2, '0');
    const safe = s => String(s).replace(/[^A-Za-z0-9-]+/g, '_').replace(/^_|_$/g, '');
    const who = safe(p.id || p.name || '') || 'anon';
    return `Cophe_CogScreen_${who}_${d.getFullYear()}${z(d.getMonth() + 1)}${z(d.getDate())}_${z(d.getHours())}${z(d.getMinutes())}`;
  }
  const loadImg = src => new Promise(res => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = src; });
  const RS = 2;                                   // report drawn at 2x (about 300 dpi on A4)
  async function buildReportCanvas() {
    const logo = await loadImg('img/cophe-logo.jpg');
    const W = 1240, pad = 56, H0 = 3400, c = document.createElement('canvas');
    c.width = W * RS; c.height = H0 * RS;
    const g = c.getContext('2d'); g.scale(RS, RS);
    g.fillStyle = '#fff'; g.fillRect(0, 0, W, H0);
    let y = 0;
    const breaks = [];                             // y positions where a PDF page may end
    const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, "Noto Sans", "Nirmala UI", sans-serif';
    const text = (t, x, size, opt) => {
      opt = opt || {};
      g.font = `${opt.bold ? '700 ' : opt.semi ? '600 ' : ''}${size}px ${FONT}`;
      g.fillStyle = opt.color || '#1d2a31'; g.textAlign = opt.align || 'left'; g.textBaseline = 'top';
      const maxW = opt.maxW || (W - pad - x); const words = String(t).split(' '); let line = '', yy = opt.y != null ? opt.y : y;
      for (const w of words) {
        const test = line ? line + ' ' + w : w;
        if (g.measureText(test).width > maxW && line) { g.fillText(line, x, yy); yy += size * 1.32; line = w; } else line = test;
      }
      if (line) { g.fillText(line, x, yy); yy += size * 1.32; }
      return yy;
    };
    const section = title => { breaks.push(y); y += 16; g.fillStyle = '#0f7c8c'; g.fillRect(pad, y, W - 2 * pad, 3); y += 12; y = text(title, pad, 24, { bold: true, color: '#0f7c8c' }) + 6; };
    // header: lab logo in a white tile on the teal band
    const HB = 140, LB = 116, tx = logo ? pad + LB + 22 : pad;
    g.fillStyle = '#0f7c8c'; g.fillRect(0, 0, W, HB);
    if (logo) {
      g.fillStyle = '#fff'; g.beginPath();
      if (g.roundRect) g.roundRect(pad, (HB - LB) / 2, LB, LB, 16); else g.rect(pad, (HB - LB) / 2, LB, LB);
      g.fill();
      g.drawImage(logo, pad + 5, (HB - LB) / 2 + 5, LB - 10, LB - 10);
    }
    text('Cophe Cognitive Screen – report', tx, 32, { bold: true, color: '#fff', y: 34, maxW: W - tx - 300 });
    text('Self-administered screening of memory, spatial span and attention', tx, 17, { color: '#e3f2f4', y: 82, maxW: W - tx - 300 });
    text(new Date(S.start).toLocaleString(), W - pad, 18, { color: '#e3f2f4', align: 'right', y: 40, maxW: 280 });
    y = HB + 22;
    y = text(personLine(), pad, 19, { semi: true });
    y = text(`Self-administered · words: ${S.person.langName} · total time ${fmtDur(S.end - S.t0)}`, pad, 15, { color: '#5f6d74' });
    const I = interp();
    const col = { ok: '#1e6b3a', borderline: '#7a5300', concern: '#8e2a20' }[I.overall];
    section('Summary');
    y = text(OVERALL[I.overall][0], pad, 22, { bold: true, color: col });
    y = text(OVERALL[I.overall][1], pad, 16, { color: '#33434b' }) + 6;
    const dotCol = { ok: '#2e9e57', borderline: '#e0a100', low: '#d23b2e', incomplete: '#9aa7ad' };
    I.items.forEach(it => {
      breaks.push(y);
      g.fillStyle = dotCol[it.level]; g.beginPath(); g.arc(pad + 9, y + 12, 8, 0, 2 * Math.PI); g.fill();
      text(it.score, W - pad, 19, { bold: true, color: '#0f7c8c', align: 'right', y, maxW: 200 });
      let yy = text(DOMAIN[it.domain] + ' – ' + LEVEL[it.level], pad + 28, 19, { semi: true, maxW: W - 2 * pad - 260 });
      yy = text(it.text, pad + 28, 16, { y: yy, maxW: W - 2 * pad - 60 });
      y = text(it.detail, pad + 28, 14, { y: yy, color: '#5f6d74', maxW: W - 2 * pad - 60 }) + 8;
    });
    section('Details');
    detailRows().forEach(r => {
      breaks.push(y);
      if (r[0] === 'sec') { y += 6; y = text(r[1], pad, 17, { bold: true, color: '#0f7c8c' }); return; }
      text(String(r[1]), W - pad, 16, { semi: true, align: 'right', y, maxW: 420 });
      y = text(r[0], pad, 16, { maxW: W - 2 * pad - 440 });
      g.fillStyle = '#dde4e7'; g.fillRect(pad, y + 2, W - 2 * pad, 1); y += 6;
    });
    section('Items');
    y = text('Words: ' + S.words.set.targets.join(', '), pad, 17);
    // pictures
    const pics = S.objects.set.targets, sz = 90, picY = y + 6;
    const drawn = pics.map((id, i) => new Promise(res => {
      const img = new Image();
      img.onload = () => { g.drawImage(img, pad + i * (sz + 16), picY, sz, sz); res(); };
      img.onerror = res;
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(OBJ.svg(id, sz).replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" style="color:#1d2a31" ').replace(/currentColor/g, '#1d2a31'));
    }));
    y += sz + 18;
    const footY = y + 10;
    return Promise.all(drawn).then(() => {
      y = footY; breaks.push(y);
      g.fillStyle = '#dde4e7'; g.fillRect(pad, y, W - 2 * pad, 1); y += 10;
      y = text('Screening / research tool, self-administered without supervision. Not a diagnosis. Cut-offs are approximate and not normed for this app; results depend on effort, device, language and schooling. Discuss concerns with a doctor.', pad, 14, { color: '#5f6d74' }) + 24;
      const out = document.createElement('canvas'); out.width = W * RS; out.height = Math.ceil(y * RS);
      out.getContext('2d').drawImage(c, 0, 0);
      return { canvas: out, breaks: breaks.map(b => Math.round(b * RS)) };
    });
  }
  const dataUrlBytes = u => Uint8Array.from(atob(u.split(',')[1]), ch => ch.charCodeAt(0));
  /** A4 PDF: the report is cut into pages at row boundaries; each page is one JPEG image. */
  async function buildReportPdf() {
    const { canvas: src, breaks } = await buildReportCanvas();
    const PW = 595.28, PH = 841.89, w = src.width, pageH = Math.round(w * PH / PW), top = 60 * RS, foot = 56 * RS;
    const cuts = []; let y0 = 0;
    while (y0 < src.height - 1) {
      const avail = pageH - (cuts.length ? top : 0) - foot;
      let y1 = Math.min(src.height, y0 + avail);
      if (y1 < src.height) { const b = breaks.filter(v => v > y0 + avail * 0.5 && v <= y1); if (b.length) y1 = Math.max(...b); }
      cuts.push([y0, y1]); y0 = y1;
    }
    const pages = cuts.map(([a, b], i) => {
      const pc = document.createElement('canvas'); pc.width = w; pc.height = pageH;
      const g = pc.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, w, pageH);
      g.drawImage(src, 0, a, w, b - a, 0, i ? top : 0, w, b - a);
      g.font = `${12 * RS}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`; g.fillStyle = '#8a979d'; g.textBaseline = 'bottom';
      g.textAlign = 'left'; g.fillText('Cophe Cognitive Screen', 56 * RS, pageH - 24 * RS);
      g.textAlign = 'right'; g.fillText(`Page ${i + 1} of ${cuts.length}`, w - 56 * RS, pageH - 24 * RS);
      return { jpeg: dataUrlBytes(pc.toDataURL('image/jpeg', 0.9)), w, h: pageH };
    });
    return makePdf(pages, PW, PH);
  }
  function makePdf(pages, PW, PH) {
    const enc = new TextEncoder(), parts = [], offs = []; let len = 0;
    const push = x => { const b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); len += b.length; };
    const obj = (id, fn) => { offs[id] = len; push(`${id} 0 obj\n`); fn(); push('\nendobj\n'); };
    const d = new Date(S.start), z = n => String(n).padStart(2, '0');
    const stamp = `D:${d.getFullYear()}${z(d.getMonth() + 1)}${z(d.getDate())}${z(d.getHours())}${z(d.getMinutes())}${z(d.getSeconds())}`;
    push('%PDF-1.4\n'); push(new Uint8Array([0x25, 0xE2, 0xE3, 0xCF, 0xD3, 0x0A]));
    const total = 4 + 3 * pages.length;
    obj(1, () => push('<< /Type /Catalog /Pages 2 0 R >>'));
    obj(2, () => push(`<< /Type /Pages /Kids [${pages.map((_, i) => `${4 + 3 * i} 0 R`).join(' ')}] /Count ${pages.length} >>`));
    obj(3, () => push(`<< /Title (Cophe Cognitive Screen report) /Producer (Cophe Cognitive Screen) /CreationDate (${stamp}) >>`));
    pages.forEach((p, i) => {
      const pid = 4 + 3 * i, cs = `q ${PW} 0 0 ${PH} 0 0 cm /Im${i} Do Q`;
      obj(pid, () => push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PW} ${PH}] /Resources << /XObject << /Im${i} ${pid + 2} 0 R >> >> /Contents ${pid + 1} 0 R >>`));
      obj(pid + 1, () => push(`<< /Length ${cs.length} >>\nstream\n${cs}\nendstream`));
      obj(pid + 2, () => { push(`<< /Type /XObject /Subtype /Image /Width ${p.w} /Height ${p.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpeg.length} >>\nstream\n`); push(p.jpeg); push('\nendstream'); });
    });
    const xref = len;
    push(`xref\n0 ${total}\n0000000000 65535 f \n` + offs.slice(1).map(o => String(o).padStart(10, '0') + ' 00000 n \n').join(''));
    push(`trailer\n<< /Size ${total} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
    const out = new Uint8Array(len); let k = 0; for (const b of parts) { out.set(b, k); k += b.length; }
    return out;
  }
  function buildCsv() {
    const L = [], q = v => { const s = v == null ? '' : String(v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    const row = a => L.push(a.map(q).join(','));
    const p = S.person;
    row(['# Cophe Cognitive Screen export']);
    [['Name', p.name], ['Age', p.age], ['Gender', p.gender], ['Years of schooling', p.edu], ['ID', p.id], ['Hand used', p.hand],
      ['Word language', p.langName], ['Started', S.start], ['Total time (s)', Math.round((S.end - S.t0) / 1000)], ['Seed', S.seed]].forEach(r => row(['# ' + r[0], r[1]]));
    const I = interp();
    L.push(''); row(['[Summary]']); row(['domain', 'level', 'score', 'text']);
    row(['overall', I.overall, '', OVERALL[I.overall][0]]);
    I.items.forEach(it => row([it.domain, it.level, it.score, it.text]));
    L.push(''); row(['[Memory]']);
    row(['kind', 'targets', 'learning_attempts', 'immediate_hits', 'self_rated_free_recall', 'delayed_hits', 'delayed_confabulations', 'delayed_confabulated_items', 'delayed_confab_from_check', 'delayed_n_chosen', 'immediate_confabulations', 'delayed_missed', 'delayed_chosen', 'delayed_choices', 'delay_min', 'delayed_choice_time_ms']);
    ['words', 'objects'].forEach(k => { const m = S[k];
      row([k, m.set.targets.join(' | '), m.attempts, m.checks.map(x => x.hits).join(' > '), m.selfRecall, m.delayed.hits, m.delayed.falseAlarms,
        (m.delayed.confabulations || []).join(' | '), m.delayed.confabSeen, m.delayed.nChosen, m.checks.map(x => x.falseAlarms).join(' > '), m.delayed.missed.join(' | '), m.delayed.selected.join(' | '), m.delayed.choices.join(' | '), m.delayMin, m.delayed.rtMs]); });
    const c = S.corsi;
    L.push(''); row(['[Grid game]']); row(['span', c.span, 'correct', c.totalCorrect, 'trials', c.nTrials, 'product', c.product, 'stopped', c.stopped ? 1 : 0]);
    row(['trial', 'length', 'sequence', 'taps', 'correct', 'positions_correct', 'response_time_ms']);
    c.trials.forEach((t, i) => row([i + 1, t.len, t.seq.map(x => x + 1).join(' '), t.taps.map(x => x + 1).join(' '), t.correct ? 1 : 0, t.posCorrect, t.rtMs]));
    const g = S.gng;
    L.push(''); row(['[Tapping game]']);
    row(['hits', g.hits, 'omissions', g.omissions, 'commissions', g.commissions, 'correct_rejections', g.correctRejections, 'mean_rt_ms', g.meanRT, 'sd_rt_ms', g.sdRT,
      'median_rt_ms', g.medianRT, 'dprime', g.dprime, 'anticipations', g.anticipations, 'extra_taps', g.extraTaps, 'practice_correct_of_6', g.practiceCorrect, 'stopped', g.stopped ? 1 : 0]);
    row(['trial', 'type', 'isi_ms', 'responded', 'rt_ms', 'correct']);
    g.trials.forEach(t => row([t.i, t.type, t.isi, t.rt != null ? 1 : 0, t.rt, (t.type === 'go') === (t.rt != null) ? 1 : 0]));
    return '﻿' + L.join('\r\n') + '\r\n';
  }
  async function saveAndShare(name, data, mime, isText, msgId) {
    const blob = new Blob([isText || data instanceof Uint8Array ? data : Uint8Array.from(atob(data), ch => ch.charCodeAt(0))], { type: mime });
    const file = typeof File === 'function' ? new File([blob], name, { type: mime }) : null;
    if (file && isMobile && navigator.canShare && navigator.share && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: name }); $(msgId).textContent = `Shared ${name}`; return; }
      catch (e) { if (e && e.name === 'AbortError') return; }
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    $(msgId).textContent = `Downloaded ${name}`;
  }
  const savePdf = msgId => async () => {
    try { await saveAndShare(baseName() + '.pdf', await buildReportPdf(), 'application/pdf', false, msgId); } catch (e) { toast('Could not save report: ' + e.message, 4000); }
  };
  $('btn-share').onclick = savePdf('save-msg');
  $('btn-share2').onclick = savePdf('save-msg2');
  $('btn-csv').onclick = async () => {
    try { await saveAndShare(baseName() + '.csv', buildCsv(), 'text/csv', true, 'save-msg'); } catch (e) { toast('Could not export data: ' + e.message, 4000); }
  };

  if (isMobile) $('gng-sub').innerHTML = 'Tap anywhere for the <b class="go-txt">green circle</b>. Do nothing for the <b class="nogo-txt">red square</b>.';

  /* ---------------- installable web app ---------------- */
  (function setupWebApp() {
    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
      navigator.serviceWorker.register('sw.js').catch(e => console.warn('service worker', e));
    }
    const standalone = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
    let dismissed = false;
    try { dismissed = localStorage.getItem('cogScreen.installHintHidden') === '1'; } catch (e) { /* private mode */ }
    if ((isIOS || /[?&]installhint=1/.test(location.search)) && !standalone && !dismissed) $('install-hint').classList.remove('hidden');
    $('btn-hint-close').onclick = () => {
      $('install-hint').classList.add('hidden');
      try { localStorage.setItem('cogScreen.installHintHidden', '1'); } catch (e) { /* ignore */ }
    };
  })();

  /* ---------------- start: reopen the last results after a reload ---------------- */
  try {
    const last = JSON.parse(sessionStorage.getItem('cogScreen.last.v1') || 'null');
    if (last && last.end) { S = last; showResults(); }
  } catch (e) { /* ignore */ }
  if (DEBUG) window.__cs = { get S() { return S; }, get corsi() { return corsi; }, get gng() { return gng; }, buildCsv, buildReportCanvas, buildReportPdf, showResults };
})();
