// Matrix rain when the site first opens: about 2.5 s, then it fades into the page. Skipped for reduced motion.
(() => {
  const cv = document.querySelector("[data-matrix]");
  if (!cv) return;
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) { cv.remove(); return; }
  const ctx = cv.getContext("2d");
  if (!ctx) { cv.remove(); return; }
  const glyphs = "アイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモヤユヨラリルレロワン0123456789$#>_/{}<=";
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  let w, h, size, cols, drops;
  const resize = () => {
    w = innerWidth; h = innerHeight;
    cv.width = w * dpr; cv.height = h * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    size = w < 760 ? 14 : 18;
    cols = Math.ceil(w / size);
    drops = Array.from({ length: cols }, () => -Math.random() * 25);
    ctx.fillStyle = "#040605"; ctx.fillRect(0, 0, w, h);
  };
  resize();
  addEventListener("resize", resize);
  const DUR = 2500;
  let start = 0, last = 0;
  const finish = () => {
    removeEventListener("resize", resize);
    cv.classList.add("done");
    setTimeout(() => cv.remove(), 700);
  };
  const frame = (t) => {
    if (!start) start = t;
    if (t - start > DUR) { finish(); return; }
    if (t - last > 40) {
      last = t;
      ctx.fillStyle = "rgba(4, 6, 5, 0.12)"; ctx.fillRect(0, 0, w, h);
      ctx.font = size + 'px "JetBrains Mono", ui-monospace, monospace';
      for (let i = 0; i < cols; i++) {
        const y = drops[i] * size;
        if (y > 0) {
          ctx.fillStyle = Math.random() < 0.05 ? "#f2b366" : (Math.random() < 0.15 ? "#d9fbe8" : "#7fd7a6");
          ctx.fillText(glyphs[(Math.random() * glyphs.length) | 0], i * size, y);
        }
        drops[i] += 1;
        if (y > h && Math.random() > 0.97) drops[i] = 0;
      }
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
})();
