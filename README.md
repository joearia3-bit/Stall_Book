# Stall Book (prototype)

A phone app for a small market stall: quick sales, credit ledger, stock, daily cash close-out, expenses and a 7-day report.

## Try it

1. Unzip the folder.
2. Serve it from any static host, or open `index.html` in a browser. For the offline and install features, use https (for example Netlify Drop or GitHub Pages).
3. On an Android phone in Chrome, open the page and choose "Install app" or "Add to Home screen".

## What it does

- **Sell:** tap an item to add it. Cooked food asks for the price each time. Choose Cash or On credit.
- **Today:** sales, credit given, credit paid back, expenses and profit. Undo a sale puts stock back.
- **Credit:** a balance for each customer, payments, credit limit warning, and a WhatsApp reminder link.
- **Stock:** counts, sell price, cost, profit per item, and low-stock warnings. Restock with the total cost.
- **More:** expenses, daily close-out (cash counted against what should be in the till), 7-day report, CSV export and backup.

## Notes

- Data is saved on the phone only. Use **Save a backup file** in More regularly. Clearing browser data will delete everything.
- Sample items and prices are placeholders. Change them in Stock.
- Money is shown in kina (K).
- Phone numbers starting with a local number get +675 added for WhatsApp. 
