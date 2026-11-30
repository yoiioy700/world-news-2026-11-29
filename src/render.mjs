import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');
const DEFAULT_WORK_DIR = path.resolve(REPO_ROOT, '..', 'news-image-20261129-work');
const DEFAULT_CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

function parseArgs(argv) {
  const opts = {
    stories: path.join(__dirname, 'stories.json'),
    panelsDir: path.join(DEFAULT_WORK_DIR, 'panels'),
    rendersDir: path.join(DEFAULT_WORK_DIR, 'renders'),
    chrome: DEFAULT_CHROME,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const flag = argv[i];
    const next = argv[i + 1];
    if (!next) continue;
    if (flag === '--stories') opts.stories = path.resolve(next);
    if (flag === '--panels') opts.panelsDir = path.resolve(next);
    if (flag === '--renders') opts.rendersDir = path.resolve(next);
    if (flag === '--chrome') opts.chrome = next;
  }
  return opts;
}

function escapeHtml(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function projectLatLon(lat, lon, width, height) {
  const latMin = -50;
  const latMax = 75;
  const x = ((Number(lon) + 180) / 360) * width;
  const y = ((latMax - Number(lat)) / (latMax - latMin)) * height;
  return { x: Number(x.toFixed(1)), y: Number(y.toFixed(1)) };
}

function polygonToPath(coords, width, height) {
  return (
    coords
      .map(([lon, lat], idx) => {
        const { x, y } = projectLatLon(lat, lon, width, height);
        return `${idx === 0 ? 'M' : 'L'} ${x},${y}`;
      })
      .join(' ') + ' Z'
  );
}

function buildAtlasSvg(allStories) {
  const W = 988;
  const H = 98;

  // Natural Earth inspired simplified vector coastlines in [lon, lat].
  const landPolygons = [
    // North America + Central America
    [[-168,65],[-161,71],[-142,70],[-124,72],[-108,73],[-94,73],[-82,69],[-79,63],[-66,60],[-56,52],[-60,46],[-67,45],[-70,42],[-75,37],[-81,31],[-80,25],[-83,29],[-89,30],[-97,26],[-96,19],[-90,21],[-87,21],[-84,12],[-79,9],[-85,10],[-94,16],[-105,20],[-112,28],[-110,23],[-117,32],[-124,41],[-125,49],[-136,58],[-151,60],[-162,55],[-168,65]],
    // Caribbean islands (Cuba + Hispaniola)
    [[-85,22],[-78,22],[-74,20],[-80,20],[-85,22]],
    [[-74,20],[-68,19],[-69,18],[-74,19],[-74,20]],
    // Greenland + Iceland
    [[-70,74],[-52,75],[-22,75],[-18,73],[-24,68],[-43,60],[-52,66],[-56,72],[-70,74]],
    [[-24,66],[-15,66],[-14,64],[-22,64],[-24,66]],
    // South America
    [[-79,9],[-74,11],[-62,10],[-50,1],[-35,-6],[-38,-14],[-41,-22],[-49,-28],[-57,-36],[-65,-42],[-67,-50],[-74,-49],[-73,-42],[-71,-30],[-70,-18],[-78,-12],[-81,-5],[-79,2],[-79,9]],
    // Continental Europe + Scandinavia
    [[-9,37],[-9,43],[-2,43],[-5,48],[2,51],[8,54],[8,58],[5,61],[14,68],[25,71],[32,69],[42,66],[60,69],[60,55],[46,45],[37,45],[30,46],[28,41],[24,38],[22,37],[19,40],[16,38],[12,42],[13,45],[8,44],[3,42],[-5,36],[-9,37]],
    // UK + Ireland
    [[-6,50],[-5,54],[-6,58],[-2,58],[2,53],[1,51],[-6,50]],
    [[-10,52],[-9,55],[-6,54],[-7,52],[-10,52]],
    // Africa
    [[-17,15],[-12,24],[-6,36],[10,37],[12,33],[25,32],[32,31],[34,27],[43,12],[51,12],[49,4],[41,-2],[40,-11],[35,-20],[32,-26],[28,-33],[18,-35],[15,-26],[12,-16],[12,-6],[9,4],[3,6],[-8,5],[-15,11],[-17,15]],
    // Madagascar
    [[44,-25],[47,-25],[50,-15],[49,-12],[44,-17],[44,-25]],
    // Asia
    [[27,41],[41,42],[47,42],[52,46],[60,55],[60,69],[68,70],[85,73],[105,74],[135,71],[170,69],[178,66],[165,60],[162,53],[154,60],[141,53],[141,45],[130,41],[129,35],[126,35],[124,40],[120,37],[122,31],[114,22],[107,21],[109,13],[104,10],[104,2],[100,8],[98,16],[92,21],[88,22],[80,14],[77,8],[72,19],[68,24],[62,25],[56,27],[50,29],[56,26],[59,22],[54,17],[43,13],[35,28],[35,31],[36,37],[27,41]],
    // Sri Lanka, Taiwan, Japan, Philippines, Indonesia, New Guinea
    [[80,9],[82,8],[81,6],[80,7],[80,9]],
    [[120,25],[122,25],[121,22],[120,23],[120,25]],
    [[130,31],[135,34],[141,38],[145,44],[141,45],[139,39],[136,36],[131,34],[130,31]],
    [[120,18],[122,18],[126,9],[123,7],[120,14],[120,18]],
    [[95,5],[105,-6],[114,-8],[114,-9],[104,-7],[95,5]],
    [[109,1],[117,6],[118,1],[114,-3],[109,-2],[109,1]],
    [[132,-2],[141,-3],[150,-10],[146,-9],[136,-5],[132,-2]],
    // Australia & New Zealand
    [[114,-22],[122,-17],[131,-12],[136,-12],[142,-11],[149,-20],[153,-28],[150,-37],[141,-38],[135,-34],[129,-32],[122,-34],[115,-34],[114,-22]],
    [[167,-46],[172,-43],[178,-37],[174,-35],[172,-41],[167,-46]],
  ];

  // Clean leader offsets (dx, dy in px) to keep all 15 pin labels separated with zero collisions.
  const labelOffsets = {
    1: { dx: -11, dy: 5 },
    2: { dx: 6, dy: 4 },
    3: { dx: -9, dy: -6 },
    4: { dx: 3, dy: -8 },
    5: { dx: 0, dy: 0 },
    6: { dx: 11, dy: 5 },
    7: { dx: 1, dy: -1 },
    8: { dx: 0, dy: 0 },
    9: { dx: 0, dy: 0 },
    10: { dx: -11, dy: -6 },
    11: { dx: -11, dy: 4 },
    12: { dx: 4, dy: 12 },
    13: { dx: 0, dy: 0 },
    14: { dx: 8, dy: 6 },
    15: { dx: -8, dy: -7 },
  };

  const continents = landPolygons.map((poly) => polygonToPath(poly, W, H));

  const graticuleLines = [-30, 0, 30, 60].map((lat) => {
    const { y } = projectLatLon(lat, 0, W, H);
    return `<line x1="0" y1="${y}" x2="${W}" y2="${y}" stroke="${lat === 0 ? '#C4B9A2' : '#D8CFBD'}" stroke-width="${lat === 0 ? '1' : '0.65'}" stroke-dasharray="${lat === 0 ? '4,3' : 'none'}" />`;
  });
  for (let lon = -120; lon <= 120; lon += 60) {
    const { x } = projectLatLon(0, lon, W, H);
    graticuleLines.push(`<line x1="${x}" y1="0" x2="${x}" y2="${H}" stroke="#D8CFBD" stroke-width="0.65" />`);
  }

  // Draw leader lines and exact geographic dots first, then badges on top.
  const leaders = [];
  const badges = [];
  for (const story of allStories) {
    const { x, y } = projectLatLon(story.lat, story.lon, W, H);
    const off = labelOffsets[story.id] || { dx: 0, dy: 0 };
    const lx = Number(Math.max(10, Math.min(W - 10, x + off.dx)).toFixed(1));
    const ly = Number(Math.max(10, Math.min(H - 10, y + off.dy)).toFixed(1));
    const color = escapeHtml(story.color || '#B83A2D');
    const hasOffset = Math.hypot(lx - x, ly - y) >= 4;

    if (hasOffset) {
      leaders.push(`
        <line x1="${x}" y1="${y}" x2="${lx}" y2="${ly}" stroke="#141820" stroke-width="1.2" stroke-opacity="0.7" />
        <circle cx="${x}" cy="${y}" r="2.6" fill="${color}" stroke="#F5F0E6" stroke-width="1" />
      `);
    }

    badges.push(`
      <g>
        <circle cx="${lx}" cy="${ly}" r="9.6" fill="#F5F0E6" stroke="${color}" stroke-width="1.5" />
        <circle cx="${lx}" cy="${ly}" r="8.2" fill="${color}" />
        <text x="${lx}" y="${ly + 3.9}" text-anchor="middle" font-family="'Segoe UI', Arial, sans-serif" font-size="11" font-weight="900" fill="#FFFFFF">${story.id}</text>
      </g>
    `);
  }

  return `
    <svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="World map with 15 story locations">
      <rect x="0" y="0" width="${W}" height="${H}" fill="#EAE2D2" stroke="#C5B9A3" stroke-width="1" rx="3" />
      ${graticuleLines.join('\n')}
      ${continents.map((d) => `<path d="${d}" fill="#C8BC9F" stroke="#8E8168" stroke-width="0.9" stroke-linejoin="round" />`).join('\n')}
      ${leaders.join('\n')}
      ${badges.join('\n')}
    </svg>
  `;
}

function loadPanelDataUri(panelsDir, id) {
  const panelPath = path.join(panelsDir, `panel-${id}.png`);
  const buf = readFileSync(panelPath);
  return `data:image/png;base64,${buf.toString('base64')}`;
}

function renderStoryPill(story, compact = false) {
  const color = escapeHtml(story.color || '#B83A2D');
  return `
    <div class="${compact ? 'pill compact-pill' : 'pill'}">
      <span class="badge" style="background:${color}">${story.id}</span>
      <span class="meta">${escapeHtml(story.region)} &middot; ${escapeHtml(story.field)}</span>
    </div>
  `;
}

function buildHtml(data, panelsDir) {
  const features = data.features || data.stories || [];
  const dispatches = data.dispatches || [];
  const allStories = [...features, ...dispatches];
  const hero = features[0];
  const p2 = features[1];
  const p3 = features[2];
  const trio = features.slice(3, 6);

  const imgUri = (s) => loadPanelDataUri(panelsDir, s.id);

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 1024px;
    height: 1024px;
    overflow: hidden;
    background: #F5F0E6;
    color: #141820;
    font-family: 'Segoe UI', 'Helvetica Neue', Arial, sans-serif;
    -webkit-font-smoothing: antialiased;
  }
  .page {
    width: 1024px;
    height: 1024px;
    padding: 10px 18px 8px 18px;
    display: flex;
    flex-direction: column;
    background: #F5F0E6;
  }
  .masthead {
    height: 70px;
    border-bottom: 3px solid #141820;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding-bottom: 5px;
  }
  .title-wrap {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .title {
    font-family: Georgia, 'Times New Roman', serif;
    font-size: 32px;
    font-weight: 900;
    letter-spacing: 0.03em;
    line-height: 1.04;
    color: #141820;
  }
  .kicker {
    font-size: 11px;
    font-weight: 800;
    letter-spacing: 0.12em;
    text-transform: uppercase;
    color: #464C58;
  }
  .dateline {
    font-family: 'Segoe UI', Arial, sans-serif;
    font-size: 27px;
    font-weight: 900;
    letter-spacing: 0.02em;
    color: #F5F0E6;
    background: #B83A2D;
    padding: 7px 14px;
    border-radius: 3px;
    line-height: 1.05;
  }
  .atlas-strip {
    height: 106px;
    padding: 4px 0;
    border-bottom: 1.5px solid #CFC6B4;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .atlas-strip svg {
    width: 100%;
    height: 98px;
    display: block;
  }
  .top-band {
    height: 324px;
    padding: 8px 0;
    border-bottom: 1.5px solid #CFC6B4;
    display: grid;
    grid-template-columns: 54% 46%;
    gap: 0;
  }
  .hero-col {
    padding-right: 12px;
    border-right: 1.5px solid #CFC6B4;
    display: flex;
    flex-direction: column;
    justify-content: flex-start;
    gap: 6px;
  }
  .hero-art {
    width: 100%;
    height: 234px;
    overflow: hidden;
    border: 1px solid #CFC6B4;
    background: #EAE2D0;
  }
  .hero-art img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    object-position: center 48%;
    display: block;
  }
  .side-col {
    padding-left: 12px;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    gap: 6px;
  }
  .side-card {
    height: 147px;
    display: grid;
    grid-template-columns: 194px 1fr;
    gap: 11px;
    align-items: center;
  }
  .side-card + .side-card {
    border-top: 1px solid #CFC6B4;
    padding-top: 6px;
    height: 153px;
  }
  .side-art {
    width: 194px;
    height: 100%;
    overflow: hidden;
    border: 1px solid #CFC6B4;
    background: #EAE2D0;
  }
  .side-art img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }
  .trio-band {
    height: 244px;
    padding: 8px 0;
    border-bottom: 1.5px solid #CFC6B4;
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 0;
  }
  .trio-card {
    display: flex;
    flex-direction: column;
    justify-content: flex-start;
    gap: 6px;
    padding: 0 10px;
  }
  .trio-card:first-child { padding-left: 0; }
  .trio-card:last-child { padding-right: 0; }
  .trio-card + .trio-card {
    border-left: 1.5px solid #CFC6B4;
  }
  .trio-art {
    width: 100%;
    height: 148px;
    overflow: hidden;
    border: 1px solid #CFC6B4;
    background: #EAE2D0;
  }
  .trio-art img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    object-position: center 52%;
    display: block;
  }
  .pill {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    margin-bottom: 3px;
    white-space: nowrap;
  }
  .badge {
    width: 20px;
    height: 20px;
    border-radius: 50%;
    color: #FFFFFF;
    font-size: 12px;
    font-weight: 900;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }
  .meta {
    font-size: 11px;
    font-weight: 800;
    letter-spacing: 0.03em;
    text-transform: uppercase;
    color: #424854;
  }
  .side-card .meta {
    font-size: 10.5px;
    letter-spacing: 0.02em;
  }
  .hero-headline {
    font-family: Georgia, 'Times New Roman', serif;
    font-size: 24.5px;
    font-weight: 800;
    line-height: 1.08;
    color: #141820;
    margin-bottom: 3px;
    text-wrap: balance;
  }
  .hero-subline {
    font-size: 14.5px;
    font-weight: 500;
    line-height: 1.22;
    color: #2D333F;
    text-wrap: pretty;
  }
  .side-headline {
    font-family: Georgia, 'Times New Roman', serif;
    font-size: 18px;
    font-weight: 800;
    line-height: 1.12;
    color: #141820;
    margin-bottom: 4px;
    text-wrap: balance;
  }
  .side-subline {
    font-size: 13px;
    font-weight: 500;
    line-height: 1.22;
    color: #2D333F;
    text-wrap: pretty;
  }
  .trio-headline {
    font-family: Georgia, 'Times New Roman', serif;
    font-size: 16.5px;
    font-weight: 800;
    line-height: 1.12;
    color: #141820;
    margin-bottom: 3px;
    text-wrap: balance;
  }
  .trio-subline {
    font-size: 12.8px;
    font-weight: 500;
    line-height: 1.2;
    color: #2D333F;
    text-wrap: pretty;
  }
  .dispatches-band {
    height: 240px;
    padding: 7px 0 6px 0;
    border-bottom: 1.5px solid #CFC6B4;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .section-bar {
    height: 18px;
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .section-title {
    font-size: 12px;
    font-weight: 900;
    letter-spacing: 0.08em;
    color: #141820;
    text-transform: uppercase;
  }
  .section-sub {
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.05em;
    color: #4D535E;
    text-transform: uppercase;
  }
  .dispatch-grid {
    flex: 1;
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    grid-template-rows: repeat(3, 1fr);
    gap: 6px 8px;
  }
  .dispatch-card {
    background: #EFE8D9;
    border: 1px solid #D5CCB8;
    border-left-width: 4px;
    border-radius: 2px;
    padding: 4px 8px;
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 2px;
  }
  .compact-pill {
    margin-bottom: 1px;
    gap: 5px;
  }
  .compact-pill .badge {
    width: 17px;
    height: 17px;
    font-size: 10.5px;
  }
  .compact-pill .meta {
    font-size: 10px;
    letter-spacing: 0.025em;
  }
  .dispatch-headline {
    font-family: Georgia, 'Times New Roman', serif;
    font-size: 14px;
    font-weight: 800;
    line-height: 1.12;
    color: #141820;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .dispatch-fact {
    font-size: 12px;
    font-weight: 500;
    line-height: 1.15;
    color: #2D333F;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .footer {
    height: 22px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.04em;
    color: #4D535E;
    text-transform: uppercase;
  }
</style>
</head>
<body>
  <div class="page">
    <header class="masthead">
      <div class="title-wrap">
        <div class="title">THE WORLD IN ONE DAY</div>
        <div class="kicker">VERIFIED GLOBAL DISPATCHES &middot; 12 REGIONS &middot; 15 REPORTS</div>
      </div>
      <div class="dateline">${escapeHtml(data.date_label || 'SUNDAY, 29 NOVEMBER 2026')}</div>
    </header>
    <section class="atlas-strip">
      ${buildAtlasSvg(allStories)}
    </section>
    <section class="top-band">
      <article class="hero-col">
        <div class="hero-art"><img src="${imgUri(hero)}" alt="Story 1" /></div>
        <div>
          ${renderStoryPill(hero)}
          <h1 class="hero-headline">${escapeHtml(hero.headline)}</h1>
          <p class="hero-subline">${escapeHtml(hero.subline)}</p>
        </div>
      </article>
      <div class="side-col">
        ${[p2, p3]
          .map(
            (s) => `
          <article class="side-card">
            <div class="side-art"><img src="${imgUri(s)}" alt="Story ${s.id}" /></div>
            <div>
              ${renderStoryPill(s)}
              <h2 class="side-headline">${escapeHtml(s.headline)}</h2>
              <p class="side-subline">${escapeHtml(s.subline)}</p>
            </div>
          </article>`,
          )
          .join('')}
      </div>
    </section>
    <section class="trio-band">
      ${trio
        .map(
          (s) => `
        <article class="trio-card">
          <div class="trio-art"><img src="${imgUri(s)}" alt="Story ${s.id}" /></div>
          <div>
            ${renderStoryPill(s)}
            <h2 class="trio-headline">${escapeHtml(s.headline)}</h2>
            <p class="trio-subline">${escapeHtml(s.subline)}</p>
          </div>
        </article>`,
        )
        .join('')}
    </section>
    <section class="dispatches-band">
      <div class="section-bar">
        <div class="section-title">AROUND THE WORLD &middot; 29 NOVEMBER 2026</div>
        <div class="section-sub">9 GLOBAL WIRE DISPATCHES &middot; NUMBERED ON ATLAS ABOVE</div>
      </div>
      <div class="dispatch-grid">
        ${dispatches
          .map(
            (d) => `
          <article class="dispatch-card" style="border-left-color:${escapeHtml(d.color || '#B83A2D')}">
            ${renderStoryPill(d, true)}
            <h3 class="dispatch-headline">${escapeHtml(d.headline)}</h3>
            <p class="dispatch-fact">${escapeHtml(d.fact)}</p>
          </article>`,
          )
          .join('')}
      </div>
    </section>
    <footer class="footer">
      <span>Verified global reports &middot; 29 November 2026 &middot; UTC / local</span>
      <span>12 regions &middot; 15 stories</span>
    </footer>
  </div>
</body>
</html>`;
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  const data = JSON.parse(readFileSync(opts.stories, 'utf8'));
  mkdirSync(opts.rendersDir, { recursive: true });

  const htmlPath = path.join(opts.rendersDir, 'compose.html');
  const rawPngPath = path.join(opts.rendersDir, 'raw-1024.png');
  const html = buildHtml(data, opts.panelsDir);
  writeFileSync(htmlPath, html, 'utf8');

  execFileSync(
    opts.chrome,
    [
      '--headless=new',
      '--disable-gpu',
      '--window-size=1024,1024',
      '--force-device-scale-factor=1',
      '--hide-scrollbars',
      `--screenshot=${rawPngPath}`,
      `file:///${htmlPath.replace(/\\/g, '/')}`,
    ],
    { stdio: 'inherit' },
  );

  console.log(`Rendered ${htmlPath} -> ${rawPngPath}`);
}

main();
