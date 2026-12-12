export interface FinancingQuote {
  vehicleKitCostNgn: number;
  depositNgn: number;
  financedAmountNgn: number;
  tenureMonths: number;
  totalWeeks: number;
  weeklyPaymentNgn: number;
  totalPayableNgn: number;
  estimatedWeeklyFuelSavingsNgn: number;
  netWeeklyDriverGainNgn: number;
}

/**
 * Computes Hire-Purchase / Murabaha CNG conversion financing terms.
 * Supported principal range: ₦1,050,000 – ₦1,300,000
 * Supported tenures: 3, 4, 6, 9, 12 months
 */
export function calculateFinancingQuote(
  kitCostNgn: number,
  tenureMonths: number,
  depositPercent = 0.1
): FinancingQuote {
  const clampedCost = Math.min(Math.max(kitCostNgn, 1_050_000), 1_300_000);
  const validTenures = [3, 4, 6, 9, 12];
  const months = validTenures.includes(tenureMonths) ? tenureMonths : 4;

  const depositNgn = Math.round(clampedCost * depositPercent);
  const principalNgn = clampedCost - depositNgn;

  // Flat monthly profit/financing rate of 2.8% (Murabaha/Hire-Purchase markup)
  const markupRate = 0.028 * months;
  const totalPayableNgn = Math.round(principalNgn * (1 + markupRate));
  const totalWeeks = Math.round((months * 52) / 12);
  const weeklyPaymentNgn = Math.ceil(totalPayableNgn / totalWeeks / 100) * 100;

  // Average Nigerian e-hailing driver spends ~₦95,000/week on PMS vs ~₦38,000/week on CNG
  const estimatedWeeklyFuelSavingsNgn = 57_000;
  const netWeeklyDriverGainNgn = estimatedWeeklyFuelSavingsNgn - weeklyPaymentNgn;

  return {
    vehicleKitCostNgn: clampedCost,
    depositNgn,
    financedAmountNgn: principalNgn,
    tenureMonths: months,
    totalWeeks,
    weeklyPaymentNgn,
    totalPayableNgn,
    estimatedWeeklyFuelSavingsNgn,
    netWeeklyDriverGainNgn,
  };
}

export function formatNgn(amount: number): string {
  return new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: "NGN",
    maximumFractionDigits: 0,
  }).format(amount);
}
