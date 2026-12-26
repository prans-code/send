// Words and small pages for accounts: the consent sheet and the short start. No storage or network here.
export const CONSENT_V = 1;   // raise it when what is stored, or who can see it, changes: everyone is asked again

export const consentHtml = email => `<div class="sheet" role="dialog" aria-modal="true" aria-labelledby="cs-h"><h2 id="cs-h">Keep a copy of your log online?</h2>
  <p>Then a lost phone loses nothing, and a new phone picks up where you left off.</p>
  <ul>
   <li><b>What is stored:</b> everything you log, including check-ins, sore fingers, food, body weight and climbs, with your email.</li>
   <li><b>What stays on this phone:</b> climbing videos and project photos.</li>
   <li><b>Who can see it:</b> other climbers can’t. The person who runs Send can technically open the database.</li>
   <li><b>Your way out:</b> download it or delete it all in Settings, at any time.</li>
  </ul>
  <p><a href="/privacy" target="_blank" rel="noopener">Read the full privacy page</a> · <a href="/terms" target="_blank" rel="noopener">Terms of use</a></p>
  <label class="tick"><input type="checkbox" id="cs-18"><span>I’m 18 or older</span></label>
  <button type="button" class="save" id="cs-yes" disabled>Yes, store my log online</button>
  <button type="button" class="link ctrl" id="cs-no">Not now, keep it on this phone</button><p class="hint ctr">${email}</p></div>`;

// shown when someone opens the invite link and is not signed in
export const joinHtml = `<div class="sheet" role="dialog" aria-modal="true" aria-labelledby="jn-h"><h2 id="jn-h">You’re invited to Send</h2>
  <p>A climbing log that learns how you climb and recover, and helps you plan your days.</p>
  <p>Sign in to keep your log safe online. Send asks for your yes before it stores anything.</p>
  <button type="button" class="save" id="jn-yes">Continue with Google</button>
  <button type="button" class="link ctrl" id="jn-no">Look around first</button>
  <p class="hint ctr"><a href="/privacy" target="_blank" rel="noopener">Your data</a> · <a href="/terms" target="_blank" rel="noopener">Terms of use</a></p></div>`;

// shown on Home until the first climb is logged, or you skip it
export const startHtml = `<h2>Three quick ones</h2><p class="hint">So the first plan fits you. You can change them later.</p>
  <div class="field"><span class="lab">Hardest grade you’ve sent lately</span><div class="chips grades" id="sg-g0"></div></div>
  <div class="field"><span class="lab">Grade you’d love to send</span><div class="chips grades" id="sg-goal"></div></div>
  <div class="field"><span class="lab">Climbing days a week</span><div class="chips fit" id="sg-n"></div></div>
  <div class="row2"><button type="button" class="save" id="sg-ok">Done</button><button type="button" class="ghost" id="sg-skip">Skip</button></div>`;
