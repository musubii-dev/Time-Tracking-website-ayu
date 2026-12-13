import { refreshOrders } from "@/app/(admin)/actions";

export default function SheetNotice({ source, error }: { source: "sheet" | "demo"; error?: string }) {
  if (source === "sheet") return null;
  return (
    <div className={`notice ${error ? "error" : "demo"}`}>
      <div style={{ flex: 1 }}>
        {error ? (
          <>
            <strong>Couldn&apos;t read the Google Sheet.</strong> Showing sample data. {error}
          </>
        ) : (
          <>
            <strong>These are SAMPLE orders, not your Sold Log.</strong> The Google key (GOOGLE_SERVICE_ACCOUNT_JSON) isn&apos;t
            set on Railway yet. Add it and share the sheet with the service account to see your real orders.
          </>
        )}
      </div>
      <form action={refreshOrders}>
        <button className="btn ghost sm">Retry</button>
      </form>
    </div>
  );
}
