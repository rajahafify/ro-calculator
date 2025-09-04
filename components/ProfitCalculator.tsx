"use client";

import React from "react";

type Ingredient = { id: string; name: string; unitCost: number; qty: number };
type Product = {
  id: string;
  name: string;
  sellPrice: number; // per success
  successRate: number; // 0..1
  ingredients: Ingredient[];
  notes?: string;
};

type Preset = {
  key: string;
  name: string;
  ingredients: { name: string; qty: number }[];
};

const currencyFmt = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 2,
  minimumFractionDigits: 0,
});
const currency = (n: number) => currencyFmt.format(n);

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
    name: "New Product",
    sellPrice: 0,
    successRate: 0.5,
    ingredients: [newIngredient()],
  };
}

const STORAGE_KEY = "ro-brewing-products-v1";
const SETTINGS_KEY = "ro-brewing-settings-v1";

type Stats = {
  dex: number;
  luk: number;
  int: number;
  jobLevel: number; // 1..50 (pre-renewal)
  potionResearch: number; // 0..10
  preparePotion: number; // 0..10
  instructionChange: number; // 0..10 (Vanilmirth Homunculus)
  vanilmirthActive?: boolean; // counts IC only when active
};

type Formula = {
  base: number; // %
  dexPer: number; // % per DEX
  lukPer: number; // % per LUK
  intPer: number; // % per INT
  jobPer: number; // % per Job Lv
  researchPer: number; // % per Potion Research Lv
  ppPer: number; // % per Prepare Potion Lv (expected 3)
  icPer: number; // % per Instruction Change Lv (expected 1)
  clampMin: number; // %
  clampMax: number; // %
};

type Settings = {
  autoSuccess: boolean;
  stats: Stats;
  formula: Formula;
  itemModMode?: "min" | "avg" | "max";
};

const STANDARD_FORMULA: Formula = {
  base: 0,
  dexPer: 0.1,
  lukPer: 0.1,
  intPer: 0.05,
  jobPer: 0.2,
  researchPer: 1,
  ppPer: 3,
  icPer: 1,
  clampMin: 0,
  clampMax: 100,
};

const DEFAULT_SETTINGS: Settings = {
  autoSuccess: false,
  stats: {
    dex: 50,
    luk: 50,
    int: 50,
    jobLevel: 50,
    potionResearch: 10,
    preparePotion: 10,
    instructionChange: 0,
    vanilmirthActive: false,
  },
  // iRO Classic (Prepare Potion) success model based on iRO wiki
  // [3×PP + PR + IC + 0.2×Job + 0.1×DEX + 0.1×LUK + 0.05×INT + ItemMod]%
  formula: { ...STANDARD_FORMULA },
  itemModMode: "avg",
};

export default function ProfitCalculator() {
  // Deterministic SSR + CSR initial state to avoid hydration mismatch.
  const [products, setProducts] = React.useState<Product[]>(() => [
    sampleAcidBottle(),
    sampleCondensedWhite(),
  ]);
  const [activeId, setActiveId] = React.useState<string>(() => products[0]?.id ?? "");
  const [loaded, setLoaded] = React.useState(false);
  const [settings, setSettings] = React.useState<Settings>(DEFAULT_SETTINGS);
  const [alchemistOpen, setAlchemistOpen] = React.useState<boolean>(true);

  // Load from localStorage after mount, then enable persistence.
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
      const aopen = localStorage.getItem("ro-alchemist-open-v1");
      if (aopen != null) setAlchemistOpen(aopen === "1");
    } catch {
      // ignore
    } finally {
      setLoaded(true);
    }
  }, []);

  React.useEffect(() => {
    if (!loaded) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(products));
    } catch {
      // ignore
    }
  }, [products, loaded]);

  React.useEffect(() => {
    if (!loaded) return;
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
      localStorage.setItem("ro-alchemist-open-v1", alchemistOpen ? "1" : "0");
    } catch {
      // ignore
    }
  }, [settings, loaded, alchemistOpen]);

  const active = products.find((p) => p.id === activeId) ?? products[0];

  function updateActive(mut: (p: Product) => Product) {
    setProducts((prev) => prev.map((p) => (p.id === active.id ? mut({ ...p }) : p)));
  }

  function addProduct() {
    const p = newProduct();
    setProducts((prev) => [...prev, p]);
    setActiveId(p.id);
  }

  function duplicateProduct(id: string) {
    const p = products.find((x) => x.id === id);
    if (!p) return;
    const copy: Product = {
      ...p,
      id: crypto.randomUUID(),
      name: `${p.name} (Copy)`,
      ingredients: p.ingredients.map((i) => ({ ...i, id: crypto.randomUUID() })),
    };
    setProducts((prev) => [...prev, copy]);
    setActiveId(copy.id);
  }

  function removeProduct(id: string) {
    const idx = products.findIndex((p) => p.id === id);
    if (idx < 0) return;
    const next = products.filter((p) => p.id !== id);
    setProducts(next.length ? next : [newProduct()]);
    if (activeId === id) setActiveId(next[0]?.id ?? "");
  }

  function resetActive() {
    const replacement = { ...newProduct(), id: active.id };
    setProducts((prev) => prev.map((p) => (p.id === active.id ? replacement : p)));
  }

  function resetAll() {
    const defaults = [sampleAcidBottle(), sampleCondensedWhite()];
    setProducts(defaults);
    setActiveId(defaults[0]?.id ?? "");
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {}
  }

  function resetFormulaToStandard() {
    setSettings((s) => ({ ...s, formula: { ...STANDARD_FORMULA } }));
  }

  function resetSettingsToDefaults() {
    setSettings(DEFAULT_SETTINGS);
    try { localStorage.removeItem(SETTINGS_KEY); } catch {}
  }

  if (!active) return null;
  const successRange = calcSuccessFromStatsRange(settings, active);
  const selectedPct = settings.itemModMode === "min"
    ? successRange.min
    : settings.itemModMode === "max"
    ? successRange.max
    : successRange.avg;
  const effectiveSuccess = settings.autoSuccess
    ? clamp01(selectedPct / 100)
    : active.successRate;
  const c = calc({ ...active, successRate: effectiveSuccess });

  // Build formula breakdown for display
  const baseTerms = React.useMemo(() => {
    const { stats, formula } = settings;
    const terms = [
      { label: "Base", detail: "—", value: formula.base },
      { label: "DEX", detail: `${stats.dex} × ${round2(formula.dexPer)}%`, value: stats.dex * formula.dexPer },
      { label: "LUK", detail: `${stats.luk} × ${round2(formula.lukPer)}%`, value: stats.luk * formula.lukPer },
      { label: "INT", detail: `${stats.int} × ${round2(formula.intPer)}%`, value: stats.int * formula.intPer },
      { label: "Job Lv", detail: `${stats.jobLevel} × ${round2(formula.jobPer)}%`, value: stats.jobLevel * formula.jobPer },
      { label: "Potion Research", detail: `${stats.potionResearch} × ${round2(formula.researchPer)}%`, value: stats.potionResearch * formula.researchPer },
      { label: "Prepare Potion", detail: `${stats.preparePotion} × ${round2(formula.ppPer)}%`, value: stats.preparePotion * formula.ppPer },
      { label: "Instruction Change", detail: settings.stats.vanilmirthActive ? `${stats.instructionChange} × ${round2(formula.icPer)}%` : "Vanilmirth inactive",
        value: (settings.stats.vanilmirthActive ? stats.instructionChange : 0) * formula.icPer },
    ];
    return terms;
  }, [settings]);
  const baseTotal = React.useMemo(() => baseTerms.reduce((s, t) => s + t.value, 0), [baseTerms]);
  const [itemMin, itemMax] = getItemModifierRange(active.name);
  const itemAvg = (itemMin + itemMax) / 2;
  const clamped = successRange; // already computed in %

  function applyPreset(key: string) {
    const preset = PRESETS.find((x) => x.key === key);
    if (!preset) return;
    updateActive((p) => ({
      ...p,
      name: preset.name,
      ingredients: preset.ingredients.map((r) => ({ id: crypto.randomUUID(), name: r.name, unitCost: 0, qty: r.qty })),
    }));
  }

  return (
    <div className="panel">
      <section>
        <div className="products">
          {products.map((p) => (
            <div
              key={p.id}
              className={`pill ${p.id === active.id ? "active" : ""}`}
              onClick={() => setActiveId(p.id)}
              title={p.id === active.id ? "Active product" : "Switch product"}
              role="button"
            >
              <span className="pill-name">{p.name}</span>
              <button
                className="pill-x"
                title="Remove product"
                onClick={(e) => { e.stopPropagation(); removeProduct(p.id); }}
              >
                ✕
              </button>
            </div>
          ))}
          <button className="pill" onClick={addProduct}>+ New</button>
        </div>
      </section>

      {/* Summary moved above fold */}
      <div className="panel" style={{ marginTop: 16 }}>
        <h3 style={{ marginTop: 0 }}>Summary</h3>
        <div className="summary">
          <div className="card">
            <div className="muted">Attempt Cost</div>
            <div className="value">{currency(c.attemptCost)}</div>
          </div>
          <div className="card">
            <div className="muted">Success Rate</div>
            <div className="value">{Math.round(c.sr * 10000) / 100}%</div>
          </div>
          <div className="card">
            <div className="muted">Success Range (min/avg/max)</div>
            <div className="value">{fmtPct(successRange.min)} / {fmtPct(successRange.avg)} / {fmtPct(successRange.max)}</div>
          </div>
          <div className="card">
            <div className="muted">Expected Cost / Success</div>
            <div className="value">{Number.isFinite(c.expectedCostPerSuccess) ? currency(c.expectedCostPerSuccess) : "∞"}</div>
          </div>
          <div className="card">
            <div className="muted">Break-even Sell Price</div>
            <div className="value">{Number.isFinite(c.breakEven) ? currency(c.breakEven) : "∞"}</div>
          </div>
          <div className="card">
            <div className="muted">Profit / Success</div>
            <div className={`value ${c.profitPerSuccess >= 0 ? "good" : "bad"}`}>{currency(c.profitPerSuccess)}</div>
          </div>
          <div className="card">
            <div className="muted">Profit / Attempt</div>
            <div className={`value ${c.profitPerAttempt >= 0 ? "good" : "bad"}`}>{currency(c.profitPerAttempt)}</div>
          </div>
        </div>
        <div className="muted" style={{ marginTop: 10 }}>
          Notes: Profit/Success assumes 1 unit sold per successful craft. Profit/Attempt accounts for success chance.
        </div>
      </div>

      <div className="row">
        <div className="col">
          <div className="panel">
            <h3 style={{ marginTop: 0 }}>Product</h3>
            <div style={{ display: "grid", gap: 12 }}>
              <div>
                <label>Name</label>
                <input
                  type="text"
                  value={active.name}
                  onChange={(e) => updateActive((p) => ({ ...p, name: e.target.value }))}
                  placeholder="e.g., Acid Bottle, Condensed White Potion"
                />
              </div>
              <div>
                <label>Predefined Product</label>
                <select defaultValue="" onChange={(e) => { if (e.target.value) applyPreset(e.target.value); }}>
                  <option value="">— Select a preset —</option>
                  {PRESETS.map((t) => (
                    <option key={t.key} value={t.key}>{t.name}</option>
                  ))}
                </select>
                <div className="muted" style={{ fontSize: 12, marginTop: 6 }}>
                  Selecting a preset replaces the current ingredient list.
                </div>
              </div>
              <div className="row">
                <div className="col">
                  <label>Sell Price (per success)</label>
                  <input
                    type="number"
                    inputMode="numeric"
                    value={active.sellPrice}
                    onChange={(e) => updateActive((p) => ({ ...p, sellPrice: toNum(e.target.value) }))}
                    placeholder="e.g., 5000"
                  />
                </div>
                <div className="col">
                  <label>Success Rate (%)</label>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={100}
                    disabled={settings.autoSuccess}
                    value={Math.round((settings.autoSuccess ? effectiveSuccess : active.successRate) * 100 * 100) / 100}
                    onChange={(e) =>
                      updateActive((p) => ({ ...p, successRate: clamp01(toNum(e.target.value) / 100) }))
                    }
                    placeholder="e.g., 65"
                  />
                  <div className="help-inline" style={{ marginTop: 4 }}>
                    {settings.autoSuccess ? (
                      <>
                        <span className="muted">Auto:</span>
                        <span className="muted">min {fmtPct(successRange.min)}</span>
                        <span className="muted">• avg {fmtPct(successRange.avg)}</span>
                        <span className="muted">• max {fmtPct(successRange.max)}</span>
                        <span className="muted">({itemModifierHint(active.name)})</span>
                        <span className="muted">• Use</span>
                        <select
                          value={settings.itemModMode || "avg"}
                          onChange={(e) => setSettings((s) => ({ ...s, itemModMode: (e.target.value as any) }))}
                          style={{ width: 140 }}
                        >
                          <option value="min">Min</option>
                          <option value="avg">Avg</option>
                          <option value="max">Max</option>
                        </select>
                        <span className="muted">for profit</span>
                      </>
                    ) : (
                      <span className="muted">Tip: Toggle auto-calc in the Alchemist panel below.</span>
                    )}
                  </div>
                </div>
                <div className="col" style={{ alignSelf: "end" }}>
                  <label style={{ visibility: "hidden" }}>Mode</label>
                  <div className="controls-row">
                    <div
                      className={`chip ${settings.autoSuccess ? "on" : ""}`}
                      onClick={() => setSettings((s) => ({ ...s, autoSuccess: !s.autoSuccess }))}
                      role="button"
                      title="Toggle auto success from Alchemist stats"
                    >
                      Auto Success: {settings.autoSuccess ? "On" : "Off"}
                    </div>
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
                <input
                  type="text"
                  value={ing.name}
                  placeholder="e.g., Empty Bottle"
                  onChange={(e) =>
                    updateActive((p) => ({
                      ...p,
                      ingredients: p.ingredients.map((x) => (x.id === ing.id ? { ...x, name: e.target.value } : x)),
                    }))
                  }
                />
                <input
                  type="number"
                  inputMode="numeric"
                  value={ing.unitCost}
                  onChange={(e) =>
                    updateActive((p) => ({
                      ...p,
                      ingredients: p.ingredients.map((x) => (x.id === ing.id ? { ...x, unitCost: toNum(e.target.value) } : x)),
                    }))
                  }
                />
                <input
                  type="number"
                  inputMode="numeric"
                  value={ing.qty}
                  onChange={(e) =>
                    updateActive((p) => ({
                      ...p,
                      ingredients: p.ingredients.map((x) => (x.id === ing.id ? { ...x, qty: toNum(e.target.value) } : x)),
                    }))
                  }
                />
                <button
                  className="btn ghost"
                  title="Remove"
                  onClick={() => updateActive((p) => ({ ...p, ingredients: p.ingredients.filter((x) => x.id !== ing.id) }))}
                >
                  ✕
                </button>
              </div>
            ))}
            <div style={{ marginTop: 8 }}>
              <button className="btn" onClick={() => updateActive((p) => ({ ...p, ingredients: [...p.ingredients, newIngredient()] }))}>
                + Add Ingredient
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Alchemist stats and formula (collapsible) */}
      <div className="panel" style={{ marginTop: 16 }}>
        <div className="row" style={{ alignItems: "center" }}>
          <div className="col" style={{ flex: "1 1 auto" }}>
            <h3 style={{ marginTop: 0, marginBottom: 6 }}>Alchemist</h3>
            <div className="muted" style={{ fontSize: 12 }}>
              Stats and formula used to auto-calculate success.
            </div>
          </div>
          <div className="col" style={{ flex: "0 0 auto", display: "flex", gap: 8, justifyContent: "flex-end" }}>
            <button className="btn" onClick={() => setAlchemistOpen((v) => !v)}>
              {alchemistOpen ? "Hide" : "Show"}
            </button>
          </div>
        </div>
        {alchemistOpen && (
        <>
        <div className="row">
          <div className="col">
            <label>DEX</label>
            <input type="number" inputMode="numeric" value={settings.stats.dex} onChange={(e) => setSettings((s) => ({ ...s, stats: { ...s.stats, dex: toNum(e.target.value) } }))} />
          </div>
          <div className="col">
            <label>LUK</label>
            <input type="number" inputMode="numeric" value={settings.stats.luk} onChange={(e) => setSettings((s) => ({ ...s, stats: { ...s.stats, luk: toNum(e.target.value) } }))} />
          </div>
          <div className="col">
            <label>INT</label>
            <input type="number" inputMode="numeric" value={settings.stats.int} onChange={(e) => setSettings((s) => ({ ...s, stats: { ...s.stats, int: toNum(e.target.value) } }))} />
          </div>
          <div className="col">
            <label>Job Level</label>
            <input type="number" inputMode="numeric" value={settings.stats.jobLevel} onChange={(e) => setSettings((s) => ({ ...s, stats: { ...s.stats, jobLevel: toNum(e.target.value) } }))} />
          </div>
          <div className="col">
            <label>Potion Research Lv</label>
            <input type="number" inputMode="numeric" value={settings.stats.potionResearch} onChange={(e) => setSettings((s) => ({ ...s, stats: { ...s.stats, potionResearch: toNum(e.target.value) } }))} />
          </div>
          <div className="col">
            <label>Prepare Potion Lv</label>
            <input type="number" inputMode="numeric" value={settings.stats.preparePotion} onChange={(e) => setSettings((s) => ({ ...s, stats: { ...s.stats, preparePotion: toNum(e.target.value) } }))} />
          </div>
        </div>
        <div className="row" style={{ marginTop: 10 }}>
          <div className="col">
            <label>Instruction Change Lv</label>
            <input type="number" inputMode="numeric" value={settings.stats.instructionChange} onChange={(e) => setSettings((s) => ({ ...s, stats: { ...s.stats, instructionChange: toNum(e.target.value) } }))} />
          </div>
          <div className="col" style={{ alignSelf: "end" }}>
            <label style={{ visibility: "hidden" }}>Vanilmirth Active</label>
            <div>
              <label style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                <input
                  type="checkbox"
                  checked={!!settings.stats.vanilmirthActive}
                  onChange={(e) => setSettings((s) => ({ ...s, stats: { ...s.stats, vanilmirthActive: e.target.checked } }))}
                />
                Vanilmirth Active (counts IC)
              </label>
            </div>
          </div>
        </div>
        <details style={{ marginTop: 10 }}>
          <summary>Advanced: Tune Formula</summary>
          <div className="row" style={{ marginTop: 10 }}>
            <div className="col" style={{ flexBasis: "100%" }}>
              <button className="btn" onClick={resetFormulaToStandard}>Reset to Standard (iRO Classic)</button>
              <button className="btn ghost" style={{ marginLeft: 8 }} onClick={resetSettingsToDefaults}>Reset All Settings</button>
              {!formulaEquals(settings.formula, STANDARD_FORMULA) && (
                <span className="muted" style={{ marginLeft: 12 }}>Formula modified</span>
              )}
            </div>
          </div>
          <div className="row" style={{ marginTop: 10 }}>
            <div className="col">
              <label>Base (%)</label>
              <input type="number" inputMode="numeric" value={settings.formula.base} onChange={(e) => setSettings((s) => ({ ...s, formula: { ...s.formula, base: toNum(e.target.value) } }))} />
            </div>
            <div className="col">
              <label>DEX per point (%)</label>
              <input type="number" inputMode="numeric" value={settings.formula.dexPer} onChange={(e) => setSettings((s) => ({ ...s, formula: { ...s.formula, dexPer: toNum(e.target.value) } }))} />
            </div>
            <div className="col">
              <label>LUK per point (%)</label>
              <input type="number" inputMode="numeric" value={settings.formula.lukPer} onChange={(e) => setSettings((s) => ({ ...s, formula: { ...s.formula, lukPer: toNum(e.target.value) } }))} />
            </div>
            <div className="col">
              <label>INT per point (%)</label>
              <input type="number" inputMode="numeric" value={settings.formula.intPer} onChange={(e) => setSettings((s) => ({ ...s, formula: { ...s.formula, intPer: toNum(e.target.value) } }))} />
            </div>
          </div>
          <div className="row" style={{ marginTop: 10 }}>
            <div className="col">
              <label>Job per level (%)</label>
              <input type="number" inputMode="numeric" value={settings.formula.jobPer} onChange={(e) => setSettings((s) => ({ ...s, formula: { ...s.formula, jobPer: toNum(e.target.value) } }))} />
            </div>
            <div className="col">
              <label>Research per level (%)</label>
              <input type="number" inputMode="numeric" value={settings.formula.researchPer} onChange={(e) => setSettings((s) => ({ ...s, formula: { ...s.formula, researchPer: toNum(e.target.value) } }))} />
            </div>
            <div className="col">
              <label>Prepare Potion per lv (%)</label>
              <input type="number" inputMode="numeric" value={settings.formula.ppPer} onChange={(e) => setSettings((s) => ({ ...s, formula: { ...s.formula, ppPer: toNum(e.target.value) } }))} />
            </div>
            <div className="col">
              <label>Instruction Change per lv (%)</label>
              <input type="number" inputMode="numeric" value={settings.formula.icPer} onChange={(e) => setSettings((s) => ({ ...s, formula: { ...s.formula, icPer: toNum(e.target.value) } }))} />
            </div>
            <div className="col">
              <label>Clamp Min / Max (%)</label>
              <div className="row" style={{ gap: 8 }}>
                <input style={{ maxWidth: 120 }} type="number" inputMode="numeric" value={settings.formula.clampMin} onChange={(e) => setSettings((s) => ({ ...s, formula: { ...s.formula, clampMin: toNum(e.target.value) } }))} />
                <input style={{ maxWidth: 120 }} type="number" inputMode="numeric" value={settings.formula.clampMax} onChange={(e) => setSettings((s) => ({ ...s, formula: { ...s.formula, clampMax: toNum(e.target.value) } }))} />
              </div>
            </div>
          </div>
          <div className="muted" style={{ marginTop: 8 }}>
            Defaults reflect common pre-renewal guidance; adjust to match your server.
          </div>
        </details>
        </>
        )}
      </div>

      

      <div className="panel" style={{ marginTop: 16 }}>
        <h3 style={{ marginTop: 0 }}>Formula Breakdown</h3>
        <div className="formula mono">
          <div className="line">
            <span className="dim">Model:</span> Success% = clamp(Base + ItemMod, {settings.formula.clampMin}%..{settings.formula.clampMax}%)
          </div>
          <div className="line">
            <span className="dim">Formula:</span> [3×PP + PR + IC + 0.2×Job + 0.1×DEX + 0.1×LUK + 0.05×INT + ItemMod]%
          </div>
          <div className="line">
            <span className="dim">Base terms:</span>
          </div>
          <div className="formula-grid">
            <div className="dim">Term</div>
            <div className="dim">Detail</div>
            <div className="dim" style={{ textAlign: "right" }}>Contribution</div>
            {baseTerms.map((t) => (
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
          <div className="line" style={{ marginTop: 8 }}>
            <span className="dim">Item modifier:</span> min {round2(itemMin)}% / avg {round2(itemAvg)}% / max {round2(itemMax)}% ({itemModifierHint(active.name)})
          </div>
          <div className="line">
            <span className="dim">Unclamped:</span> min {round2(baseTotal + itemMin)}% / avg {round2(baseTotal + itemAvg)}% / max {round2(baseTotal + itemMax)}%
          </div>
          <div className="line">
            <span className="dim">Clamped:</span> min {fmtPct(clamped.min)} / avg {fmtPct(clamped.avg)} / max {fmtPct(clamped.max)}
          </div>
          {settings.autoSuccess && (
            <div className="line">
              <span className="dim">Selected for profit:</span> {settings.itemModMode?.toUpperCase() || "AVG"} → {fmtPct(
                settings.itemModMode === "min" ? clamped.min : settings.itemModMode === "max" ? clamped.max : clamped.avg
              )}
            </div>
          )}
        </div>
      </div>

      <div className="panel" style={{ marginTop: 16 }}>
        <details>
          <summary>Advanced: Save/Load and Share</summary>
          <div style={{ marginTop: 12 }}>
            <button className="btn" onClick={() => navigator.clipboard.writeText(window.location.href)}>
              Copy Page URL
            </button>
            <button
              className="btn"
              style={{ marginLeft: 8 }}
              onClick={() => navigator.clipboard.writeText(JSON.stringify(products, null, 2))}
            >
              Copy Products JSON
            </button>
            <button
              className="btn"
              style={{ marginLeft: 8 }}
              onClick={() => {
                const raw = window.prompt("Paste products JSON (array of products):");
                if (!raw) return;
                try {
                  const parsed = JSON.parse(raw) as Product[];
                  if (!Array.isArray(parsed) || !parsed.length) throw new Error("Invalid format");
                  // Ensure IDs exist and ingredient IDs too
                  const normalized = parsed.map((p) => ({
                    ...p,
                    id: p.id || crypto.randomUUID(),
                    ingredients: (p.ingredients || []).map((i) => ({
                      ...i,
                      id: i.id || crypto.randomUUID(),
                      qty: Number(i.qty) || 0,
                      unitCost: Number(i.unitCost) || 0,
                    })),
                    sellPrice: Number(p.sellPrice) || 0,
                    successRate: clamp01(Number(p.successRate) || 0),
                  }));
                  setProducts(normalized);
                  setActiveId(normalized[0].id);
                } catch (e) {
                  alert("Invalid JSON");
                }
              }}
            >
              Import Products JSON
            </button>
            <button className="btn" style={{ marginLeft: 8 }} onClick={resetAll}>
              Reset All (Clear Data)
            </button>
            <div className="muted" style={{ marginTop: 8 }}>
              Data is stored in your browser (localStorage). You can export/import via JSON.
            </div>
          </div>
        </details>
      </div>
    </div>
  );
}

function clamp01(n: number) {
  if (Number.isNaN(n)) return 0;
  return Math.max(0, Math.min(1, n));
}

function toNum(v: string) {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function clampPct(n: number, min: number, max: number) {
  return Math.max(min, Math.min(max, n));
}

function round2(n: number) {
  return Math.round(n * 100) / 100;
}

function formulaEquals(a: Formula, b: Formula) {
  const keys: (keyof Formula)[] = [
    "base","dexPer","lukPer","intPer","jobPer","researchPer","ppPer","icPer","clampMin","clampMax"
  ];
  return keys.every((k) => Math.abs((a[k] as number) - (b[k] as number)) < 1e-9);
}

function calcSuccessFromStatsRange(s: Settings, p: Product): { min: number; avg: number; max: number } {
  const { stats, formula } = s;
  const [itemMin, itemMax] = getItemModifierRange(p.name);
  const icBonus = (stats.vanilmirthActive ? stats.instructionChange : 0) * formula.icPer;
  const base =
    formula.base +
    stats.dex * formula.dexPer +
    stats.luk * formula.lukPer +
    stats.int * formula.intPer +
    stats.jobLevel * formula.jobPer +
    stats.potionResearch * formula.researchPer +
    stats.preparePotion * formula.ppPer +
    icBonus;
  const min = clampPct(base + itemMin, formula.clampMin, formula.clampMax);
  const max = clampPct(base + itemMax, formula.clampMin, formula.clampMax);
  const avg = clampPct(base + (itemMin + itemMax) / 2, formula.clampMin, formula.clampMax);
  return { min, avg, max };
}

function itemModifierHint(name: string) {
  const [min, max] = getItemModifierRange(name);
  const s = (n: number) => `${n >= 0 ? "+" : ""}${n}%`;
  return min === max ? s(min) : `${s(min)}~${s(max)}`;
}

function getItemModifierRange(name: string): [number, number] {
  const n = name.toLowerCase();
  // Condensed (Slim) potions — check before basic potions
  if (n.includes("condensed")) {
    if (n.includes("white")) return [-15, -5];
    if (n.includes("yellow")) return [-10, -5];
    if (n.includes("red")) return [-5, -5];
  }
  // Basic potions
  if (n.includes("red potion")) return [15, 25];
  if (n.includes("yellow potion")) return [15, 25];
  if (n.includes("white potion")) return [15, 25];
  if (n.includes("blue potion")) return [-5, -5];
  // Alcohol
  if (n.trim() === "alcohol" || n.includes(" alcohol")) return [5, 15];
  // Bottles & coats
  if (n.includes("acid bottle")) return [-5, 5];
  if (n.includes("bottle grenade")) return [-5, 5];
  if (n.includes("plant bottle")) return [-5, 5];
  if (n.includes("marine sphere bottle") || n.includes("marine sphere")) return [-5, 5];
  if (n.includes("glistening coat")) return [-15, -5];
  // Specials
  if (n.includes("anodyne")) return [-5, -5];
  if (n.includes("aloevera")) return [-5, -5];
  if (n.includes("embryo")) return [-5, -5];
  // Elemental potions (iRO wiki): -5
  if (n.includes("elemental potion")) return [-5, -5];
  return [0, 0];
}

function fmtPct(n: number) {
  return `${Math.round(n * 100) / 100}%`;
}

function sampleAcidBottle(): Product {
  return {
    id: crypto.randomUUID(),
    name: "Acid Bottle (Example)",
    sellPrice: 12000,
    successRate: 0.65,
    ingredients: [
      { id: crypto.randomUUID(), name: "Empty Bottle", unitCost: 500, qty: 1 },
      { id: crypto.randomUUID(), name: "Immortal Heart", unitCost: 700, qty: 1 },
      { id: crypto.randomUUID(), name: "Alcohol", unitCost: 2500, qty: 1 },
      { id: crypto.randomUUID(), name: "Detrimindexta", unitCost: 1500, qty: 1 },
    ],
    notes: "Example prices. Edit to your server economy.",
  };
}

function sampleCondensedWhite(): Product {
  return {
    id: crypto.randomUUID(),
    name: "Condensed White Potion (Example)",
    sellPrice: 25000,
    successRate: 0.55,
    ingredients: [
      { id: crypto.randomUUID(), name: "Empty Test Tube", unitCost: 800, qty: 1 },
      { id: crypto.randomUUID(), name: "White Potion", unitCost: 7000, qty: 1 },
      { id: crypto.randomUUID(), name: "Medicine Bowl", unitCost: 2000, qty: 1 },
    ],
  };
}

const PRESETS: Preset[] = [
  // Basic potions (iRO Classic: Prepare Potion)
  {
    key: "red-potion",
    name: "Red Potion",
    ingredients: [
      { name: "Potion Creation Guide", qty: 1 },
      { name: "Medicine Bowl", qty: 1 },
      { name: "Empty Potion Bottle", qty: 1 },
      { name: "Red Herb", qty: 1 },
    ],
  },
  {
    key: "yellow-potion",
    name: "Yellow Potion",
    ingredients: [
      { name: "Potion Creation Guide", qty: 1 },
      { name: "Medicine Bowl", qty: 1 },
      { name: "Empty Potion Bottle", qty: 1 },
      { name: "Yellow Herb", qty: 1 },
    ],
  },
  {
    key: "white-potion",
    name: "White Potion",
    ingredients: [
      { name: "Potion Creation Guide", qty: 1 },
      { name: "Medicine Bowl", qty: 1 },
      { name: "Empty Potion Bottle", qty: 1 },
      { name: "White Herb", qty: 1 },
    ],
  },
  {
    key: "blue-potion",
    name: "Blue Potion",
    ingredients: [
      { name: "Potion Creation Guide", qty: 1 },
      { name: "Medicine Bowl", qty: 1 },
      { name: "Empty Potion Bottle", qty: 1 },
      { name: "Blue Herb", qty: 1 },
      { name: "Scell", qty: 1 },
    ],
  },

  // Condensed (Slim) potions (Classic): Red/Yellow/White
  {
    key: "condensed-red",
    name: "Condensed Red Potion",
    ingredients: [
      { name: "Condensed Potion Creation Guide", qty: 1 },
      { name: "Medicine Bowl", qty: 1 },
      { name: "Empty Test Tube", qty: 1 },
      { name: "Red Potion", qty: 1 },
    ],
  },
  {
    key: "condensed-yellow",
    name: "Condensed Yellow Potion",
    ingredients: [
      { name: "Condensed Potion Creation Guide", qty: 1 },
      { name: "Medicine Bowl", qty: 1 },
      { name: "Empty Test Tube", qty: 1 },
      { name: "Yellow Potion", qty: 1 },
    ],
  },
  {
    key: "condensed-white",
    name: "Condensed White Potion",
    ingredients: [
      { name: "Condensed Potion Creation Guide", qty: 1 },
      { name: "Medicine Bowl", qty: 1 },
      { name: "Empty Test Tube", qty: 1 },
      { name: "White Potion", qty: 1 },
    ],
  },

  // Special concoctions
  {
    key: "anodyne",
    name: "Anodyne",
    ingredients: [
      { name: "Potion Creation Guide", qty: 1 },
      { name: "Medicine Bowl", qty: 1 },
      { name: "Empty Bottle", qty: 1 },
      { name: "Alcohol", qty: 1 },
      { name: "Ment", qty: 1 },
    ],
  },
  {
    key: "aloevera",
    name: "Aloevera",
    ingredients: [
      { name: "Potion Creation Guide", qty: 1 },
      { name: "Medicine Bowl", qty: 1 },
      { name: "Empty Bottle", qty: 1 },
      { name: "Honey", qty: 1 },
      { name: "Aloe", qty: 1 },
    ],
  },

  // Bottles and coats (for Creator skills)
  {
    key: "acid-bottle",
    name: "Acid Bottle",
    ingredients: [
      { name: "Empty Bottle", qty: 1 },
      { name: "Immortal Heart", qty: 1 },
      { name: "Acid Bottle Creation Guide", qty: 1 },
    ],
  },
  {
    key: "bottle-grenade",
    name: "Bottle Grenade",
    ingredients: [
      { name: "Empty Bottle", qty: 1 },
      { name: "Alcohol", qty: 1 },
      { name: "Fabric", qty: 1 },
      { name: "Bottle Grenade Creation Guide", qty: 1 },
    ],
  },
  {
    key: "plant-bottle",
    name: "Plant Bottle",
    ingredients: [
      { name: "Empty Bottle", qty: 1 },
      { name: "Maneater Blossom", qty: 2 },
      { name: "Plant Bottle Creation Guide", qty: 1 },
    ],
  },
  {
    key: "marine-sphere-bottle",
    name: "Marine Sphere Bottle",
    ingredients: [
      { name: "Empty Bottle", qty: 1 },
      { name: "Tendon", qty: 1 },
      { name: "Detonator", qty: 1 },
      { name: "Marine Sphere Creation Guide", qty: 1 },
    ],
  },
  {
    key: "glistening-coat",
    name: "Glistening Coat",
    ingredients: [
      { name: "Empty Bottle", qty: 1 },
      { name: "Heart of Mermaid", qty: 1 },
      { name: "Alcohol", qty: 1 },
      { name: "Zenorc's Fang", qty: 1 },
      { name: "Glistening Coat Creation Guide", qty: 1 },
    ],
  },

  // Homunculus
  {
    key: "embryo",
    name: "Embryo",
    ingredients: [
      { name: "Dew of Yggdrasil", qty: 1 },
      { name: "Seed of Life", qty: 1 },
      { name: "Glass Tube", qty: 1 },
      { name: "Medicine Bowl", qty: 1 },
      { name: "Potion Creation Guide", qty: 1 },
    ],
  },
];
