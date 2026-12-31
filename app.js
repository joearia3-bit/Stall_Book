/* Stall Book. Everything is stored on this phone in localStorage.
   Money is in kina (K). Dates are local YYYY-MM-DD strings. */

const KEY = 'stallbook-v1';
const OWNER_WHATSAPP = '67577432661';

/* ---------- helpers ---------- */
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const today = () => new Date().toLocaleDateString('en-CA');
const daysAgo = n => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d.toLocaleDateString('en-CA');
};
const money = n => 'K ' + (Number(n) || 0).toFixed(2);
const num = v => {
  const n = parseFloat(String(v).replace(',', '.'));
  return isNaN(n) ? 0 : n;
};
const whole = v => {
  const n = parseInt(v, 10);
  return isNaN(n) ? 0 : n;
};
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
));
const sum = (arr, f) => arr.reduce((a, x) => a + f(x), 0);

/* ---------- data ---------- */
function empty() {
  return {
    shop: 'My Stall',
    items: [],
    customers: [],
    sales: [],
    payments: [],
    expenses: [],
    restocks: [],
    closes: [],
    feedback: []
  };
}

// Sample items with example prices. Edit them in the Stock tab.
function seed() {
  const d = empty();
  d.items = [
    { id: uid(), name: 'Betelnut', unit: 'piece', price: 0.20, cost: 0.10, stock: 200, reorder: 50 },
    { id: uid(), name: 'Smokes', unit: 'stick', price: 1.00, cost: 0.60, stock: 100, reorder: 20 },
    { id: uid(), name: 'Biscuits', unit: 'pack', price: 1.50, cost: 1.00, stock: 30, reorder: 10 },
    { id: uid(), name: 'Cooked food', unit: 'meal', price: 0, cost: 0, stock: null, reorder: 0 }
  ];
  return d;
}

let db;
try {
  const saved = JSON.parse(localStorage.getItem(KEY));
  db = saved ? Object.assign(empty(), saved) : seed();
} catch (e) {
  db = seed();
}

function save() {
  localStorage.setItem(KEY, JSON.stringify(db));
}

const itemById = id => db.items.find(i => i.id === id);
const custById = id => db.customers.find(c => c.id === id);
const salesOn = date => db.sales.filter(s => s.date === date);

// What a customer owes: credit sales minus payments received.
function balance(cid) {
  const owed = sum(db.sales.filter(s => s.method === 'credit' && s.customerId === cid), s => s.total);
  const paid = sum(db.payments.filter(p => p.customerId === cid), p => p.amount);
  return owed - paid;
}

/* ---------- navigation and state ---------- */
let current = 'sell';
let cart = [];
let payMode = 'cash';
let openCustomer = null;

const el = () => document.getElementById('view');

function go(view) {
  document.querySelectorAll('nav button').forEach(b => b.classList.toggle('on', b.dataset.v === view));
  const renderers = { sell: renderSell, today: renderToday, credit: renderCredit, stock: renderStock, more: renderMore };
  renderers[view]();
  window.scrollTo(0, 0);
}

function nav(view) {
  current = view;
  if (view !== 'credit') openCustomer = null;
  go(view);
}

function refresh() {
  save();
  go(current);
}

function toast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.classList.remove('show'), 1800);
}

function download(name, text, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
}

/* ---------- SELL ---------- */
function renderSell() {
  const total = sum(cart, l => l.price * l.qty);
  const custOptions = db.customers
    .map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('');

  el().innerHTML = `
    <h2>Sell</h2>
    <div class="tags">
      ${db.items.map(i => {
        const out = i.stock !== null && i.stock <= 0;
        const priceText = i.unit === 'meal' && !i.price ? 'Type price' : money(i.price) + ' ' + esc(i.unit);
        return `
          <button class="tag ${out ? 'out' : ''}" onclick="addToCart('${i.id}')" ${out ? 'disabled' : ''}>
            <span class="name">${esc(i.name)}</span>
            <span class="price">${priceText}</span>
            <span class="left">${i.stock === null ? '' : (out ? 'Sold out' : i.stock + ' left')}</span>
          </button>`;
      }).join('')}
    </div>

    <h3>This sale</h3>
    ${cart.length ? cart.map((l, idx) => `
      <div class="row-line">
        <span class="grow">${esc(l.name)}<small>${money(l.price)} each</small></span>
        <button class="step" onclick="changeQty(${idx}, -1)" aria-label="Less">−</button>
        <span class="qty">${l.qty}</span>
        <button class="step" onclick="changeQty(${idx}, 1)" aria-label="More">+</button>
        <span class="amt">${money(l.price * l.qty)}</span>
      </div>`).join('')
      : '<p class="notice">Tap an item above to add it.</p>'}

    <div class="total-line"><span>Total</span><span>${money(total)}</span></div>

    <div class="pay-toggle">
      <button class="${payMode === 'cash' ? 'on' : ''}" onclick="setPay('cash')">Cash</button>
      <button class="${payMode === 'credit' ? 'on' : ''}" onclick="setPay('credit')">On credit</button>
    </div>
    ${payMode === 'credit' ? `
      <label class="lbl" style="margin-top:10px">Customer
        <select id="cust">
          <option value="">Choose a customer</option>
          ${custOptions}
        </select>
      </label>
      ${db.customers.length ? '' : '<p class="notice">No customers yet. Add one in the Credit tab.</p>'}
    ` : ''}

    <button class="primary" onclick="saveSale()" ${cart.length ? '' : 'disabled'}>Save sale</button>
    ${cart.length ? '<button class="quiet" onclick="clearCart()">Clear this sale</button>' : ''}
  `;
}

function addToCart(id) {
  const it = itemById(id);
  if (!it) return;

  if (it.unit === 'meal' && !it.price) {
    const p = num(prompt('Price for this meal (K)?'));
    if (p <= 0) return;
    cart.push({ itemId: it.id, name: it.name, price: p, qty: 1, cost: 0, custom: true });
  } else {
    const line = cart.find(l => l.itemId === id && !l.custom);
    const inCart = line ? line.qty : 0;
    if (it.stock !== null && inCart + 1 > it.stock) {
      toast(`Only ${it.stock} ${it.name} left in stock`);
      return;
    }
    if (line) line.qty++;
    else cart.push({ itemId: it.id, name: it.name, price: it.price, qty: 1, cost: it.cost, custom: false });
  }
  refresh();
}

function changeQty(idx, d) {
  const l = cart[idx];
  if (!l) return;
  const it = itemById(l.itemId);
  if (d > 0 && it && it.stock !== null && l.qty + 1 > it.stock) {
    toast(`Only ${it.stock} ${it.name} left in stock`);
    return;
  }
  l.qty += d;
  if (l.qty <= 0) cart.splice(idx, 1);
  refresh();
}

function setPay(mode) {
  payMode = mode;
  refresh();
}

function clearCart() {
  cart = [];
  refresh();
}

function saveSale() {
  if (!cart.length) return;

  let customerId = null;
  if (payMode === 'credit') {
    customerId = document.getElementById('cust')?.value || '';
    if (!customerId) {
      toast('Choose a customer for a credit sale');
      return;
    }
  }

  // Check stock again in case something changed.
  for (const l of cart) {
    const it = itemById(l.itemId);
    if (it && it.stock !== null && !l.custom && it.stock < l.qty) {
      toast(`Not enough ${it.name} in stock`);
      return;
    }
  }

  const lines = cart.map(l => ({ itemId: l.itemId, name: l.name, qty: l.qty, price: l.price, cost: l.cost }));
  const totalAmt = sum(lines, l => l.price * l.qty);
  const costAmt = sum(lines, l => l.cost * l.qty);

  // Take the sold items out of stock.
  lines.forEach(l => {
    const it = itemById(l.itemId);
    if (it && it.stock !== null) it.stock -= l.qty;
  });

  db.sales.push({
    id: uid(),
    date: today(),
    time: new Date().toTimeString().slice(0, 5),
    lines,
    total: totalAmt,
    cost: costAmt,
    method: payMode,
    customerId
  });

  const wasCredit = payMode === 'credit';
  cart = [];
  payMode = 'cash';
  toast(wasCredit ? `Credit sale saved: ${money(totalAmt)}` : `Sale saved: ${money(totalAmt)}`);
  refresh();
}

/* ---------- TODAY ---------- */
function renderToday() {
  const t = today();
  const s = salesOn(t);
  const cash = sum(s.filter(x => x.method === 'cash'), x => x.total);
  const credit = sum(s.filter(x => x.method === 'credit'), x => x.total);
  const profit = sum(s, x => x.total - x.cost);
  const expenses = sum(db.expenses.filter(e => e.date === t), e => e.amount);
  const paidBack = sum(db.payments.filter(p => p.date === t), p => p.amount);
  const net = profit - expenses;

  el().innerHTML = `
    <h2>Today</h2>
    <div class="figures">
      <div class="figure"><span>Sales</span><strong>${money(cash + credit)}</strong></div>
      <div class="figure"><span>Cash sales</span><strong>${money(cash)}</strong></div>
      <div class="figure"><span>Put on credit</span><strong class="owe">${money(credit)}</strong></div>
      <div class="figure"><span>Credit paid back</span><strong class="good">${money(paidBack)}</strong></div>
      <div class="figure"><span>Expenses</span><strong>${money(expenses)}</strong></div>
      <div class="figure"><span>Profit after expenses</span><strong class="${net < 0 ? 'owe' : 'good'}">${money(net)}</strong></div>
    </div>
    <p class="muted">Profit is sales minus the cost of what sold, minus today's expenses.</p>

    <h3>Sales today</h3>
    ${s.length ? s.slice().reverse().map(x => {
      const cust = x.customerId ? (custById(x.customerId)?.name || 'Customer') : '';
      return `
        <div class="row-line">
          <span class="grow">
            ${esc(x.time)} · ${x.method === 'credit' ? 'Credit: ' + esc(cust) : 'Cash'}
            <small>${x.lines.map(l => esc(l.name) + ' x' + l.qty).join(', ')}</small>
          </span>
          <span class="amt">${money(x.total)}</span>
          <button class="small" onclick="deleteSale('${x.id}')" aria-label="Undo this sale">Undo</button>
        </div>`;
    }).join('') : '<p class="notice">No sales yet today.</p>'}
  `;
}

function deleteSale(id) {
  const sale = db.sales.find(x => x.id === id);
  if (!sale) return;
  if (!confirm('Undo this sale? The stock will go back up.')) return;
  sale.lines.forEach(l => {
    const it = itemById(l.itemId);
    if (it && it.stock !== null) it.stock += l.qty;
  });
  db.sales = db.sales.filter(x => x.id !== id);
  toast('Sale undone');
  refresh();
}

/* ---------- CREDIT ---------- */
function renderCredit() {
  if (openCustomer && custById(openCustomer)) return renderCustomer();
  openCustomer = null;

  const rows = db.customers
    .map(c => ({ c, owed: balance(c.id) }))
    .sort((a, b) => b.owed - a.owed);
  const totalOwed = sum(rows.filter(r => r.owed > 0), r => r.owed);

  el().innerHTML = `
    <h2>Credit</h2>
    <div class="figures">
      <div class="figure wide"><span>Owed to you in total</span><strong class="owe">${money(totalOwed)}</strong></div>
    </div>

    <details class="panel">
      <summary>Add a customer</summary>
      <input id="cn" placeholder="Name" autocomplete="off">
      <input id="cp" placeholder="Phone (optional)" inputmode="tel">
      <input id="cl" placeholder="Credit limit K (optional)" inputmode="decimal">
      <button class="primary" onclick="addCustomer()">Save customer</button>
    </details>

    ${rows.length ? rows.map(r => {
      const over = r.c.limit > 0 && r.owed > r.c.limit;
      return `
        <div class="card-row ${r.owed > 0 ? 'owing' : ''}" role="button" tabindex="0"
             onclick="openCust('${r.c.id}')" onkeydown="if(event.key==='Enter')openCust('${r.c.id}')">
          <div class="top">
            <strong>${esc(r.c.name)}</strong>
            <span class="figure-small">${money(r.owed)}</span>
          </div>
          ${over ? '<div class="warn">Over credit limit</div>' : ''}
        </div>`;
    }).join('') : '<p class="notice">No customers yet. Add one above, then record credit sales in the Sell tab.</p>'}
  `;
}

function openCust(id) {
  openCustomer = id;
  go('credit');
}

function renderCustomer() {
  const c = custById(openCustomer);
  const owed = balance(c.id);
  const ledger = [
    ...db.sales
      .filter(s => s.method === 'credit' && s.customerId === c.id)
      .map(s => ({ key: s.date + ' ' + s.time, date: s.date, label: s.lines.map(l => l.name + ' x' + l.qty).join(', '), amt: s.total })),
    ...db.payments
      .filter(p => p.customerId === c.id)
      .map(p => ({ key: p.date + ' 99:99', date: p.date, label: 'Paid back', amt: -p.amount }))
  ].sort((a, b) => (a.key < b.key ? 1 : -1));

  const reminder = owed > 0 && c.phone ? `
    <a class="pay-link" href="${waLink(c, owed)}" target="_blank" rel="noopener">Send WhatsApp reminder</a>
    <p class="muted">Opens WhatsApp with the message ready. You still tap Send.</p>` : '';

  el().innerHTML = `
    <button class="quiet" style="margin-top:0" onclick="openCustomer=null;refresh()">← All customers</button>
    <h2>${esc(c.name)}</h2>
    <div class="figures">
      <div class="figure"><span>Owes you</span><strong class="${owed > 0 ? 'owe' : 'good'}">${money(owed)}</strong></div>
      <div class="figure"><span>Credit limit</span><strong>${c.limit ? money(c.limit) : 'None'}</strong></div>
    </div>
    ${c.limit && owed > c.limit ? '<p class="warn">Over the credit limit.</p>' : ''}
    ${c.phone ? `<p class="muted">Phone: ${esc(c.phone)}</p>` : ''}
    ${reminder}

    <h3>Record a payment</h3>
    <div class="field-row">
      <input id="pamt" placeholder="Amount K" inputmode="decimal">
    </div>
    <button class="primary" onclick="recordPayment('${c.id}')">Record payment</button>

    <h3>Ledger</h3>
    ${ledger.length ? ledger.map(x => `
      <div class="row-line">
        <span class="grow">${esc(x.label)}<small>${esc(x.date)}</small></span>
        <span class="amt ${x.amt < 0 ? 'good' : 'owe'}">${x.amt < 0 ? '−' : '+'} ${money(Math.abs(x.amt))}</span>
      </div>`).join('') : '<p class="notice">No credit sales or payments yet.</p>'}
  `;
}

function waLink(c, owed) {
  let phone = String(c.phone || '').replace(/\D/g, '').replace(/^0+/, '');
  if (phone && !phone.startsWith('675')) phone = '675' + phone;
  const text = `Hello ${c.name}, this is ${db.shop}. Your balance is ${money(owed)}. Thank you.`;
  return `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
}

function addCustomer() {
  const name = document.getElementById('cn').value.trim();
  if (!name) {
    toast('Enter a name');
    return;
  }
  db.customers.push({
    id: uid(),
    name,
    phone: document.getElementById('cp').value.trim(),
    limit: num(document.getElementById('cl').value)
  });
  toast(`Added ${name}`);
  refresh();
}

function recordPayment(cid) {
  const amt = num(document.getElementById('pamt').value);
  if (amt <= 0) {
    toast('Enter the amount paid');
    return;
  }
  db.payments.push({ id: uid(), date: today(), customerId: cid, amount: amt });
  toast(`Payment recorded: ${money(amt)}`);
  refresh();
}

/* ---------- STOCK ---------- */
function renderStock() {
  const tracked = db.items.filter(i => i.stock !== null);

  el().innerHTML = `
    <h2>Stock</h2>

    <details class="panel">
      <summary>Add stock</summary>
      <select id="rs">
        ${tracked.map(i => `<option value="${i.id}">${esc(i.name)}</option>`).join('')}
      </select>
      <div class="field-row">
        <input id="rq" placeholder="How many added" inputmode="numeric">
        <input id="rc" placeholder="Total cost paid K" inputmode="decimal">
      </div>
      <button class="primary" onclick="restock()">Add to stock</button>
    </details>

    <details class="panel">
      <summary>Add a new item</summary>
      <input id="ni" placeholder="Name" autocomplete="off">
      <select id="nu">
        <option value="piece">piece</option>
        <option value="stick">stick</option>
        <option value="pack">pack</option>
        <option value="bottle">bottle</option>
        <option value="meal">meal (type price at sale)</option>
        <option value="other">other</option>
      </select>
      <div class="field-row">
        <input id="np" placeholder="Sell price K" inputmode="decimal">
        <input id="nc" placeholder="Cost each K" inputmode="decimal">
      </div>
      <div class="field-row">
        <input id="ns" placeholder="Stock now (blank = not counted)" inputmode="numeric">
        <input id="nr" placeholder="Warn when below" inputmode="numeric">
      </div>
      <button class="primary" onclick="addItem()">Add item</button>
    </details>

    <p class="muted">Change a price or count and it saves straight away.</p>
    ${db.items.map(itemRow).join('')}
  `;
}

function itemRow(i) {
  const low = i.stock !== null && i.stock <= i.reorder;
  const margin = i.price - i.cost;
  return `
    <div class="stock-item ${low ? 'low' : ''}">
      <div class="head">
        <strong>${esc(i.name)}</strong>
        <small>${esc(i.unit)}</small>
      </div>
      ${low ? `<div class="low-note">Low stock. Time to restock.</div>` : ''}
      <div class="field-row" style="margin-top:8px">
        <label class="lbl">Sell price K
          <input type="number" step="0.05" inputmode="decimal" value="${i.price}"
                 onchange="editItem('${i.id}', 'price', this.value)">
        </label>
        <label class="lbl">Cost each K
          <input type="number" step="0.05" inputmode="decimal" value="${i.cost}"
                 onchange="editItem('${i.id}', 'cost', this.value)">
        </label>
        ${i.stock !== null ? `
          <label class="lbl">In stock
            <input type="number" inputmode="numeric" value="${i.stock}"
                   onchange="editItem('${i.id}', 'stock', this.value)">
          </label>
          <label class="lbl">Warn below
            <input type="number" inputmode="numeric" value="${i.reorder}"
                   onchange="editItem('${i.id}', 'reorder', this.value)">
          </label>` : ''}
      </div>
      <div class="muted" style="margin-top:6px">Profit each: ${money(margin)}</div>
      <button class="small quiet" style="width:auto;margin-top:6px" onclick="delItem('${i.id}')">Remove item</button>
    </div>`;
}

function editItem(id, field, val) {
  const it = itemById(id);
  if (!it) return;
  it[field] = (field === 'stock' || field === 'reorder') ? whole(val) : num(val);
  refresh();
}

function restock() {
  const it = itemById(document.getElementById('rs').value);
  const q = whole(document.getElementById('rq').value);
  const c = num(document.getElementById('rc').value);
  if (!it || q <= 0) {
    toast('Enter how many you added');
    return;
  }
  it.stock = (it.stock || 0) + q;
  if (c > 0) it.cost = c / q; // latest cost per unit
  db.restocks.push({ id: uid(), date: today(), itemId: it.id, qty: q, cost: c });
  toast(`${it.name}: ${it.stock} in stock`);
  refresh();
}

function addItem() {
  const name = document.getElementById('ni').value.trim();
  if (!name) {
    toast('Enter an item name');
    return;
  }
  const stockRaw = document.getElementById('ns').value.trim();
  db.items.push({
    id: uid(),
    name,
    unit: document.getElementById('nu').value,
    price: num(document.getElementById('np').value),
    cost: num(document.getElementById('nc').value),
    stock: stockRaw === '' ? null : whole(stockRaw),
    reorder: whole(document.getElementById('nr').value)
  });
  toast(`Added ${name}`);
  refresh();
}

function delItem(id) {
  const it = itemById(id);
  if (!it || !confirm(`Remove ${it.name} from the list? Past sales stay in the records.`)) return;
  db.items = db.items.filter(i => i.id !== id);
  refresh();
}

/* ---------- MORE: expenses, close-out, feedback, reports, backup ---------- */
function renderMore() {
  const t = today();
  const expensesToday = db.expenses.filter(e => e.date === t);
  const lastClose = db.closes[db.closes.length - 1];
  const todayClose = db.closes.find(c => c.date === t);

  el().innerHTML = `
    <h2>More</h2>

    <h3>Shop name</h3>
    <input value="${esc(db.shop)}" onchange="db.shop=this.value.trim()||'My Stall';refresh()" aria-label="Shop name">
    <p class="muted">Used in WhatsApp reminders.</p>

    <h3>Expenses today</h3>
    <div class="field-row">
      <input id="ed" placeholder="What did you pay for? e.g. Gas" autocomplete="off">
      <input id="ea" placeholder="Amount K" inputmode="decimal">
    </div>
    <button class="primary" onclick="addExpense()">Add expense</button>
    ${expensesToday.length ? expensesToday.map(e => `
      <div class="row-line">
        <span class="grow">${esc(e.desc)}</span>
        <span class="amt">${money(e.amount)}</span>
        <button class="small" onclick="delExpense('${e.id}')" aria-label="Remove expense">×</button>
      </div>`).join('') : '<p class="notice">No expenses today.</p>'}

    <h3>Close the day</h3>
    ${closeOutHTML(lastClose, todayClose)}

    <h3>Last 7 days</h3>
    ${reportHTML()}

    <h3>Feedback</h3>
    <p class="muted">Tell us what works and what doesn't. Your message opens in WhatsApp.</p>
    <select id="fbRating" aria-label="Rating">
      <option value="">Rate the app (optional)</option>
      <option value="5">5 · Very good</option>
      <option value="4">4 · Good</option>
      <option value="3">3 · OK</option>
      <option value="2">2 · Poor</option>
      <option value="1">1 · Very poor</option>
    </select>
    <textarea id="fbText" rows="4" maxlength="1000"
      placeholder="What would make Stall Book better for your stall?"></textarea>
    <button class="primary" onclick="sendFeedback()">Send feedback</button>

    <h3>Save and share</h3>
    <button class="quiet" onclick="exportCSV()">Export sales as spreadsheet (CSV)</button>
    <button class="quiet" onclick="exportBackup()">Save a backup file</button>
    <label class="lbl" style="margin-top:8px">Restore from a backup file
      <input type="file" accept=".json,application/json" onchange="importBackup(event)">
    </label>
  `;
}

function closeNumbers() {
  const t = today();
  const cashSales = sum(salesOn(t).filter(s => s.method === 'cash'), s => s.total);
  const paidBack = sum(db.payments.filter(p => p.date === t), p => p.amount);
  const expenses = sum(db.expenses.filter(e => e.date === t), e => e.amount);
  const restockCost = sum(db.restocks.filter(r => r.date === t), r => r.cost);
  return { cashIn: cashSales + paidBack, cashOut: expenses + restockCost };
}

function closeOutHTML(lastClose, todayClose) {
  if (todayClose) {
    const d = todayClose.diff;
    return `
      <p class="notice">Today is closed. Counted ${money(todayClose.counted)}.</p>
      <div class="figures">
        <div class="figure"><span>Should have</span><strong>${money(todayClose.expected)}</strong></div>
        <div class="figure"><span>${d === 0 ? 'Difference' : d > 0 ? 'Over' : 'Short'}</span>
          <strong class="${d < 0 ? 'owe' : 'good'}">${money(Math.abs(d))}</strong></div>
      </div>`;
  }
  const startFloat = lastClose ? lastClose.counted : 0;
  return `
    <p class="muted">Count the cash in the till, then compare with what it should be.</p>
    <div class="field-row">
      <label class="lbl">Cash left from yesterday K
        <input id="flt" type="number" step="0.05" inputmode="decimal" value="${startFloat}" oninput="calcClose()">
      </label>
      <label class="lbl">Cash counted now K
        <input id="cnt" type="number" step="0.05" inputmode="decimal" placeholder="0" oninput="calcClose()">
      </label>
    </div>
    <div id="closeRes" class="muted" style="margin-top:8px"></div>
    <button class="primary" onclick="saveClose()">Save close</button>`;
}

function calcClose() {
  const f = num(document.getElementById('flt').value);
  const { cashIn, cashOut } = closeNumbers();
  const expected = f + cashIn - cashOut;
  const counted = document.getElementById('cnt').value;
  const out = document.getElementById('closeRes');
  if (counted === '') {
    out.textContent = `Should have ${money(expected)} in the till.`;
    return;
  }
  const diff = num(counted) - expected;
  const word = Math.abs(diff) < 0.005 ? 'Balanced' : diff > 0 ? `Over by ${money(diff)}` : `Short by ${money(-diff)}`;
  out.textContent = `Should have ${money(expected)}. ${word}.`;
}

function saveClose() {
  const f = num(document.getElementById('flt').value);
  const counted = num(document.getElementById('cnt').value);
  if (document.getElementById('cnt').value === '') {
    toast('Count the cash first');
    return;
  }
  const { cashIn, cashOut } = closeNumbers();
  const expected = f + cashIn - cashOut;
  const t = today();
  db.closes = db.closes.filter(c => c.date !== t);
  db.closes.push({ date: t, float: f, counted, expected, diff: counted - expected });
  toast('Day closed');
  refresh();
}

function addExpense() {
  const desc = document.getElementById('ed').value.trim();
  const amt = num(document.getElementById('ea').value);
  if (!desc || amt <= 0) {
    toast('Enter what it was for and the amount');
    return;
  }
  db.expenses.push({ id: uid(), date: today(), desc, amount: amt });
  toast(`Expense added: ${money(amt)}`);
  refresh();
}

function delExpense(id) {
  db.expenses = db.expenses.filter(e => e.id !== id);
  refresh();
}

function sendFeedback() {
  const text = document.getElementById('fbText').value.trim();
  const rating = parseInt(document.getElementById('fbRating').value, 10) || null;
  if (!text) {
    toast('Write a message first');
    return;
  }
  db.feedback = db.feedback || [];
  db.feedback.push({ id: uid(), date: today(), rating, message: text });
  save();

  const lines = [
    `Stall Book feedback from ${db.shop}`,
    rating ? `Rating: ${rating}/5` : null,
    text
  ].filter(Boolean).join('\n');
  window.open(`https://wa.me/${OWNER_WHATSAPP}?text=${encodeURIComponent(lines)}`, '_blank', 'noopener');

  document.getElementById('fbText').value = '';
  document.getElementById('fbRating').value = '';
  toast('Thank you. Feedback saved.');
}

function reportHTML() {
  const from = daysAgo(6);
  const wk = db.sales.filter(s => s.date >= from);
  const total = sum(wk, s => s.total);
  const profit = sum(wk, s => s.total - s.cost);
  const soldBy = {};
  wk.forEach(s => s.lines.forEach(l => { soldBy[l.itemId] = (soldBy[l.itemId] || 0) + l.qty; }));
  const ranked = db.items
    .filter(i => i.unit !== 'meal')
    .map(i => ({ name: i.name, q: soldBy[i.id] || 0 }))
    .sort((a, b) => b.q - a.q);
  const best = ranked.slice(0, 3);
  const slow = ranked.slice(-3).reverse();
  const owed = sum(db.customers, c => Math.max(0, balance(c.id)));

  return `
    <div class="figures">
      <div class="figure"><span>Sales</span><strong>${money(total)}</strong></div>
      <div class="figure"><span>Profit before expenses</span><strong class="good">${money(profit)}</strong></div>
      <div class="figure"><span>Sales made</span><strong>${wk.length}</strong></div>
      <div class="figure"><span>Owed to you now</span><strong class="owe">${money(owed)}</strong></div>
    </div>
    <h3 style="font-size:17px">Best sellers</h3>
    ${best.map(x => `<div class="row-line"><span class="grow">${esc(x.name)}</span><span class="amt">${x.q} sold</span></div>`).join('')}
    <h3 style="font-size:17px">Slowest</h3>
    ${slow.map(x => `<div class="row-line"><span class="grow">${esc(x.name)}</span><span class="amt">${x.q} sold</span></div>`).join('')}`;
}

function exportCSV() {
  const rows = [['date', 'time', 'method', 'customer', 'items', 'total', 'cost']];
  db.sales.forEach(s => {
    const cust = s.customerId ? (custById(s.customerId)?.name || '') : '';
    rows.push([
      s.date, s.time, s.method, cust,
      s.lines.map(l => `${l.name} x${l.qty}`).join('; '),
      s.total.toFixed(2), s.cost.toFixed(2)
    ]);
  });
  const csv = rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
  download(`sales-${today()}.csv`, csv, 'text/csv');
}

function exportBackup() {
  download(`stallbook-backup-${today()}.json`, JSON.stringify(db, null, 2), 'application/json');
}

function importBackup(ev) {
  const file = ev.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    let data;
    try {
      data = JSON.parse(reader.result);
    } catch (e) {
      alert('That file is not a valid Stall Book backup.');
      return;
    }
    if (!confirm('Replace all current data with this backup?')) return;
    db = Object.assign(empty(), data);
    save();
    toast('Backup restored');
    nav('more');
  };
  reader.readAsText(file);
}

/* ---------- start ---------- */
nav('sell');

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
