/** The Sold Log row's money columns as they are now (before a new Product Cost is typed). */
export type CostBase = { revenue: number; cost: number; estProfit: number; wTax: number; tpca: number };

/**
 * What the Sold Log will show for a new Product Cost. Its formulas are linear in Product Cost (AX):
 * Est. Prfoit = Revenue − AX − …, so it moves by −Δ; w/Tax = Profit + T.R.E. (8% of AX + fees), so it moves by −0.92Δ.
 */
export function previewCost(b: CostBase, cost: number) {
  const d = cost - b.cost;
  return {
    pcr: b.revenue > 0 ? cost / b.revenue : null, // P.C.R. = AX / Revenue
    estProfit: Math.round(b.estProfit - d),
    wTax: Math.round(b.wTax - 0.92 * d),
    overBudget: b.tpca > 0 && cost > b.tpca,
  };
}
