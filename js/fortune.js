// Rotating one-liners under the hero, typed like a terminal `fortune`. Also used by the `fortune` command.
window.FORTUNES = [
  "It works on my VM.",
  "0 alerts doesn't mean 0 attacks.",
  "Logs don't lie. Unless the attacker wrote them.",
  "The AI was perfectly safe. It also refused to be useful.",
  "My rule passed every test. Then I wrote better tests.",
  "Have you tried turning the container off and on again?",
  "The cat has root. Nobody knows how.",
  "rm -rf my_assumptions/",
  "Trust, but grep."
];
(() => {
  const el = document.querySelector("[data-fortune-text]");
  if (!el) return;
  const list = window.FORTUNES, still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let i = 0;
  const show = (text) => new Promise((done) => {
    if (still) { el.textContent = text; return setTimeout(done, 6000); }
    let n = 0;
    const type = () => { el.textContent = text.slice(0, ++n); n < text.length ? setTimeout(type, 38) : setTimeout(erase, 5200); };
    const erase = () => { el.textContent = text.slice(0, --n); n > 0 ? setTimeout(erase, 14) : setTimeout(done, 400); };
    type();
  });
  const loop = async () => { for (;;) { await show(list[i]); i = (i + 1) % list.length; } };
  setTimeout(loop, 3200);   // after the intro
})();
