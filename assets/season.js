/* season.js - playoff bracket, champion week and offseason views for sleeper.html and espn.html.
 *
 * Data: the optional `season` block in data/latest/analytics-*.json (owner's private system, CLAUDE.md
 * section 5). Team names only. When the block is missing, malformed or older than SEASON_MAX_AGE_MS,
 * seasonBlock() returns null and the board renders exactly as before.
 *
 * Modes: "playoffs" (bracket in the swap zone), "champion" (title decided, for a week),
 * "offseason" (defending champion, awards, countdown, calendar, past champions).
 * Pi rules hold: transform/opacity animation only; DOM is rebuilt only by the board's signature check.
 */
const SEASON_MAX_AGE_MS = 26 * 60 * 60 * 1000;

function seasonBlock(a){
  if (!a || !a.updated || !a.season || typeof a.season !== 'object') return null;
  const age = Date.now() - Date.parse(a.updated);
  if (!(age >= 0) || age > SEASON_MAX_AGE_MS) return null;
  const s = a.season;
  if (['playoffs', 'champion', 'offseason'].indexOf(s.mode) < 0 || !Array.isArray(s.bracket)) return null;
  return s;
}

const sx = v => (typeof v === 'number' && isFinite(v)) ? v.toFixed(1) : '';
const sord = n => n == null ? '' : n + (['th','st','nd','rd'][(n % 100 > 10 && n % 100 < 14) ? 0 : n % 10] || 'th');
const TROPHY = (s) => '<svg width="' + s + '" height="' + s + '" viewBox="0 0 64 64" aria-hidden="true"><path fill="#E0A52E" d="M18 6h28v6h10v6c0 8-6 14-13 15-2 5-6 8-9 9v8h9v6H21v-6h9v-8c-3-1-7-4-9-9C14 32 8 26 8 18v-6h10zm-4 12c0 4 3 8 6 9-1-3-2-6-2-9zm32 0c0 3-1 6-2 9 3-1 6-5 6-9z"/></svg>';

/* Hero label in playoff weeks, e.g. "SEMIFINAL · WEEK 16" or "PLAYOFF BYE · WEEK 15". */
function seasonHeroLabel(s, week, live){
  if (!s || s.mode !== 'playoffs') return null;
  const w = 'WEEK ' + week;
  if (s.stakes === 'title') return (s.round === 'Championship' ? 'CHAMPIONSHIP' : String(s.round || 'PLAYOFFS').toUpperCase()) + ' · ' + w;
  if (s.stakes === 'bye') return 'PLAYOFF BYE · ' + w;
  if (s.stakes === 'none') return 'CONSOLATION · ' + w;
  return null;
}

function bracketTeam(x){
  if (!x || !x.seed) return '<div class="bt ztbd"><span class="zsd"></span><span class="znm">winner advances</span><span class="zpt"></span></div>';
  return '<div class="bt' + (x.win ? ' zwin' : '') + (x.lose ? ' zlose' : '') + (x.me ? ' zme' : '') + '">'
    + '<span class="zsd">' + x.seed + '</span><span class="znm">' + esc(x.name) + '</span>'
    + '<span class="zpt">' + sx(x.pts) + '</span></div>';
}

function seasonBracket(s){
  const cols = s.bracket, last = cols.length - 1;
  const html = cols.map((col, r) => {
    const g = col.filter(x => x.kind === 'game')[0] || col[0];
    return '<div class="bcol"><div class="rh">' + esc(String(g.round || '').toUpperCase()) + ' · WK ' + g.week + '</div><div class="slots">'
      + col.map(x => x.kind === 'bye'
          ? '<div class="bsl" id="sb-' + x.id + '">' + bracketTeam(x.teams[0]).replace('<span class="zpt"></span>', '<span class="zpt"><span class="zbye">BYE</span></span>') + '</div>'
          : '<div class="bsl' + (x.live ? ' zlive' : '') + '" id="sb-' + x.id + '" data-src="' + (x.src || []).map(i => 'sb-' + i).join(',') + '">'
            + (x.live ? '<span class="zlv">LIVE</span>' : '') + x.teams.map(bracketTeam).join('')
            + (r === last ? '<div class="cup">' + TROPHY(30) + '<span>' + (s.champion_name ? esc(s.champion_name) : 'Champion TBD') + '</span></div>' : '')
            + '</div>').join('')
      + '</div></div>';
  }).join('');
  const seen = {};
  cols.forEach(c => c.forEach(x => x.teams.forEach(t => { if (t.seed && t.odds != null) seen[t.seed] = t; })));
  const odds = Object.keys(seen).map(k => seen[k]).sort((a, b) => b.odds - a.odds);
  const oh = odds.length ? '<div class="sec" style="margin-top:18px"><span>TITLE ODDS</span><i></i></div><div class="sodds">'
      + odds.map(t => '<div class="zo' + (t.me ? ' zme' : '') + '"><span class="znm">' + t.seed + '. ' + esc(t.name) + '</span>'
        + '<span class="zb"><i style="transform:scaleX(' + t.odds + ')"></i></span><span class="zv">' + Math.round(t.odds * 100) + '%</span></div>').join('')
      + '</div>' : '';
  return '<div class="sec"><span>PLAYOFF BRACKET</span><i></i></div>'
    + '<div class="sbk" id="sbk"><svg class="sbkl" id="sbkl"></svg>' + html + '</div>'
    + oh + (s.status ? '<div class="sstat">' + esc(s.status) + '</div>' : '');
}

/* Elbow lines from each game to the slots feeding it. Uses offset* (unscaled) coordinates: the stage is
   scaled with a transform, so getBoundingClientRect would report scaled pixels. */
function drawSeasonLines(){
  const bk = document.getElementById('sbk'), svg = document.getElementById('sbkl');
  if (!bk || !svg) return;
  const pos = el => { let x = 0, y = 0, e = el; while (e && e !== bk){ x += e.offsetLeft; y += e.offsetTop; e = e.offsetParent; } return {x: x, y: y}; };
  let p = '';
  Array.prototype.forEach.call(bk.querySelectorAll('[data-src]'), el => {
    const ids = el.getAttribute('data-src').split(',').filter(Boolean);
    const t = pos(el), tx = t.x, ty = t.y + el.offsetHeight / 2;
    ids.forEach(id => {
      const c = document.getElementById(id);
      if (!c) return;
      const o = pos(c), sxp = o.x + c.offsetWidth, syp = o.y + c.offsetHeight / 2, mx = (sxp + tx) / 2;
      p += 'M' + sxp + ',' + syp + 'H' + mx + 'V' + ty + 'H' + tx;
    });
  });
  svg.setAttribute('width', bk.offsetWidth); svg.setAttribute('height', bk.offsetHeight);
  svg.innerHTML = '<path d="' + p + '" fill="none" stroke="rgba(255,255,255,.28)" stroke-width="2"/>';
}

function seasonResults(s){
  const rounds = [];
  s.bracket.forEach(col => {
    const games = col.filter(x => x.kind === 'game' && x.teams[0].win !== x.teams[1].win);
    if (games.length) rounds.push({round: games[0].round, week: games[0].week, games: games});
  });
  return rounds.reverse().map(r => '<div class="zrd">' + esc(String(r.round).toUpperCase()) + ' · WEEK ' + r.week + '</div>'
    + r.games.map(g => {
      const w = g.teams[0].win ? g.teams[0] : g.teams[1], l = g.teams[0].win ? g.teams[1] : g.teams[0];
      return '<div class="zrl' + (w.me || l.me ? ' zme' : '') + '"><b>(' + w.seed + ') ' + esc(w.name) + '</b> ' + sx(w.pts) + ' – ' + sx(l.pts)
        + ' <span>(' + l.seed + ') ' + esc(l.name) + '</span></div>';
    }).join('')).join('');
}

function seasonHall(s, n){
  return (s.champions || []).slice(0, n).map(c => '<div class="zhl"><span class="zy">' + c.season + '</span><span class="znm">' + esc(c.name) + '</span></div>').join('');
}

function seasonConfetti(n){
  const cs = ['#E0A52E', 'var(--accent)', '#2ecc71', '#fdf8e5'];
  let h = '';
  for (let i = 0; i < n; i++) h += '<i class="conf" style="left:' + ((i * 53) % 100) + '%;background:' + cs[i % cs.length]
    + ';animation-duration:' + (9 + (i * 7) % 6) + 's;animation-delay:-' + ((i * 3.1) % 14).toFixed(1) + 's"></i>';
  return h;
}

function seasonChampion(s, league){
  const c = s.champion;
  if (!c) return seasonBracket(s);
  const path = (c.path || []).map(p => p.bye ? '<span>' + esc(p.round) + ': bye</span>'
    : '<span>' + esc(p.round) + ': def. ' + esc(p.opp) + ' ' + sx(p.pts) + '–' + sx(p.opp_pts) + '</span>').join('');
  return '<div class="schamp">' + seasonConfetti(30) + TROPHY(190)
    + '<div class="zyr">' + c.season + ' ' + esc(league) + ' CHAMPION</div>'
    + '<div class="zwho">' + esc(c.name) + '</div>'
    + (c.me ? '<div class="zyou">THAT\'S YOU</div>' : '')
    + '<div class="zfacts">' + sord(c.seed) + ' seed · ' + esc(c.record || '') + ' · ' + (c.pf != null ? Math.round(c.pf).toLocaleString('en-US') + ' pts' : '') + '</div>'
    + (c.final ? '<div class="zfin">Won the final <b>' + sx(c.final.pts) + ' – ' + sx(c.final.opp_pts) + '</b><br>over ' + esc(c.final.opp) + '</div>' : '')
    + '<div class="zpath">' + path + '</div>'
    + (c.runner_up ? '<div class="zfacts zsm">Runner-up: ' + esc(c.runner_up.name) + ' (' + sord(c.runner_up.seed) + ' seed)</div>' : '')
    + '</div>'
    + '<div class="sec" style="margin-top:20px"><span>PLAYOFF RESULTS</span><i></i></div><div class="sres">' + seasonResults(s) + '</div>'
    + '<div class="sec" style="margin-top:18px"><span>HALL OF CHAMPIONS</span><i></i></div><div class="shall">' + seasonHall(s, 10) + '</div>';
}

function seasonOffseason(s){
  const c = s.champion, cal = s.calendar || [];
  const nx = cal.filter(e => !e.past && e.days != null)[0];
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const daysTo = e => { const d = new Date(e.date + 'T00:00:00'); return Math.round((d - today) / 86400000); };
  const nd = nx ? daysTo(nx) : null;
  return (c ? '<div class="sdef">' + TROPHY(88) + '<div><div class="zl">DEFENDING CHAMPION</div><div class="zwho">' + esc(c.name) + '</div>'
      + '<div class="zsub">' + (c.final ? 'Won the ' + c.season + ' final ' + sx(c.final.pts) + '–' + sx(c.final.opp_pts) : '') + '</div></div></div>' : '')
    + (nx ? '<div class="scd"><div class="zn">' + nd + '</div><div class="zw">day' + (nd === 1 ? '' : 's') + ' to <b>' + esc(nx.label) + '</b><br>' + esc(nx.when) + '</div></div>' : '')
    + '<div class="sec"><span>' + (s.next_season ? (s.next_season - 1) + ' ' : '') + 'SEASON AWARDS</span><i></i></div>'
    + '<div class="saw">' + (s.awards || []).map(a => '<div class="za' + (a.me ? ' zme' : '') + '"><div class="zl">' + esc(a.award.toUpperCase()) + '</div>'
      + '<div class="zm">' + esc(a.name) + '</div><div class="zv">' + esc(a.value) + '</div></div>').join('') + '</div>'
    + '<div class="sec" style="margin-top:18px"><span>OFFSEASON CALENDAR</span><i></i></div>'
    + '<div class="scal">' + cal.map(e => '<div class="zev' + (e.past ? ' zpast' : '') + (e === nx ? ' znext' : '') + '"><span class="zd">' + esc(e.when) + '</span><span>' + esc(e.label) + '</span></div>').join('') + '</div>'
    + '<div class="sec" style="margin-top:18px"><span>HALL OF CHAMPIONS</span><i></i></div><div class="shall ztwo">' + seasonHall(s, 10) + '</div>';
}
