// Checks a seller's company registration document (usually the Certificate of Incorporation from Companies House).
// 1. The file is what it says it is (real PDF / JPEG / PNG / WebP, not too small or too big).
// 2. Its metadata: AI-image provenance (C2PA / "trained algorithmic media"), AI tool names, image editors, PDF edited later.
// 3. Its text (read from the PDF itself, or by the AI from the picture) must show the same company number, name and
//    incorporation date as the Companies House record, and the wording of a real certificate.
// 4. The AI (MiniMax, which can look at images) looks at the page for signs of being made by AI or edited.
// The result is "approved", "review" (a person looks at it) or "rejected", with every check listed.
const CH = require('./ch');

const AI_MARKS = [/c2pa/i, /jumbf/i, /trainedAlgorithmicMedia/i, /compositeWithTrainedAlgorithmicMedia/i, /\bmidjourney\b/i, /\bdall[-·. ]?e\b/i, /\bopenai\b/i, /stable[ -]?diffusion/i, /\bfirefly\b/i, /\bimagen\b/i, /gpt-4o/i, /\bchatgpt\b/i, /\bgemini\b/i, /leonardo\.ai/i, /\bideogram\b/i, /\bflux\.1\b/i, /\bnano banana\b/i, /\bgrok\b/i, /\bsora\b/i, /\brecraft\b/i];
const EDIT_MARKS = [/photoshop/i, /\bgimp\b/i, /\bcanva\b/i, /\bpixelmator\b/i, /\bphotopea\b/i, /\baffinity\b/i, /\bpaint\.net\b/i, /pdfescape/i, /sejda/i, /\bpdf ?filler\b/i, /\bdocfly\b/i, /\bfoxit phantom/i, /inkscape/i, /\bcorel/i, /\bpicsart\b/i, /\bfotor\b/i];
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];

function kind(buf) {
  if (buf.slice(0, 5).toString('latin1') === '%PDF-') return 'pdf';
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buf.slice(0, 4).toString('latin1') === 'RIFF' && buf.slice(8, 12).toString('latin1') === 'WEBP') return 'webp';
  return null;
}
// Text that sits in a file's metadata: XMP packets, EXIF/PNG text chunks, PDF info. A scan of printable runs is enough to find tool names.
function metaText(buf) {
  const s = buf.toString('latin1'); let out = '';
  const xmp = s.match(/<x:xmpmeta[\s\S]*?<\/x:xmpmeta>/g); if (xmp) out += xmp.join('\n');
  for (const m of s.matchAll(/\/(Producer|Creator|Author|Title)\s*\(([^)]{1,200})\)/g)) out += `\n${m[1]}: ${m[2]}`;
  for (const m of s.matchAll(/(tEXt|iTXt|zTXt)([\x20-\x7e]{1,80})\x00/g)) out += '\n' + m[2];
  const head = s.slice(0, 65536) + s.slice(-16384); for (const m of head.matchAll(/[\x20-\x7e]{6,}/g)) out += '\n' + m[0];
  if (/c2pa|jumb/i.test(s)) out += '\nc2pa';
  return out;
}
async function pdfInfo(buf) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const doc = await pdfjs.getDocument({ data: new Uint8Array(buf), isEvalSupported: false, useSystemFonts: false, disableFontFace: true, verbosity: 0 }).promise;
  let text = ''; for (let i = 1; i <= Math.min(doc.numPages, 3); i++) { const c = await (await doc.getPage(i)).getTextContent(); text += c.items.map(x => x.str).join(' ') + '\n'; }
  const m = await doc.getMetadata().catch(() => ({})), info = (m && m.info) || {};
  const pd = s => { const x = String(s || '').match(/D:(\d{4})(\d{2})(\d{2})/); return x ? Date.UTC(+x[1], +x[2] - 1, +x[3]) : 0; };
  return { pages: doc.numPages, text: text.replace(/\s+/g, ' ').trim(), producer: String(info.Producer || ''), creator: String(info.Creator || ''), created: pd(info.CreationDate), modified: pd(info.ModDate) };
}
// "1st January 2020", "01/01/2020", "2020-01-01" -> "2020-01-01"
function dates(text) {
  const out = new Set(), t = String(text || '').toLowerCase();
  for (const m of t.matchAll(/\b(\d{1,2})(?:st|nd|rd|th)?\s+(?:of\s+)?(january|february|march|april|may|june|july|august|september|october|november|december)\s*,?\s+(\d{4})\b/g)) out.add(`${m[3]}-${String(MONTHS.indexOf(m[2]) + 1).padStart(2, '0')}-${m[1].padStart(2, '0')}`);
  for (const m of t.matchAll(/\b(\d{1,2})[\/.](\d{1,2})[\/.](\d{4})\b/g)) out.add(`${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`);
  for (const m of t.matchAll(/\b(\d{4})-(\d{2})-(\d{2})\b/g)) out.add(m[0]);
  return [...out];
}
const numbersIn = t => [...new Set([...String(t || '').toUpperCase().matchAll(/\b([A-Z]{2}\d{6}|\d{7,8})\b/g)].map(m => CH.normNo(m[1])))];

const VISION_PROMPT = `You check UK company registration documents for an online marketplace. Look at this page closely.
It should be a document from Companies House, normally a "Certificate of Incorporation" (it says the Registrar of Companies certifies the company is incorporated, shows the company number, the company name, and "Given at Companies House" with a date and place). A "Certificate of Incorporation on Change of Name" is also fine.
Read what it says and judge whether it is a genuine scan, photo or PDF of a real document, or whether it looks made or changed with AI or an editor.
Signs of AI or editing: garbled or misspelt words, letters that melt into each other, mixed or uneven fonts, text that is not straight, numbers in a different font or size, odd or smudged seal/crest, made-up official wording, wrong layout for a Companies House certificate, pasted-in blocks, background that does not match around text, too-perfect or plastic look of a photo.
Reply ONLY with JSON:
{"docType": "certificate of incorporation | change of name | other Companies House document | not a company document",
 "companyName": "as written", "companyNumber": "as written", "date": "date the certificate was given, as written",
 "text": "all the readable text, up to 1200 characters",
 "aiGenerated": true/false, "edited": true/false, "genuine": true/false, "confidence": 0-100,
 "signs": ["short notes on anything suspicious, or empty"]}`;
// today's date goes in the prompt, so a certificate given this month is not taken for one from the future
const visionPrompt = (d = new Date()) => VISION_PROMPT + `\nToday's date is ${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/London' })}. A certificate dated today or earlier is not from the future.`;

// ai(messages) -> string; image: data URL of page 1 (from the PDF or the photo)
async function check({ buf, name, image, record, person, ai }) {
  const checks = [], add = (k, state, text) => checks.push({ k, state, text }); // state: ok | warn | fail
  const k = kind(buf); let text = '', pdf = null;
  if (!k) { add('file', 'fail', 'The file is not a PDF, JPEG, PNG or WebP.'); return finish(checks); }
  if (buf.length < 8000) add('file', 'warn', 'The file is very small for a scan or certificate.'); else add('file', 'ok', `A real ${k.toUpperCase()} file (${Math.round(buf.length / 1024)} KB).`);
  // metadata
  const meta = metaText(buf), ai1 = AI_MARKS.find(r => r.test(meta)), ed = EDIT_MARKS.find(r => r.test(meta));
  if (ai1) add('metadata', 'fail', `The file's own data says it was made with an AI tool (${meta.match(ai1)[0]}).`);
  else if (ed) add('metadata', 'warn', `The file was saved by an editing program (${meta.match(ed)[0]}).`);
  else add('metadata', 'ok', 'No AI or editing program in the file\'s data.');
  if (k === 'pdf') {
    try { pdf = await pdfInfo(buf); text = pdf.text;
      const tool = pdf.producer + ' ' + pdf.creator, a2 = AI_MARKS.find(r => r.test(tool)), e2 = EDIT_MARKS.find(r => r.test(tool)), mi = checks.findIndex(c => c.k === 'metadata');
      if (a2 && checks[mi].state !== 'fail') checks[mi] = { k: 'metadata', state: 'fail', text: `The PDF says it was made with an AI tool (${tool.match(a2)[0]}).` };
      else if (e2 && checks[mi].state === 'ok') checks[mi] = { k: 'metadata', state: 'warn', text: `The PDF was made with an editing program (${tool.match(e2)[0]}).` };
      if (pdf.modified && pdf.created && pdf.modified - pdf.created > 7 * 864e5) add('pdf-dates', 'warn', 'The PDF was changed more than a week after it was made.');
      if (pdf.pages > 4) add('pdf-pages', 'warn', `The PDF has ${pdf.pages} pages; a certificate has 1.`);
    } catch (e) { add('pdf', 'fail', 'The PDF could not be opened.'); }
  }
  // the AI looks at the page
  let v = null;
  if (image && ai) {
    try { const t = await ai([{ role: 'user', content: [{ type: 'text', text: visionPrompt() }, { type: 'image_url', image_url: { url: image } }] }], 8000);
      const m = t.match(/\{[\s\S]*\}/); v = m ? JSON.parse(m[0]) : null; if (!v) console.error('vision: no JSON in', t.slice(0, 300)); } catch (e) { console.error('vision failed:', e.message); v = null; }
  }
  if (!v) add('ai-look', 'warn', 'The AI could not look at the page, so a person will check it.');
  else {
    const conf = +v.confidence || 0, signs = (v.signs || []).filter(Boolean).slice(0, 5).map(s => String(s).slice(0, 160));
    if (v.aiGenerated && conf >= 60) add('ai-look', 'fail', 'The AI thinks this page was made with AI' + (signs.length ? ': ' + signs.join('; ') : '.'));
    else if (v.aiGenerated || v.edited || v.genuine === false) add('ai-look', 'warn', 'The AI saw signs of editing or AI' + (signs.length ? ': ' + signs.join('; ') : '.'));
    else add('ai-look', 'ok', `The AI found no signs of AI or editing (${conf}% sure).`);
    if (/not a company/i.test(v.docType || '')) add('doc-type', 'fail', 'This does not look like a company registration document.');
    if (!text || text.length < 40) text = String(v.text || '') + ' ' + [v.companyName, v.companyNumber, v.date].filter(Boolean).join(' ');
  }
  // compare with Companies House
  const T = text.toUpperCase();
  if (!text || text.length < 30) add('text', 'warn', 'Could not read enough text from the document.');
  else {
    const nums = numbersIn(T).concat(v && v.companyNumber ? [CH.normNo(v.companyNumber)] : []);
    if (nums.includes(record.number)) add('number', 'ok', `Company number ${record.number} is on the document.`);
    else if (nums.length) add('number', 'fail', `The document shows company number ${nums[0]}, not ${record.number}.`);
    else add('number', 'warn', 'No company number found on the document.');
    const nn = CH.normName(record.name), seen = CH.normName(T);
    if (nn && seen.includes(nn)) add('name', 'ok', `Company name "${record.name}" is on the document.`);
    else if (v && v.companyName && CH.normName(v.companyName) === nn) add('name', 'ok', `Company name "${record.name}" is on the document.`);
    else add('name', 'warn', `Could not find the name "${record.name}" on the document (it may have changed name since).`);
    const ds = dates(text + ' ' + ((v && v.date) || ''));
    if (record.created && ds.includes(record.created)) add('date', 'ok', `Incorporation date ${record.created} matches.`);
    else if (record.created && ds.length && /incorporat/i.test(text) && !/change of name/i.test(text)) add('date', 'warn', `The date on the document does not match the incorporation date (${record.created}).`);
    const official = [/registrar of companies/i, /companies house/i, /incorporat/i, /companies act/i].filter(r => r.test(text)).length;
    if (official >= 3) add('wording', 'ok', 'The wording matches a Companies House certificate.');
    else add('wording', 'warn', 'The usual Companies House wording is missing.');
  }
  if (person) add('person', 'ok', `${person.name} is listed at Companies House (${person.role}).`);
  else if (person === false) add('person', 'warn', 'The seller\'s name is not one of the company\'s directors, secretaries or owners at Companies House.');
  return finish(checks);
}
function finish(checks) {
  const fail = checks.filter(c => c.state === 'fail'), warn = checks.filter(c => c.state === 'warn');
  const result = fail.length ? 'rejected' : warn.length ? 'review' : 'approved';
  return { result, checks, at: Date.now() };
}
module.exports = { check, kind, metaText, dates, numbersIn };
