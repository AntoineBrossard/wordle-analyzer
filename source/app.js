import { DiscordSDK } from "@discord/embedded-app-sdk";
import { loadEngine } from "./engine.js";

// Inside Discord the page is served from <application id>.discordsays.com.
if (new URLSearchParams(location.search).has("frame_id")) {
  new DiscordSDK(location.hostname.split(".")[0]).ready().catch(console.error);
}

const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
};
const fmt = (n) => n.toLocaleString("en-US");

// Run in a worker so the page stays responsive; fall back to the page itself.
let worker = null;
let local = null;
let settle = null; // resolves the request in progress; null means "use the fallback"
try {
  worker = new Worker("worker.js");
  worker.onmessage = (e) => settle?.(e.data);
  worker.onerror = () => { worker = null; settle?.(null); };
} catch { /* blocked: use the fallback */ }
async function run(job) {
  if (worker) {
    const reply = await new Promise((resolve) => { settle = resolve; worker.postMessage(job); });
    if (reply?.error) throw new Error(reply.error);
    if (reply) return reply.reports;
  }
  local ??= loadEngine();
  try { return (await local).analyze(job.answer, job.guesses); }
  catch (e) { local = null; throw e; }
}

function score(label, value) {
  const box = el("div", "score");
  const head = el("div", "score-head");
  head.append(el("span", "", label), el("strong", "", String(value)));
  const bar = el("div", `bar ${label.toLowerCase()}`);
  const fill = el("div", "fill");
  fill.style.width = `${value}%`;
  bar.append(fill);
  box.append(head, bar);
  return box;
}

function row(r, answer) {
  const li = el("li", "guess");
  const tiles = el("div", "tiles");
  const colours = ["absent", "present", "correct"];
  tiles.setAttribute("aria-label", `${r.word}: ${[...r.pattern].map((c) => colours[c]).join(", ")}`);
  tiles.setAttribute("role", "img");
  [...r.word].forEach((c, i) => tiles.append(el("span", `tile ${colours[r.pattern[i]]}`, c)));
  const scores = el("div", "scores");
  scores.append(score("Smart", r.smart), score("Luck", r.luck));

  const notes = el("div", "notes");
  const best = el("p", "", "Best guess: ");
  best.append(el("strong", "", r.wasBest ? "yours" : r.best.toUpperCase()));
  notes.append(best);
  if (!r.possible) notes.append(el("p", "warn", "Earlier clues had already ruled this word out."));
  if (r.word !== answer) {
    const d = el("details");
    d.append(el("summary", "", `Still possible: ${fmt(r.before)} → ${fmt(r.after)}`));
    d.append(el("p", "words", r.remaining.join("  ")));
    if (r.after <= 12) d.open = true;
    notes.append(d);
  }
  li.append(tiles, scores, notes);
  return li;
}

$("form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const answer = $("answer").value.trim().toLowerCase();
  const guesses = $("guesses").value.toLowerCase().split(/[\s,;]+/).filter(Boolean);
  $("go").disabled = true;
  $("status").className = "";
  $("status").textContent = "Analyzing…";
  $("results").hidden = true;
  try {
    const reports = await run({ answer, guesses });
    const mean = (k) => Math.round(reports.reduce((s, r) => s + r[k], 0) / reports.length);
    const solved = reports.at(-1).word === answer;
    $("result").textContent = solved ? `Solved in ${reports.length}/6`
      : reports.length === 6 ? "Not solved, X/6" : `Unfinished after ${reports.length}`;
    $("average").replaceChildren(score("Smart", mean("smart")), score("Luck", mean("luck")));
    $("list").replaceChildren(...reports.map((r) => row(r, answer)));
    $("results").hidden = false;
    $("status").textContent = "";
  } catch (err) {
    $("status").className = "error";
    $("status").textContent = err.message;
  } finally {
    $("go").disabled = false;
  }
});
