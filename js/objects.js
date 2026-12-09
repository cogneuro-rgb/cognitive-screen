/*
 * objects.js — 15 simple line drawings of everyday objects (original artwork), viewBox 0 0 100 100.
 * Pictures are not labelled on screen, so they work in any language.
 */
(function (root) {
  'use strict';
  const P = {
    key: '<circle cx="28" cy="50" r="15"/><circle cx="28" cy="50" r="5"/><path d="M43 50H87M75 50v12M85 50v9"/>',
    cup: '<path d="M22 34h44v34a14 14 0 0 1-14 14H36a14 14 0 0 1-14-14z" fill="#e7f1f3"/><path d="M66 42h6a10 10 0 0 1 0 20h-6"/><path d="M34 14c-4 5 4 8 0 13M46 14c-4 5 4 8 0 13M58 14c-4 5 4 8 0 13"/>',
    umbrella: '<path d="M12 50a38 32 0 0 1 76 0q-9.5-8-19 0q-9.5-8-19 0q-9.5-8-19 0q-9.5-8-19 0z" fill="#e7f1f3"/><path d="M50 18v-6M50 50v32a7 7 0 0 1-14 0"/>',
    chair: '<path d="M30 14h40v34H30z" fill="#e7f1f3"/><path d="M22 48h56v10H22z" fill="#e7f1f3"/><path d="M27 58v30M73 58v30M30 26h40M30 37h40"/>',
    clock: '<circle cx="50" cy="52" r="36" fill="#e7f1f3"/><path d="M50 20v6M50 78v6M18 52h6M76 52h6M50 52V30M50 52l15 9"/><path d="M26 14l-10 10M74 14l10 10"/>',
    scissors: '<circle cx="31" cy="75" r="11"/><circle cx="69" cy="75" r="11"/><path d="M38 66L66 12M62 66L34 12"/><circle cx="50" cy="40" r="2.5" fill="currentColor"/>',
    book: '<path d="M50 28C40 21 24 21 13 25v52c11-4 27-4 37 3c10-7 26-7 37-3V25c-11-4-27-4-37 3z" fill="#e7f1f3"/><path d="M50 28v52M21 36c7-2 15-2 21 1M21 46c7-2 15-2 21 1M58 37c6-3 14-3 21-1M58 47c6-3 14-3 21-1"/>',
    bulb: '<path d="M38 66c0-11-15-17-15-35a27 27 0 0 1 54 0c0 18-15 24-15 35z" fill="#fff6d6"/><path d="M38 73h24M40 81h20M45 89h10M45 52l5-10 5 10"/>',
    bell: '<path d="M50 12v8M24 72c7-7 7-15 7-28a19 19 0 0 1 38 0c0 13 0 21 7 28z" fill="#fff6d6"/><path d="M18 72h64"/><circle cx="50" cy="81" r="6"/>',
    glasses: '<circle cx="29" cy="56" r="16" fill="#e7f1f3"/><circle cx="71" cy="56" r="16" fill="#e7f1f3"/><path d="M45 53q5-6 10 0M13 52L6 38M87 52l7-14"/>',
    shoe: '<path d="M10 74V42h15c4 9 13 12 23 14l29 6c8 2 13 6 13 12z" fill="#e7f1f3"/><path d="M10 74h80v8H10zM32 49l7-6M41 53l7-6M50 56l6-5"/>',
    house: '<path d="M26 44v42h48V44" fill="#e7f1f3"/><path d="M14 50L50 18l36 32"/><path d="M44 86V64h12v22M60 52h11v11H60z"/><path d="M66 28V16h8v19"/>',
    fish: '<path d="M12 50c14-22 48-22 62 0c-14 22-48 22-62 0z" fill="#e7f1f3"/><path d="M74 50l16-15v30z" fill="#e7f1f3"/><circle cx="28" cy="46" r="3.5" fill="currentColor"/><path d="M44 36c5 9 5 19 0 28"/>',
    leaf: '<path d="M18 84C18 42 46 18 86 14c0 42-26 68-68 70z" fill="#e5f4e4"/><path d="M18 84L66 34M40 62l-2-14M52 50l-1-15M48 64h14M60 52h14"/>',
    hat: '<path d="M30 62V36c0-11 40-11 40 0v26" fill="#e7f1f3"/><path d="M10 64c12 10 68 10 80 0c-12-8-68-8-80 0z" fill="#e7f1f3"/><path d="M30 52h40"/>'
  };
  function svg(id, size) {
    const s = size ? ` width="${size}" height="${size}"` : '';
    return `<svg viewBox="0 0 100 100"${s} aria-hidden="true" fill="none" stroke="currentColor" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round">${P[id] || ''}</svg>`;
  }
  root.CogObjects = { svg, ids: Object.keys(P) };
})(typeof window !== 'undefined' ? window : globalThis);
