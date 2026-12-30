# Browser test of the whole flow (desktop + phone): bash tools/run.sh tools/ui-test.py
import json, time, urllib.request
from playwright.sync_api import sync_playwright
U = 'http://localhost:3920'; MK = 'http://localhost:4701'; D = '/tmp/tydocs/'; F = []
def ok(c, m):
    print(('PASS ' if c else 'FAIL ') + m)
    if not c: F.append(m)
def mock(p, b=None):
    r = urllib.request.Request(MK + p, data=json.dumps(b).encode() if b is not None else None, method='POST' if b is not None else 'GET'); return json.load(urllib.request.urlopen(r))
errs = []
def page(b, w, h):
    ctx = b.new_context(viewport={'width': w, 'height': h}); pg = ctx.new_page()
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.route('**/*', lambda r: r.abort() if any(x in r.request.url for x in ['fonts.g', 'saintmichael-apps', 'example.com', 'checkout.example']) else r.continue_())
    return pg
def noscroll(pg, w, name): ok(pg.evaluate('document.documentElement.scrollWidth') <= w + 1, f'{name} {w}px: no sideways scroll')
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path='/usr/bin/google-chrome')
    # ---- seller signs up and is verified (desktop) ----
    pg = page(b, 1280, 900); pg.goto(U + '/'); pg.wait_for_selector('.hero h1')
    ok('Nobody else can sell here' in pg.inner_text('h1') and pg.locator('.stamp').count() == 1, 'home: hero and verified-seller panel')
    ok('first sellers are joining' in pg.inner_text('#view'), 'home: empty state invites sellers'); pg.screenshot(path='/tmp/ty-home.png', full_page=True); noscroll(pg, 1280, 'home')
    pg.click('a.sellbtn'); pg.wait_for_selector('.sellhero'); ok('Certificate of Incorporation' in pg.inner_text('.sellhero'), 'sell page lists what you need'); pg.screenshot(path='/tmp/ty-sell.png', full_page=True)
    pg.click('.sellhero a.btn.vis'); pg.wait_for_selector('#af')
    pg.goto(U + '/register?next=/sell'); pg.wait_for_selector('#an')
    pg.fill('#an', 'Amelia Penrose'); pg.fill('#ae', 'amelia@harbour.uk'); pg.fill('#ap', 'password123'); pg.click('#af button'); pg.wait_for_selector('#cq')
    pg.fill('#cq', 'harbour'); pg.click('#cfind'); pg.wait_for_selector('#cres button[data-no]'); ok('HARBOUR POTTERY LTD' in pg.inner_text('#cres'), 'company search by name')
    pg.click('#cres button[data-no]'); pg.wait_for_selector('#ln'); pg.fill('#sn', 'Harbour Pottery'); pg.click('#cf button'); pg.wait_for_selector('#drop')
    ok('is listed as director' in pg.inner_text('.co-card'), 'company card: name matched to a director'); pg.screenshot(path='/tmp/ty-doc.png', full_page=True)
    mock('/mock/vision', {'companyNumber': '12345678', 'companyName': 'HARBOUR POTTERY LTD', 'date': '3rd March 2019', 'aiGenerated': False, 'genuine': True, 'confidence': 93, 'signs': []})
    n0 = mock('/mock/visioncalls')['n']
    pg.set_input_files('#df', D + 'good.pdf'); ok('good.pdf' in pg.inner_text('#dname'), 'document chosen'); pg.click('#dgo')
    pg.wait_for_selector('.checks', timeout=30000); t = pg.inner_text('#view')
    ok("You're verified" in t, 'document checked: verified'); ok(mock('/mock/visioncalls')['n'] == n0 + 1, 'the PDF page was drawn in the browser and sent to the AI')
    ok(pg.locator('.checks li.ok').count() >= 7 and pg.locator('.checks li.fail').count() == 0, 'all checks shown as passed'); pg.screenshot(path='/tmp/ty-verified.png', full_page=True)
    # add a listing with photos
    pg.click('text=Add your first listing'); pg.wait_for_selector('#pt')
    pg.set_input_files('#pi', [D + 'photo.png', D + 'photo.png']); pg.wait_for_function("document.querySelectorAll('#imgs .im').length==2")
    ok(pg.locator('#imgs .im').count() == 2, 'two photos uploaded')
    pg.fill('#pt', 'Blue stoneware mug 350ml'); pg.fill('#pp', '8.50'); pg.fill('#pq', '20'); pg.select_option('#pc', 'Home & Garden'); pg.fill('#ps', 'MUG1'); pg.fill('#pd', 'Hand glazed.\nDishwasher safe.')
    pg.click('#another'); pg.wait_for_function("document.querySelector('#pt') && document.querySelector('#pt').value==''"); ok(True, 'publish and add another clears the form')
    pg.set_input_files('#pi', D + 'photo.png'); pg.wait_for_selector('#imgs .im'); pg.fill('#pt', 'Coaster set of 4'); pg.fill('#pp', '5'); pg.fill('#pq', '50'); pg.fill('#ps', 'COAST4'); pg.click('#pf button.go'); pg.wait_for_selector('tr[data-id]')
    ok(pg.locator('tr[data-id]').count() == 2, 'listings table has 2'); pg.screenshot(path='/tmp/ty-listings.png', full_page=True)
    pg.fill('tr[data-id] .iq >> nth=0', '15'); pg.press('tr[data-id] .iq >> nth=0', 'Tab'); pg.wait_for_function("document.querySelector('#toast').textContent=='Saved'"); ok(True, 'stock edited inline')
    # bulk upload
    pg.goto(U + '/sell/bulk'); pg.wait_for_selector('#bdrop')
    open('/tmp/ty-bulk.csv', 'w').write('sku,title,price,quantity,category,image1\nPLAT1,Serving platter,50.00,3,Home & Garden,https://example.com/p.jpg\nBOWL1,Small bowl,6.00,30,Home & Garden,https://example.com/b.jpg\nBAD1,No price,,3,Home & Garden,https://example.com/x.jpg\n')
    pg.set_input_files('#bf', '/tmp/ty-bulk.csv'); pg.wait_for_selector('#bgo'); t = pg.inner_text('#bres'); ok('2 new' in t.replace('\n', ' ') and 'No price' not in t and 'price must be' in t, 'bulk check shows 2 new and the bad row'); pg.screenshot(path='/tmp/ty-bulk.png', full_page=True)
    pg.click('#bgo'); pg.wait_for_selector('text=Done.'); ok('2 added' in pg.inner_text('#bres'), 'bulk published')
    pg.goto(U + '/sell'); pg.wait_for_selector('.stats'); ok('4' in pg.inner_text('.stats'), 'hub shows live listings'); pg.screenshot(path='/tmp/ty-hub.png', full_page=True)
    seller = pg
    # ---- buyer on a phone ----
    ph = page(b, 390, 844); ph.goto(U + '/'); ph.wait_for_selector('.pgrid .pc'); ok(ph.locator('.pgrid .pc').count() == 4, 'phone home: 4 new items'); noscroll(ph, 390, 'home'); ph.screenshot(path='/tmp/ty-phone-home.png', full_page=True)
    ph.fill('#tq', 'mug'); ph.press('#tq', 'Enter'); ph.wait_for_selector('.pgrid .pc'); ok(ph.locator('.pgrid .pc').count() == 1, 'search mug'); noscroll(ph, 390, 'search')
    ph.click('.pgrid .pc'); ph.wait_for_selector('#add'); t = ph.inner_text('#view'); ok('HARBOUR POTTERY LTD' in t and '12345678' in t and 'Verified UK business' in t and '£5.00 shipping' in t, 'product page: verified company + flat shipping'); noscroll(ph, 390, 'product'); ph.screenshot(path='/tmp/ty-phone-product.png', full_page=True)
    ph.fill('#q', '2'); ph.click('#add'); ph.wait_for_selector('#toast.on')
    ph.click('text=Visit shop >> nth=0'); ph.wait_for_url('**/store/**'); ph.wait_for_function("document.querySelector('#view h1') && /Harbour/.test(document.querySelector('#view h1').textContent) && document.querySelectorAll('.pgrid .pc').length>0"); ok(ph.locator('.pgrid .pc').count() == 4, 'store page lists 4')
    ph.goto(U + '/search?q=platter'); ph.wait_for_selector('.pgrid .pc'); ph.click('.pgrid .pc'); ph.wait_for_selector('#buy'); ph.click('#buy'); ph.wait_for_selector('.sum')
    t = ph.inner_text('.sum'); ok('£67.00' in t and '£5.00' in t and '£72.00' in t, 'basket: £17 + £50 items, one £5 shipping = £72'); ok(ph.locator('.parcel').count() == 1, 'one parcel for one shop'); noscroll(ph, 390, 'basket'); ph.screenshot(path='/tmp/ty-phone-basket.png', full_page=True)
    ph.click('#co'); ph.wait_for_selector('#ae'); ph.goto(U + '/register?next=/basket'); ph.wait_for_selector('#an'); ph.fill('#an', 'Sam Buyer'); ph.fill('#ae', 'sam@buyer.uk'); ph.fill('#ap', 'password123'); ph.click('#af button'); ph.wait_for_selector('#co')
    with ph.expect_request(lambda r: 'checkout.example' in r.url): ph.click('#co')
    sess = list(mock('/mock/sessions').values())[-1]; oid = sess['metadata']['order']
    ok(sum(1 for l in sess['lines'] if l['name'].startswith('Shipping from')) == 1 and sess['amount_total'] == 7200, 'Stripe gets one £5 shipping line, total £72')
    ph.goto(U + '/orders/' + oid + '?paid=1'); ph.wait_for_selector('.parcel'); t = ph.inner_text('#view'); ok('Paid' in t and 'Being packed' in t and 'SW1A 2AA' in t, 'order page after payment')
    ok(ph.evaluate("JSON.parse(localStorage.getItem('ty_bag')||'[]').length") == 0, 'basket emptied after paying'); noscroll(ph, 390, 'order'); ph.screenshot(path='/tmp/ty-phone-order.png', full_page=True)
    # ---- seller sends it ----
    seller.goto(U + '/sell/orders'); seller.wait_for_selector('.disp'); ok('Sam Buyer' in seller.inner_text('.parcel') and '10 Downing Street' in seller.inner_text('.parcel'), 'seller sees the address')
    seller.fill('.disp .ca', 'Royal Mail'); seller.fill('.disp .tr', 'AB123456789GB'); seller.click('.disp button'); seller.wait_for_selector('.parcel .ok-t'); ok('AB123456789GB' in seller.inner_text('.parcel'), 'marked as sent with tracking')
    ph.reload(); ph.wait_for_selector('.parcel'); ok('AB123456789GB' in ph.inner_text('.parcel'), 'buyer sees the tracking number')
    seller.goto(U + '/sell'); seller.wait_for_selector('#po'); ok(not seller.locator('#po').is_disabled() and '£72.00' in seller.inner_text('#po'), 'payout button shows £72 (items + shipping)')
    # ---- a phone seller sees the sell page fine ----
    ph.goto(U + '/sell/start'); ph.wait_for_selector('.sellhero'); noscroll(ph, 390, 'sell page'); ph.screenshot(path='/tmp/ty-phone-sell.png', full_page=True)
    ph.goto(U + '/help'); ph.wait_for_selector('#verify'); ok('£5.00' in ph.inner_text('.help') and 'Companies House' in ph.inner_text('.help'), 'help page explains shipping and checks')
    ok(not errs, f'no page errors {errs}')
    b.close()
print(len(F), 'failed')
