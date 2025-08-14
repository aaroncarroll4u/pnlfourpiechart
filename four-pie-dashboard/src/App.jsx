import React, { useMemo, useState, useEffect } from "react";
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer, Legend } from "recharts";

// --- Colors
const COLORS_INCOME = ["#22c55e", "#16a34a", "#4ade80", "#15803d", "#86efac"]; // greens
const COLORS_EXPENSES = ["#fb923c", "#f97316", "#fdba74", "#ea580c", "#fed7aa"]; // oranges
const COLORS_ASSETS = ["#14b8a6", "#0ea5e9", "#06b6d4", "#38bdf8", "#2dd4bf"]; // teal/cyan
const COLORS_NET = ["#6d28d9"]; // deep violet for Net Worth

// --- Base templates (from your sheet)
const BASE_TEMPLATES = {
  income: ["Salary", "Cash", "Music", "Fitness", "Carry Over"],
  saving: ["Saving Blanket", "Cash", "Current"],
  investment: ["Apt Valuation", "Bitcoin", "Stocks", "Pension Valuation"],
  expense: [
    "Mortgage", "Jiujitsu", "CrossFit", "Food Shop", "Leisure/Concert",
    "Company car (N/A)", "TV/Mobile/Apps", "Supplements", "BONGO Dog",
    "Electricity", "Other", "Takeaway"
  ]
};

// --- Helpers
const emptyMonth = (t) => ({
  income: Object.fromEntries(t.income.map((c) => [c, 0])),
  saving: Object.fromEntries(t.saving.map((c) => [c, 0])),
  investment: Object.fromEntries(t.investment.map((c) => [c, 0])),
  expense: Object.fromEntries(t.expense.map((c) => [c, 0]))
});

const createInitialData = (t) => {
  const now = new Date();
  const key = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  return { months: { [key]: emptyMonth(t) } };
};

const entriesToChartData = (obj) => Object.entries(obj || {})
  .filter(([, v]) => Number(v) !== 0)
  .map(([name, value]) => ({ name, value: Number(value) }));

const sum = (obj) => Object.values(obj || {}).reduce((a, b) => a + Number(b), 0);

export default function App() {
  // --- Settings
  const [settings, setSettings] = useState(() => {
    try { return JSON.parse(localStorage.getItem("pl-settings")) || { currency: "EUR", fyStartMonth: 1, showMoMColors: true, compactMode: false }; } catch {}
    return { currency: "EUR", fyStartMonth: 1, showMoMColors: true, compactMode: false };
  });
  useEffect(() => { try { localStorage.setItem("pl-settings", JSON.stringify(settings)); } catch {} }, [settings]);
  const fmt = (n) => new Intl.NumberFormat(undefined, { style: "currency", currency: settings.currency || "EUR" }).format(Number(n));

  // --- Templates (with user additions)
  const [userTemplates, setUserTemplates] = useState(() => {
    try { const raw = localStorage.getItem("pl-templates"); if (raw) return JSON.parse(raw); } catch {}
    return { income: [], saving: [], investment: [], expense: [] };
  });
  useEffect(() => { try { localStorage.setItem("pl-templates", JSON.stringify(userTemplates)); } catch {} }, [userTemplates]);

  const TEMPLATES = useMemo(() => ({
    income: [...BASE_TEMPLATES.income, ...userTemplates.income],
    saving: [...BASE_TEMPLATES.saving, ...userTemplates.saving],
    investment: [...BASE_TEMPLATES.investment, ...userTemplates.investment],
    expense: [...BASE_TEMPLATES.expense, ...userTemplates.expense]
  }), [userTemplates]);

  // --- Data
  const [data, setData] = useState(() => {
    try { const raw = localStorage.getItem("pl-dashboard"); if (raw) return JSON.parse(raw); } catch {}
    return createInitialData(TEMPLATES);
  });
  useEffect(() => { try { localStorage.setItem("pl-dashboard", JSON.stringify(data)); } catch {} }, [data]);

  const monthsOrder = Object.keys(data.months).sort();
  const [selectedMonth, setSelectedMonth] = useState(monthsOrder[monthsOrder.length - 1]);
  const [view, setView] = useState("Monthly");

  // Ensure month exists & carry forward saving/investment balances
  useEffect(() => {
    if (data.months[selectedMonth]) return;
    setData((prev) => {
      const keys = Object.keys(prev.months).sort();
      const prevKey = keys.filter((k) => k < selectedMonth).pop();
      const carry = prevKey ? prev.months[prevKey] : emptyMonth(TEMPLATES);
      const next = emptyMonth(TEMPLATES);
      next.saving = { ...next.saving, ...(carry.saving || {}) };
      next.investment = { ...next.investment, ...(carry.investment || {}) };
      return { months: { ...prev.months, [selectedMonth]: next } };
    });
  }, [selectedMonth, TEMPLATES, data.months]);

  const shiftMonth = (delta) => {
    const [y, m] = selectedMonth.split('-').map(Number);
    const d = new Date(y, (m - 1) + delta, 1);
    setSelectedMonth(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  };

  const fiscalYearKeysFor = (monthKey) => {
    const [y, m] = monthKey.split('-').map(Number);
    const start = Number(settings.fyStartMonth || 1);
    const startYear = m >= start ? y : y - 1;
    return Array.from({ length: 12 }, (_, i) => {
      const d = new Date(startYear, (start - 1) + i, 1);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    });
  };

  const monthKeysForView = useMemo(() => (view === 'Monthly' ? [selectedMonth] : fiscalYearKeysFor(selectedMonth).filter((k) => monthsOrder.includes(k))), [view, selectedMonth, monthsOrder, settings.fyStartMonth]);

  const aggregated = useMemo(() => {
    const acc = { income: {}, saving: {}, investment: {}, expense: {} };
    for (const k of monthKeysForView) {
      const m = data.months[k]; if (!m) continue;
      for (const bucket of Object.keys(acc)) {
        for (const [cat, val] of Object.entries(m[bucket] || {})) {
          acc[bucket][cat] = (acc[bucket][cat] || 0) + Number(val);
        }
      }
    }
    return acc;
  }, [monthKeysForView, data]);

  const incomeData = entriesToChartData(aggregated.income);
  const expenseData = entriesToChartData(aggregated.expense);
  const savingData = entriesToChartData(aggregated.saving);
  const investmentData = entriesToChartData(aggregated.investment);
  const savingInvestData = useMemo(() => {
    const m = new Map();
    [...savingData, ...investmentData].forEach(({ name, value }) => m.set(name, (m.get(name) || 0) + Number(value)));
    return Array.from(m.entries()).map(([name, value]) => ({ name, value }));
  }, [savingData, investmentData]);

  const netWorthValue = sum(aggregated.saving) + sum(aggregated.investment);
  const netWorthData = [{ name: "Net Worth", value: netWorthValue }];
  const cashFlow = sum(aggregated.income) - sum(aggregated.expense);

  // --- Add entry (now a green floating + button)
  const [showMenu, setShowMenu] = useState(false);
  const [showAdder, setShowAdder] = useState(null);
  const [newCat, setNewCat] = useState("");
  const [newOther, setNewOther] = useState("");
  const [newAmt, setNewAmt] = useState("");
  const [remember, setRemember] = useState(true);

  const addItem = (kind) => {
    const amt = Number(newAmt);
    const cat = (newOther && newOther.trim()) ? newOther.trim() : newCat;
    if (!kind || !cat || !Number.isFinite(amt)) return;
    setData((prev) => {
      const next = { ...prev, months: { ...prev.months } };
      const base = next.months[selectedMonth];
      const m = { ...base, [kind]: { ...base[kind] } };
      m[kind][cat] = (m[kind][cat] || 0) + amt;
      next.months[selectedMonth] = m;
      return next;
    });
    if (newOther && remember) setUserTemplates((p) => ({ ...p, [kind]: Array.from(new Set([...(p[kind] || []), newOther.trim()])) }));
    setNewCat(""); setNewOther(""); setNewAmt(""); setShowAdder(null); setShowMenu(false);
  };

  // --- Export dropdown
  const [showExport, setShowExport] = useState(false);
  async function exportData(scope, format) {
    const keys = scope === 'month' ? [selectedMonth] : fiscalYearKeysFor(selectedMonth);
    const rows = [];
    for (const k of keys) {
      const m = data.months[k]; if (!m) continue;
      for (const bucket of ['income','expense','saving','investment']) {
        for (const [cat, val] of Object.entries(m[bucket] || {})) rows.push({ Month: k, Bucket: bucket, Category: cat, Amount: Number(val) });
      }
    }
    if (!rows.length) return;
    if (format === 'csv') {
      const header = Object.keys(rows[0]).join(',');
      const csv = [header, ...rows.map(r => `${r.Month},${r.Bucket},"${String(r.Category).replace(/"/g,'""')}",${r.Amount}`)].join('\\n');
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
      const a = document.createElement('a'); a.href = url; a.download = scope==='month'?`budget_${selectedMonth}.csv`:`budget_FY-${selectedMonth.slice(0,4)}.csv`; a.click(); URL.revokeObjectURL(url);
    } else {
      const XLSX = (await import('xlsx')).default;
      const ws = XLSX.utils.json_to_sheet(rows); const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, scope==='month'?selectedMonth:`FY-${selectedMonth.slice(0,4)}`);
      XLSX.writeFile(wb, scope==='month'?`budget_${selectedMonth}.xlsx`:`budget_FY-${selectedMonth.slice(0,4)}.xlsx`);
    }
    setShowExport(false);
  }

  // --- Chart card (tuned for mobile 2x2)
  function ChartCard({ title, data, colors, onClick }) {
    // smaller on mobile so 2x2 fits; slightly larger on md+
    return (
      <div className="bg-white rounded-2xl shadow p-3 md:p-4 flex flex-col cursor-pointer">
        <div className="text-center font-semibold mb-1 md:mb-2 text-base md:text-xl">{title}</div>
        <div className="h-44 sm:h-48 md:h-56">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie data={data} dataKey="value" nameKey="name" cx="50%" cy="50%" innerRadius={55} outerRadius={78} paddingAngle={2} label>
                {data.map((entry, index) => (<Cell key={`cell-${index}`} fill={colors[index % colors.length]} />))}
              </Pie>
              <Tooltip formatter={(v) => fmt(v)} />
              <Legend wrapperStyle={{ fontSize: 11 }} />
            </PieChart>
          </ResponsiveContainer>
        </div>
      </div>
    );
  }

  return (
    // Lavender/purple background for contrast
    <div className="min-h-screen w-full bg-violet-100 p-3 md:p-4">
      {/* Header */}
      <div className="flex flex-col md:flex-row gap-3 md:gap-4 items-stretch md:items-center justify-between mb-3">
        <div className="text-2xl md:text-3xl font-extrabold text-violet-900">Budget Overview</div>
        <div className="flex gap-2 items-center flex-wrap">
          <button aria-label="Previous month" className="px-3 py-2 rounded-xl bg-white shadow hover:bg-slate-100" onClick={() => shiftMonth(-1)}>◀</button>
          <select className="border rounded-xl px-3 py-2 bg-white text-sm md:text-base" value={selectedMonth} onChange={(e) => setSelectedMonth(e.target.value)}>
            {monthsOrder.map((m) => (<option key={m} value={m}>{m}</option>))}
          </select>
          <button aria-label="Next month" className="px-3 py-2 rounded-xl bg-white shadow hover:bg-slate-100" onClick={() => shiftMonth(1)}>▶</button>

          {/* View toggle */}
          <div className="flex bg-white rounded-xl shadow overflow-hidden">
            {['Monthly','Annual'].map((m) => (
              <button key={m} onClick={() => setView(m)} className={`px-3 py-2 text-sm ${view===m ? 'bg-emerald-500 text-white':'hover:bg-slate-100'}`}>{m}</button>
            ))}
          </div>

          {/* Export dropdown (replaces the row of buttons) */}
          <div className="relative">
            <button className="px-3 py-2 rounded-xl bg-white shadow hover:bg-slate-100" onClick={() => setShowExport((v)=>!v)}>Exports ▾</button>
            {showExport && (
              <div className="absolute right-0 mt-2 w-44 bg-white rounded-xl shadow-lg p-2 z-10">
                <button className="w-full text-left px-3 py-2 rounded-lg hover:bg-slate-100" onClick={() => exportData('month','csv')}>Export Month CSV</button>
                <button className="w-full text-left px-3 py-2 rounded-lg hover:bg-slate-100" onClick={() => exportData('month','xlsx')}>Export Month XLSX</button>
                <div className="my-1 h-px bg-slate-200" />
                <button className="w-full text-left px-3 py-2 rounded-lg hover:bg-slate-100" onClick={() => exportData('year','csv')}>Export Year CSV</button>
                <button className="w-full text-left px-3 py-2 rounded-lg hover:bg-slate-100" onClick={() => exportData('year','xlsx')}>Export Year XLSX</button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 2x2 grid on mobile too (like your mock) */}
      <div className="grid grid-cols-2 md:grid-cols-2 gap-3 md:gap-4">
        <ChartCard title="Expenses / Costs" data={expenseData} colors={COLORS_EXPENSES} onClick={() => {}} />
        <ChartCard title="Saving / Investments" data={savingInvestData} colors={COLORS_ASSETS} onClick={() => {}} />
        <ChartCard title="Income" data={incomeData} colors={COLORS_INCOME} onClick={() => {}} />
        <ChartCard title="Net Worth" data={netWorthData} colors={COLORS_NET} onClick={() => {}} />
      </div>

      {/* Cashflow strip */}
      <div className="mt-5 text-center text-base md:text-lg text-slate-800">
        <span className="font-semibold">Current CashFlow = </span>
        <span className={`${cashFlow >= 0 ? 'text-emerald-700' : 'text-rose-700'} font-bold`}>{fmt(cashFlow)}</span>
      </div>

      {/* Floating Add (+) button centered near bottom */}
      <div className="fixed inset-x-0 bottom-6 flex justify-center pointer-events-none">
        <button
          aria-label="Add entry"
          onClick={() => setShowMenu((v)=>!v)}
          className="pointer-events-auto w-16 h-16 md:w-14 md:h-14 rounded-full bg-emerald-500 hover:bg-emerald-600 text-white shadow-xl flex items-center justify-center text-3xl"
        >
          +
        </button>
      </div>

      {/* Add menu chips */}
      {showMenu && (
        <div className="fixed inset-x-0 bottom-24 flex justify-center">
          <div className="bg-white rounded-2xl shadow p-3 flex gap-2">
            {[{k:'income',label:'Income',cls:'bg-emerald-500'},{k:'saving',label:'Saving/Cash',cls:'bg-emerald-600'},{k:'investment',label:'Investment/Asset',cls:'bg-teal-500'},{k:'expense',label:'Expense/Cost',cls:'bg-orange-500'}].map(({k,label,cls}) => (
              <button key={k} className={`px-3 py-2 rounded-xl text-white font-semibold ${cls}`} onClick={() => setShowAdder(k)}>{label}</button>
            ))}
          </div>
        </div>
      )}

      {/* Add dialog */}
      {showAdder && (
        <div className="fixed inset-0 bg-black/40 flex items-end md:items-center justify-center p-3" onClick={() => setShowAdder(null)}>
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md p-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-lg font-semibold">Add to {showAdder}</h3>
              <button className="text-slate-600" onClick={() => setShowAdder(null)}>✕</button>
            </div>
            <select className="border rounded-xl px-3 py-2 bg-white w-full mb-2" value={newCat} onChange={(e) => setNewCat(e.target.value)}>
              <option value="">Select category…</option>
              {[...TEMPLATES[showAdder]].map((c) => (<option key={c} value={c}>{c}</option>))}
            </select>
            <input type="text" placeholder="Other (custom name)" className="border rounded-xl px-3 py-2 w-full mb-2" value={newOther} onChange={(e) => setNewOther(e.target.value)} />
            <label className="flex items-center gap-2 text-sm text-slate-600 mb-2">
              <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
              Remember custom name as a subheading for future months
            </label>
            <input inputMode="decimal" type="number" step="0.01" placeholder="Amount" className="border rounded-xl px-3 py-2 w-full mb-3" value={newAmt} onChange={(e) => setNewAmt(e.target.value)} />
            <button className="bg-emerald-500 hover:bg-emerald-600 text-white font-semibold px-4 py-2 rounded-xl w-full" onClick={() => addItem(showAdder)}>Save</button>
          </div>
        </div>
      )}
    </div>
  );
}
