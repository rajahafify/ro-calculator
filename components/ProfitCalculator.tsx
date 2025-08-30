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
  jobLevel: number; // 1..50 (pre-renewal)
  potionResearch: number; // 0..10
};

type Formula = {
  base: number; // %
  dexPer: number; // % per DEX
  lukPer: number; // % per LUK
  jobPer: number; // % per Job Lv
  researchPer: number; // % per Potion Research Lv
  clampMin: number; // %
  clampMax: number; // %
};

type Settings = {
  autoSuccess: boolean;
  stats: Stats;
  formula: Formula;
};

const DEFAULT_SETTINGS: Settings = {
  autoSuccess: false,
  stats: { dex: 50, luk: 50, jobLevel: 50, potionResearch: 10 },
  // Approximate pre-renewal guidance; adjust per server if needed
  formula: { base: 0, dexPer: 0.2, lukPer: 0.1, jobPer: 0.2, researchPer: 4, clampMin: 0, clampMax: 100 },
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
    } catch {
      // ignore
    }
  }, [settings, loaded]);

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

  if (!active) return null;
  const effectiveSuccess = settings.autoSuccess
    ? clamp01(calcSuccessFromStats(settings, active) / 100)
    : active.successRate;
  const c = calc({ ...active, successRate: effectiveSuccess });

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
                  <div className="muted" style={{ fontSize: 12, marginTop: 6 }}>
                    {settings.autoSuccess
                      ? `Auto from stats: ${Math.round(effectiveSuccess * 10000) / 100}% (item modifier ${itemModifierHint(active.name)}%)`
                      : "Tip: Toggle auto-calc in Chemist Stats below."}
                  </div>
                </div>
                <div className="col" style={{ alignSelf: "end" }}>
                  <label style={{ visibility: "hidden" }}>Mode</label>
                  <button className="btn" onClick={() => setSettings((s) => ({ ...s, autoSuccess: !s.autoSuccess }))}>
                    {settings.autoSuccess ? "Disable Auto Success" : "Enable Auto Success"}
                  </button>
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

      {/* Chemist stats and formula */}
      <div className="panel" style={{ marginTop: 16 }}>
        <h3 style={{ marginTop: 0 }}>Chemist Stats</h3>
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
            <label>Job Level</label>
            <input type="number" inputMode="numeric" value={settings.stats.jobLevel} onChange={(e) => setSettings((s) => ({ ...s, stats: { ...s.stats, jobLevel: toNum(e.target.value) } }))} />
          </div>
          <div className="col">
            <label>Potion Research Lv</label>
            <input type="number" inputMode="numeric" value={settings.stats.potionResearch} onChange={(e) => setSettings((s) => ({ ...s, stats: { ...s.stats, potionResearch: toNum(e.target.value) } }))} />
          </div>
        </div>
        <details style={{ marginTop: 10 }}>
          <summary>Advanced: Tune Formula</summary>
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
      </div>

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

function calcSuccessFromStats(s: Settings, p: Product): number {
  const { stats, formula } = s;
  const itemMod = getItemModifier(p.name);
  const raw =
    formula.base +
    stats.dex * formula.dexPer +
    stats.luk * formula.lukPer +
    stats.jobLevel * formula.jobPer +
    stats.potionResearch * formula.researchPer +
    itemMod;
  return clampPct(raw, formula.clampMin, formula.clampMax);
}

function itemModifierHint(name: string) {
  const v = getItemModifier(name);
  return (v >= 0 ? "+" : "") + v;
}

function getItemModifier(name: string): number {
  const n = name.toLowerCase();
  // Condensed (Slim) potions
  if (n.includes("condensed")) {
    if (n.includes("white")) return -10;
    if (n.includes("yellow")) return -7;
    if (n.includes("red")) return -5;
  }
  // Basic potions
  if (n.includes("red potion")) return +20;
  if (n.includes("yellow potion")) return +20;
  if (n.includes("white potion")) return +20;
  if (n.includes("blue potion")) return -5;
  // Bottles & coats
  if (n.includes("acid bottle")) return 0;
  if (n.includes("bottle grenade")) return 0;
  if (n.includes("plant bottle")) return 0;
  if (n.includes("marine sphere bottle") || n.includes("marine sphere")) return 0;
  if (n.includes("glistening coat")) return -10;
  // Specials
  if (n.includes("anodyne")) return -5;
  if (n.includes("aloevera")) return -5;
  if (n.includes("embryo")) return -5;
  return 0;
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
