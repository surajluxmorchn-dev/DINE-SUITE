import { useEffect, useMemo, useState } from "react";
import { useParams } from "react-router-dom";
import { api, errorMessage } from "../../services/api.js";
import "./QrCustomerOrder.css";

const API_ORIGIN = (import.meta.env.VITE_API_URL || "http://127.0.0.1:8000")
  .replace(/\/api\/?$/i, "")
  .replace(/\/+$/, "");
const imageSrc = (src) => src && (src.startsWith("http") ? src : `${API_ORIGIN}${src}`);
const money = (value) => `₹${Number(value || 0).toFixed(2)}`;

export default function QrCustomerOrder() {
  const { tableNumber } = useParams();
  const [step, setStep] = useState("details");
  const [details, setDetails] = useState({ name: "", phone: "", guests: "2" });
  const [menu, setMenu] = useState([]);
  const [cart, setCart] = useState([]);
  const [category, setCategory] = useState("All");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [placed, setPlaced] = useState(null);

  useEffect(() => {
    let active = true;
    api("qr/menu/", { token: null }).then((result) => {
      if (!active) return;
      if (result.ok) setMenu(result.data);
      else setError("Could not load the menu.");
      setLoading(false);
    });
    return () => { active = false; };
  }, []);

  const categories = ["All", ...new Set(menu.map((item) => item.cat).filter(Boolean))];
  const shown = menu.filter((item) =>
    (category === "All" || item.cat === category)
    && item.name.toLowerCase().includes(search.trim().toLowerCase()),
  );
  const subtotal = useMemo(
    () => cart.reduce((sum, line) => sum + line.price * line.qty, 0),
    [cart],
  );
  const tax = useMemo(() => cart.reduce((sum, line) => {
    return sum + line.price * line.qty * Number(line.gstPct || 0) / 100;
  }, 0), [cart]);
  const total = subtotal + tax;

  const addItem = (item) => {
    setCart((current) => {
      const found = current.find((line) => line.id === item.id);
      if (found) return current.map((line) => line.id === item.id ? { ...line, qty: line.qty + 1 } : line);
      return [...current, { id: item.id, name: item.name, price: item.price, gstPct: item.gstPct, qty: 1 }];
    });
  };
  const changeQty = (id, delta) => {
    setCart((current) => current.map((line) => line.id === id ? { ...line, qty: line.qty + delta } : line).filter((line) => line.qty > 0));
  };

  const submitDetails = (event) => {
    event.preventDefault();
    if (details.name.trim().length < 2) return setError("Enter your name.");
    if (!/^[6-9]\d{9}$/.test(details.phone)) return setError("Enter a valid 10-digit Indian mobile number.");
    setError("");
    setStep("menu");
  };

  const placeOrder = async () => {
    if (!cart.length) return setError("Add at least one item.");
    setSaving(true);
    setError("");
    const result = await api("qr/orders/", {
      method: "POST",
      token: null,
      body: {
        table: Number(tableNumber),
        customerName: details.name.trim(),
        customerPhone: `+91${details.phone}`,
        guests: Number(details.guests) || 1,
        items: cart.map((line) => ({ menuItem: line.id, qty: line.qty })),
      },
    });
    setSaving(false);
    if (!result.ok) return setError(errorMessage(result.data));
    setPlaced(result.data);
  };

  if (placed) {
    return (
      <main className="qr-public qr-public--center">
        <section className="qr-public-success">
          <div className="qr-public-success__icon">✓</div>
          <h1>Order sent to kitchen!</h1>
          <p className="qr-public-success__sub">Your order is being prepared. Please enjoy your time at the cafe ☕</p>
          <div className="qr-public-success__card">
            <div className="qr-public-success__row"><span>Order ID</span><strong>{placed.code}</strong></div>
            <div className="qr-public-success__row"><span>Table</span><strong>T{tableNumber}</strong></div>
            <div className="qr-public-success__row"><span>Items</span><strong>{placed.items?.length || 0}</strong></div>
            <div className="qr-public-success__row qr-public-success__row--total"><span>Total</span><strong>{money(placed.totalWithGst)}</strong></div>
          </div>
          <button type="button" onClick={() => { setPlaced(null); setCart([]); setStep("menu"); }}>Order more items</button>
        </section>
      </main>
    );
  }

  return (
    <main className="qr-public">
      <header className="qr-public-header">
        <p>LUX CAFE</p>
        <h1>Table T{String(tableNumber).padStart(2, "0")}</h1>
        {step === "menu" && <button type="button" onClick={() => setStep("details")}>Your details</button>}
      </header>

      {step === "details" ? (
        <form className="qr-public-details" onSubmit={submitDetails}>
          <h2>Your details</h2>
          <label>Name<input required minLength={2} value={details.name} onChange={(event) => setDetails({ ...details, name: event.target.value })} /></label>
          <label>Mobile number<div className="qr-public-phone"><span>+91</span><input required inputMode="numeric" maxLength={10} value={details.phone} onChange={(event) => setDetails({ ...details, phone: event.target.value.replace(/\D/g, "").slice(0, 10) })} /></div></label>
          <label>Guests<input type="number" min="1" max="50" value={details.guests} onChange={(event) => setDetails({ ...details, guests: event.target.value })} /></label>
          {error && <p className="qr-public-error" role="alert">{error}</p>}
          <button type="submit">Continue to menu</button>
        </form>
      ) : (
        <div className="qr-public-menu-layout">
          <section>
            <div className="qr-public-toolbar">
              <input type="search" placeholder="Search dishes" value={search} onChange={(event) => setSearch(event.target.value)} />
            </div>
            <div className="qr-public-categories">
              {categories.map((name) => <button key={name} type="button" className={category === name ? "active" : ""} onClick={() => setCategory(name)}>{name}</button>)}
            </div>
            {loading ? <p>Loading menu...</p> : (
              <div className="qr-public-items">
                {shown.map((item) => {
                  const line = cart.find((entry) => entry.id === item.id);
                  return (
                    <article className="qr-public-item" key={item.id}>
                      {item.image && <img src={imageSrc(item.image)} alt="" />}
                      <div>
                        <h3>{item.name}</h3>
                        <p>{item.description || item.cat}</p>
                        <strong>{money(item.price)}</strong>
                      </div>
                      {line ? (
                        <div className="qr-public-qty"><button type="button" onClick={() => changeQty(item.id, -1)}>−</button><span>{line.qty}</span><button type="button" onClick={() => changeQty(item.id, 1)}>+</button></div>
                      ) : (
                        <button type="button" className="qr-public-add" onClick={() => addItem(item)}>Add +</button>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          <aside className="qr-public-cart">
            <h2>Your order</h2>
            {cart.length === 0 ? <p className="qr-public-empty">Your cart is empty.</p> : cart.map((line) => (
              <div className="qr-public-cartline" key={line.id}>
                <div><strong>{line.name}</strong><span>{money(line.price)} each</span></div>
                <div className="qr-public-qty"><button type="button" onClick={() => changeQty(line.id, -1)}>−</button><span>{line.qty}</span><button type="button" onClick={() => changeQty(line.id, 1)}>+</button></div>
              </div>
            ))}
            <div className="qr-public-total"><span>Subtotal</span><strong>{money(subtotal)}</strong></div>
            <div className="qr-public-total"><span>GST</span><strong>{money(tax)}</strong></div>
            <div className="qr-public-total qr-public-total--grand"><span>Total</span><strong>{money(total)}</strong></div>
            {error && <p className="qr-public-error" role="alert">{error}</p>}
            <button type="button" className="qr-public-place" disabled={saving || !cart.length} onClick={placeOrder}>{saving ? "Sending..." : "Send order to kitchen"}</button>
          </aside>
        </div>
      )}
    </main>
  );
}
