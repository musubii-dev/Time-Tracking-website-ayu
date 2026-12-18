const TONES: Record<string, "good" | "info" | "warn" | "bad" | ""> = {
  "to buy": "warn",
  "label only": "info",
  purchased: "info",
  stocked: "info",
  labeled: "info",
  shipped: "good",
  returned: "bad",
  refunded: "bad",
  "out of stock": "bad",
};

export function statusTone(status: string): "good" | "info" | "warn" | "bad" | "" {
  const s = status.toLowerCase();
  if (s in TONES) return TONES[s];
  if (/(deliver|receiv|complet|paid|done|arrived)/.test(s)) return "good";
  if (/(ship|transit|order|sent)/.test(s)) return "info";
  if (/(pend|process|await|wait|hold|draft)/.test(s)) return "warn";
  if (/(cancel|return|refund|fail|lost)/.test(s)) return "bad";
  return "";
}

export default function StatusBadge({ status }: { status: string }) {
  return <span className={`badge ${statusTone(status)}`}>{status}</span>;
}
