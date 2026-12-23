import { loadEngine } from "./engine.js";
const engine = loadEngine();
engine.catch(() => {});
onmessage = async ({ data }) => {
  try {
    postMessage({ reports: (await engine).analyze(data.answer, data.guesses) });
  } catch (e) {
    postMessage({ error: e.message });
  }
};
