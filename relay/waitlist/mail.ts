// The welcome email, sent from our own Gmail. Gmail's SMTP is a short chat over one connection, so no library is needed.
export const GMAIL = 'findable.support.app@gmail.com', SITE = 'https://findablesaves.com';
const CLIPS = [
  ['cook', 'Cook it', 'A recipe reel becomes ingredients and steps.'],
  ['train', 'Train with it', 'A gym reel becomes a workout with sets, reps and a rest timer.'],
  ['trip', 'Go there', 'A travel reel becomes a plan for each day.'],
];

export function letter(name: string, id: string) {
  // Anyone can type any name next to someone else's address, so only one plain word gets into our email: no links, no messages.
  const first = name.split(/\s/)[0], hi = /^[\p{L}\p{M}'’-]{1,20}$/u.test(first) ? `Hi ${first},` : 'Hi,';
  const stop = `${SITE}/join/bye.html?id=${id}`, media = `${SITE}/join/media/`;
  const say = [
    'Thanks for joining the Findable waitlist.',
    'You know the reel. You saved it, and now you can’t find it. I’m building Findable to fix that: type what you remember, and it brings up the one you saved. Then one button turns it into something you can use.',
  ], next = [
    'We plan to launch in March or April 2027. We’ll email you 7 days before, and again on the day.',
    'Want to try the app before launch? Reply with “iPhone” or “Android”. If you already told us on the website, there’s nothing to do.',
    'I’ve been a developer for 10 years, and I read every reply. Tell me about the one reel you never found again.',
  ], why = 'You got this because this address was typed in at findablesaves.com.', out = 'Not you, or changed your mind?';
  const p = (t: string) => `<p style="margin:0 0 16px">${t}</p>`, head = (t: string) => `<p style="margin:28px 0 12px;font-size:12px;font-weight:600;letter-spacing:.1em;text-transform:uppercase;color:#6e6e6e">${t}</p>`;
  return {
    subject: "You're on the waitlist. Your saved reels miss you.", // plain letters only: this line is sent as it is
    text: [hi, ...say, 'WHAT IT MAKES', ...CLIPS.map(([file, what, how]) => `${what}: ${how}\nWatch: ${media}${file}.mp4`), 'WHAT HAPPENS NEXT', ...next, 'Findable\n' + SITE, `${why} ${out} Stop these emails: ${stop}`].join('\n\n'),
    html: `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head><body style="margin:0;background:#fff"><div style="max-width:520px;margin:0 auto;padding:28px 24px 40px;font:16px/1.55 -apple-system,'Segoe UI',Roboto,Arial,sans-serif;color:#1a1a1a">`
      + `<p style="margin:0 0 28px;font-size:20px;font-weight:600;color:#000"><img src="${media}icon.png" width="30" height="30" alt="" style="vertical-align:middle;border-radius:8px;margin-right:10px">Findable</p>`
      + p(hi) + say.map(p).join('') + head('What it makes')
      + `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse">${CLIPS.map(([file, what, how]) => `<tr><td width="96" style="padding:12px 16px 12px 0;border-top:1px solid #dbdbdb"><a href="${media}${file}.mp4"><img src="${media}${file}.jpg" width="96" alt="${what}" style="display:block;border-radius:10px"></a></td><td style="padding:12px 0;border-top:1px solid #dbdbdb;font-size:15px;line-height:1.5"><b style="color:#000">${what}</b><br>${how}<br><a href="${media}${file}.mp4" style="color:#000">Watch the clip</a></td></tr>`).join('')}</table>`
      + head('What happens next') + next.map(p).join('')
      + `<p style="margin:28px 0 0;padding-top:16px;border-top:1px solid #dbdbdb;font-size:13px;color:#6e6e6e">${why} ${out} <a href="${stop}" style="color:#6e6e6e">Stop these emails</a>.</p></div></body></html>`,
  };
}

const bytes = (s: string) => new TextEncoder().encode(s), b64 = (s: string) => btoa(Array.from(bytes(s), b => String.fromCharCode(b)).join(''));

// `stop`: where Gmail's and Yahoo's own Unsubscribe button posts to.
export async function send(to: string, { subject, text, html }: ReturnType<typeof letter>, stop: string, pass: string) {
  let late: any;
  const conn = await Promise.race([Deno.connectTls({ hostname: 'smtp.gmail.com', port: 465 }), new Promise<never>((_, no) => { late = setTimeout(() => no(new Error('could not reach Gmail')), 10_000); })]).finally(() => clearTimeout(late));
  late = setTimeout(() => conn.close(), 20_000);
  try {
    const out = conn.writable.getWriter(), heard = conn.readable.getReader();
    let got = '';
    const say = async (line: string, want: string) => {
      if (line) await out.write(bytes(line + '\r\n'));
      let code;
      while (!(code = got.match(/^(\d{3}) .*\r\n/m)?.[1])) { const { value, done } = await heard.read(); if (done) throw new Error('Gmail hung up'); got += new TextDecoder().decode(value); }
      got = '';
      if (code !== want) throw new Error(`Gmail said ${code}, not ${want}`); // never its words: they can hold the address
    };
    const part = (type: string, body: string) => `--findable\r\nContent-Type: ${type}; charset=utf-8\r\nContent-Transfer-Encoding: base64\r\n\r\n${b64(body).replace(/.{76}/g, '$&\r\n')}\r\n`;
    await say('', '220');
    await say('EHLO findablesaves.com', '250');
    await say('AUTH PLAIN ' + b64(`\0${GMAIL}\0${pass.replace(/\s/g, '')}`), '235'); // 535: the app password is wrong or was removed
    await say(`MAIL FROM:<${GMAIL}>`, '250');
    await say(`RCPT TO:<${to}>`, '250');
    await say('DATA', '354');
    await say([`From: Findable <${GMAIL}>`, `To: <${to}>`, `Subject: ${subject}`, `Date: ${new Date().toUTCString().replace('GMT', '+0000')}`, `List-Unsubscribe: <${stop}>`, 'List-Unsubscribe-Post: List-Unsubscribe=One-Click', 'MIME-Version: 1.0', 'Content-Type: multipart/alternative; boundary=findable', '', part('text/plain', text) + part('text/html', html) + '--findable--', '.'].join('\r\n'), '250');
    await out.write(bytes('QUIT\r\n')).catch(() => {});
  } finally { clearTimeout(late); try { conn.close(); } catch { /* closed already */ } }
}
