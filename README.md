# Pika Rescue — Community Treatment Portal

A minimalist, mobile-friendly, zero-dependency static portal tracking Pika's rescue, ongoing treatment, costs/invoices, and updates.

## How to update the portal

Everything displayed on the site lives in a single Markdown file: **[`data.md`](./data.md)**. Edit it directly on GitHub (even from mobile) or locally — no build step required.

### 1. Update status or boarding dates
Edit the top block of `data.md`:

```yaml
status: Hospitalized — Ongoing Care
status_tone: urgent   # urgent (amber) | stable (green) | info (neutral)
boarding_until: 2026-12-27
last_updated: 2026-12-25 · 11:30 IST
```

### 2. Update the treatment plan
Toggle checkboxes under `## Treatment Plan`:
- `- [x]` → **Done**
- `- [~]` → **In progress**
- `- [ ]` → **Upcoming**

### 3. Add lab reports, X-rays, or invoices (organized by `YYYYMMDD`)
- **Lab reports & X-rays:** Drop PDFs or images into `reports/YYYYMMDD/` (for example `reports/20261224/cbc.pdf`) and add rows under `## Medical Reports` in `data.md` (the section automatically appears on the page once it has at least one row):

```markdown
| Date | Report | Notes | Link |
| --- | --- | --- | --- |
| 2026-12-24 | CBC & Blood Work | Vetic Hospital, Domlur | [View PDF](./reports/20261224/cbc.pdf) |
```

- **Cost invoices:** Drop receipt PDFs or photos into `invoices/YYYYMMDD/` (for example `invoices/20261224/vetic-admission.pdf`) and append a row under `## Costs & Invoices`:

```markdown
| 2026-12-25 | Extended boarding & meds — Vetic Domlur | 4500 | [Receipt](./invoices/20261225/vetic-invoice.pdf) |
```

- **Community contributions:** Drop redacted payment receipts into `contributions/YYYYMMDD/` and append a row under `## Community Contributions`:

```markdown
| 2026-12-25 | **Nimisha** — Contribution toward treatment (UPI) | 3000 | [Receipt](./contributions/20261225/nimisha-3000.jpg) |
```

Both running totals (Spent So Far and Community Support) recalculate automatically in the top summary and table footers. Note: before uploading PDFs or receipts to a public portal, double-check that personal phone numbers, UPI IDs, or home addresses are redacted.

### 4. Add video clips
Drop a web-ready `.mp4` into `media/videos/` (optionally with a `.jpg` poster thumbnail) and add a row under `## Videos` in `data.md`:

```markdown
| 2026-12-25 | Morning check-in (0:15) | Pika eating wet food | ./media/videos/dec25.mp4 | ./media/videos/dec25-poster.jpg |
```

### 5. Add a chronological update
Prepend a new `###` entry under `## Updates Log`:

```markdown
### 2026-12-25 · 11:30 IST — Morning check-in

Pika ate wet food this morning and is resting comfortably.
```

You can include a new photo in any update by placing the image in `media/` and referencing `![Caption](./media/photo.jpg)`.

## Local preview

```bash
python3 -m http.server 8000 --bind 127.0.0.1
```

Then open `http://127.0.0.1:8000`.
