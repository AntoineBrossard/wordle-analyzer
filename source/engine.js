// Wordle analysis, same method as analyzer.py.
// Smart: 100 = best guess available, 0 = a guess that teaches nothing.
// Luck: 50 = average result for that guess, 100 = best case, 0 = worst case.
const WIN = 242;
const MAX_GUESSES = 6;

// Estimated guesses needed to finish with n possible words.
const turnsLeft = (n) => 1 + 0.5 * Math.log2(Math.max(n, 1)) ** 0.7;

export function createEngine(wordsText, openerCosts) {
  const words = [...new Set(wordsText.split(/\s+/).filter(Boolean))].sort();
  const index = new Map(words.map((w, i) => [w, i]));
  const L = new Uint8Array(words.length * 5);
  words.forEach((w, i) => { for (let k = 0; k < 5; k++) L[i * 5 + k] = w.charCodeAt(k) - 97; });
  const total = new Float64Array(words.length + 1);
  for (let n = 1; n <= words.length; n++) total[n] = n * turnsLeft(n);
  const spare = new Int8Array(26);

  function pattern(g, s) {
    g *= 5; s *= 5;
    const g0 = L[g], g1 = L[g + 1], g2 = L[g + 2], g3 = L[g + 3], g4 = L[g + 4];
    const s0 = L[s], s1 = L[s + 1], s2 = L[s + 2], s3 = L[s + 3], s4 = L[s + 4];
    let p = 0;
    if (g0 === s0) p += 162; else spare[s0]++;
    if (g1 === s1) p += 54; else spare[s1]++;
    if (g2 === s2) p += 18; else spare[s2]++;
    if (g3 === s3) p += 6; else spare[s3]++;
    if (g4 === s4) p += 2; else spare[s4]++;
    if (g0 !== s0 && spare[g0] > 0) { spare[g0]--; p += 81; }
    if (g1 !== s1 && spare[g1] > 0) { spare[g1]--; p += 27; }
    if (g2 !== s2 && spare[g2] > 0) { spare[g2]--; p += 9; }
    if (g3 !== s3 && spare[g3] > 0) { spare[g3]--; p += 3; }
    if (g4 !== s4 && spare[g4] > 0) { spare[g4]--; p += 1; }
    spare[s0] = spare[s1] = spare[s2] = spare[s3] = spare[s4] = 0;
    return p;
  }

  function countsFor(g, cand, counts) {
    counts.fill(0);
    for (let i = 0; i < cand.length; i++) counts[pattern(g, cand[i])]++;
  }

  function costs(cand) {
    const out = new Float64Array(words.length);
    const counts = new Int32Array(243);
    for (let g = 0; g < words.length; g++) {
      countsFor(g, cand, counts);
      let sum = 0;
      for (let p = 0; p < WIN; p++) sum += total[counts[p]];
      out[g] = 1 + sum / cand.length;
    }
    return out;
  }

  function luckOf(g, cand, actual) {
    const counts = new Int32Array(243);
    countsFor(g, cand, counts);
    const size = (p) => (p === WIN ? 0 : counts[p]);
    let worse = 0, equal = 0;
    for (let p = 0; p < 243; p++) {
      if (!counts[p]) continue;
      if (size(p) > size(actual)) worse += counts[p];
      else if (size(p) === size(actual)) equal += counts[p];
    }
    return Math.round((100 * (worse + equal / 2)) / cand.length);
  }

  function check(answer, guesses) {
    if (!answer) throw new Error("Enter the hidden word.");
    if (!guesses.length) throw new Error("Enter at least one guess.");
    for (const w of [answer, ...guesses]) {
      if (!/^[a-z]{5}$/.test(w)) throw new Error(`“${w.slice(0, 20)}” is not a 5-letter word.`);
      if (!index.has(w)) throw new Error(`“${w}” is not in the word list.`);
    }
    if (guesses.length > MAX_GUESSES) throw new Error(`That is ${guesses.length} guesses. The maximum is ${MAX_GUESSES}.`);
    if (guesses.slice(0, -1).includes(answer)) throw new Error(`There are guesses after “${answer}”, which already solved the game.`);
  }

  function analyze(answer, guesses) {
    check(answer, guesses);
    let cand = Array.from(words.keys());
    return guesses.map((word, turn) => {
      const g = index.get(word);
      const before = cand.length;
      const c = turn === 0 ? openerCosts : costs(cand);
      let low = Infinity;
      for (const v of c) if (v < low) low = v;
      let best = cand.find((i) => c[i] <= low + 1e-9);
      if (best === undefined) best = c.findIndex((v) => v <= low + 1e-9);
      const useless = 1 + turnsLeft(before);
      const actual = pattern(g, index.get(answer));
      const luck = luckOf(g, cand, actual);
      const possible = cand.includes(g);
      cand = cand.filter((s) => pattern(g, s) === actual);
      return {
        word, before, luck, possible,
        pattern: actual.toString(3).padStart(5, "0"),
        smart: Math.max(0, Math.min(100, Math.round((100 * (useless - c[g])) / (useless - low)))),
        after: cand.length,
        best: words[best],
        wasBest: c[g] <= low + 1e-9,
        remaining: cand.map((i) => words[i]),
      };
    });
  }
  return { analyze };
}

export async function loadEngine() {
  const get = async (name) => {
    const r = await fetch(name);
    if (!r.ok) throw new Error(`Could not load ${name} (${r.status}).`);
    return r;
  };
  const [w, o] = await Promise.all([get("words.txt"), get("openers.bin")]);
  return createEngine(await w.text(), new Float64Array(await o.arrayBuffer()));
}
