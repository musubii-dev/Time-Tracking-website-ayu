/** Reporting periods shared by the Spend and Profit pages. */
export const PERIODS = [
  { key: "month", label: "This month" },
  { key: "last", label: "Last month" },
  { key: "3m", label: "Last 3 months" },
  { key: "year", label: "This year" },
  { key: "all", label: "All time" },
] as const;
export type Period = (typeof PERIODS)[number]["key"];

export function shiftMonth(month: string, by: number): string {
  const d = new Date(`${month}-01T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + by);
  return d.toISOString().slice(0, 7);
}

export function monthLabel(month: string): string {
  return new Date(`${month}-01T00:00:00Z`).toLocaleString("en-US", { month: "short", year: "2-digit", timeZone: "UTC" });
}

/** First and last month (YYYY-MM) a period covers; null means no limit. */
export function periodRange(period: Period, thisMonth: string): [string | null, string | null] {
  switch (period) {
    case "month":
      return [thisMonth, thisMonth];
    case "last":
      return [shiftMonth(thisMonth, -1), shiftMonth(thisMonth, -1)];
    case "3m":
      return [shiftMonth(thisMonth, -2), thisMonth];
    case "year":
      return [`${thisMonth.slice(0, 4)}-01`, thisMonth];
    default:
      return [null, null];
  }
}
