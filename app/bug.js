// Problem reports. A plain script, loaded before the app, so it still works when the app itself does not start.
// Nothing is ever sent by itself: when something breaks, a card shows exactly what a report would hold and asks.
// A report carries no account, name or log entry; the database (schema.sql, `bugs`) has room for these five texts only.
(() => {
  const SEEN = 'send.bugs', WAIT = 'send.bugq';   // problems already asked about; reports you agreed to that could not be sent yet
  const get = k => { try { return JSON.parse(localStorage.getItem(k)) || []; } catch { return []; } }, set = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { } };
  // a dropped connection is not a fault in Send
  const NET = /load failed|failed to fetch|networkerror|network connection|network request|importing a module script failed|dynamically imported module|timed? ?out|abort/i;
  const SCREENS = { home: 'Home', climb: 'Climbing', wall: 'At the wall', project: 'Project', hand: 'Sore finger', share: 'Your picture', session: 'One session', hang: 'Fingers', train: 'Training', food: 'Food', move: 'Movement', set: 'Settings', plan: 'Your week', progress: 'Progress', knows: 'You and Send' };

  // Error texts can quote what they choked on. Quoted text stays only when it looks like a name from the code; emails, links and long numbers go.
  const clean = s => { s = String(s || ''); if (/JSON/.test(s)) return 'Could not read saved data (JSON)';
    return s.replace(/https?:\/\/\S+/g, u => { try { return new URL(u).pathname; } catch { return '…'; } }).replace(/\S+@\S+/g, '…').replace(/(["'“‘`])(.*?)(["'”’`])/g, (m, a, q, b) => /^[\w.$#\-[\]]{1,40}$/.test(q) ? m : a + '…' + b).replace(/\d{5,}/g, '…').slice(0, 200); };
  const place = (err, file, line) => { const st = String(err?.stack || '').split('\n').map(l => { const m = /([\w$.]*)[ @(]*https?:\/\/[^/]+\/([\w./-]*?)(?:[?#][^:]*)?:(\d+)(?::(\d+))?\)?$/.exec(l.trim()); return m ? `${m[2] || 'index'}:${m[3]}${m[4] ? ':' + m[4] : ''}${m[1] && m[1] !== 'at' ? ' ' + m[1] : ''}` : ''; }).filter(Boolean).slice(0, 6);
    return (st.length ? st.join('\n') : file ? clean(file) + ':' + line : '').slice(0, 600); };
  function phone() {
    const u = navigator.userAgent, os = /(?:iPhone|iPad).*? OS ([\d_]+)/.exec(u), an = /Android ([\d.]+)/.exec(u), home = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
    const b = /(Edg|Firefox|FxiOS|CriOS|Chrome|Version)\/(\d+)/.exec(u);
    return `${os ? 'iPhone or iPad, iOS ' + os[1].replace(/_/g, '.') : an ? 'Android ' + an[1] : /Mac/.test(u) ? 'Mac' : /Windows/.test(u) ? 'Windows' : 'other'}, ${b ? ({ Version: 'Safari', CriOS: 'Chrome', FxiOS: 'Firefox', Edg: 'Edge' }[b[1]] || b[1]) + ' ' + b[2] : 'unknown browser'}, ${home ? 'Home Screen' : 'browser tab'}`;
  }
  // when this phone fetched the Send it is running
  async function version() { try { const n = await (await (await caches.open('send-meta')).match('/current'))?.text(); return n ? 'fetched ' + new Date(+n.split('-').pop()).toISOString().slice(0, 16).replace('T', ' ') + ' UTC' : 'not saved yet'; } catch { return 'not known'; } }
  async function report(what, where) { return { what: clean(what) || 'Unknown error', place: where || '', screen: SCREENS[location.hash.slice(1).split('/')[0] || 'home'] || 'Home', phone: phone(), app: await version() }; }

  async function post(p) {
    const { SUPABASE_URL: url, SUPABASE_PUBLISHABLE_KEY: key } = await import('./config.js');
    const r = await fetch(url + '/rest/v1/rpc/report_bug', { method: 'POST', headers: { apikey: key, 'content-type': 'application/json' }, body: JSON.stringify({ p }) });
    if (!r.ok) throw new Error('Not sent: ' + r.status);
  }
  async function send(p) { try { await post(p); return true; } catch { set(WAIT, [...get(WAIT), p].slice(-5)); return false; } }
  async function later() { const q = get(WAIT); if (!q.length || !navigator.onLine) return; set(WAIT, []); for (const p of q) await send(p); }

  const LINES = [['What went wrong', 'what'], ['Where in the code', 'place'], ['Screen', 'screen'], ['Phone and browser', 'phone'], ['Version of Send', 'app']];
  function card(p, title = 'Something went wrong') {
    document.getElementById('bug')?.remove();
    const d = document.createElement('div'), el = (t, txt, o = {}) => Object.assign(document.createElement(t), { textContent: txt, ...o }); d.id = 'bug'; d.setAttribute('role', 'alertdialog'); d.setAttribute('aria-labelledby', 'bug-h');
    const dl = el('dl', ''); for (const [k, f] of LINES) if (p[f]) dl.append(el('dt', k), el('dd', p[f]));
    const all = el('details', ''); all.append(el('summary', 'See everything it says'), dl);
    const yes = el('button', 'Send a report', { type: 'button', className: 'save' }), no = el('button', 'No thanks', { type: 'button', className: 'ghost' }), row = el('div', '', { className: 'row2' }); row.append(yes, no);
    d.append(el('b', title, { id: 'bug-h' }), el('p', 'May Send tell the person who runs it, so it can be fixed? It says what broke and on what kind of phone. Your name and your log are not in it.'), all, row);
    no.onclick = () => d.remove();
    yes.onclick = async () => { yes.disabled = no.disabled = true; const ok = await send(p); d.replaceChildren(el('p', ok ? 'Sent. Thank you.' : 'No connection just now. The report goes when you next open Send.')); setTimeout(() => d.remove(), 3500); };
    document.body.append(d);
  }
  // asked once a week at most for the same problem
  async function ask(what, where, title) {
    const p = await report(what, where), k = p.what + '|' + p.place.split('\n')[0], now = Date.now(), seen = get(SEEN).filter(x => now - x[1] < 7 * 864e5);
    if (seen.some(x => x[0] === k) || document.getElementById('bug')) return;
    set(SEEN, [...seen, [k, now]].slice(-30)); card(p, title);
  }
  const ours = (e, file) => file ? file.startsWith(location.origin) : String(e?.stack || '').includes(location.origin);

  addEventListener('error', e => {
    if (e.target && e.target !== window) {   // the app's own script did not arrive
      if (e.target.tagName !== 'SCRIPT' || document.getElementById('bug')) return;
      const d = Object.assign(document.createElement('div'), { id: 'bug', innerHTML: '<b>Send could not load</b><p>Check your connection, then try again. Your log is still on this phone.</p><button type="button" class="save" onclick="location.reload()">Try again</button>' }); document.body.append(d); return;
    }
    if (/safe start/.test(e.message || '') || !ours(e.error, e.filename)) return;   // browser add-ons and other sites' scripts are not ours to report
    if (!NET.test(e.message)) ask(e.message, place(e.error, e.filename, e.lineno));
  }, true);
  addEventListener('unhandledrejection', e => { const r = e.reason; if (/^(Type|Reference|Range|Syntax)Error$/.test(r?.name) && !NET.test(r.message) && ours(r)) ask(r.name + ': ' + r.message, place(r)); });
  addEventListener('online', later); setTimeout(later, 4000);
  window.__bug = { ask, clean, place };
})();
