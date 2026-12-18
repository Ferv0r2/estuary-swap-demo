// Captions and a title card drawn into the page while the walkthrough video is recorded.
// The ffmpeg build here has no text filters, so text is part of the recorded frames.

const STYLE = `
#vo-cap{position:fixed;left:50%;bottom:34px;transform:translate(-50%,8px);z-index:2147483647;pointer-events:none;
  max-width:min(1080px,78vw);padding:14px 22px;border-radius:14px;background:rgba(10,13,18,.86);color:#f4f6f8;
  font:500 20px/1.45 Inter,"Geist",system-ui,sans-serif;letter-spacing:-.005em;text-align:center;
  box-shadow:0 10px 40px rgba(0,0,0,.35),inset 0 0 0 1px rgba(255,255,255,.08);backdrop-filter:blur(8px);
  opacity:0;transition:opacity .28s ease,transform .28s ease}
#vo-cap.on{opacity:1;transform:translate(-50%,0)}
#vo-cap b{color:var(--vo-acc,#6ee7c0);font-weight:600}
#vo-card{position:fixed;inset:0;z-index:2147483647;display:grid;place-content:center;gap:22px;padding:0 11vw;
  background:var(--vo-bg,#0b0f14);color:var(--vo-ink,#f2f5f7);font-family:Inter,"Geist",system-ui,sans-serif;
  transition:opacity .45s ease}
#vo-card .k{font-size:17px;font-weight:600;line-height:1;letter-spacing:.14em;text-transform:uppercase;color:var(--vo-acc,#6ee7c0)}
#vo-card h1{margin:0;font-size:76px;font-weight:700;line-height:1.06;letter-spacing:-.025em}
#vo-card p{margin:0;max-width:980px;font-size:28px;font-weight:400;line-height:1.45;color:var(--vo-ink2,#a3adb8)}
#vo-card .n{margin-top:30px;font-size:17px;font-weight:500;line-height:1;color:var(--vo-ink3,#6b7682)}
`;

function ensure(theme) {
  if (!document.getElementById('vo-style')) {
    const s = document.createElement('style');
    s.id = 'vo-style';
    s.textContent = STYLE;
    document.head.append(s);
  }
  for (const [k, v] of Object.entries(theme ?? {})) document.documentElement.style.setProperty(`--vo-${k}`, v);
}

/** Shows `html` as the caption (small <b> highlights allowed); null hides it. */
export async function caption(page, html, theme) {
  await page.evaluate(
    ([style, html, theme, ensureSrc]) => {
      new Function('STYLE', `return (${ensureSrc})`)(style)(theme);
      let el = document.getElementById('vo-cap');
      if (!el) {
        el = document.createElement('div');
        el.id = 'vo-cap';
        document.body.append(el);
      }
      if (html === null) return el.classList.remove('on');
      el.classList.remove('on');
      setTimeout(() => {
        el.innerHTML = html;
        el.classList.add('on');
      }, el.textContent ? 180 : 0);
    },
    [STYLE, html, theme, ensure.toString()],
  );
}

/** Covers the page with a title card; call `hide` later to fade it out. */
export async function titleCard(page, { kicker, title, sub, note }, theme) {
  await page.evaluate(
    ([style, card, theme, ensureSrc]) => {
      new Function('STYLE', `return (${ensureSrc})`)(style)(theme);
      const el = document.createElement('div');
      el.id = 'vo-card';
      el.innerHTML = `<div class="k"></div><h1></h1><p></p><div class="n"></div>`;
      el.querySelector('.k').textContent = card.kicker;
      el.querySelector('h1').textContent = card.title;
      el.querySelector('p').textContent = card.sub;
      el.querySelector('.n').textContent = card.note ?? '';
      document.body.append(el);
    },
    [STYLE, { kicker, title, sub, note }, theme, ensure.toString()],
  );
  return async () => {
    await page.evaluate(() => {
      const el = document.getElementById('vo-card');
      if (!el) return;
      el.style.opacity = '0';
      setTimeout(() => el.remove(), 500);
    });
  };
}
