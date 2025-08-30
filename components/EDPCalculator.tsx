"use client";

import React from "react";

type Ingredient = { id: string; name: string; unitCost: number; qty: number };
type Product = {
  id: string;
  name: string;
  sellPrice: number; // per success
  successRate: number; // 0..1 (manual override when auto off)
  ingredients: Ingredient[];
  notes?: string;
};

const currency = (n: number) =>
  n.toLocaleString(undefined, { maximumFractionDigits: 2, minimumFractionDigits: 0 });

function calcAttemptCost(p: Product) {
  return p.ingredients.reduce((s, i) => s + i.unitCost * i.qty, 0);
}

function calc(p: Product) {
  const attemptCost = calcAttemptCost(p);
  const sr = Math.max(0, Math.min(1, p.successRate || 0));
  const expectedCostPerSuccess = sr > 0 ? attemptCost / sr : Infinity;
  const profitPerSuccess = p.sellPrice - expectedCostPerSuccess;
  const profitPerAttempt = p.sellPrice * sr - attemptCost;
  const breakEven = expectedCostPerSuccess;
  return { attemptCost, expectedCostPerSuccess, profitPerSuccess, profitPerAttempt, breakEven, sr };
}

function newIngredient(): Ingredient {
  return { id: crypto.randomUUID(), name: "", unitCost: 0, qty: 1 };
}

function newProduct(): Product {
  return {
    id: crypto.randomUUID(),
    name: "Poison Bottle",
    sellPrice: 0,
    successRate: 0.5,
    ingredients: [newIngredient()],
  };
}

// Storage keys dedicated for EDP tab
const STORAGE_KEY = "ro-edp-products-v1";
const SETTINGS_KEY = "ro-edp-settings-v1";

type Stats = {
  dex: number;
  luk: number;
  int: number;
  jobLevel: number; // 1..70 pre-renewal 2-1? allow any
  cdpLevel: number; // Create Deadly Poison skill level 1..10
};

type Formula = {
  base: number; // %
  dexPer: number; // % per DEX
  lukPer: number; // % per LUK
  intPer: number; // % per INT
  jobPer: number; // % per Job Lv
  cdpPer: number; // % per Create Deadly Poison Lv
  clampMin: number; // %
  clampMax: number; // %
};

type Settings = {
  autoSuccess: boolean;
  stats: Stats;
  formula: Formula;
};

// Conservative defaults; adjust in Advanced to match server.
const STANDARD_FORMULA: Formula = {
  base: 0,
  dexPer: 0.1,
  lukPer: 0.1,
  intPer: 0.05,
  jobPer: 0.2,
  cdpPer: 1.5, // placeholder; tune in Advanced
  clampMin: 0,
  clampMax: 100,
};

const DEFAULT_SETTINGS: Settings = {
  autoSuccess: true,
  stats: {
    dex: 50,
    luk: 50,
    int: 50,
    jobLevel: 70,
    cdpLevel: 10,
  },
  formula: { ...STANDARD_FORMULA },
};

export default function EDPCalculator() {
  const [products, setProducts] = React.useState<Product[]>(() => [samplePoisonBottle()]);
  const [activeId, setActiveId] = React.useState<string>(() => products[0]?.id ?? "");
  const [loaded, setLoaded] = React.useState(false);
  const [settings, setSettings] = React.useState<Settings>(DEFAULT_SETTINGS);

  React.useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Product[];
        if (Array.isArray(parsed) && parsed.length) {
          setProducts(parsed);
          setActiveId(parsed[0]?.id ?? "");
        }
      }
      const sraw = localStorage.getItem(SETTINGS_KEY);
      if (sraw) {
        const parsed = JSON.parse(sraw) as Partial<Settings>;
        if (parsed && typeof parsed === "object") {
          setSettings({
            ...DEFAULT_SETTINGS,
            ...parsed,
            stats: { ...DEFAULT_SETTINGS.stats, ...(parsed.stats || {}) },
            formula: { ...DEFAULT_SETTINGS.formula, ...(parsed.formula || {}) },
          });
        }
      }
    } catch {}
    setLoaded(true);
  }, []);

  React.useEffect(() => {
    if (!loaded) return;
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(products)); } catch {}
  }, [products, loaded]);

  React.useEffect(() => {
    if (!loaded) return;
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch {}
  }, [settings, loaded]);

  const active = products.find((p) => p.id === activeId) ?? products[0];
  function updateActive(mut: (p: Product) => Product) {
    setProducts((prev) => prev.map((p) => (p.id === active.id ? mut({ ...p }) : p)));
  }
  function addProduct() { const p = newProduct(); setProducts((prev) => [...prev, p]); setActiveId(p.id); }
  function duplicateProduct(id: string) {
    const p = products.find((x) => x.id === id); if (!p) return;
    const copy: Product = { ...p, id: crypto.randomUUID(), name: `${p.name} (Copy)`, ingredients: p.ingredients.map((i) => ({ ...i, id: crypto.randomUUID() })) };
    setProducts((prev) => [...prev, copy]); setActiveId(copy.id);
  }
  function removeProduct(id: string) {
    const next = products.filter((p) => p.id !== id);
    setProducts(next.length ? next : [newProduct()]);
    if (activeId === id) setActiveId(next[0]?.id ?? "");
  }
  function resetActive() { const replacement = { ...newProduct(), id: active.id }; setProducts((prev) => prev.map((p) => (p.id === active.id ? replacement : p))); }

  if (!active) return null;

  // Auto success based on SinX stats
  const s = settings.stats, f = settings.formula;
  const base = f.base + s.dex * f.dexPer + s.luk * f.lukPer + s.int * f.intPer + s.jobLevel * f.jobPer + s.cdpLevel * f.cdpPer;
  const clamped = clampPct(base, f.clampMin, f.clampMax);
  const effectiveSuccess = settings.autoSuccess ? clamp01(clamped / 100) : active.successRate;
  const c = calc({ ...active, successRate: effectiveSuccess });

  const terms = [
    { label: "Base", detail: "—", value: f.base },
    { label: "DEX", detail: `${s.dex} × ${round2(f.dexPer)}%`, value: s.dex * f.dexPer },
    { label: "LUK", detail: `${s.luk} × ${round2(f.lukPer)}%`, value: s.luk * f.lukPer },
    { label: "INT", detail: `${s.int} × ${round2(f.intPer)}%`, value: s.int * f.intPer },
    { label: "Job Lv", detail: `${s.jobLevel} × ${round2(f.jobPer)}%`, value: s.jobLevel * f.jobPer },
    { label: "CDP Lv", detail: `${s.cdpLevel} × ${round2(f.cdpPer)}%`, value: s.cdpLevel * f.cdpPer },
  ];
  const baseTotal = terms.reduce((sum, t) => sum + t.value, 0);

  return (
    <div className="panel">
      <section>
        <div className="products">
          {products.map((p) => (
            <div key={p.id} className={`pill ${p.id === active.id ? "active" : ""}`} onClick={() => setActiveId(p.id)} role="button">
              <span className="pill-name">{p.name}</span>
              <button className="pill-x" title="Remove product" onClick={(e) => { e.stopPropagation(); removeProduct(p.id); }}>✕</button>
            </div>
          ))}
          <button className="pill" onClick={addProduct}>+ New</button>
        </div>
      </section>

      <div className="panel" style={{ marginTop: 16 }}>
        <h3 style={{ marginTop: 0 }}>Summary</h3>
        <div className="summary">
          <div className="card"><div className="muted">Attempt Cost</div><div className="value">{currency(c.attemptCost)}</div></div>
          <div className="card"><div className="muted">Success Rate</div><div className="value">{Math.round(c.sr * 10000) / 100}%</div></div>
          <div className="card"><div className="muted">Expected Cost / Success</div><div className="value">{Number.isFinite(c.expectedCostPerSuccess) ? currency(c.expectedCostPerSuccess) : "∞"}</div></div>
          <div className="card"><div className="muted">Break-even Sell Price</div><div className="value">{Number.isFinite(c.breakEven) ? currency(c.breakEven) : "∞"}</div></div>
          <div className="card"><div className="muted">Profit / Success</div><div className={`value ${c.profitPerSuccess >= 0 ? "good" : "bad"}`}>{currency(c.profitPerSuccess)}</div></div>
          <div className="card"><div className="muted">Profit / Attempt</div><div className={`value ${c.profitPerAttempt >= 0 ? "good" : "bad"}`}>{currency(c.profitPerAttempt)}</div></div>
        </div>
      </div>

      <div className="row">
        <div className="col">
          <div className="panel">
            <h3 style={{ marginTop: 0 }}>Product</h3>
            <div style={{ display: "grid", gap: 12 }}>
              <div>
                <label>Name</label>
                <input type="text" value={active.name} onChange={(e) => updateActive((p) => ({ ...p, name: e.target.value }))} placeholder="Poison Bottle" />
              </div>
              <div className="row">
                <div className="col">
                  <label>Sell Price (per success)</label>
                  <input type="number" inputMode="numeric" value={active.sellPrice} onChange={(e) => updateActive((p) => ({ ...p, sellPrice: toNum(e.target.value) }))} placeholder="e.g., 300000" />
                </div>
                <div className="col">
                  <label>Success Rate (%)</label>
                  <input type="number" inputMode="numeric" min={0} max={100} disabled={settings.autoSuccess} value={Math.round((settings.autoSuccess ? effectiveSuccess : active.successRate) * 100 * 100) / 100} onChange={(e) => updateActive((p) => ({ ...p, successRate: clamp01(toNum(e.target.value) / 100) }))} />
                  <div className="help-inline" style={{ marginTop: 4 }}>
                    {settings.autoSuccess ? (
                      <>
                        <span className="muted">Auto:</span>
                        <span className="muted">{round2(clamped)}%</span>
                      </>
                    ) : (
                      <span className="muted">Tip: Toggle auto-calc in SinX panel.</span>
                    )}
                  </div>
                </div>
                <div className="col" style={{ alignSelf: "end" }}>
                  <label style={{ visibility: "hidden" }}>Mode</label>
                  <div className="controls-row">
                    <div className={`chip ${settings.autoSuccess ? "on" : ""}`} onClick={() => setSettings((s) => ({ ...s, autoSuccess: !s.autoSuccess }))}>Auto Success: {settings.autoSuccess ? "On" : "Off"}</div>
                  </div>
                </div>
              </div>

              <div className="row" style={{ gap: 8 }}>
                <button className="btn" onClick={() => duplicateProduct(active.id)}>Duplicate</button>
                <button className="btn" onClick={() => removeProduct(active.id)}>Delete</button>
                <button className="btn" onClick={resetActive}>Reset</button>
              </div>
            </div>
          </div>
        </div>

        <div className="col">
          <div className="panel">
            <h3 style={{ marginTop: 0 }}>Ingredients</h3>
            <div className="grid">
              <div className="head">Item</div>
              <div className="head">Unit Cost</div>
              <div className="head">Qty</div>
              <div />
            </div>
            {active.ingredients.map((ing) => (
              <div className="grid" key={ing.id}>
                <input type="text" value={ing.name} placeholder="e.g., Venom Canine" onChange={(e) => updateActive((p) => ({ ...p, ingredients: p.ingredients.map((x) => (x.id === ing.id ? { ...x, name: e.target.value } : x)) }))} />
                <input type="number" inputMode="numeric" value={ing.unitCost} onChange={(e) => updateActive((p) => ({ ...p, ingredients: p.ingredients.map((x) => (x.id === ing.id ? { ...x, unitCost: toNum(e.target.value) } : x)) }))} />
                <input type="number" inputMode="numeric" value={ing.qty} onChange={(e) => updateActive((p) => ({ ...p, ingredients: p.ingredients.map((x) => (x.id === ing.id ? { ...x, qty: toNum(e.target.value) } : x)) }))} />
                <button className="btn ghost" title="Remove" onClick={() => updateActive((p) => ({ ...p, ingredients: p.ingredients.filter((x) => x.id !== ing.id) }))}>✕</button>
              </div>
            ))}
            <div style={{ marginTop: 8 }}>
              <button className="btn" onClick={() => updateActive((p) => ({ ...p, ingredients: [...p.ingredients, newIngredient()] }))}>+ Add Ingredient</button>
            </div>
          </div>
        </div>
      </div>

      <div className="panel" style={{ marginTop: 16 }}>
        <div className="row" style={{ alignItems: "center" }}>
          <div className="col" style={{ flex: "1 1 auto" }}>
            <h3 style={{ marginTop: 0, marginBottom: 6 }}>SinX (Create Deadly Poison)</h3>
            <div className="muted" style={{ fontSize: 12 }}>Stats and formula for success chance.</div>
          </div>
        </div>

        <div className="row">
          <div className="col"><label>DEX</label><input type="number" inputMode="numeric" value={settings.stats.dex} onChange={(e) => setSettings((s) => ({ ...s, stats: { ...s.stats, dex: toNum(e.target.value) } }))} /></div>
          <div className="col"><label>LUK</label><input type="number" inputMode="numeric" value={settings.stats.luk} onChange={(e) => setSettings((s) => ({ ...s, stats: { ...s.stats, luk: toNum(e.target.value) } }))} /></div>
          <div className="col"><label>INT</label><input type="number" inputMode="numeric" value={settings.stats.int} onChange={(e) => setSettings((s) => ({ ...s, stats: { ...s.stats, int: toNum(e.target.value) } }))} /></div>
          <div className="col"><label>Job Level</label><input type="number" inputMode="numeric" value={settings.stats.jobLevel} onChange={(e) => setSettings((s) => ({ ...s, stats: { ...s.stats, jobLevel: toNum(e.target.value) } }))} /></div>
          <div className="col"><label>CDP Lv</label><input type="number" inputMode="numeric" value={settings.stats.cdpLevel} onChange={(e) => setSettings((s) => ({ ...s, stats: { ...s.stats, cdpLevel: toNum(e.target.value) } }))} /></div>
        </div>

        <details style={{ marginTop: 10 }}>
          <summary>Advanced: Tune Formula</summary>
          <div className="row" style={{ marginTop: 10 }}>
            <div className="col"><label>Base (%)</label><input type="number" inputMode="numeric" value={settings.formula.base} onChange={(e) => setSettings((s) => ({ ...s, formula: { ...s.formula, base: toNum(e.target.value) } }))} /></div>
            <div className="col"><label>DEX per point (%)</label><input type="number" inputMode="numeric" value={settings.formula.dexPer} onChange={(e) => setSettings((s) => ({ ...s, formula: { ...s.formula, dexPer: toNum(e.target.value) } }))} /></div>
            <div className="col"><label>LUK per point (%)</label><input type="number" inputMode="numeric" value={settings.formula.lukPer} onChange={(e) => setSettings((s) => ({ ...s, formula: { ...s.formula, lukPer: toNum(e.target.value) } }))} /></div>
            <div className="col"><label>INT per point (%)</label><input type="number" inputMode="numeric" value={settings.formula.intPer} onChange={(e) => setSettings((s) => ({ ...s, formula: { ...s.formula, intPer: toNum(e.target.value) } }))} /></div>
          </div>
          <div className="row" style={{ marginTop: 10 }}>
            <div className="col"><label>Job per level (%)</label><input type="number" inputMode="numeric" value={settings.formula.jobPer} onChange={(e) => setSettings((s) => ({ ...s, formula: { ...s.formula, jobPer: toNum(e.target.value) } }))} /></div>
            <div className="col"><label>CDP per level (%)</label><input type="number" inputMode="numeric" value={settings.formula.cdpPer} onChange={(e) => setSettings((s) => ({ ...s, formula: { ...s.formula, cdpPer: toNum(e.target.value) } }))} /></div>
            <div className="col">
              <label>Clamp Min / Max (%)</label>
              <div className="row" style={{ gap: 8 }}>
                <input style={{ maxWidth: 120 }} type="number" inputMode="numeric" value={settings.formula.clampMin} onChange={(e) => setSettings((s) => ({ ...s, formula: { ...s.formula, clampMin: toNum(e.target.value) } }))} />
                <input style={{ maxWidth: 120 }} type="number" inputMode="numeric" value={settings.formula.clampMax} onChange={(e) => setSettings((s) => ({ ...s, formula: { ...s.formula, clampMax: toNum(e.target.value) } }))} />
              </div>
            </div>
          </div>
          <div className="muted" style={{ marginTop: 8 }}>
            Defaults are placeholders; please tune to match your server's CDP formula.
          </div>
        </details>
      </div>

      <div className="panel" style={{ marginTop: 16 }}>
        <h3 style={{ marginTop: 0 }}>Formula Breakdown</h3>
        <div className="formula mono">
          <div className="line"><span className="dim">Model:</span> Success% = clamp(Base, {settings.formula.clampMin}%..{settings.formula.clampMax}%)</div>
          <div className="line"><span className="dim">Formula:</span> [Base + 0.1×DEX + 0.1×LUK + 0.05×INT + 0.2×Job + CDP×{round2(settings.formula.cdpPer)}]%</div>
          <div className="formula-grid">
            <div className="dim">Term</div>
            <div className="dim">Detail</div>
            <div className="dim" style={{ textAlign: "right" }}>Contribution</div>
            {terms.map((t) => (
              <React.Fragment key={t.label}>
                <div>{t.label}</div>
                <div className="dim">{t.detail}</div>
                <div style={{ textAlign: "right" }}>{round2(t.value)}%</div>
              </React.Fragment>
            ))}
            <div className="kpi">Base Total</div>
            <div></div>
            <div className="kpi" style={{ textAlign: "right" }}>{round2(baseTotal)}%</div>
          </div>
          <div className="line"><span className="dim">Clamped:</span> {round2(clamped)}%</div>
        </div>
      </div>
    </div>
  );
}

function clamp01(n: number) { if (Number.isNaN(n)) return 0; return Math.max(0, Math.min(1, n)); }
function toNum(v: string) { const n = Number(v); return Number.isFinite(n) ? n : 0; }
function clampPct(n: number, min: number, max: number) { return Math.max(min, Math.min(max, n)); }
function round2(n: number) { return Math.round(n * 100) / 100; }

function samplePoisonBottle(): Product {
  return {
    id: crypto.randomUUID(),
    name: "Poison Bottle (Example)",
    sellPrice: 300000,
    successRate: 0.5,
    ingredients: [
      { id: crypto.randomUUID(), name: "Venom Canine", unitCost: 2000, qty: 1 },
      { id: crypto.randomUUID(), name: "Cactus Needle", unitCost: 800, qty: 1 },
      { id: crypto.randomUUID(), name: "Karvodailnirol", unitCost: 20000, qty: 1 },
      { id: crypto.randomUUID(), name: "Empty Bottle", unitCost: 500, qty: 1 },
    ],
    notes: "Example only. Adjust recipe and costs per server.",
  };
}

