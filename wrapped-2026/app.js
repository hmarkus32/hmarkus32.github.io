'use strict';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const b64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const fmtUSD = (n, decimals = 0) => '$' + Math.round(n * Math.pow(10, decimals)) / Math.pow(10, decimals) < 0
  ? '-$' + Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })
  : '$' + Number(n).toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
const fmtInt = n => Math.round(n).toLocaleString('en-US');

const KEY = 'wrapped26_pc';
const SHARED_KEY = 'ut_pc';

let DATA = null;
let curSlide = 0;
let totalSlides = 13;
const triviaState = {}; // id -> { picked, correct }

/* ================= AMBIENT ODO PARTICLES ================= */
(function initAmbient() {
  const canvas = $('#ambient-canvas');
  const ctx = canvas.getContext('2d');
  let w = 0, h = 0;
  const colors = ['rgba(245,184,65,0.45)', 'rgba(249,208,122,0.3)', 'rgba(61,123,217,0.3)', 'rgba(125,155,106,0.28)'];
  const pts = [];

  function resize() {
    w = canvas.width = window.innerWidth;
    h = canvas.height = window.innerHeight;
  }
  resize();
  window.addEventListener('resize', resize);

  for (let i = 0; i < 38; i++) {
    pts.push({
      x: Math.random() * w,
      y: Math.random() * h,
      r: 1.2 + Math.random() * 2.4,
      vx: (Math.random() - 0.5) * 0.25,
      vy: -0.15 - Math.random() * 0.35,
      c: colors[i % colors.length],
      a: 0.25 + Math.random() * 0.55
    });
  }

  function tick() {
    ctx.clearRect(0, 0, w, h);
    for (const p of pts) {
      p.x += p.vx;
      p.y += p.vy;
      if (p.y < -10) { p.y = h + 10; p.x = Math.random() * w; }
      if (p.x < -10) p.x = w + 10;
      if (p.x > w + 10) p.x = -10;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fillStyle = p.c;
      ctx.globalAlpha = p.a;
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
})();

/* ================= CONFETTI ENGINE ================= */
const Confetti = (function () {
  const canvas = $('#confetti-canvas');
  const ctx = canvas.getContext('2d');
  let w = 0, h = 0, running = false;
  let pieces = [];
  const palette = ['#F5B841', '#F9D07A', '#7D9B6A', '#3D7BD9', '#00B4D8', '#F0F2F4'];

  function resize() { w = canvas.width = window.innerWidth; h = canvas.height = window.innerHeight; }
  resize();
  window.addEventListener('resize', resize);

  function burst(count = 75) {
    const cx = w / 2, cy = h * 0.42;
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 4 + Math.random() * 10;
      pieces.push({
        x: cx + (Math.random() - 0.5) * 60,
        y: cy + (Math.random() - 0.5) * 30,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 4,
        size: 5 + Math.random() * 6,
        rot: Math.random() * 360,
        vrot: (Math.random() - 0.5) * 12,
        color: palette[i % palette.length],
        life: 1
      });
    }
    if (!running) { running = true; requestAnimationFrame(loop); }
  }

  function loop() {
    ctx.clearRect(0, 0, w, h);
    pieces = pieces.filter(p => p.life > 0.02 && p.y < h + 40);
    for (const p of pieces) {
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.24;
      p.vx *= 0.985;
      p.rot += p.vrot;
      p.life -= 0.012;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot * Math.PI / 180);
      ctx.globalAlpha = Math.max(0, p.life);
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.size / 2, -p.size * 0.3, p.size, p.size * 0.6);
      ctx.restore();
    }
    if (pieces.length > 0) requestAnimationFrame(loop);
    else { running = false; ctx.clearRect(0, 0, w, h); }
  }

  return { burst };
})();

/* ================= CRYPTO UNLOCK ================= */
async function decryptData(passcode) {
  const res = await fetch('data.enc.json', { cache: 'no-store' });
  if (!res.ok) throw new Error('Encrypted payload missing');
  const e = await res.json();
  const km = await crypto.subtle.importKey('raw', new TextEncoder().encode(passcode), 'PBKDF2', false, ['deriveKey']);
  const k = await crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt: b64(e.salt), iterations: e.iter },
    km, { name: 'AES-GCM', length: 256 }, false, ['decrypt']
  );
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64(e.iv) }, k, b64(e.ct));
  return JSON.parse(new TextDecoder().decode(pt));
}

async function tryUnlock(passcode, remember, silent = false) {
  const errEl = $('#err');
  const btn = $('#unlock-btn');
  if (!passcode) {
    if (!silent) errEl.textContent = 'Enter your passcode to unlock.';
    return;
  }
  errEl.textContent = '';
  btn.textContent = 'Unlocking…';
  btn.disabled = true;
  try {
    const d = await decryptData(passcode);
    if (remember) localStorage.setItem(KEY, passcode);
    DATA = d;
    buildDeck(d);
    $('#lock').classList.add('hidden');
    $('#deck-shell').classList.add('active');
    goToSlide(0, true);
  } catch (ex) {
    if (silent) {
      localStorage.removeItem(KEY);
    } else {
      errEl.textContent = 'Wrong passcode — try your UT dashboard passcode.';
    }
    btn.textContent = 'Unlock Wrapped →';
    btn.disabled = false;
  }
}

$('#unlock-btn').addEventListener('click', () => tryUnlock($('#pw').value, $('#rem').checked));
$('#pw').addEventListener('keydown', e => { if (e.key === 'Enter') tryUnlock($('#pw').value, $('#rem').checked); });
$('#lock-btn').addEventListener('click', () => {
  localStorage.removeItem(KEY);
  $('#pw').value = '';
  $('#unlock-btn').textContent = 'Unlock Wrapped →';
  $('#unlock-btn').disabled = false;
  $('#deck-shell').classList.remove('active');
  $('#lock').classList.remove('hidden');
  $('#pw').focus();
});

// Auto-unlock if already remembered on this origin
const savedPc = localStorage.getItem(KEY) || localStorage.getItem(SHARED_KEY);
if (savedPc) {
  tryUnlock(savedPc, true, true);
}

/* ================= NUMBER COUNT-UP ================= */
function animateCounters(slideEl) {
  const els = $$('[data-count]', slideEl);
  els.forEach(el => {
    const target = parseFloat(el.dataset.count);
    const prefix = el.dataset.prefix || '';
    const suffix = el.dataset.suffix || '';
    const dur = 950;
    const start = performance.now();
    function step(now) {
      const t = Math.min(1, (now - start) / dur);
      const ease = t === 1 ? 1 : 1 - Math.pow(2, -10 * t);
      const val = target * ease;
      el.textContent = prefix + fmtInt(val) + suffix;
      if (t < 1) requestAnimationFrame(step);
      else el.textContent = prefix + fmtInt(target) + suffix;
    }
    requestAnimationFrame(step);
  });
}

function animateBars(slideEl) {
  $$('.hbar-fill', slideEl).forEach((bar, i) => {
    bar.style.width = '0%';
    setTimeout(() => { bar.style.width = bar.dataset.w + '%'; }, 90 + i * 55);
  });
}

/* ================= SLIDE BUILDERS ================= */
function buildTriviaSlide(t) {
  const letters = ['A', 'B', 'C', 'D'];
  return `
    <section class="slide center-slide" data-slide-type="trivia" data-trivia-id="${t.id}">
      <div class="kicker cobalt stagger">${esc(t.badge)}</div>
      <h2 class="slide-title stagger">${esc(t.question)}</h2>
      <p class="lead stagger">Tap your best guess — Miles gets veto power.</p>
      <div class="trivia-grid stagger">
        ${t.choices.map((c, idx) => `
          <button class="choice-btn" data-tid="${t.id}" data-idx="${idx}">
            <span class="choice-letter">${letters[idx]}</span>
            <span>${esc(c)}</span>
          </button>
        `).join('')}
      </div>
      <div class="trivia-reveal" id="reveal-${t.id}"></div>
    </section>
  `;
}

function buildMonthlySVG(monthly) {
  const maxVal = Math.max(...monthly.map(m => m.net));
  const minVal = Math.min(...monthly.map(m => m.net));
  const W = 760, H = 220, padL = 18, padR = 18, padT = 28, padB = 34;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const step = plotW / monthly.length;

  const pts = monthly.map((m, i) => {
    const x = padL + step * i + step / 2;
    const h = Math.max(8, (m.net / maxVal) * plotH);
    const y = padT + plotH - h;
    return { ...m, x, y, h, isPeak: m.net === maxVal, isLow: m.net === minVal };
  });

  const lineD = pts.map((p, i) => (i === 0 ? `M ${p.x.toFixed(1)} ${p.y.toFixed(1)}` : `L ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)).join(' ');
  const areaD = `${lineD} L ${pts[pts.length - 1].x.toFixed(1)} ${(padT + plotH).toFixed(1)} L ${pts[0].x.toFixed(1)} ${(padT + plotH).toFixed(1)} Z`;

  const gridLines = [0.25, 0.5, 0.75, 1].map(f => {
    const y = (padT + plotH - f * plotH).toFixed(1);
    return `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="#1C1E22" stroke-width="1"/>`;
  }).join('');

  const bars = pts.map((p, idx) => {
    const fill = p.isPeak ? '#F5B841' : (p.isLow ? '#7D9B6A' : (p.net > 18000 ? '#3D7BD9' : '#2A2F38'));
    const bw = Math.max(20, step * 0.54);
    const label = p.isPeak ? 'PEAK' : (p.isLow ? 'CHILLEST' : '');
    return `
      <g class="month-bar" data-m-idx="${idx}" opacity="0.92">
        <rect x="${(p.x - bw / 2).toFixed(1)}" y="${p.y.toFixed(1)}" width="${bw.toFixed(1)}" height="${p.h.toFixed(1)}" rx="7" fill="${fill}"/>
        ${label ? `<text x="${p.x.toFixed(1)}" y="${(p.y - 10).toFixed(1)}" text-anchor="middle" fill="${fill}" font-size="10" font-weight="700" letter-spacing="0.08em">${label}</text>` : ''}
        <text x="${p.x.toFixed(1)}" y="${(H - 10).toFixed(1)}" text-anchor="middle" fill="#9AA0A6" font-size="12" font-weight="600">${p.month}</text>
      </g>
    `;
  }).join('');

  const dots = pts.map((p, idx) => `
    <circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${p.isPeak || p.isLow ? 5.5 : 3.5}"
      fill="${p.isPeak ? '#F5B841' : (p.isLow ? '#7D9B6A' : '#F9D07A')}" stroke="#0C0D0F" stroke-width="2"
      style="cursor:pointer" data-m-idx="${idx}"/>
  `).join('');

  return `
    <svg class="chart-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="12-month spending rollercoaster">
      <defs>
        <linearGradient id="areaGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#F5B841" stop-opacity="0.22"/>
          <stop offset="100%" stop-color="#F5B841" stop-opacity="0"/>
        </linearGradient>
      </defs>
      ${gridLines}
      <path d="${areaD}" fill="url(#areaGrad)"/>
      ${bars}
      <path class="line-path" d="${lineD}" fill="none" stroke="#F9D07A" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
      ${dots}
    </svg>
  `;
}

function buildDeck(D) {
  const H = D.headlines;
  const HL = D.highlights;
  const topCats = D.categories.slice(0, 9);
  const maxCat = Math.max(...topCats.map(c => c.net));
  const maxDin = Math.max(...D.dining.top.map(d => d.total));

  const slidesHTML = [
    // 1. COVER
    `
    <section class="slide center-slide" data-orb1="#F5B841" data-orb2="#3D7BD9">
      <div class="kicker stagger"><span class="brand-dot"></span> ${esc(D.meta.couple)} · ${D.meta.year} Edition</div>
      <h1 class="hero-title stagger">Your <span class="gold-grad">2026 Spending</span><br>Wrapped.</h1>
      <p class="lead stagger">${fmtInt(D.meta.totalTxns)} personal transactions. 12 rollercoaster months. One boat, 56 Chick-fil-A runs, and 5 trivia questions to test who actually checks the statements.</p>
      <svg class="odo-road stagger" viewBox="0 0 600 28" fill="none">
        <path d="M 4 14 Q 150 2 300 14 T 596 14" stroke="#F5B841" stroke-width="2.5" stroke-linecap="round" stroke-dasharray="6 8" opacity="0.7"/>
        <circle cx="592" cy="14" r="5" fill="#F5B841"/>
      </svg>
      <div class="stagger" style="margin-top:10px;display:flex;gap:12px;flex-wrap:wrap;align-items:center">
        <button class="btn-amber" id="start-btn">Start Your Wrapped →</button>
        <span style="font-size:12.5px;color:var(--muted)">Swipe, tap, or use ← → keys</span>
      </div>
    </section>
    `,

    // 2. HEADLINE REVEAL
    `
    <section class="slide center-slide" data-orb1="#F5B841" data-orb2="#7D9B6A">
      <div class="kicker stagger">THE BIG NUMBER · PERSONAL HOUSEHOLD</div>
      <div class="big-num gold-grad stagger" data-count="${H.cashNet}" data-prefix="$">$0</div>
      <p class="lead stagger" style="margin-top:8px">2026 Cash-Basis Net Personal Spend (<strong>${fmtUSD(H.cashMonthly)}/mo</strong>) across ${fmtInt(D.meta.totalTxns)} line items.</p>
      <div class="grid-2 stack-sm stagger">
        <div class="card glow">
          <div class="stat-label">Normalized 12-Month</div>
          <div class="stat-val" style="color:var(--amber-light)" data-count="${H.normNet}" data-prefix="$">$0</div>
          <div class="stat-sub">${fmtUSD(H.normMonthly)}/mo · adds Dec Lehi mortgage (${fmtUSD(H.decMortgage)})</div>
        </div>
        <div class="card">
          <div class="stat-label">Recurring Baseline</div>
          <div class="stat-val" style="color:var(--sage)" data-count="${H.recurringBaseline}" data-prefix="$">$0</div>
          <div class="stat-sub">${fmtUSD(H.recurringMonthly)}/mo · strips out ${fmtUSD(H.bigOneOffs)} in Boat, Rivian down &amp; Flooring one-offs</div>
        </div>
      </div>
      <div class="quip-box stagger">
        <strong>Kept strictly separate:</strong> ${fmtUSD(H.tithingExcluded)} in Tithing &amp; ${fmtUSD(H.rentalBusinessExcluded)} in Rental/Business spend — your Florida Airbnb &amp; Utah rentals live in their own tax bracket.
      </div>
    </section>
    `,

    // 3. TRIVIA 1
    buildTriviaSlide(D.trivia[0]),

    // 4. CATEGORY BREAKDOWN
    `
    <section class="slide" data-orb1="#3D7BD9" data-orb2="#F5B841">
      <div class="kicker stagger">WHERE IT ALL WENT · TOP 9 CATEGORIES</div>
      <h2 class="slide-title stagger">Cars, Boat &amp; <span class="gold-grad">Lehi Home</span> led the pack.</h2>
      <div class="card stagger">
        <div class="hbar-list" id="cat-bars">
          ${topCats.map((c, idx) => `
            <div class="hbar-item" data-cat-idx="${idx}">
              <div class="hbar-head">
                <span class="hbar-name">${esc(c.name)}</span>
                <span class="hbar-val">${fmtUSD(c.net)}<span class="hbar-meta">${c.txns} txns</span></span>
              </div>
              <div class="hbar-track">
                <div class="hbar-fill" data-w="${(c.net / maxCat * 100).toFixed(1)}" style="background:${c.color}"></div>
              </div>
            </div>
          `).join('')}
        </div>
        <div class="tooltip-banner" id="cat-tip">
          <span>Tap or hover any category bar for the real 2026 backstory.</span>
        </div>
      </div>
      <div class="grid-2 stack-sm stagger" style="margin-top:10px">
        <div class="quip-box" style="margin-top:0;border-left-color:var(--cyan)">
          <strong>⛵ Boat (${fmtUSD(HL.boatNet)} net):</strong> Split 50/50 with ${esc(HL.coOwners)} — includes ${fmtUSD(HL.boatReimb)} in Venmo reimbursements!
        </div>
        <div class="quip-box" style="margin-top:0;border-left-color:var(--sage)">
          <strong>🏠 Lehi Housing:</strong> Gross ${fmtUSD(H.lehiGross)} minus <strong>${fmtUSD(H.lehiBasementRent)}</strong> basement rent = ${fmtUSD(H.lehiCashNet)} cash (${fmtUSD(H.lehiNormNet)} norm)!
        </div>
      </div>
    </section>
    `,

    // 5. TRIVIA 2
    buildTriviaSlide(D.trivia[1]),

    // 6. 12-MONTH ROLLERCOASTER
    `
    <section class="slide" data-orb1="#F5B841" data-orb2="#00B4D8">
      <div class="kicker cyan stagger">12-MONTH SPENDING ROLLERCOASTER</div>
      <h2 class="slide-title stagger">May launched into orbit. <span style="color:var(--sage)">January stayed zen.</span></h2>
      <div class="card stagger">
        <div class="chart-wrap" id="month-chart">
          ${buildMonthlySVG(D.monthly)}
        </div>
        <div class="tooltip-banner" id="month-tip">
          <span><strong>May (Peak):</strong> ${fmtUSD(D.monthly[4].net)} · ${D.monthly[4].txns} txns · Top: ${esc(D.monthly[4].topCategory)}</span>
          <span style="font-size:11.5px;color:var(--muted)">Tap any month</span>
        </div>
      </div>
      <div class="grid-3 stagger" style="margin-top:10px">
        <div class="card">
          <div class="stat-label" style="color:var(--amber)">Peak Month · May</div>
          <div class="stat-val" data-count="${D.monthly[4].net}" data-prefix="$">$0</div>
          <div class="stat-sub">${esc(HL.peakSub)}</div>
        </div>
        <div class="card">
          <div class="stat-label" style="color:var(--cobalt)">Runner-Up · Aug</div>
          <div class="stat-val" data-count="${D.monthly[7].net}" data-prefix="$">$0</div>
          <div class="stat-sub">${esc(HL.runnerSub)}</div>
        </div>
        <div class="card">
          <div class="stat-label" style="color:var(--sage)">Chillest · Jan</div>
          <div class="stat-val" data-count="${D.monthly[0].net}" data-prefix="$">$0</div>
          <div class="stat-sub">${esc(HL.lowSub)}</div>
        </div>
      </div>
    </section>
    `,

    // 7. DINING HALL OF FAME
    `
    <section class="slide" data-orb1="#F5B841" data-orb2="#D9534F">
      <div class="kicker stagger">DINING &amp; DRIVE-THRU HALL OF FAME</div>
      <h2 class="slide-title stagger"><span class="gold-grad">${fmtUSD(D.dining.net)}</span> net across ${D.dining.charges} food runs.</h2>
      <div class="card stagger">
        <div class="hbar-list" id="dining-bars">
          ${D.dining.top.map((d, idx) => `
            <div class="hbar-item" data-din-idx="${idx}">
              <div class="hbar-head">
                <span class="hbar-name">${esc(d.name)}</span>
                <span class="hbar-val">${fmtUSD(d.total)}<span class="hbar-meta">${d.visits} visits</span></span>
              </div>
              <div class="hbar-track">
                <div class="hbar-fill" data-w="${(d.total / maxDin * 100).toFixed(1)}" style="background:${d.color}"></div>
              </div>
            </div>
          `).join('')}
        </div>
        <div class="tooltip-banner" id="din-tip">
          <span><strong>Chick-fil-A:</strong> ${esc(D.dining.top[0].quip)}</span>
        </div>
      </div>
      <div class="quip-box stagger">
        <strong>Utah Rivalry Watch:</strong> Cafe Rio (<strong>${D.dining.cafeRioVisits}</strong>) edged out Costa Vida (<strong>${D.dining.costaVidaVisits}</strong>), and Utah soda shops combined (Swig + Thirst + Fiiz) racked up <strong>${D.dining.sodaTotalVisits} runs (${fmtUSD(D.dining.sodaTotalDollars)})</strong>!
      </div>
    </section>
    `,

    // 8. TRIVIA 3
    buildTriviaSlide(D.trivia[2]),

    // 9. BIG PLOT TWISTS & STAPLES
    `
    <section class="slide" data-orb1="#00B4D8" data-orb2="#F5B841">
      <div class="kicker cyan stagger">2026 PLOT TWISTS &amp; HOUSEHOLD MVPS</div>
      <h2 class="slide-title stagger">The moments that defined your year.</h2>
      <div class="grid-2 stack-sm stagger">
        <div class="card glow">
          <div class="stat-label" style="color:var(--cyan)">⛵ The Boat Era</div>
          <div class="stat-val" data-count="${HL.boatNet}" data-prefix="$">$0</div>
          <div class="stat-sub">50/50 co-ownership with ${esc(HL.coOwners)}. ${esc(HL.coOwnerName)} sent ${fmtUSD(HL.boatIan)} &amp; friends chipped in ${fmtUSD(HL.boatFriends)} of ⛽ boat gas!</div>
        </div>
        <div class="card">
          <div class="stat-label" style="color:var(--cobalt)">⚡ Full EV Household</div>
          <div class="stat-val">${HL.teslaCharges + HL.rivianCharges} charges</div>
          <div class="stat-sub">${fmtUSD(HL.parkline)} ${esc(HL.evSub)} + ${HL.teslaCharges} Tesla &amp; ${HL.rivianCharges} Rivian sessions. Built Odo &amp; lived it.</div>
        </div>
        <div class="card">
          <div class="stat-label" style="color:var(--amber)">🛒 Costco Royalty</div>
          <div class="stat-val">${HL.costcoTrips} trips</div>
          <div class="stat-sub">${fmtUSD(HL.costcoNet)} net — roughly one Kirkland pilgrimage every 4.7 days!</div>
        </div>
        <div class="card">
          <div class="stat-label" style="color:var(--sage)">💸 Venmo Squad MVP</div>
          <div class="stat-val" data-count="${HL.venmoReimbTotal}" data-prefix="$">$0</div>
          <div class="stat-sub">${HL.venmoReimbCount} incoming Venmo reimbursements (plus ${fmtUSD(HL.gardenGate)} ${esc(HL.flooringLabel)}).</div>
        </div>
      </div>
    </section>
    `,

    // 10. TRIVIA 4
    buildTriviaSlide(D.trivia[3]),

    // 11. TRIVIA 5
    buildTriviaSlide(D.trivia[4]),

    // 12. INTERACTIVE 2027 CUTBACK SIMULATOR
    `
    <section class="slide" data-orb1="#7D9B6A" data-orb2="#F5B841">
      <div class="kicker sage stagger">INTERACTIVE · 2027 CUTBACK SIMULATOR</div>
      <h2 class="slide-title stagger">Design your <span class="gold-grad">2027 savings</span> together.</h2>
      <div class="grid-3 stagger" style="margin-bottom:10px">
        <div class="card glow">
          <div class="stat-label">Projected 2027 Savings</div>
          <div class="stat-val gold-grad" id="sim-total-yr">$0</div>
          <div class="stat-sub" id="sim-total-mo">$0 / month saved</div>
        </div>
        <div class="card">
          <div class="stat-label">Dining Cut Savings</div>
          <div class="stat-val" style="color:var(--amber)" id="sim-din-yr">$0</div>
          <div class="stat-sub" id="sim-din-cfa">0 fewer Chick-fil-A runs</div>
        </div>
        <div class="card">
          <div class="stat-label">New Recurring Run-Rate</div>
          <div class="stat-val" style="color:var(--sage)" id="sim-new-base">${fmtUSD(D.simulator.recurringBaseline)}</div>
          <div class="stat-sub">Down from ${fmtUSD(D.simulator.recurringBaseline)}/yr</div>
        </div>
      </div>
      <div class="card stagger">
        <div style="display:flex;justify-content:space-between;align-items:center;font-size:14px;font-weight:600">
          <span>🍔 Trim Dining Spend (${fmtUSD(D.simulator.diningNet)}/yr)</span>
          <span style="color:var(--amber)" id="sim-pct-label">20%</span>
        </div>
        <div class="sim-slider-wrap">
          <input type="range" min="0" max="50" step="5" value="20" class="sim-slider" id="sim-slider" aria-label="Dining cutback percentage">
        </div>
        <div style="font-size:13px;font-weight:600;margin-bottom:8px;color:var(--muted)">
          ✂️ Tap flagged subscriptions to cancel in 2027 (<span id="sim-sub-count">0</span> selected · <span id="sim-sub-yr" style="color:var(--amber)">$0/yr</span>):
        </div>
        <div class="sub-pills" id="sim-subs">
          ${D.simulator.subs.map((s, idx) => `
            <button class="sub-pill ${s.defaultOn ? 'cut' : ''}" data-sub-idx="${idx}" title="${esc(s.note)}">
              <span>${esc(s.name)}</span>
              <span class="sub-amt">${fmtUSD(s.annual)}</span>
            </button>
          `).join('')}
        </div>
      </div>
    </section>
    `,

    // 13. FINALE & PERSONA
    `
    <section class="slide center-slide" data-orb1="#F5B841" data-orb2="#7D9B6A" data-slide-type="finale">
      <div style="text-align:center" class="stagger">
        <div class="pulse-badge" id="finale-emoji">🏆</div>
        <div class="kicker" style="margin:0 auto 10px">2026 COUPLE SPENDING PERSONA</div>
        <h2 class="slide-title" id="finale-persona"><span class="gold-grad">Odo-Powered Power Couple</span></h2>
        <p class="lead" id="finale-quip" style="margin:0 auto 14px;text-align:center">Answer the 5 trivia questions to lock in your official couple title!</p>
      </div>
      <div class="receipt stagger">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;border-bottom:1px solid var(--border);padding-bottom:10px">
          <div>
            <div style="font-weight:700;font-size:16px">${esc(HL.coupleNames)} · 2026 Receipt</div>
            <div style="font-size:12px;color:var(--muted)">Audited &amp; Encrypted · Odo Palette</div>
          </div>
          <div class="score-chip" id="finale-score" style="font-size:14px;padding:6px 14px">0 / 5 Trivia</div>
        </div>
        <div class="grid-2">
          <div><div class="stat-label">Cash-Basis Net</div><div class="stat-val" style="font-size:22px;color:var(--amber)">${fmtUSD(H.cashNet)}</div></div>
          <div><div class="stat-label">Chick-fil-A Runs</div><div class="stat-val" style="font-size:22px">${D.dining.cfaVisits} visits</div></div>
          <div><div class="stat-label">Costco Pilgrimages</div><div class="stat-val" style="font-size:22px">${HL.costcoTrips} trips</div></div>
          <div><div class="stat-label">Amazon Orders</div><div class="stat-val" style="font-size:22px">${HL.amazonOrders} orders</div></div>
        </div>
      </div>
      <div class="stagger" style="margin-top:14px;display:flex;justify-content:center;gap:10px;flex-wrap:wrap">
        <button class="btn-amber" id="replay-btn">Replay Wrapped ↻</button>
      </div>
    </section>
    `,
  ];

  totalSlides = slidesHTML.length;
  $('#stage').innerHTML = slidesHTML.join('');

  // Story progress bars
  $('#story-bars').innerHTML = slidesHTML.map((_, i) => `
    <div class="story-seg" data-jump="${i}" title="Slide ${i + 1}">
      <div class="story-fill"></div>
    </div>
  `).join('');

  wireInteractions(D);
}

/* ================= INTERACTIONS ================= */
function wireInteractions(D) {
  // Start & Replay
  $('#start-btn').addEventListener('click', () => goToSlide(1));
  $('#replay-btn').addEventListener('click', () => goToSlide(0));

  // Story bar jump
  $$('.story-seg').forEach(seg => {
    seg.addEventListener('click', () => goToSlide(parseInt(seg.dataset.jump, 10)));
  });

  // Category tooltips
  const topCats = D.categories.slice(0, 9);
  $$('#cat-bars .hbar-item').forEach(el => {
    const show = () => {
      $$('#cat-bars .hbar-item').forEach(x => x.classList.remove('selected'));
      el.classList.add('selected');
      const c = topCats[parseInt(el.dataset.catIdx, 10)];
      $('#cat-tip').innerHTML = `<span><strong>${esc(c.name)}:</strong> ${fmtUSD(c.net)} (${c.txns} txns)${c.note ? ' — ' + esc(c.note) : ''}</span>`;
    };
    el.addEventListener('mouseenter', show);
    el.addEventListener('click', show);
  });

  // Monthly tooltips
  $$('#month-chart [data-m-idx]').forEach(el => {
    const show = () => {
      const m = D.monthly[parseInt(el.dataset.mIdx, 10)];
      $('#month-tip').innerHTML = `<span><strong>${m.month} 2026:</strong> ${fmtUSD(m.net)} · ${m.txns} txns · #1: ${esc(m.topCategory)} (${fmtUSD(m.topAmount)})</span>`;
    };
    el.addEventListener('mouseenter', show);
    el.addEventListener('click', show);
  });

  // Dining tooltips
  $$('#dining-bars .hbar-item').forEach(el => {
    const show = () => {
      $$('#dining-bars .hbar-item').forEach(x => x.classList.remove('selected'));
      el.classList.add('selected');
      const d = D.dining.top[parseInt(el.dataset.dinIdx, 10)];
      $('#din-tip').innerHTML = `<span><strong>${esc(d.name)} (${d.visits} visits · ${fmtUSD(d.total)}):</strong> ${esc(d.quip)}</span>`;
    };
    el.addEventListener('mouseenter', show);
    el.addEventListener('click', show);
  });

  // Trivia choices
  $$('.choice-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const tid = parseInt(btn.dataset.tid, 10);
      if (triviaState[tid]) return; // already answered
      const picked = parseInt(btn.dataset.idx, 10);
      const q = D.trivia.find(t => t.id === tid);
      const isRight = picked === q.correctIndex;
      triviaState[tid] = { picked, correct: isRight };

      const siblings = $$(`.choice-btn[data-tid="${tid}"]`);
      siblings.forEach(s => {
        s.disabled = true;
        const idx = parseInt(s.dataset.idx, 10);
        if (idx === q.correctIndex) s.classList.add('correct');
        else if (idx === picked && !isRight) s.classList.add('wrong');
        else s.classList.add('dim');
      });

      const rev = $(`#reveal-${tid}`);
      rev.className = `trivia-reveal show ${isRight ? 'win' : 'lose'}`;
      rev.innerHTML = `<strong>${isRight ? '🎉 Correct! ' : '😅 Close! '}</strong>${esc(isRight ? q.winQuip : q.loseQuip)}`;

      if (isRight) Confetti.burst(70);
      updateScoreUI();
    });
  });

  // Simulator
  function updateSim() {
    const pct = parseInt($('#sim-slider').value, 10);
    $('#sim-pct-label').textContent = pct + '%';
    const dinSav = D.simulator.diningNet * (pct / 100);
    const cfaEquiv = Math.round(dinSav / D.simulator.cfaAvg);

    let subSav = 0, subCnt = 0;
    $$('#sim-subs .sub-pill.cut').forEach(p => {
      subCnt++;
      subSav += D.simulator.subs[parseInt(p.dataset.subIdx, 10)].annual;
    });

    const totYr = dinSav + subSav;
    const totMo = totYr / 12;
    const newBase = D.simulator.recurringBaseline - totYr;

    $('#sim-total-yr').textContent = fmtUSD(totYr) + '/yr';
    $('#sim-total-mo').textContent = fmtUSD(totMo) + ' / month saved';
    $('#sim-din-yr').textContent = fmtUSD(dinSav);
    $('#sim-din-cfa').textContent = `≈ ${cfaEquiv} Chick-fil-A runs saved`;
    $('#sim-sub-count').textContent = subCnt;
    $('#sim-sub-yr').textContent = fmtUSD(subSav) + '/yr';
    $('#sim-new-base').textContent = fmtUSD(newBase);
  }

  $('#sim-slider').addEventListener('input', updateSim);
  $$('#sim-subs .sub-pill').forEach(p => {
    p.addEventListener('click', () => {
      p.classList.toggle('cut');
      updateSim();
    });
  });
  updateSim();
}

function updateScoreUI() {
  const answered = Object.values(triviaState);
  const score = answered.filter(a => a.correct).length;
  $('#score-chip').textContent = `Trivia: ${score}/5`;
  $('#finale-score').textContent = `${score} / 5 Trivia`;

  let emoji = '✨', title = 'Odo-Powered Power Couple', quip = 'You know your numbers well enough to build an EV startup AND co-own a boat.';
  if (score === 5) {
    emoji = '👑';
    title = 'CFOs of Utah County';
    quip = '5/5! Not a single Chick-fil-A receipt or Amazon box gets past you two.';
  } else if (score >= 3) {
    emoji = '⚡';
    title = 'Odo-Powered Power Couple';
    quip = `${score}/5! Sharp instincts, great taste in boats and sweet pork, and ready to crush 2027.`;
  } else if (answered.length > 0) {
    emoji = '⛵';
    title = 'Vibes Over Spreadsheets';
    quip = `${score}/5 — honestly? Living your best lake-day, EV-driving life beats memorizing receipts anyway.`;
  }
  $('#finale-emoji').textContent = emoji;
  $('#finale-persona').innerHTML = `<span class="gold-grad">${esc(title)}</span>`;
  $('#finale-quip').textContent = quip;
}

/* ================= NAVIGATION ================= */
function goToSlide(idx, instant = false) {
  const slides = $$('.slide');
  if (idx < 0 || idx >= slides.length) return;
  const prev = curSlide;
  curSlide = idx;

  slides.forEach((s, i) => {
    s.classList.remove('active', 'exit-left', 'exit-right');
    if (i === curSlide) s.classList.add('active');
    else if (!instant && i === prev) s.classList.add(curSlide > prev ? 'exit-left' : 'exit-right');
  });

  // Update progress bars
  $$('.story-seg').forEach((seg, i) => {
    seg.classList.toggle('done', i < curSlide);
    seg.classList.toggle('active', i === curSlide);
  });

  // Update orbs
  const activeSlide = slides[curSlide];
  if (activeSlide.dataset.orb1) $('#orb1').style.background = activeSlide.dataset.orb1;
  if (activeSlide.dataset.orb2) $('#orb2').style.background = activeSlide.dataset.orb2;

  // Update buttons
  $('#prev-btn').disabled = curSlide === 0;
  $('#next-btn').disabled = curSlide === slides.length - 1;
  $('#next-btn').textContent = curSlide === slides.length - 1 ? 'Done ✓' : 'Next →';
  $('#slide-counter').textContent = `${curSlide + 1} / ${slides.length}`;

  // Trigger animations
  animateCounters(activeSlide);
  animateBars(activeSlide);
  if (activeSlide.dataset.slideType === 'finale') {
    updateScoreUI();
    setTimeout(() => Confetti.burst(95), 250);
  }
}

$('#prev-btn').addEventListener('click', () => goToSlide(curSlide - 1));
$('#next-btn').addEventListener('click', () => goToSlide(curSlide + 1));

// Keyboard navigation
window.addEventListener('keydown', e => {
  if (!DATA || !$('#deck-shell').classList.contains('active')) return;
  if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
  if (e.key === 'ArrowRight' || e.key === ' ') { e.preventDefault(); goToSlide(curSlide + 1); }
  else if (e.key === 'ArrowLeft') { e.preventDefault(); goToSlide(curSlide - 1); }
});

// Touch swipe navigation
let touchX = 0, touchY = 0;
$('#stage').addEventListener('touchstart', e => {
  touchX = e.changedTouches[0].clientX;
  touchY = e.changedTouches[0].clientY;
}, { passive: true });
$('#stage').addEventListener('touchend', e => {
  if (e.target && e.target.closest('input, button')) return;
  const dx = e.changedTouches[0].clientX - touchX;
  const dy = e.changedTouches[0].clientY - touchY;
  if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.2) {
    if (dx < 0) goToSlide(curSlide + 1);
    else goToSlide(curSlide - 1);
  }
}, { passive: true });
