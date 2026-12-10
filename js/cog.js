/*
 * cog.js — test logic for the Cognitive Screen self-screener (no DOM; also runs under Node for tests).
 *   Memory:  3 words + 3 pictures, learned, checked (immediate recognition), recalled after the other tasks
 *            (delayed recognition among new and previously seen distractors).
 *   Grid:    Corsi-type spatial sequence span on a 3 × 3 grid.
 *   Go/No-Go: 20 trials (14 go, 6 no-go).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Cog = factory();
})(this, function () {
  'use strict';

  /* ---------------- basics ---------------- */
  function rng(seed) {                         // mulberry32
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function shuffle(arr, rand) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }
  const round = (v, d) => (v == null || !isFinite(v)) ? null : Math.round(v * Math.pow(10, d || 0)) / Math.pow(10, d || 0);
  const mean = a => a.length ? a.reduce((s, v) => s + v, 0) / a.length : null;
  const sd = a => { if (a.length < 2) return null; const m = mean(a); return Math.sqrt(a.reduce((s, v) => s + (v - m) * (v - m), 0) / (a.length - 1)); };

  /* ---------------- word lists ----------------
   * 18 everyday concrete nouns, chosen not to overlap with the 15 pictures (no key, cup, clock, glasses, …).
   * Same concepts in every language, so results are comparable. Native speakers should check a list before use. */
  const CONCEPTS = ['river', 'tiger', 'lemon', 'train', 'doctor', 'moon', 'garden', 'candle', 'horse',
    'pencil', 'mango', 'bridge', 'rose', 'bread', 'drum', 'ship', 'door', 'rain'];
  const LANGS = {
    en: { name: 'English', words: ['RIVER', 'TIGER', 'LEMON', 'TRAIN', 'DOCTOR', 'MOON', 'GARDEN', 'CANDLE', 'HORSE', 'PENCIL', 'MANGO', 'BRIDGE', 'ROSE', 'BREAD', 'DRUM', 'SHIP', 'DOOR', 'RAIN'] },
    hi: { name: 'हिन्दी (Hindi)', words: ['नदी', 'बाघ', 'नींबू', 'रेलगाड़ी', 'डॉक्टर', 'चाँद', 'बगीचा', 'मोमबत्ती', 'घोड़ा', 'पेंसिल', 'आम', 'पुल', 'गुलाब', 'रोटी', 'ढोल', 'जहाज़', 'दरवाज़ा', 'बारिश'] },
    ta: { name: 'தமிழ் (Tamil)', words: ['நதி', 'புலி', 'எலுமிச்சை', 'ரயில்', 'மருத்துவர்', 'நிலா', 'தோட்டம்', 'மெழுகுவர்த்தி', 'குதிரை', 'பென்சில்', 'மாம்பழம்', 'பாலம்', 'ரோஜா', 'ரொட்டி', 'மேளம்', 'கப்பல்', 'கதவு', 'மழை'] },
    ml: { name: 'മലയാളം (Malayalam)', words: ['പുഴ', 'കടുവ', 'നാരങ്ങ', 'തീവണ്ടി', 'ഡോക്ടർ', 'ചന്ദ്രൻ', 'പൂന്തോട്ടം', 'മെഴുകുതിരി', 'കുതിര', 'പെൻസിൽ', 'മാങ്ങ', 'പാലം', 'റോസാപ്പൂ', 'റൊട്ടി', 'ചെണ്ട', 'കപ്പൽ', 'വാതിൽ', 'മഴ'] },
    te: { name: 'తెలుగు (Telugu)', words: ['నది', 'పులి', 'నిమ్మకాయ', 'రైలు', 'డాక్టర్', 'చంద్రుడు', 'తోట', 'కొవ్వొత్తి', 'గుర్రం', 'పెన్సిల్', 'మామిడి', 'వంతెన', 'గులాబీ', 'రొట్టె', 'డప్పు', 'ఓడ', 'తలుపు', 'వర్షం'] },
    kn: { name: 'ಕನ್ನಡ (Kannada)', words: ['ನದಿ', 'ಹುಲಿ', 'ನಿಂಬೆ', 'ರೈಲು', 'ವೈದ್ಯ', 'ಚಂದ್ರ', 'ತೋಟ', 'ಮೇಣದಬತ್ತಿ', 'ಕುದುರೆ', 'ಪೆನ್ಸಿಲ್', 'ಮಾವು', 'ಸೇತುವೆ', 'ಗುಲಾಬಿ', 'ರೊಟ್ಟಿ', 'ಡೋಲು', 'ಹಡಗು', 'ಬಾಗಿಲು', 'ಮಳೆ'] },
    bn: { name: 'বাংলা (Bengali)', words: ['নদী', 'বাঘ', 'লেবু', 'ট্রেন', 'ডাক্তার', 'চাঁদ', 'বাগান', 'মোমবাতি', 'ঘোড়া', 'পেনসিল', 'আম', 'সেতু', 'গোলাপ', 'রুটি', 'ঢোল', 'জাহাজ', 'দরজা', 'বৃষ্টি'] },
    mr: { name: 'मराठी (Marathi)', words: ['नदी', 'वाघ', 'लिंबू', 'आगगाडी', 'डॉक्टर', 'चंद्र', 'बाग', 'मेणबत्ती', 'घोडा', 'पेन्सिल', 'आंबा', 'पूल', 'गुलाब', 'भाकरी', 'ढोल', 'जहाज', 'दार', 'पाऊस'] },
    gu: { name: 'ગુજરાતી (Gujarati)', words: ['નદી', 'વાઘ', 'લીંબુ', 'ટ્રેન', 'ડૉક્ટર', 'ચંદ્ર', 'બગીચો', 'મીણબત્તી', 'ઘોડો', 'પેન્સિલ', 'કેરી', 'પુલ', 'ગુલાબ', 'રોટલી', 'ઢોલ', 'વહાણ', 'દરવાજો', 'વરસાદ'] },
    pa: { name: 'ਪੰਜਾਬੀ (Punjabi)', words: ['ਨਦੀ', 'ਬਾਘ', 'ਨਿੰਬੂ', 'ਰੇਲਗੱਡੀ', 'ਡਾਕਟਰ', 'ਚੰਨ', 'ਬਾਗ਼', 'ਮੋਮਬੱਤੀ', 'ਘੋੜਾ', 'ਪੈਨਸਿਲ', 'ਅੰਬ', 'ਪੁਲ', 'ਗੁਲਾਬ', 'ਰੋਟੀ', 'ਢੋਲ', 'ਜਹਾਜ਼', 'ਦਰਵਾਜ਼ਾ', 'ਮੀਂਹ'] },
    ur: { name: 'اردو (Urdu)', words: ['دریا', 'باگھ', 'لیموں', 'ریل گاڑی', 'ڈاکٹر', 'چاند', 'باغ', 'موم بتی', 'گھوڑا', 'پنسل', 'آم', 'پل', 'گلاب', 'روٹی', 'ڈھول', 'جہاز', 'دروازہ', 'بارش'] },
    es: { name: 'Español (Spanish)', words: ['RÍO', 'TIGRE', 'LIMÓN', 'TREN', 'MÉDICO', 'LUNA', 'JARDÍN', 'VELA', 'CABALLO', 'LÁPIZ', 'MANGO', 'PUENTE', 'ROSA', 'PAN', 'TAMBOR', 'BARCO', 'PUERTA', 'LLUVIA'] },
    fr: { name: 'Français (French)', words: ['RIVIÈRE', 'TIGRE', 'CITRON', 'TRAIN', 'MÉDECIN', 'LUNE', 'JARDIN', 'BOUGIE', 'CHEVAL', 'CRAYON', 'MANGUE', 'PONT', 'ROSE', 'PAIN', 'TAMBOUR', 'BATEAU', 'PORTE', 'PLUIE'] },
    de: { name: 'Deutsch (German)', words: ['FLUSS', 'TIGER', 'ZITRONE', 'ZUG', 'ARZT', 'MOND', 'GARTEN', 'KERZE', 'PFERD', 'BLEISTIFT', 'MANGO', 'BRÜCKE', 'ROSE', 'BROT', 'TROMMEL', 'SCHIFF', 'TÜR', 'REGEN'] },
    ar: { name: 'العربية (Arabic)', words: ['نهر', 'نمر', 'ليمون', 'قطار', 'طبيب', 'قمر', 'حديقة', 'شمعة', 'حصان', 'قلم رصاص', 'مانجو', 'جسر', 'وردة', 'خبز', 'طبل', 'سفينة', 'باب', 'مطر'] },
    zh: { name: '中文 (Chinese)', words: ['河', '老虎', '柠檬', '火车', '医生', '月亮', '花园', '蜡烛', '马', '铅笔', '芒果', '桥', '玫瑰', '面包', '鼓', '船', '门', '雨'] }
  };
  const OBJECTS = ['key', 'cup', 'umbrella', 'chair', 'clock', 'scissors', 'book', 'bulb', 'bell', 'glasses', 'shoe', 'house', 'fish', 'leaf', 'hat'];
  const N_TARGET = 3, N_FOIL_IMM = 6, N_FOIL_NEW = 6;        // immediate check 3 + 6 = 9 choices; delayed 3 + 3 seen + 6 new = 12
  const MIN_CUSTOM = N_TARGET + N_FOIL_IMM + N_FOIL_NEW;     // 15

  /** Parse a custom word list (one per line or separated by commas/semicolons). Returns {words, error}. */
  function parseCustomWords(text) {
    const seen = new Set(), words = [];
    String(text || '').split(/[\n,;،、]+/).map(s => s.trim()).filter(Boolean).forEach(w => {
      const k = w.toLocaleLowerCase(); if (!seen.has(k)) { seen.add(k); words.push(w); }
    });
    if (words.length < MIN_CUSTOM) return { words, error: `Enter at least ${MIN_CUSTOM} different words (${words.length} so far).` };
    return { words, error: null };
  }

  /**
   * Draw one memory set: 3 targets, 6 distractors for the immediate check and 6 new distractors for delayed recall.
   * items: array of strings (words or object ids).
   */
  function memorySet(items, rand) {
    const s = shuffle(items, rand);
    return { targets: s.slice(0, N_TARGET), foilsImm: s.slice(N_TARGET, N_TARGET + N_FOIL_IMM),
      foilsNew: s.slice(N_TARGET + N_FOIL_IMM, N_TARGET + N_FOIL_IMM + N_FOIL_NEW) };
  }
  /** Choices shown: immediate = targets + 6 distractors (9); delayed = targets + 3 of those + 6 new (12). */
  function choices(set, phase, rand) {
    const pool = phase === 'immediate' ? set.targets.concat(set.foilsImm)
      : set.targets.concat(set.foilsImm.slice(0, 3), set.foilsNew);
    return shuffle(pool, rand);
  }
  /**
   * Score a free selection (any number of items may be chosen): hits, which targets were missed, and
   * confabulations = items chosen that were never learned (falseAlarms = their number).
   * seenFoils (optional): distractors shown at the immediate check, to tell those intrusions apart from new items.
   */
  function scoreRecognition(selected, targets, seenFoils) {
    const sel = Array.from(new Set(selected));
    const hits = sel.filter(x => targets.includes(x)), confab = sel.filter(x => !targets.includes(x));
    return { hits: hits.length, falseAlarms: confab.length, confabulations: confab, nChosen: sel.length,
      confabSeen: seenFoils ? confab.filter(x => seenFoils.includes(x)).length : null,
      missed: targets.filter(t => !sel.includes(t)), selected: sel };
  }

  /* ---------------- Corsi-type grid span ----------------
   * 3 × 3 grid. Sequences of distinct cells, starting at length 2, one trial per length.
   * Correct → next length up. Wrong → another trial at the same length. Stop after 2 errors in a row, or after length 9.
   * Span = longest length with a correct trial; total = number of correct trials; product = span × total (Kessels 2000). */
  class CorsiTest {
    constructor(opts) {
      opts = opts || {};
      this.rand = opts.rand || Math.random;
      this.cells = opts.cells || 9;
      this.cols = opts.cols || 3;
      this.len = opts.start || 2;
      this.max = opts.max || 9;
      this.consecErrors = 0;
      this.trials = [];
      this.cur = null;
      this.done = false;
    }
    makeSeq(len) {
      // distinct cells; avoid two consecutive cells being neighbours in a straight line too often by simple rejection
      for (let tries = 0; tries < 50; tries++) {
        const seq = shuffle([...Array(this.cells).keys()], this.rand).slice(0, len);
        let adj = 0;
        for (let i = 1; i < seq.length; i++) {
          const a = seq[i - 1], b = seq[i];
          if (Math.abs((a % this.cols) - (b % this.cols)) + Math.abs(Math.floor(a / this.cols) - Math.floor(b / this.cols)) === 1) adj++;
        }
        if (adj <= Math.floor(len / 3)) return seq;
      }
      return shuffle([...Array(this.cells).keys()], this.rand).slice(0, len);
    }
    next() {
      if (this.done) return null;
      if (!this.cur) this.cur = { len: this.len, seq: this.makeSeq(this.len), n: this.trials.filter(t => t.len === this.len).length + 1 };
      return this.cur;
    }
    respond(taps, rtMs) {
      const t = this.cur; if (!t) return null;
      const correct = taps.length === t.seq.length && taps.every((c, i) => c === t.seq[i]);
      // positions correct (partial credit, reported only)
      const posCorrect = t.seq.reduce((s, c, i) => s + (taps[i] === c ? 1 : 0), 0);
      this.trials.push({ len: t.len, seq: t.seq.slice(), taps: taps.slice(), correct, posCorrect, rtMs: rtMs == null ? null : Math.round(rtMs) });
      this.cur = null;
      if (correct) {
        this.consecErrors = 0;
        if (t.len >= this.max) this.done = true; else this.len++;
      } else if (++this.consecErrors >= 2) this.done = true;      // 2 errors in a row → stop
      return correct;
    }
    stop() { this.done = true; this.stopped = true; }
    result() {
      const ok = this.trials.filter(t => t.correct);
      const span = ok.length ? Math.max(...ok.map(t => t.len)) : 0;
      return { span, totalCorrect: ok.length, nTrials: this.trials.length, product: span * ok.length,
        maxReached: this.trials.length ? Math.max(...this.trials.map(t => t.len)) : 0, stopped: !!this.stopped, trials: this.trials };
    }
  }

  /* ---------------- Go/No-Go ----------------
   * 20 trials: 14 go (green circle → tap), 6 no-go (red square → do not tap). Never two no-go in a row,
   * the first two trials are go. Stimulus 750 ms, responses accepted until 1000 ms after onset. */
  const GNG = { n: 20, nNoGo: 6, stimMs: 750, windowMs: 1000, isiMin: 700, isiMax: 1300, anticipMs: 150 };
  function makeGoNoGo(rand, n, nNoGo) {
    n = n || GNG.n; nNoGo = nNoGo == null ? GNG.nNoGo : nNoGo;
    for (let tries = 0; tries < 500; tries++) {
      const seq = shuffle(Array(n - nNoGo).fill('go').concat(Array(nNoGo).fill('nogo')), rand);
      if (seq[0] === 'nogo' || seq[1] === 'nogo') continue;
      let ok = true; for (let i = 1; i < n; i++) if (seq[i] === 'nogo' && seq[i - 1] === 'nogo') { ok = false; break; }
      if (ok) return seq.map((type, i) => ({ i: i + 1, type, isi: Math.round(GNG.isiMin + rand() * (GNG.isiMax - GNG.isiMin)) }));
    }
    throw new Error('could not build go/no-go sequence');
  }
  // inverse normal CDF (Acklam) for d'
  function probit(p) {
    const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239];
    const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572];
    const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
    const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
    const pl = 0.02425;
    if (p < pl) { const q = Math.sqrt(-2 * Math.log(p)); return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
    if (p > 1 - pl) { const q = Math.sqrt(-2 * Math.log(1 - p)); return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
    const q = p - 0.5, r = q * q;
    return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
  }
  /** trials: [{type:'go'|'nogo', rt: ms or null}] (+ extraTaps count between stimuli). */
  function scoreGoNoGo(trials, extraTaps) {
    const go = trials.filter(t => t.type === 'go'), nogo = trials.filter(t => t.type === 'nogo');
    const hitsT = go.filter(t => t.rt != null);
    const hits = hitsT.length, omissions = go.length - hits;
    const commissions = nogo.filter(t => t.rt != null).length, correctRejections = nogo.length - commissions;
    const valid = hitsT.map(t => t.rt).filter(rt => rt >= GNG.anticipMs);
    const anticipations = hitsT.filter(t => t.rt < GNG.anticipMs).length;
    // log-linear correction (Hautus 1995) so d' is finite with perfect scores
    const hr = (hits + 0.5) / (go.length + 1), far = (commissions + 0.5) / (nogo.length + 1);
    const nCorrect = hits + correctRejections;
    return { nGo: go.length, nNoGo: nogo.length, hits, omissions, commissions, correctRejections,
      accuracy: round(100 * nCorrect / Math.max(1, trials.length), 0),
      meanRT: round(mean(valid), 0), sdRT: round(sd(valid), 0), medianRT: valid.length ? round(valid.slice().sort((a, b) => a - b)[Math.floor((valid.length - 1) / 2)], 0) : null,
      anticipations, extraTaps: extraTaps || 0, dprime: round(probit(hr) - probit(far), 2) };
  }

  /* ---------------- interpretation ----------------
   * Rough screening cut-offs (not normed for this app). Each domain: ok | borderline | low. */
  function interpret(R, age) {
    const out = [];
    const older = age >= 65;
    if (R.memory) {
      const m = R.memory;
      const total = (m.words ? m.words.delayed.hits : 0) + (m.objects ? m.objects.delayed.hits : 0);
      const fa = (m.words ? m.words.delayed.falseAlarms : 0) + (m.objects ? m.objects.delayed.falseAlarms : 0);
      const learnTries = Math.max(m.words ? m.words.attempts : 1, m.objects ? m.objects.attempts : 1);
      // one lapse (5/6) is acceptable; confabulations (items chosen that were never learned): 1 = borderline, 2 or more = low
      const level = total < 5 || fa >= 2 ? 'low' : fa === 1 ? 'borderline' : 'ok';
      const cf = n => `${n} confabulation${n === 1 ? '' : 's'}`;
      out.push({ domain: 'memory', level, score: `${total}/6`,
        text: total < 5 ? `${total} of 6 items were recognised after the delay – fewer than expected.`
          : fa >= 2 ? `${total} of 6 items were recognised, but ${fa} items that were never shown were also chosen (confabulations).`
          : fa === 1 ? `${total} of 6 items were recognised, but one item that was never shown was also chosen (a confabulation).`
          : total === 6 ? 'All 6 items were recognised after the delay.' : '5 of 6 items were recognised after the delay – one lapse is within the usual range.',
        detail: `Words ${m.words ? m.words.delayed.hits : '–'}/3, pictures ${m.objects ? m.objects.delayed.hits : '–'}/3` +
          (learnTries > 1 ? '; needed a second look to learn them' : '') + `; ${cf(fa)}` });
    }
    if (R.corsi) {
      const s = R.corsi.span, okMin = older ? 4 : 5, lowMax = older ? 2 : 3;
      const level = R.corsi.stopped ? 'incomplete' : s >= okMin ? 'ok' : s > lowMax ? 'borderline' : 'low';
      out.push({ domain: 'grid', level, score: `span ${s}`,
        text: level === 'incomplete' ? 'The grid task was stopped early.'
          : level === 'ok' ? `Remembered sequences of up to ${s} squares – within the usual range.`
          : level === 'borderline' ? `Remembered sequences of up to ${s} squares – at the lower end of the usual range.`
          : `Remembered sequences of up to ${s} squares – below the usual range.`,
        detail: `${R.corsi.totalCorrect} of ${R.corsi.nTrials} sequences correct` });
    }
    if (R.gng) {
      const g = R.gng, slow = older ? 700 : 600;
      const flags = [];
      if (g.commissions >= 2) flags.push(`tapped for ${g.commissions} of ${g.nNoGo} red squares`);
      if (g.omissions >= 3) flags.push(`missed ${g.omissions} of ${g.nGo} green circles`);
      if (g.meanRT != null && g.meanRT > slow) flags.push(`slow responses (average ${g.meanRT} ms)`);
      const level = g.stopped ? 'incomplete' : !flags.length ? 'ok' : (flags.length >= 2 || g.commissions >= 3 || g.omissions >= 5) ? 'low' : 'borderline';
      out.push({ domain: 'gng', level, score: `${g.accuracy}%`,
        text: level === 'incomplete' ? 'The tapping task was stopped early.'
          : level === 'ok' ? 'Quick and accurate – tapped for green and held back for red.'
          : 'Some difficulty: ' + flags.join(', ') + '.',
        detail: `${g.hits}/${g.nGo} green tapped, ${g.correctRejections}/${g.nNoGo} red held back, average ${g.meanRT == null ? '–' : g.meanRT + ' ms'}` });
    }
    const nLow = out.filter(o => o.level === 'low').length, nBord = out.filter(o => o.level === 'borderline').length;
    const overall = nLow ? 'concern' : nBord ? 'borderline' : 'ok';
    return { items: out, overall };
  }

  return { rng, shuffle, round, mean, sd, CONCEPTS, LANGS, OBJECTS, MIN_CUSTOM, parseCustomWords, memorySet, choices, scoreRecognition,
    CorsiTest, GNG, makeGoNoGo, scoreGoNoGo, probit, interpret };
});
