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

### 3. Add a cost or invoice
1. Drop the receipt photo or PDF into `invoices/` (for example `invoices/vetic-dec25.pdf`).
2. Append a row under `## Costs & Invoices`:

```markdown
| 2026-12-25 | Extended boarding & meds — Vetic Domlur | 4500 | [Receipt](./invoices/vetic-dec25.pdf) |
```

The running total in both the top summary and table footer recalculates automatically.

### 4. Add a chronological update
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
