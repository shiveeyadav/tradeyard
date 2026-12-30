// Makes test documents in /tmp/tydocs: a certificate PDF like the Companies House one, one for the wrong company,
// a PNG with AI provenance data (C2PA / trainedAlgorithmicMedia), and a PDF made with an editor.
const { PDFDocument, StandardFonts, rgb } = require('pdf-lib'), fs = require('fs'), zlib = require('zlib');
const out = '/tmp/tydocs'; fs.mkdirSync(out, { recursive: true });
async function cert(file, name, no, date, producer) {
  const d = await PDFDocument.create(), p = d.addPage([595, 842]), f = await d.embedFont(StandardFonts.TimesRoman), b = await d.embedFont(StandardFonts.TimesRomanBold);
  const t = (s, y, font = f, size = 12) => p.drawText(s, { x: 297 - font.widthOfTextAtSize(s, size) / 2, y, size, font, color: rgb(0, 0, 0) });
  t('CERTIFICATE OF INCORPORATION', 720, b, 18); t('OF A PRIVATE LIMITED COMPANY', 698, b, 14); t('Company Number ' + no, 650, b, 13);
  t('The Registrar of Companies for England and Wales, hereby certifies that', 600); t(name, 575, b, 15); t('is this day incorporated under the Companies Act 2006 as a private company,', 550);
  t('that the company is limited by shares, and the situation of its registered office is in England and Wales', 532); t('Given at Companies House, Cardiff, on ' + date, 480);
  for (let i = 0; i < 400; i++) p.drawCircle({ x: 60 + (i * 37) % 480, y: 120 + (i * 53) % 260, size: 1 + (i % 3), color: rgb(0.85, 0.87, 0.9) });
  d.setProducer(producer || 'Companies House'); d.setCreator(producer || 'Companies House'); d.setCreationDate(new Date('2019-03-03')); d.setModificationDate(new Date('2019-03-03'));
  fs.writeFileSync(out + '/' + file, await d.save({ useObjectStreams: false }));
}
function png(file, extra) { // a 300x200 grey PNG, with an iTXt chunk of extra data
  const crc = b => { let c, t = []; for (let n = 0; n < 256; n++) { c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } c = 0xffffffff; for (const x of b) c = t[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => { const l = Buffer.alloc(4); l.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]), c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const W = 300, H = 200, ih = Buffer.alloc(13); ih.writeUInt32BE(W, 0); ih.writeUInt32BE(H, 4); ih[8] = 8; ih[9] = 2;
  const raw = Buffer.alloc((W * 3 + 1) * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) raw.fill((x * y + x) % 255, y * (W * 3 + 1) + 1 + x * 3, y * (W * 3 + 1) + 4 + x * 3);
  const parts = [Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ih)]; if (extra) parts.push(chunk('iTXt', Buffer.from('XML:com.adobe.xmp\0\0\0\0\0' + extra)));
  parts.push(chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))); fs.writeFileSync(out + '/' + file, Buffer.concat(parts));
}
(async () => {
  await cert('good.pdf', 'HARBOUR POTTERY LTD', '12345678', '3rd March 2019');
  await cert('wrong.pdf', 'SOMEONE ELSE LTD', '99999999', '1st January 2020');
  await cert('canva.pdf', 'HARBOUR POTTERY LTD', '12345678', '3rd March 2019', 'Canva');
  png('ai.png', '<x:xmpmeta><rdf:Description Iptc4xmpExt:DigitalSourceType="http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia" xmp:CreatorTool="DALL-E"/></x:xmpmeta>');
  png('photo.png'); fs.writeFileSync(out + '/notadoc.txt', 'hello');
  console.log(fs.readdirSync(out));
})();
