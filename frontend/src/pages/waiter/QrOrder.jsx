import { useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { Download, RefreshCw } from "lucide-react";
import { api } from "../../services/api.js";
import "./QrOrder.css";

export default function QrOrder() {
  const [tables, setTables] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadTables = async () => {
    setLoading(true);
    setError("");
    const result = await api("qr/tables/", { token: null });
    if (result.ok) setTables(result.data);
    else setError("Could not load tables.");
    setLoading(false);
  };

  useEffect(() => {
    loadTables();
  }, []);

  const downloadQr = (tableNumber) => {
    const svg = document.getElementById(`waiter-qr-${tableNumber}`);
    if (!svg) return;
    const copy = svg.cloneNode(true);
    copy.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    copy.setAttribute("width", "512");
    copy.setAttribute("height", "512");
    const data = new XMLSerializer().serializeToString(copy);
    const url = URL.createObjectURL(new Blob([data], { type: "image/svg+xml;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `LuxCafe-Table-${tableNumber}-QR.svg`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="qr-order-manager">
      <header className="qr-order-manager__header">
        <div>
          <p>Digital table ordering</p>
          <h1>QR Order</h1>
        </div>
        <button type="button" className="qr-order-refresh" onClick={loadTables}>
          <RefreshCw size={16} /> Refresh
        </button>
      </header>

      {loading ? (
        <div className="qr-order-state">Loading tables...</div>
      ) : error ? (
        <div className="qr-order-state qr-order-state--error" role="alert">{error}</div>
      ) : (
        <div className="qr-order-grid">
          {tables.map((table) => {
            const url = `${window.location.origin}/qr-order/${table.number}`;
            return (
              <article className="qr-order-card" key={table.number}>
                <div>
                  <span>Table</span>
                  <strong>T{String(table.number).padStart(2, "0")}</strong>
                  <small>{table.seats} seats · {table.floor}</small>
                </div>
                <QRCodeSVG id={`waiter-qr-${table.number}`} value={url} size={136} level="H" />
                <button type="button" onClick={() => downloadQr(table.number)}>
                  <Download size={16} /> Download QR
                </button>
              </article>
            );
          })}
          {tables.length === 0 && <div className="qr-order-state">No available tables.</div>}
        </div>
      )}
    </div>
  );
}
