# Money ⇄ a shared Google Sheet

The **Money** page (Productivity → Money) can share its entries with a Google Sheet that you and your wife both write in:

- **App → sheet:** what you add, edit or delete in the app is written to the sheet a few seconds later.
- **Sheet → app:** rows added or changed in the sheet (by either of you) show in the app within about a minute while it's open.

This is a separate sheet from the [Journey Tracker mirror](README.md), so sharing it shares your money entries only, not your study data.

## Set up (once, about 5 minutes)

1. Create a new Google Sheet ([sheets.new](https://sheets.new)), for example "Home money".
2. In the sheet, open **Extensions → Apps Script**. Delete the sample code, paste in all of [MoneySheet.gs](MoneySheet.gs) and save.
3. In the app, open **Money → Setup** and copy the **Secret key**. In the script, replace `PASTE-YOUR-SECRET-KEY-HERE` with it and save again.
4. In Apps Script, choose **Deploy → New deployment**, click the gear icon and pick **Web app**:
   - **Execute as:** Me
   - **Who has access:** Anyone

   Click **Deploy** and allow access when Google asks (choose your account, then **Advanced → Go to … (unsafe) → Allow**; it says this because the script is your own and hasn't been reviewed by Google).
5. Copy the **Web app URL** (it ends in `/exec`), paste it in **Money → Setup → Web app URL** and press **Connect**. Your existing entries are sent to the sheet.
6. Share the sheet with your wife: **Share**, add her Google account as **Editor**.

**About "Anyone":** it only means the link works without a Google sign-in, so the app can reach it. Without the secret key the script accepts and returns nothing.

## What's in the sheet

| Tab | What it is |
| --- | --- |
| **Expenses** | The shared ledger. One row per expense or income. |
| **Monthly** | Totals by category and month for the year in cell **B1** (change it to see another year), plus total spent, income and saved. Formulas, so they update as soon as anyone adds a row. |
| Lists (hidden) | The categories, people and payment methods behind the dropdowns. Comes from the app's Money → Setup. |

## Adding a row in the sheet (for your wife)

On the **Expenses** tab, fill a new row:

| Column | What to put |
| --- | --- |
| Date | The day (any date format the sheet understands, e.g. 22/12/2026). |
| Type | Expense or Income. Empty means Expense. |
| Amount | The amount in ₹ (numbers only). |
| Category | Pick from the dropdown. |
| Who | Pick from the dropdown. |
| Note | Anything, e.g. "Big basket". |
| Paid with | UPI, Card, Cash… (optional). |

Leave **ID** and **Updated** empty: the sheet fills them in. A row needs at least a date and an amount before it's picked up. To delete an entry, delete its row.

## If something goes wrong

The Money page shows the sync state at the top (and the reason, if it fails).

- **"Wrong secret key"** or **"Set SECRET…"**: the key in the script doesn't match the app. After any change to the script, deploy again: **Deploy → Manage deployments → Edit (pencil) → Version: New version → Deploy**. The URL stays the same.
- **"…opened a sign-in page"**: **Who has access** must be **Anyone**.
- **"Could not reach the Google Sheet"**: check the URL ends in `/exec`, and that you're online.
- **Changed categories or people in the app:** the sheet's dropdowns and Monthly tab update on the next sync.
- **Disconnecting:** Money → Setup → **Disconnect**. The sheet and the app's entries both stay as they are.
