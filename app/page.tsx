"use client";
import React from "react";
import ProfitCalculator from "../components/ProfitCalculator";
import EDPCalculator from "../components/EDPCalculator";

export default function Page() {
  const [tab, setTab] = React.useState<string>(() =>
    typeof window !== "undefined" ? (localStorage.getItem("ro-tab-v1") || "alchemist") : "alchemist"
  );
  React.useEffect(() => { try { localStorage.setItem("ro-tab-v1", tab); } catch {} }, [tab]);
  return (
    <>
      <div className="products" style={{ marginTop: 12, marginBottom: 12 }}>
        <div className={`pill ${tab === "alchemist" ? "active" : ""}`} onClick={() => setTab("alchemist")} role="button">
          <span className="pill-name">Alchemist</span>
        </div>
        <div className={`pill ${tab === "edp" ? "active" : ""}`} onClick={() => setTab("edp")} role="button">
          <span className="pill-name">SinX: Enchant Deadly Poison</span>
        </div>
      </div>
      {tab === "alchemist" ? <ProfitCalculator /> : <EDPCalculator />}
    </>
  );
}
