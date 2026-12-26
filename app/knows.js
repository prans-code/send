// "What Send knows about you": everything Send has worked out, what each thing changed, and a way to say it is wrong.
// Only builds the page; the working out is in advice.js, fingers.js, session.js, tries.js and portions.js.
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const sure = w => w >= .6 ? 'fairly sure' : w >= .3 ? 'getting there' : 'early guess';

// changed: [{ key, text, change, from, w, off }] things that alter what Send does, each with a "That's not me"
// seen: [{ text, from, w }] noticed, but nothing depends on it; todo: [{ text, have, need }] what Send is still waiting for
export function knowsHtml({ changed, seen, todo, report }) {
  const on = changed.filter(f => !f.off), n = on.length;
  const head = n ? `Send has changed ${n === 1 ? 'one thing' : n + ' things'} to fit you.` : 'Send is still getting to know you.';
  const row = f => `<li class="${f.off ? 'off' : ''}"><b>${esc(f.text)}</b><p>${f.off ? 'You said this is not you, so Send uses its normal setting.' : esc(f.change) + '.'}</p><div><small>${f.off ? '' : `${esc(f.from)}, ${sure(f.w)}`}</small><button type="button" class="link" data-notme="${esc(f.key)}">${f.off ? 'Use it again' : 'That’s not me'}</button></div></li>`;
  return `<div class="say"><p>${head}</p></div>
  ${changed.length ? `<ul class="kn">${[...on, ...changed.filter(f => f.off)].map(row).join('')}</ul>` : '<p class="hint">Nothing has changed yet. Send only adjusts when a pattern in your log is clearer than luck.</p>'}
  ${report.lines.length ? `<h2>Is the advice any good?</h2><p class="prs">${report.lines.map(esc).join(' ')}</p>` : ''}
  ${seen.length ? `<h2>Also noticed</h2><ul class="kn">${seen.map(f => `<li><b>${esc(f.text)}</b><div><small>${esc(f.from)}${f.w == null ? '' : ', ' + sure(f.w)}</small></div></li>`).join('')}</ul>` : ''}
  ${todo.length ? `<h2>Still learning</h2><ul class="kn todo-k">${todo.map(t => `<li><b>${esc(t.text)}</b><div class="kbar" role="img" aria-label="${t.have} of ${t.need}"><i style="width:${Math.round(Math.min(1, t.have / t.need) * 100)}%"></i></div><small>${t.have} of ${t.need}</small></li>`).join('')}</ul>` : ''}
  <details class="more research"><summary>How Send learns, and what it never changes</summary>
  <p>Send works all of this out on your phone, from your own log. Each morning it keeps what it suggested, then compares that with what you did and how the next mornings felt.</p>
  <p><b>It never learns past these.</b> Sore or painful fingers always mean rest. Hard finger days stay at least 48 hours apart. A hard day never needs a finger score below 75. Nothing here uses your food or body weight, and Send never learns to push you to eat less.</p>
  <p><b>Beating luck.</b> A pattern has to be clearly bigger than chance before Send acts on it. In made-up logs with no real pattern, about 1 in 20 still showed one, so tell Send when it is wrong.</p>
  <p>No study has tested these adjustments. The limits and steps are Send’s own.</p></details>`;
}
