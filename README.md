# RO Brewing Profit Calculator (Pre-Renewal)

A minimal Next.js app to estimate profitability of pre-renewal brewing in Ragnarok Online. Enter your own server’s prices and your observed/assumed success rate to compute:

- Attempt cost
- Expected cost per successful craft
- Break-even sell price
- Profit per success
- Profit per attempt (accounts for success chance)

## Quick Start

- Install: `npm install`
- Dev server: `npm run dev` then open `http://localhost:3000`
- Production build: `npm run build && npm start`

## Notes

- Success rate: This tool does not hardcode pre-renewal brewing formulas because they vary by server. Input the success rate you expect for your character (based on DEX/LUK, Job Lv, skills, ranked bonuses, events, etc.).
- Data storage: Recipes and inputs persist in your browser via localStorage. Use the “Advanced” section to copy/export JSON.
- Sample recipes: Acid Bottle and Condensed White Potion are included with placeholder prices—adjust to your economy.

## Editing Recipes

- Click a product pill to switch.
- Update sell price and success rate (%).
- Add/remove ingredients and set unit costs and quantities.
- Duplicate a product to compare variations.

## Roadmap Ideas

- Built-in pre-renewal success-rate helper (inputs: DEX/LUK/JobLv/skills) for guidance.
- Batch simulation (e.g., expected outcomes for N attempts).
- Tax/fee settings and vendor overhead.

PRs and suggestions welcome.
