// Reads CSV (comma or semicolon) and tab-delimited text (like Amazon's flat files), with quoted fields and a header row.
function parse(text) {
  text = String(text).replace(/^\uFEFF/, ''); const first = text.split(/\r?\n/, 1)[0] || '';
  const sep = first.includes('\t') ? '\t' : (first.split(';').length > first.split(',').length ? ';' : ',');
  const rows = []; let row = [], f = '', q = false;
  for (let i = 0; i < text.length; i++) { const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; continue; }
    if (c === '"' && f === '') q = true; else if (c === sep) { row.push(f); f = ''; } else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(f); rows.push(row); row = []; f = ''; } else f += c; }
  if (f !== '' || row.length) { row.push(f); rows.push(row); }
  return rows.filter(r => r.some(x => String(x).trim() !== ''));
}
// Header names people use (ours, Amazon's, eBay's) -> our field
const ALIAS = { sku: ['sku', 'item_sku', 'seller_sku', 'custom label', 'custom label (sku)', 'customlabel'], title: ['title', 'item_name', 'product name', 'name', 'product_name'],
  description: ['description', 'product_description', 'desc'], price: ['price', 'standard_price', 'start price', 'startprice', 'price_gbp', 'price (gbp)'], quantity: ['quantity', 'qty', 'stock'],
  category: ['category', 'item_type', 'product_type'], condition: ['condition', 'condition_type', 'item_condition', 'conditionid'], brand: ['brand', 'brand_name', 'manufacturer'],
  image1: ['image1', 'image_url1', 'main_image_url', 'image_url', 'picurl', 'image'], image2: ['image2', 'image_url2', 'other_image_url1'], image3: ['image3', 'image_url3', 'other_image_url2'],
  image4: ['image4', 'image_url4', 'other_image_url3'], status: ['status', 'update_delete', 'action'] };
function mapHeader(h) { const k = String(h).trim().toLowerCase().replace(/^\*/, ''); for (const [f, a] of Object.entries(ALIAS)) if (a.includes(k)) return f; return null; }
function records(text) {
  const rows = parse(text); if (!rows.length) return { cols: [], items: [] };
  // Amazon templates have 2 title rows above the real header: use the first row that names a sku and a price
  let h = 0, best = -1; rows.slice(0, 6).forEach((r, i) => { const m = r.map(mapHeader), n = new Set(m.filter(Boolean)).size; if (m.includes('sku') && n > best) { best = n; h = i; } });
  const cols = rows[h].map(mapHeader); const items = rows.slice(h + 1).map((r, i) => { const o = { _row: h + i + 2 }; cols.forEach((c, j) => { if (c && r[j] != null && String(r[j]).trim() !== '') o[c] = String(r[j]).trim(); }); return o; });
  return { cols: cols.filter(Boolean), items };
}
const TEMPLATE = 'sku,title,description,price,quantity,category,condition,brand,image1,image2,image3,image4\r\n' +
  'MUG-BLUE-01,Blue stoneware mug 350ml,"Hand-glazed stoneware mug. Dishwasher safe.",8.50,40,Home & Garden,new,Harbour Pottery,https://example.com/mug-blue.jpg,,,\r\n' +
  'TSHIRT-M-BLK,Organic cotton T-shirt black M,"Heavyweight organic cotton, made in the UK.",18.00,25,Clothing,new,Northline,https://example.com/tee-black.jpg,https://example.com/tee-back.jpg,,\r\n';
module.exports = { parse, records, TEMPLATE };
