# Tradeyard

An online marketplace like eBay for the UK. Anyone can buy. Only **verified UK registered companies** can sell.

## How sellers are verified
1. **Companies House check.** The seller enters a company number, or searches by name. The company must exist and be **active**. A company can have only one seller account.
2. **Person check.** The seller's name must match one of the company's current directors, secretaries or people with significant control, as listed at Companies House. If it doesn't match, a person reviews the account.
3. **Document check.** The seller uploads their company registration document, usually the Certificate of Incorporation. `lib/verify.js` then checks:
   - **The file itself.** It must really be a PDF, JPG, PNG or WebP.
   - **AI metadata.** Embedded data (C2PA, IPTC "trainedAlgorithmicMedia", or AI tool names such as DALL-E, Midjourney or Firefly) means the document is **rejected**.
   - **Editing software.** Signs of an editor (Photoshop, Canva, GIMP, PDF editors) send it to **review**. So does a PDF that was modified long after it was created.
   - **Text against Companies House.** The text comes from the PDF itself, or is read by the AI from a photo. The company number must match, or the document is rejected. The name and incorporation date must match, and the official certificate wording must be present.
   - **MiniMax vision check** (`MiniMax-M3.1-Flash`, which accepts images). It looks at page 1 for signs of AI generation or editing. For PDFs, the browser draws page 1 with pdf.js.
4. **Result.** Every check passing means **approved** automatically. Any warning means **review**: an admin is e-mailed and sees all the checks and the document at `/admin`. Any failure means **rejected**, and the seller can upload another document.

## Shipping
The buyer pays a **flat £5 per seller per order**, whatever they buy from that seller. £5 of items from one shop costs £5 shipping, and so does £50 of items from the same shop. Two shops in one order cost £10 shipping. The shipping goes to the seller. Change the amount with `SHIPPING_GBP`.

## Listing products
- **One by one:** photos (up to 8), title, price, stock, category, condition, SKU, brand and description.
- **Bulk:** upload a CSV or tab-delimited file of up to 5,000 rows. The seller sees a check first, with errors by row, then publishes.
  - A row with an existing SKU updates that listing.
  - `status=delete` removes a listing.
  - Amazon flat-file headers (`item_sku`, `item_name`, `standard_price`, `main_image_url`…) and eBay headers (`Custom label`, `Title`, `Start price`…) work as they are.
  - A template is available to download, and a seller can export all their listings as a CSV.

## Orders and money
- Buyers pay through Stripe Checkout, with UK addresses only. Each seller's shipping is its own line on the payment.
- Each seller gets an e-mail for each order and sees only their own part of it. They mark it as sent with a tracking number, and the buyer is e-mailed.
- A seller's balance is the items plus shipping from the orders they have sent, minus `PLATFORM_FEE` (0 by default). Sellers ask for a payout, and an admin marks it paid. Stripe Connect for automatic payouts is a later step.

## Settings
| Variable | What it does |
|---|---|
| `PUBLIC_URL` | e.g. `https://tradeyard.shipvolta.com` |
| `DATA_DIR` | persistent disk, e.g. `/data` |
| `CH_API_KEY` | Companies House API key (free; sign up at developer.company-information.service.gov.uk). Needed for sellers. |
| `MINIMAX_API_KEY` | document checks with AI (`MINIMAX_MODEL`, default `MiniMax-M3.1-Flash`) |
| `STRIPE_SECRET_KEY` | payments |
| `RESEND_API_KEY`, `MAIL_FROM` | e-mails |
| `ADMIN_EMAILS` | comma list of admins (review queue, payouts) |
| `SHIPPING_GBP` | flat shipping per seller per order (default 5) |
| `PLATFORM_FEE` | share kept from each sale, e.g. `0.08` (default 0) |

## Tests
These use fake versions of Companies House, MiniMax, Stripe and Resend (`tools/mocks.js`). Test documents are made by `tools/make-docs.js`.

```
bash tools/run.sh                    # API: 98 checks
bash tools/run.sh tools/ui-test.py   # browser, desktop + phone: 40 checks
```
