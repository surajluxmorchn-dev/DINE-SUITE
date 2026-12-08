// src/pages/kitchen/StockAlerts.jsx
import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Boxes, PackageSearch, Search } from 'lucide-react';
import { AnimatePresence, animate, motion, useMotionValue, useReducedMotion } from 'framer-motion';
import { useApi } from '../../hooks/useApi.js';
import { api, errorMessage } from '../../services/api.js';
import './StockAlerts.css';

const EASE = [0.22, 1, 0.36, 1];
const spring = { type: 'spring', stiffness: 320, damping: 26 };

const container = {
  hidden: {},
  show: { transition: { staggerChildren: 0.07, delayChildren: 0.05 } },
};

const rise = {
  hidden: { opacity: 0, y: 16 },
  show: { opacity: 1, y: 0, transition: { duration: 0.5, ease: EASE } },
};

function Num({ value }) {
  const reduce = useReducedMotion();
  const mv = useMotionValue(0);
  const [txt, setTxt] = useState('0');
  useEffect(() => {
    if (reduce) { setTxt(String(value)); return undefined; }
    const c = animate(mv, value, { duration: 1, ease: EASE });
    const off = mv.on('change', (v) => setTxt(String(Math.round(v))));
    return () => { c.stop(); off(); };
  }, [value, mv, reduce]);
  return <>{txt}</>;
}

export default function StockAlerts() {
  const { data, loading, reload } = useApi('kitchen/stock/');
  const [q, setQ] = useState('');
  const [notice, setNotice] = useState('');
  const rows = useMemo(() => (data || []).filter(x => `${x.name} ${x.cat}`.toLowerCase().includes(q.trim().toLowerCase())), [data, q]);
  const highlight = (value) => { const term=q.trim(); if(!term) return value; const at=value.toLowerCase().indexOf(term.toLowerCase()); return at<0?value:<>{value.slice(0,at)}<mark>{value.slice(at,at+term.length)}</mark>{value.slice(at+term.length)}</>; };
  const update = async (item) => { const stock = Number(window.prompt(`Update ${item.name} stock quantity`, item.stock)); if (!Number.isInteger(stock) || stock < 0) return; const r = await api('kitchen/stock/', {method:'PATCH', body:{id:item.id, stock}}); if(!r.ok) return setNotice(errorMessage(r.data)); setNotice(`${item.name} stock updated`); reload(); };
  const low = (data || []).filter(x => Number(x.stock) <= Number(x.lowStockThreshold));

  return (
    <motion.div className="sa-page stock-alerts-page" variants={container} initial="hidden" animate="show">

      <motion.header className="sa-head" variants={rise}>
        <div>
          <span className="sa-kicker"><i aria-hidden="true" />Inventory monitor</span>
          <h1>Kitchen Stock Alerts</h1>
          <p>Low-stock dishes are highlighted here. Update the quantity when new stock arrives.</p>
        </div>
      </motion.header>

      <motion.div className="sa-stats" variants={container}>
        <motion.article
          className={`sa-stat${low.length ? ' warn' : ''}`}
          variants={rise}
          whileHover={{ y: -3 }}
          transition={spring}
        >
          <div className="sa-stat-top"><span className="sa-k">Low stock items</span><span className="sa-stat-icon"><AlertTriangle size={20} /></span></div>
          <b className="sa-v"><Num value={low.length} /></b>
          <small>{low.length ? 'Needs your attention' : 'Everything looks healthy'}</small>
        </motion.article>

        <motion.article
          className="sa-stat"
          variants={rise}
          whileHover={{ y: -3 }}
          transition={spring}
        >
          <div className="sa-stat-top"><span className="sa-k">Menu items</span><span className="sa-stat-icon"><Boxes size={20} /></span></div>
          <b className="sa-v"><Num value={(data || []).length} /></b>
          <small>Tracked across the kitchen</small>
        </motion.article>
      </motion.div>

      <AnimatePresence>
        {notice && (
          <motion.div
            className="sa-alert ok"
            role="status"
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.28, ease: EASE }}
          >
            {notice}
          </motion.div>
        )}
      </AnimatePresence>

      <motion.section className="sa-card" variants={rise}>
        <div className="sa-toolbar">
          <div className="sa-search-box">
            <Search size={17} aria-hidden="true" />
            <input
              className="sa-search"
              value={q}
              onChange={e => setQ(e.target.value)}
              placeholder="Search dishes..."
              aria-label="Search dishes"
            />
          </div>
          <span className="sa-result-count"><PackageSearch size={15} />{rows.length} items</span>
        </div>

        {loading ? (
          <motion.p className="sa-empty" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
            Loading stock...
          </motion.p>
        ) : rows.length ? (
          <div className="sa-table-wrap">
            <table className="sa-table">
              <thead>
                <tr>
                  {['Dish', 'Available quantity', 'Alert threshold', 'Status', 'Action'].map(h => <th key={h}>{h}</th>)}
                </tr>
              </thead>
              <tbody>
                <AnimatePresence initial={false}>
                  {rows.map((x, i) => {
                    const isLow = Number(x.stock) <= Number(x.lowStockThreshold);
                    const thr = Number(x.lowStockThreshold) || 1;
                    const pct = Math.max(5, Math.min(100, (Number(x.stock) / (thr * 3)) * 100));
                    return (
                      <motion.tr
                        key={x.id}
                        layout
                        initial={{ opacity: 0, y: 12 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.34, delay: Math.min(i * 0.03, 0.25), ease: EASE }}
                      >
                        <td><b className="sa-dish">{highlight(x.name)}</b></td>
                        <td>
                          <div className="sa-qty">
                            <b>{x.stock}</b>
                            <span className="sa-meter">
                              <motion.i
                                className={isLow ? 'low' : ''}
                                initial={{ width: 0 }}
                                animate={{ width: `${pct}%` }}
                                transition={{ duration: 0.8, delay: Math.min(i * 0.03, 0.3) + 0.15, ease: EASE }}
                              />
                            </span>
                          </div>
                        </td>
                        <td className="sa-num">{x.lowStockThreshold}</td>
                        <td>
                          {isLow
                            ? <span className="sa-badge red"><i className="sa-dot" />Low stock</span>
                            : <span className="sa-badge green"><i className="sa-dot" />In stock</span>}
                        </td>
                        <td>
                          <motion.button
                            className="sa-btn"
                            onClick={() => update(x)}
                            whileHover={{ y: -1 }}
                            whileTap={{ y: 1 }}
                            transition={spring}
                          >
                            Update stock
                          </motion.button>
                        </td>
                      </motion.tr>
                    );
                  })}
                </AnimatePresence>
              </tbody>
            </table>
          </div>
        ) : (
          <motion.p className="sa-empty" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
            No dishes found
          </motion.p>
        )}
      </motion.section>
    </motion.div>
  );
}