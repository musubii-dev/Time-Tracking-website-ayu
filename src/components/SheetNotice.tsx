import { refreshOrders } from "@/app/(admin)/actions";

export default function SheetNotice({ source, error }: { source: "sheet" | "demo"; error?: string }) {
  if (source === "sheet") return null;
  return (
    <div className={`notice ${error ? "error" : ""}`}>
      <div style={{ flex: 1 }}>
        {error ? (
          <>
            <strong>Couldn&apos;t read the Google Sheet.</strong> Showing sample data. {error}
          </>
        ) : (
          <>
            <strong>Showing sample orders.</strong> Set GOOGLE_SERVICE_ACCOUNT_JSON and GOOGLE_SHEET_ID, and share the
            sheet with the service account, to load your real purchase orders.
          </>
        )}
      </div>
      <form action={refreshOrders}>
        <button className="btn ghost sm">Retry</button>
      </form>
    </div>
  );
}
