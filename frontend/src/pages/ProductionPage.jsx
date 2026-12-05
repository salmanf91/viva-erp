import { useState, useEffect } from 'react';
import api from '../api/client';

const f2      = n => Number(n || 0).toFixed(2);
const fmt     = n => '₹' + Number(n || 0).toLocaleString('en-IN');
const fmtDate = d => d ? new Date(d + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';

const DEFAULT_CAT_LABEL = {
  shawl_nighty: 'Shawl Nighty',
  shawl_nighty_lace: 'Shawl Nighty + Lace',
  ordinary_nighty: 'Ordinary Nighty',
  salwar_suit: 'Salwar Suit'
};
const getProductLabel = (cat, cfgs = []) => {
  const match = (cfgs || []).find(c => (c.category || '').toLowerCase() === (cat || '').toLowerCase() || (c.name || '').toLowerCase() === (cat || '').toLowerCase());
  if (match?.display_name || match?.name) return match.display_name || match.name;
  return DEFAULT_CAT_LABEL[cat] || (cat ? cat.split('_').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ') : '—');
};

const getProductColor = cat => {
  const colors = {
    shawl_nighty: 'var(--accent)',
    shawl_nighty_lace: 'var(--cyan)',
    ordinary_nighty: 'var(--green)',
    salwar_suit: '#8b5cf6'
  };
  return colors[cat] || 'var(--orange)';
};

const STATUS_STEPS = ['allocated', 'cutting', 'stitching', 'finished'];
const STATUS_LABEL = { allocated: 'Allocated', cutting: 'Cutting', stitching: 'Stitching', finished: 'Finished' };

function BatchFlow({ status, quantity, cut_pcs = 0, stitch_pcs = 0 }) {
  const isCutDone = cut_pcs >= quantity && quantity > 0;
  const isCutActive = cut_pcs > 0 || status === 'cutting';
  const isStitchDone = stitch_pcs >= quantity && quantity > 0;
  const isStitchActive = stitch_pcs > 0 || status === 'stitching';
  const isFinished = status === 'finished';

  const steps = [
    {
      key: 'allocated',
      icon: '📦',
      label: 'Allocated',
      val: `${quantity} pcs`,
      done: true,
      active: status === 'allocated' && cut_pcs === 0 && stitch_pcs === 0
    },
    {
      key: 'cutting',
      icon: '✂️',
      label: 'Cutting',
      val: cut_pcs > 0 ? `${cut_pcs} / ${quantity} pcs` : (status === 'cutting' ? `${quantity} pcs` : '0 pcs'),
      done: isCutDone,
      active: (isCutActive || status === 'cutting') && !isCutDone
    },
    {
      key: 'stitching',
      icon: '🧵',
      label: 'Stitching',
      val: stitch_pcs > 0 ? `${stitch_pcs} / ${quantity} pcs` : (status === 'stitching' ? `${quantity} pcs` : '0 pcs'),
      done: isStitchDone,
      active: (isStitchActive || status === 'stitching') && !isStitchDone
    },
    {
      key: 'finished',
      icon: '✅',
      label: 'Finished',
      val: isFinished ? `${quantity} pcs` : (isCutDone && isStitchDone ? 'Ready to Close' : 'Pending'),
      done: isFinished,
      active: isFinished || (isCutDone && isStitchDone)
    },
  ];

  return (
    <div className="prod-flow">
      {steps.map((s) => (
        <div key={s.key} className={`pf-step ${s.done ? 'done' : s.active ? 'active' : ''}`}>
          <span className="pf-icon">{s.icon}</span>
          <div className="pf-val">{s.val}</div>
          <div className="pf-lbl">{s.done && s.key !== 'allocated' ? '✓ ' : ''}{s.label}</div>
        </div>
      ))}
    </div>
  );
}

function CostCard({ cfg, cardQty, totalPcs, rent, electricity, onQtyChange, fabricRate, onFabricRateChange, onSaveFabric, isSavingFabric, sellingRate, onSellingRateChange, onSaveSelling, isSavingSelling, configs }) {
  const ohPerPc  = totalPcs > 0 ? (rent + electricity) / totalPcs : 0;
  const fabric   = Number(fabricRate !== undefined ? fabricRate : cfg.fabric_cost || 0);
  const cut      = Number(cfg.cut_rate       || 0);
  const stitch   = Number(cfg.stitch_rate    || 0);
  const zip      = Number(cfg.zip_cost       || 0);
  const thread   = Number(cfg.thread_cost    || 0);
  const canvas   = Number(cfg.canvas_cost    || 0);
  const plastic  = Number(cfg.plastic_cost   || 0);
  const lace     = Number(cfg.lace_cost      || 0);
  const logistics= Number(cfg.logistics_cost || 0);
  const sell     = Number(sellingRate !== undefined ? sellingRate : cfg.selling_rate || 0);

  const accTotal = zip + thread + canvas + plastic + lace + logistics;
  const total    = fabric + cut + stitch + accTotal + ohPerPc;
  const profit   = sell - total;
  const profitColor = profit >= 10 ? 'var(--green)' : profit >= 0 ? 'var(--yellow)' : 'var(--red)';
  const profitBg    = profit >= 10 ? 'var(--green-l)' : profit >= 0 ? 'var(--yellow-l)' : 'var(--red-l)';

  const hasFabricChanged = Math.abs(fabric - Number(cfg.fabric_cost || 0)) > 0.009;
  const hasSellingChanged = Math.abs(sell - Number(cfg.selling_rate || 0)) > 0.009;

  return (
    <div className="card" style={{ borderTop: `3px solid ${getProductColor(cfg.category)}` }}>
      <div style={{ fontSize: 13, fontWeight: 800, color: getProductColor(cfg.category), marginBottom: 12 }}>
        {cfg.display_name || cfg.name || getProductLabel(cfg.category, configs)}
      </div>

      <div className="cost-row" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
        <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          Fabric Rate
          {hasFabricChanged && (
            <button
              onClick={() => onSaveFabric(cfg.category, fabric)}
              disabled={isSavingFabric}
              title="Save as category default"
              style={{
                background: 'var(--orange-l)',
                border: '1px solid #fdba74',
                color: 'var(--orange)',
                borderRadius: 4,
                padding: '1px 6px',
                fontSize: 10,
                fontWeight: 700,
                cursor: 'pointer',
                marginLeft: 4,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 2,
              }}
            >
              {isSavingFabric ? 'Saving…' : '💾 Save'}
            </button>
          )}
        </span>
        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          <span style={{ fontSize: 12, color: 'var(--muted)' }}>₹</span>
          <input
            type="number"
            step="0.01"
            value={fabric}
            onChange={e => onFabricRateChange(parseFloat(e.target.value) || 0)}
            style={{
              width: 66,
              border: '1px solid var(--border)',
              borderRadius: 6,
              padding: '3px 7px',
              fontSize: 13,
              fontWeight: 700,
              textAlign: 'center',
              background: '#fff',
              outline: 'none',
            }}
          />
        </div>
      </div>
      <div className="cost-row"><span>Cutting</span><span>₹{f2(cut)}</span></div>
      <div className="cost-row"><span>Stitching</span><span>₹{f2(stitch)}</span></div>

      <div style={{ height: 1, background: 'var(--border)', margin: '6px 0' }} />
      <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '.5px', marginBottom: 4 }}>🧰 Accessories</div>
      {zip > 0 && <div className="cost-row"><span>Zip</span><span>₹{f2(zip)}</span></div>}
      {thread > 0 && <div className="cost-row"><span>Thread</span><span>₹{f2(thread)}</span></div>}
      {canvas > 0 && <div className="cost-row"><span>Canvas</span><span>₹{f2(canvas)}</span></div>}
      {plastic > 0 && <div className="cost-row"><span>Packaging / Plastic</span><span>₹{f2(plastic)}</span></div>}
      {lace > 0 && <div className="cost-row" style={{ color: 'var(--cyan)', fontWeight: 600 }}><span>Lace</span><span>₹{f2(lace)}</span></div>}
      {logistics > 0 && <div className="cost-row" style={{ color: 'var(--muted)' }}><span>Logistics / Other</span><span>₹{f2(logistics)}</span></div>}
      {accTotal === 0 && <div className="cost-row" style={{ color: 'var(--muted)', fontSize: 12 }}><span>No accessories set</span><span>₹0.00</span></div>}

      <div style={{ height: 1, background: 'var(--border)', margin: '6px 0' }} />

      {/* Overhead box with per-card qty input */}
      <div style={{ background: 'var(--accent-l)', borderRadius: 8, padding: '8px 10px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
          <span style={{ fontSize: 10, fontWeight: 700, color: 'var(--accent)', textTransform: 'uppercase', letterSpacing: '.5px' }}>📐 Overhead</span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
            <input
              type="number"
              value={cardQty}
              onChange={e => onQtyChange(parseInt(e.target.value) || 0)}
              style={{ width: 66, border: '1px solid #c4b5fd', borderRadius: 6, padding: '3px 7px', fontSize: 13, fontWeight: 700, textAlign: 'center', background: '#fff', outline: 'none', color: 'var(--accent)' }}
            />
            <span style={{ fontSize: 11, color: 'var(--muted)' }}>pcs</span>
          </div>
        </div>
        <div className="cost-row" style={{ fontSize: 12 }}>
          <span style={{ color: 'var(--muted)' }}>Rent + Elec ÷ {totalPcs} total pcs</span>
          <span style={{ color: 'var(--accent)', fontWeight: 700 }}>₹{f2(ohPerPc)}</span>
        </div>
      </div>

      <div style={{ height: 1, background: 'var(--border)', margin: '8px 0' }} />
      <div className="cost-row bold"><span>Total Cost / pc</span><span style={{ color: 'var(--red)' }}>₹{f2(total)}</span></div>
      <div className="cost-row bold" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          Selling Price
          {hasSellingChanged && (
            <button
              onClick={() => onSaveSelling(cfg.category, sell)}
              disabled={isSavingSelling}
              title="Save as category default"
              style={{
                background: 'var(--green-l)',
                border: '1px solid #86efac',
                color: 'var(--green)',
                borderRadius: 4,
                padding: '1px 6px',
                fontSize: 10,
                fontWeight: 700,
                cursor: 'pointer',
                marginLeft: 4,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 2,
              }}
            >
              {isSavingSelling ? 'Saving…' : '💾 Save'}
            </button>
          )}
        </span>
        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          <span style={{ fontSize: 13, color: 'var(--green)', fontWeight: 700 }}>₹</span>
          <input
            type="number"
            step="0.01"
            value={sell}
            onChange={e => onSellingRateChange(parseFloat(e.target.value) || 0)}
            style={{
              width: 66,
              border: '1px solid var(--border)',
              borderRadius: 6,
              padding: '3px 7px',
              fontSize: 13,
              fontWeight: 700,
              textAlign: 'center',
              background: '#fff',
              outline: 'none',
              color: 'var(--green)',
            }}
          />
        </div>
      </div>

      <div style={{ background: profitBg, borderRadius: 6, padding: '8px 10px', marginTop: 8, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span style={{ fontSize: 12, fontWeight: 700, color: profitColor }}>Profit / pc</span>
        <span style={{ fontSize: 18, fontWeight: 800, color: profitColor }}>₹{f2(profit)}</span>
      </div>

      {profit < 5 && (
        <div style={{ background: 'var(--red-l)', borderRadius: 5, padding: '4px 8px', fontSize: 11, color: 'var(--red)', fontWeight: 700, marginTop: 6 }}>
          ⚠ Very low margin — increase total volume.
        </div>
      )}
    </div>
  );
}

function RawMaterialIssueBox({
  stockRawMaterials,
  rawMaterialName,
  rawQuantityUsed,
  totalBatchPcs,
  onChangeName,
  onChangeQty,
  isEdit = false,
}) {
  const isNightyName = (n = '') => (n || '').toLowerCase().includes('nighty');
  const availableList = stockRawMaterials.filter(r => r.available > 0 && !isNightyName(r.name));
  const otherList = stockRawMaterials.filter(r => !(r.available > 0 && !isNightyName(r.name)));

  const matched = stockRawMaterials.find(
    r => (r.name || '').toLowerCase() === (rawMaterialName || '').toLowerCase()
  );
  const qtyToUse = rawQuantityUsed !== '' && rawQuantityUsed !== null && rawQuantityUsed !== undefined
    ? Number(rawQuantityUsed)
    : Number(totalBatchPcs || 0);
  const isOverStock = !isEdit && matched && qtyToUse > matched.available;

  return (
    <div style={{
      background: '#f0f9ff',
      border: '1.5px solid #bae6fd',
      borderRadius: 10,
      padding: '12px 16px',
      marginBottom: 16
    }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6, flexWrap: 'wrap', gap: 6 }}>
        <div style={{ fontSize: 13, fontWeight: 800, color: '#0369a1', display: 'flex', alignItems: 'center', gap: 6 }}>
          <span>🧵 1. Semi-Stitched / Raw Material Issued</span>
        </div>
        {matched && (
          <span className={`badge ${matched.available > 0 ? 'b-green' : 'b-gray'}`} style={{ fontSize: 11 }}>
            {matched.available} pcs unallocated in stock
          </span>
        )}
      </div>
      <div style={{ fontSize: 11, color: '#0284c7', marginBottom: 10 }}>
        Select the semi-stitched fabric purchased from vendor to stitch in this batch.
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.6fr) minmax(0, 1fr)', gap: 12 }}>
        <div>
          <label style={{ fontSize: 11, fontWeight: 700, color: '#0369a1', display: 'block', marginBottom: 3 }}>
            Raw Material / Fabric Consumed *
          </label>
          <select
            value={rawMaterialName || ''}
            onChange={e => onChangeName(e.target.value)}
            style={{ width: '100%', fontWeight: 700, padding: '7px 9px', borderRadius: 6, background: '#fff', border: '1px solid #7dd3fc' }}
          >
            {!rawMaterialName && <option value="">— Select Raw Material —</option>}
            {rawMaterialName && !matched && (
              <option value={rawMaterialName}>{rawMaterialName}</option>
            )}
            {availableList.length > 0 && (
              <optgroup label="✅ Available in Stock">
                {availableList.map(rm => (
                  <option key={`av-${rm.id || rm.name}`} value={rm.name}>
                    {rm.name} ({rm.available} pcs available)
                  </option>
                ))}
              </optgroup>
            )}
            {otherList.length > 0 && (
              <optgroup label="Out of Stock / Other">
                {otherList.map(rm => (
                  <option key={`ot-${rm.id || rm.name}`} value={rm.name}>
                    {rm.name} ({rm.available} pcs available)
                  </option>
                ))}
              </optgroup>
            )}
          </select>
        </div>

        <div>
          <label style={{ fontSize: 11, fontWeight: 700, color: '#0369a1', display: 'block', marginBottom: 3 }}>
            Fabric Quantity Issued (pcs)
          </label>
          <input
            type="number"
            placeholder={`${totalBatchPcs || 0}`}
            value={rawQuantityUsed ?? ''}
            onChange={e => onChangeQty(e.target.value)}
            style={{ width: '100%', fontWeight: 700, padding: '7px 9px', borderRadius: 6, background: '#fff', border: '1px solid #7dd3fc' }}
          />
        </div>
      </div>

      {isOverStock && (
        <div style={{ background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 6, padding: '6px 10px', marginTop: 8, fontSize: 11, color: '#b91c1c', fontWeight: 600 }}>
          ⚠️ Notice: Fabric issued ({qtyToUse} pcs) exceeds current available stock ({matched.available} pcs) of {matched.name}.
        </div>
      )}
    </div>
  );
}

function BatchItemRowEditor({ item, idx, configs, onUpdate, onRemove, onResetRates, canRemove, hideSellingPriceOnRow = false }) {
  const currentCfg = configs.find(c =>
    (item.product_id && Number(c.id) === Number(item.product_id)) ||
    (c.category || '').toLowerCase() === (item.category || '').toLowerCase()
  ) || {};
  const configuredSizes = (currentCfg?.size_rates || []).map(s => s.size_label).filter(Boolean);
  const sizeOptions = configuredSizes.length > 0 ? configuredSizes : ['Free Size', 'S', 'M', 'L', 'XL', 'XXL', '38', '40', '42', '44'];

  const activeConfigs = configs.filter(c => !(c.category || '').toLowerCase().includes('nighty'));
  const legacyConfigs = configs.filter(c => (c.category || '').toLowerCase().includes('nighty'));

  const cut = Number(item.cut_rate ?? currentCfg.cut_rate ?? 5.00);
  const stitch = Number(item.stitch_rate ?? currentCfg.stitch_rate ?? 15.00);
  const zip = Number(currentCfg.zip_cost ?? item.zip_cost ?? 0);
  const thread = Number(currentCfg.thread_cost ?? item.thread_cost ?? 0);
  const canvas = Number(currentCfg.canvas_cost ?? item.canvas_cost ?? 0);
  const plastic = Number(currentCfg.plastic_cost ?? item.plastic_cost ?? 0);
  const lace = Number(currentCfg.lace_cost ?? item.lace_cost ?? 0);
  const logistics = Number(currentCfg.logistics_cost ?? item.logistics_cost ?? 0);

  const labourTotal = cut + stitch;
  const accTotal = zip + thread + canvas + plastic + lace + logistics;
  const selectedVal = currentCfg.id ? String(currentCfg.id) : (item.category || '');

  return (
    <div style={{
      background: '#f8fafc',
      border: '1px solid #e2e8f0',
      borderRadius: 10,
      padding: '12px 14px',
      display: 'flex',
      flexDirection: 'column',
      gap: 10,
    }}>
      {/* Item Card Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px dashed #e2e8f0', paddingBottom: 6 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--accent)' }}>Line #{idx + 1}</span>
          {(item.item_code || currentCfg.item_code) && (
            <span className="badge b-blue" style={{ fontSize: 10, fontFamily: 'monospace' }}>SKU: {item.item_code || currentCfg.item_code}</span>
          )}
        </div>
        {canRemove && (
          <button
            type="button"
            onClick={onRemove}
            style={{
              background: '#fee2e2',
              border: 'none',
              color: '#ef4444',
              borderRadius: 4,
              width: 22,
              height: 22,
              cursor: 'pointer',
              fontWeight: 800,
              fontSize: 13,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}
            title="Remove Line"
          >
            ✕
          </button>
        )}
      </div>

      {/* Primary Input Grid */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))',
        gap: 10,
        alignItems: 'center'
      }}>
        <div>
          <label style={{ fontSize: 11, fontWeight: 700, color: 'var(--muted)', display: 'block', marginBottom: 3 }}>
            {hideSellingPriceOnRow ? 'Stitching Style / Rate Card' : 'Finished Product (Catalog)'}
          </label>
          <select
            value={selectedVal}
            onChange={e => {
              const val = e.target.value;
              const newCfg = configs.find(c => String(c.id) === val || (c.category || '').toLowerCase() === val.toLowerCase());
              const newCat = newCfg?.category || val;
              onUpdate('category', newCat);
              if (newCfg) {
                onUpdate('product_id', newCfg.id || null);
                onUpdate('item_code', newCfg.item_code || '');
                onUpdate('product_name', newCfg.name || newCfg.display_name || '');
                const matchingSizeRate = item.size ? (newCfg.size_rates || []).find(sr => (sr.size_label || '').toLowerCase() === (item.size || '').toLowerCase())?.selling_rate : null;
                onUpdate('selling_rate', matchingSizeRate !== undefined && matchingSizeRate !== null ? matchingSizeRate : (newCfg.selling_rate || ''));
              }
            }}
            style={{ width: '100%', fontWeight: 600 }}
          >
            {activeConfigs.length > 0 && (
              <optgroup label="👗 Salwar Suits & Active Styles">
                {activeConfigs.map(c => (
                  <option key={c.id ? `cfg-${c.id}` : c.category} value={c.id ? String(c.id) : c.category}>
                    {c.item_code ? `[${c.item_code}] ` : ''}{c.display_name || c.name || getProductLabel(c.category, configs)}
                  </option>
                ))}
              </optgroup>
            )}
            {legacyConfigs.length > 0 && (
              <optgroup label="Other / Legacy Categories">
                {legacyConfigs.map(c => (
                  <option key={c.id ? `leg-${c.id}` : c.category} value={c.id ? String(c.id) : c.category}>
                    {c.item_code ? `[${c.item_code}] ` : ''}{c.display_name || c.name || getProductLabel(c.category, configs)}
                  </option>
                ))}
              </optgroup>
            )}
          </select>
        </div>

        <div>
          <label style={{ fontSize: 11, fontWeight: 700, color: 'var(--muted)', display: 'block', marginBottom: 3 }}>Size (Optional)</label>
          <input
            type="text"
            placeholder="e.g. M, L, XL, Free"
            value={item.size || ''}
            onChange={e => {
              const newSize = e.target.value;
              onUpdate('size', newSize);
              const matchingSizeRate = newSize ? (currentCfg?.size_rates || []).find(sr => (sr.size_label || '').toLowerCase() === newSize.toLowerCase())?.selling_rate : null;
              if (matchingSizeRate !== undefined && matchingSizeRate !== null) {
                onUpdate('selling_rate', matchingSizeRate);
              }
            }}
            style={{ width: '100%' }}
          />
        </div>

        <div>
          <label style={{ fontSize: 11, fontWeight: 700, color: 'var(--muted)', display: 'block', marginBottom: 3 }}>Qty (pcs) *</label>
          <input
            type="number"
            placeholder="0"
            value={item.quantity}
            onChange={e => onUpdate('quantity', e.target.value)}
            style={{ width: '100%', fontWeight: 800, color: 'var(--accent)' }}
          />
        </div>

        {!hideSellingPriceOnRow && (
          <div>
            <label style={{ fontSize: 11, fontWeight: 700, color: 'var(--muted)', display: 'block', marginBottom: 3 }}>Selling Price (₹)</label>
            <input
              type="number"
              step="0.01"
              placeholder={String(currentCfg.selling_rate || '0.00')}
              value={item.selling_rate !== undefined ? item.selling_rate : (currentCfg.selling_rate || '')}
              onChange={e => onUpdate('selling_rate', e.target.value)}
              style={{ width: '100%', fontWeight: 700, color: '#059669' }}
            />
          </div>
        )}

        <div>
          <label style={{ fontSize: 11, fontWeight: 700, color: 'var(--muted)', display: 'block', marginBottom: 3 }}>Cut Rate (₹)</label>
          <input
            type="number"
            step="0.01"
            value={item.cut_rate}
            onChange={e => onUpdate('cut_rate', e.target.value)}
            style={{ width: '100%' }}
          />
        </div>

        <div>
          <label style={{ fontSize: 11, fontWeight: 700, color: 'var(--muted)', display: 'block', marginBottom: 3 }}>Stitch Rate (₹)</label>
          <input
            type="number"
            step="0.01"
            value={item.stitch_rate}
            onChange={e => onUpdate('stitch_rate', e.target.value)}
            style={{ width: '100%' }}
          />
        </div>
      </div>

      {/* Quick Size Chips Selection */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
        <span style={{ fontSize: 10, fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase' }}>Quick Size:</span>
        {sizeOptions.map(sz => (
          <button
            key={sz}
            type="button"
            onClick={() => {
              const nextSize = (item.size || '') === sz ? '' : sz;
              onUpdate('size', nextSize);
              const matchingSizeRate = nextSize ? (currentCfg?.size_rates || []).find(sr => (sr.size_label || '').toLowerCase() === nextSize.toLowerCase())?.selling_rate : null;
              if (matchingSizeRate !== undefined && matchingSizeRate !== null) {
                onUpdate('selling_rate', matchingSizeRate);
              }
            }}
            style={{
              padding: '2px 8px',
              borderRadius: 6,
              fontSize: 11,
              fontWeight: 600,
              border: '1px solid',
              borderColor: (item.size || '') === sz ? 'var(--accent)' : '#cbd5e1',
              background: (item.size || '') === sz ? '#ede9fe' : '#ffffff',
              color: (item.size || '') === sz ? '#6d28d9' : '#475569',
              cursor: 'pointer',
              transition: 'all 0.15s'
            }}
          >
            {sz}
          </button>
        ))}
      </div>

      {/* Custom Accessories & Labour Toggle Bar */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        background: '#f1f5f9',
        borderRadius: 8,
        padding: '6px 10px',
        fontSize: 12,
        flexWrap: 'wrap',
        gap: 6
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#475569', fontSize: 11 }}>
          <span>👷 Labour: <b>₹{labourTotal.toFixed(2)}</b>/pc</span>
          <span>·</span>
          <span>🧰 Accessories: <b>₹{accTotal.toFixed(2)}</b>/pc <span style={{ color: 'var(--muted)', fontSize: 10 }}>(from Items &amp; Products)</span></span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <button
            type="button"
            onClick={() => onUpdate('showCustomRates', !item.showCustomRates)}
            style={{
              background: item.showCustomRates ? 'var(--accent)' : '#fff',
              color: item.showCustomRates ? '#fff' : 'var(--accent)',
              border: '1px solid var(--accent)',
              borderRadius: 6,
              padding: '3px 8px',
              fontSize: 11,
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            {item.showCustomRates ? '▲ Hide Accessories & Labour' : '⚙️ View Accessories & Labour Rates'}
          </button>
        </div>
      </div>

      {/* Expanded Accessories & Labour View */}
      {item.showCustomRates && (
        <div style={{
          background: '#fff',
          border: '1px solid #cbd5e1',
          borderRadius: 8,
          padding: 12,
          display: 'flex',
          flexDirection: 'column',
          gap: 10
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
            <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--accent)', textTransform: 'uppercase' }}>
              Labour Rates &amp; Product Accessories Breakdown (per piece)
            </span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span className="badge b-cyan" style={{ fontSize: 10 }}>🔒 Accessories: Read-Only from Catalog</span>
              <button
                type="button"
                onClick={onResetRates}
                style={{
                  background: '#f8fafc',
                  border: '1px solid #cbd5e1',
                  borderRadius: 4,
                  padding: '2px 8px',
                  fontSize: 10,
                  fontWeight: 700,
                  color: 'var(--muted)',
                  cursor: 'pointer'
                }}
              >
                ↺ Reset Labour
              </button>
            </div>
          </div>

          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(110px, 1fr))',
            gap: 8
          }}>
            {hideSellingPriceOnRow && (
              <div>
                <label style={{ fontSize: 10, fontWeight: 700, color: '#059669', display: 'block', marginBottom: 2 }}>💰 Expected Sell (₹)</label>
                <input
                  type="number"
                  step="0.01"
                  placeholder={String(currentCfg.selling_rate || '0.00')}
                  value={item.selling_rate !== undefined ? item.selling_rate : (currentCfg.selling_rate || '')}
                  onChange={e => onUpdate('selling_rate', e.target.value)}
                  style={{ width: '100%', fontSize: 12, padding: '4px 6px', fontWeight: 700, color: '#059669' }}
                />
              </div>
            )}
            <div>
              <label style={{ fontSize: 10, fontWeight: 700, color: 'var(--accent)', display: 'block', marginBottom: 2 }}>✂️ Cut Rate (₹)</label>
              <input type="number" step="0.01" value={item.cut_rate} onChange={e => onUpdate('cut_rate', e.target.value)} style={{ width: '100%', fontSize: 12, padding: '4px 6px' }} />
            </div>
            <div>
              <label style={{ fontSize: 10, fontWeight: 700, color: 'var(--accent)', display: 'block', marginBottom: 2 }}>🧵 Stitch Rate (₹)</label>
              <input type="number" step="0.01" value={item.stitch_rate} onChange={e => onUpdate('stitch_rate', e.target.value)} style={{ width: '100%', fontSize: 12, padding: '4px 6px' }} />
            </div>
            <div title="Configured in Items & Products catalog">
              <label style={{ fontSize: 10, fontWeight: 700, color: 'var(--muted)', display: 'flex', alignItems: 'center', gap: 3, marginBottom: 2 }}>
                🤐 Zip Cost (₹) <span style={{ fontSize: 9 }}>🔒</span>
              </label>
              <input type="number" readOnly value={zip.toFixed(2)} style={{ width: '100%', fontSize: 12, padding: '4px 6px', background: '#f1f5f9', color: '#475569', cursor: 'not-allowed', border: '1px solid #e2e8f0' }} />
            </div>
            <div title="Configured in Items & Products catalog">
              <label style={{ fontSize: 10, fontWeight: 700, color: 'var(--muted)', display: 'flex', alignItems: 'center', gap: 3, marginBottom: 2 }}>
                🧵 Thread (₹) <span style={{ fontSize: 9 }}>🔒</span>
              </label>
              <input type="number" readOnly value={thread.toFixed(2)} style={{ width: '100%', fontSize: 12, padding: '4px 6px', background: '#f1f5f9', color: '#475569', cursor: 'not-allowed', border: '1px solid #e2e8f0' }} />
            </div>
            <div title="Configured in Items & Products catalog">
              <label style={{ fontSize: 10, fontWeight: 700, color: 'var(--muted)', display: 'flex', alignItems: 'center', gap: 3, marginBottom: 2 }}>
                📜 Canvas (₹) <span style={{ fontSize: 9 }}>🔒</span>
              </label>
              <input type="number" readOnly value={canvas.toFixed(2)} style={{ width: '100%', fontSize: 12, padding: '4px 6px', background: '#f1f5f9', color: '#475569', cursor: 'not-allowed', border: '1px solid #e2e8f0' }} />
            </div>
            <div title="Configured in Items & Products catalog">
              <label style={{ fontSize: 10, fontWeight: 700, color: 'var(--muted)', display: 'flex', alignItems: 'center', gap: 3, marginBottom: 2 }}>
                📦 Packaging (₹) <span style={{ fontSize: 9 }}>🔒</span>
              </label>
              <input type="number" readOnly value={plastic.toFixed(2)} style={{ width: '100%', fontSize: 12, padding: '4px 6px', background: '#f1f5f9', color: '#475569', cursor: 'not-allowed', border: '1px solid #e2e8f0' }} />
            </div>
            <div title="Configured in Items & Products catalog">
              <label style={{ fontSize: 10, fontWeight: 700, color: 'var(--muted)', display: 'flex', alignItems: 'center', gap: 3, marginBottom: 2 }}>
                🎀 Lace (₹) <span style={{ fontSize: 9 }}>🔒</span>
              </label>
              <input type="number" readOnly value={lace.toFixed(2)} style={{ width: '100%', fontSize: 12, padding: '4px 6px', background: '#f1f5f9', color: '#475569', cursor: 'not-allowed', border: '1px solid #e2e8f0' }} />
            </div>
            <div title="Configured in Items & Products catalog">
              <label style={{ fontSize: 10, fontWeight: 700, color: 'var(--muted)', display: 'flex', alignItems: 'center', gap: 3, marginBottom: 2 }}>
                🚚 Other/Logistics (₹) <span style={{ fontSize: 9 }}>🔒</span>
              </label>
              <input type="number" readOnly value={logistics.toFixed(2)} style={{ width: '100%', fontSize: 12, padding: '4px 6px', background: '#f1f5f9', color: '#475569', cursor: 'not-allowed', border: '1px solid #e2e8f0' }} />
            </div>
          </div>
          <div style={{ fontSize: 11, color: 'var(--muted)', background: '#f8fafc', padding: '5px 8px', borderRadius: 6, border: '1px solid #e2e8f0' }}>
            ℹ️ Accessory costs are automatically synced from <b>Items &amp; Products</b>. To adjust accessories rates, visit the Items &amp; Products catalog.
          </div>
        </div>
      )}
    </div>
  );
}

export default function ProductionPage() {
  const [batches, setBatches]         = useState([]);
  const [activeBatches, setActiveBatches] = useState([]);
  const [configs, setConfigs]         = useState([]);
  const [accLatest, setAccLatest]     = useState([]);   // latest accessory prices
  const [staff, setStaff]             = useState([]);
  const [detail, setDetail]           = useState(null);
  const [showNew, setShowNew]         = useState(false);
  const [editBatch, setEditBatch]     = useState(null); // batch object being edited
  const [loading, setLoading]         = useState(true);
  const [filter, setFilter]           = useState('all');
  const [electricity, setElectricity] = useState(0);
  const [rent, setRent]               = useState(0);
  const [activeTab, setActiveTab]     = useState('batches');
  const [cardQty, setCardQty]         = useState({});
  const [histPage, setHistPage]       = useState(1);
  const [fabricRates, setFabricRates] = useState({});
  const [savingFabric, setSavingFabric] = useState({});
  const [sellingRates, setSellingRates] = useState({});
  const [savingSelling, setSavingSelling] = useState({});
  const HIST_PAGE_SIZE = 8;
  const [histTotal, setHistTotal]     = useState(0);
  const [histPages, setHistPages]     = useState(1);
  const [statsPcs, setStatsPcs]       = useState(0);
  const [statsFinishedPcs, setStatsFinishedPcs] = useState(0);
  const [statsActiveCount, setStatsActiveCount] = useState(0);
  const [statsActivePcs, setStatsActivePcs] = useState(0);
  const [stockRawMaterials, setStockRawMaterials] = useState([]);
  const [finishModalBatch, setFinishModalBatch] = useState(null);
  const [finishForm, setFinishForm] = useState({
    product_id: '',
    item_code: '',
    product_name: '',
    category: '',
    items: [],
    notes: ''
  });
  const [isFinishing, setIsFinishing] = useState(false);

  const pickDefaultProductCat = (cfgs = []) => {
    const salwarCfg = cfgs.find(c => (c.category || '').toLowerCase().includes('salwar') || (c.name || '').toLowerCase().includes('salwar'));
    const activeCfg = cfgs.find(c => !(c.category || '').toLowerCase().includes('nighty'));
    return salwarCfg?.category || activeCfg?.category || cfgs[0]?.category || 'salwar_suit';
  };

  const defaultItemRow = (category, cfgs = []) => {
    const cat = category || pickDefaultProductCat(cfgs);
    const cfg = cfgs.find(c => (c.category || '').toLowerCase() === (cat || '').toLowerCase()) || {};
    return {
      product_id: cfg.id || null,
      item_code: cfg.item_code || '',
      product_name: cfg.name || cfg.display_name || '',
      category: cat,
      size: '',
      quantity: '',
      selling_rate: cfg.selling_rate ?? '',
      cut_rate: cfg.cut_rate ?? 5.00,
      stitch_rate: cfg.stitch_rate ?? 15.00,
      zip_cost: cfg.zip_cost ?? 0.00,
      thread_cost: cfg.thread_cost ?? 0.00,
      canvas_cost: cfg.canvas_cost ?? 0.00,
      plastic_cost: cfg.plastic_cost ?? 0.00,
      lace_cost: cfg.lace_cost ?? 0.00,
      logistics_cost: cfg.logistics_cost ?? 0.00,
      showCustomRates: false,
    };
  };

  const emptyForm = (cfgs = [], rawMats = stockRawMaterials) => ({
    batch_date: new Date().toISOString().slice(0, 10),
    raw_material_name: rawMats[0]?.name || 'Mixed Fabric (Salwar)',
    raw_quantity_used: '',
    notes: '',
    items: [defaultItemRow(pickDefaultProductCat(cfgs), cfgs)],
  });

  const [form, setForm] = useState(emptyForm());

  const calculateItemsBreakdown = (itemsList, cfgs = configs) => {
    let totalQty = 0;
    let cutTotal = 0;
    let stitchTotal = 0;
    let zipTotal = 0;
    let threadTotal = 0;
    let canvasTotal = 0;
    let plasticTotal = 0;
    let laceTotal = 0;
    let logisticsTotal = 0;

    (itemsList || []).forEach(it => {
      const q = parseFloat(it.quantity) || 0;
      if (q <= 0) return;
      const c = cfgs.find(cfg => (cfg.category || '').toLowerCase() === (it.category || '').toLowerCase()) || {};
      const cCut = it.cut_rate !== undefined && it.cut_rate !== '' ? parseFloat(it.cut_rate) : Number(c.cut_rate || 5.00);
      const cStitch = it.stitch_rate !== undefined && it.stitch_rate !== '' ? parseFloat(it.stitch_rate) : Number(c.stitch_rate || 15.00);
      const cZip = it.zip_cost !== undefined && it.zip_cost !== '' ? parseFloat(it.zip_cost) : Number(c.zip_cost || 0);
      const cThread = it.thread_cost !== undefined && it.thread_cost !== '' ? parseFloat(it.thread_cost) : Number(c.thread_cost || 0);
      const cCanvas = it.canvas_cost !== undefined && it.canvas_cost !== '' ? parseFloat(it.canvas_cost) : Number(c.canvas_cost || 0);
      const cPlastic = it.plastic_cost !== undefined && it.plastic_cost !== '' ? parseFloat(it.plastic_cost) : Number(c.plastic_cost || 0);
      const cLace = it.lace_cost !== undefined && it.lace_cost !== '' ? parseFloat(it.lace_cost) : Number(c.lace_cost || 0);
      const cLogistics = it.logistics_cost !== undefined && it.logistics_cost !== '' ? parseFloat(it.logistics_cost) : Number(c.logistics_cost || 0);

      totalQty += q;
      cutTotal += q * cCut;
      stitchTotal += q * cStitch;
      zipTotal += q * cZip;
      threadTotal += q * cThread;
      canvasTotal += q * cCanvas;
      plasticTotal += q * cPlastic;
      laceTotal += q * cLace;
      logisticsTotal += q * cLogistics;
    });

    const labourTotal = cutTotal + stitchTotal;
    const accTotal = zipTotal + threadTotal + canvasTotal + plasticTotal + laceTotal + logisticsTotal;

    return {
      totalQty,
      cutTotal,
      stitchTotal,
      labourTotal,
      zipTotal,
      threadTotal,
      canvasTotal,
      plasticTotal,
      laceTotal,
      logisticsTotal,
      accTotal,
      grandTotal: labourTotal + accTotal,
    };
  };

  const getItemSkuAndPrice = (it) => {
    const itCfg = configs.find(c => (c.category || '').toLowerCase() === (it?.category || '').toLowerCase()) || {};
    const sku = it?.item_code || itCfg.item_code || null;
    const itSize = (it?.size || '').trim().toLowerCase();
    const sizeRateObj = itSize ? (itCfg.size_rates || []).find(sr => (sr.size_label || '').trim().toLowerCase() === itSize) : null;
    const sellPrice = sizeRateObj ? Number(sizeRateObj.selling_rate) : (it?.selling_rate !== undefined && Number(it.selling_rate) > 0 ? Number(it.selling_rate) : Number(itCfg.selling_rate || 0));
    const name = it?.product_name || itCfg.display_name || itCfg.name || getProductLabel(it?.category, configs);
    return { sku, sellPrice, name, itCfg };
  };

  const load = () => Promise.all([
    api.get(`/production?page=${histPage}&limit=${HIST_PAGE_SIZE}`).then(r => {
      setBatches(r.data.data || []);
      setActiveBatches(r.data.active || []);
      setHistTotal(r.data.total || 0);
      setHistPages(r.data.pages || 1);
      const stats = r.data.stats || {};
      setCardQty(stats.categoryTotals || {});
      setStatsPcs(stats.totalPcs || 0);
      setStatsFinishedPcs(stats.finishedPcs || 0);
      setStatsActiveCount(stats.activeCount || 0);
      setStatsActivePcs(stats.activePcs || 0);
    }),
    api.get('/items?all=1').then(r => {
      const itemsList = r.data || [];
      setConfigs(itemsList);
      setForm(prev => (prev.items.length === 1 && !prev.items[0].quantity)
        ? { ...prev, items: [defaultItemRow(pickDefaultProductCat(itemsList), itemsList)] }
        : prev
      );
      const rates = {};
      const sells = {};
      itemsList.forEach(c => {
        rates[c.category] = Number(c.fabric_cost || 0);
        sells[c.category] = Number(c.selling_rate || 0);
      });
      setFabricRates(rates);
      setSellingRates(sells);
    }).catch(() => {
      api.get('/production/configs').then(r => {
        const itemsList = r.data || [];
        setConfigs(itemsList);
        setForm(prev => (prev.items.length === 1 && !prev.items[0].quantity)
          ? { ...prev, items: [defaultItemRow(pickDefaultProductCat(itemsList), itemsList)] }
          : prev
        );
        const rates = {};
        const sells = {};
        itemsList.forEach(c => {
          rates[c.category] = Number(c.fabric_cost || 0);
          sells[c.category] = Number(c.selling_rate || 0);
        });
        setFabricRates(rates);
        setSellingRates(sells);
      });
    }),
    api.get(`/expenses/overhead?month=${new Date().getMonth()+1}&year=${new Date().getFullYear()}`).then(r => { setRent(Number(r.data.rent ?? 0)); setElectricity(Number(r.data.electricity ?? 0)); }).catch(() => {}),
    api.get('/staff').then(r => setStaff(r.data)),
    api.get('/stock/summary').then(r => {
      const data = r.data || {};
      const normalize = s => (s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
      const mapToRawMaterial = (cat) => {
        if (!cat) return 'Mixed Fabric';
        const norm = normalize(cat);
        const rm = (data.rawMaterials || []).find(r => normalize(r.name) === norm);
        if (rm) return rm.name;
        const finRm = (data.finished || []).find(f => normalize(f.category) === norm);
        if (finRm) return finRm.category;
        if (norm.includes('salwar')) {
          const activeSalwar = (data.rawMaterials || []).find(r => normalize(r.name).includes('salwar'))
            || (data.finished || []).find(f => (f.category || '').toLowerCase().includes('salwar'));
          return activeSalwar ? (activeSalwar.name || activeSalwar.category) : 'Mixed Fabric (Salwar)';
        }
        if (norm.includes('nighty') || norm === 'shawlnighty' || norm === 'ordinarynighty') {
          const activeNighty = (data.rawMaterials || []).find(r => normalize(r.name).includes('nighty'));
          return activeNighty ? activeNighty.name : 'Mixed Fabric (Nighty)';
        }
        if (norm === 'mixed' || norm === 'mixedfabric') return 'Mixed Fabric';
        return cat;
      };

      const getSum = (arr, cat) => {
        if (!arr || !cat) return 0;
        const targetNorm = normalize(cat);
        return (arr || [])
          .filter(row => {
            if (!row.category) return targetNorm === 'mixed' || targetNorm === 'mixedfabric';
            const rNorm = normalize(row.category);
            if (rNorm === targetNorm) return true;
            const mapped = mapToRawMaterial(row.category);
            if (mapped === cat || normalize(mapped) === targetNorm) return true;
            return false;
          })
          .reduce((sum, row) => sum + Number(row.qty || 0), 0);
      };

      const rawSet = new Set();
      (data.rawMaterials || []).forEach(rm => rm.name && rawSet.add(mapToRawMaterial(rm.name)));
      ['received', 'allocated', 'finished'].forEach(key => {
        (data[key] || []).forEach(row => row.category && rawSet.add(mapToRawMaterial(row.category)));
      });
      if (rawSet.size === 0) {
        rawSet.add('Mixed Fabric (Salwar)');
        rawSet.add('Mixed Fabric (Nighty)');
      }

      const uniqueCatsMap = new Map();
      for (const cat of Array.from(rawSet)) {
        const key = normalize(cat);
        if (!uniqueCatsMap.has(key)) {
          uniqueCatsMap.set(key, cat);
        }
      }
      const allRawCats = Array.from(uniqueCatsMap.values());

      const rawList = allRawCats.map((cat, idx) => {
        const rm = (data.rawMaterials || []).find(r => normalize(r.name) === normalize(cat));
        const rec = getSum(data.received, cat);
        const alloc = getSum(data.allocated, cat); // In active production
        const fin = getSum(data.finished, cat);    // Finished produced batches
        const used = alloc + fin;                  // Total raw fabric consumed
        const avail = Math.max(0, rec - used);     // Unallocated raw fabric remaining
        return {
          id: rm?.id || idx + 1,
          name: cat,
          received: rec,
          allocated: alloc,
          finished: fin,
          used: used,
          available: avail,
        };
      });

      const preferredRaw = rawList.filter(r => !normalize(r.name).includes('nighty') && normalize(r.name) !== 'mixedfabric' && normalize(r.name) !== 'mixed');
      const orderedRaw = [...preferredRaw, ...rawList.filter(r => !preferredRaw.includes(r))];
      setStockRawMaterials(orderedRaw);
      const defaultRaw = orderedRaw.find(r => r.available > 0) || orderedRaw[0];
      setForm(prev => prev.raw_material_name && prev.raw_material_name !== 'Mixed Fabric (Nighty)' ? prev : { ...prev, raw_material_name: defaultRaw?.name || '' });
    }).catch(() => {}),
  ]).finally(() => setLoading(false));

  const handleSaveFabric = async (cat, rate) => {
    setSavingFabric(prev => ({ ...prev, [cat]: true }));
    try {
      await api.put(`/production/configs/${cat}`, { fabric_cost: rate });
      const r = await api.get('/items?all=1').catch(() => api.get('/production/configs'));
      setConfigs(r.data || []);
    } catch (err) {
      alert('Failed to save fabric rate');
    } finally {
      setSavingFabric(prev => ({ ...prev, [cat]: false }));
    }
  };

  const handleSaveSelling = async (cat, rate) => {
    setSavingSelling(prev => ({ ...prev, [cat]: true }));
    try {
      await api.put(`/production/configs/${cat}`, { selling_rate: rate });
      const r = await api.get('/items?all=1').catch(() => api.get('/production/configs'));
      setConfigs(r.data || []);
    } catch (err) {
      alert('Failed to save selling price');
    } finally {
      setSavingSelling(prev => ({ ...prev, [cat]: false }));
    }
  };

  useEffect(() => { load(); }, [histPage]);

  const handleAddItemRow = () => {
    setForm(prev => ({
      ...prev,
      items: [...prev.items, defaultItemRow(pickDefaultProductCat(configs), configs)]
    }));
  };

  const handleUpdateItemRow = (idx, field, value) => {
    setForm(prev => {
      const updated = [...prev.items];
      updated[idx] = { ...updated[idx], [field]: value };
      if (field === 'category') {
        const cfg = configs.find(c => (c.category || '').toLowerCase() === (value || '').toLowerCase()) || {};
        updated[idx].cut_rate = cfg.cut_rate ?? 5.00;
        updated[idx].stitch_rate = cfg.stitch_rate ?? 15.00;
        updated[idx].zip_cost = cfg.zip_cost ?? 0.00;
        updated[idx].thread_cost = cfg.thread_cost ?? 0.00;
        updated[idx].canvas_cost = cfg.canvas_cost ?? 0.00;
        updated[idx].plastic_cost = cfg.plastic_cost ?? 0.00;
        updated[idx].lace_cost = cfg.lace_cost ?? 0.00;
        updated[idx].logistics_cost = cfg.logistics_cost ?? 0.00;
      }
      return { ...prev, items: updated };
    });
  };

  const handleResetItemRatesToDefault = (idx, isEdit = false) => {
    const setter = isEdit ? setEditBatch : setForm;
    setter(prev => {
      const updated = [...prev.items];
      const item = updated[idx];
      const cfg = configs.find(c => (c.category || '').toLowerCase() === (item.category || '').toLowerCase()) || {};
      updated[idx] = {
        ...item,
        cut_rate: cfg.cut_rate ?? 5.00,
        stitch_rate: cfg.stitch_rate ?? 15.00,
        zip_cost: cfg.zip_cost ?? 0.00,
        thread_cost: cfg.thread_cost ?? 0.00,
        canvas_cost: cfg.canvas_cost ?? 0.00,
        plastic_cost: cfg.plastic_cost ?? 0.00,
        lace_cost: cfg.lace_cost ?? 0.00,
        logistics_cost: cfg.logistics_cost ?? 0.00,
      };
      return { ...prev, items: updated };
    });
  };

  const handleRemoveItemRow = (idx) => {
    if (form.items.length <= 1) return;
    setForm(prev => ({
      ...prev,
      items: prev.items.filter((_, i) => i !== idx)
    }));
  };

  const createBatch = async () => {
    const validItems = form.items.filter(it => parseFloat(it.quantity) > 0);
    if (validItems.length === 0) {
      alert('Please enter quantity for at least one item line.');
      return;
    }
    const totalPcs = validItems.reduce((s, it) => s + (parseFloat(it.quantity) || 0), 0);
    await api.post('/production', {
      batch_date: form.batch_date,
      raw_material_name: form.raw_material_name || null,
      raw_quantity_used: form.raw_quantity_used !== '' ? parseFloat(form.raw_quantity_used) : totalPcs,
      notes: form.notes,
      items: validItems.map(it => ({
        product_id: it.product_id || null,
        item_code: it.item_code || null,
        product_name: it.product_name || null,
        selling_rate: it.selling_rate !== '' && it.selling_rate !== undefined ? parseFloat(it.selling_rate) : undefined,
        category: it.category,
        size: it.size ? it.size.trim() : null,
        quantity: parseFloat(it.quantity) || 0,
        cut_rate: parseFloat(it.cut_rate) || 0,
        stitch_rate: parseFloat(it.stitch_rate) || 0,
        zip_cost: parseFloat(it.zip_cost) || 0,
        thread_cost: parseFloat(it.thread_cost) || 0,
        canvas_cost: parseFloat(it.canvas_cost) || 0,
        plastic_cost: parseFloat(it.plastic_cost) || 0,
        lace_cost: parseFloat(it.lace_cost) || 0,
        logistics_cost: parseFloat(it.logistics_cost) || 0,
      }))
    });
    setShowNew(false);
    setForm(emptyForm(configs, stockRawMaterials));
    load();
  };

  const finishBatch = async id => {
    await api.put(`/production/${id}/finish`);
    load();
    if (detail?.batch?.id === id) {
      const r = await api.get(`/production/${id}`);
      setDetail(r.data);
    }
  };

  const openFinishModal = async (batch) => {
    let b = batch;
    if (!b.items || b.items.length === 0) {
      try {
        const res = await api.get(`/production/${batch.id}`);
        if (res.data?.batch) b = res.data.batch;
      } catch (err) {
        console.warn('Could not fetch batch detail for finish modal:', err);
      }
    }

    const batchCat = (b.category || '').toLowerCase();
    const matchedCfg = configs.find(c => 
      (c.id && b.items?.[0]?.product_id === c.id) ||
      (c.item_code && b.items?.[0]?.item_code === c.item_code) ||
      (c.category || '').toLowerCase() === batchCat
    ) || configs.find(c => (c.category || '').toLowerCase().includes('salwar')) || configs[0] || {};

    const prodId = matchedCfg.id || '';
    const itemCode = matchedCfg.item_code || '';
    const prodName = matchedCfg.name || matchedCfg.display_name || getProductLabel(matchedCfg.category || batchCat, configs);
    const category = matchedCfg.category || batchCat || 'salwar_suit';

    let initialItems = [];
    if (Array.isArray(b.items) && b.items.length > 0 && b.items.some(it => it.size || Number(it.quantity) > 0)) {
      initialItems = b.items.map(it => {
        const sizeRate = (matchedCfg.size_rates || []).find(sr => (sr.size_label || '').toLowerCase() === (it.size || '').toLowerCase());
        return {
          product_id: prodId,
          item_code: itemCode,
          product_name: prodName,
          category: category,
          size: it.size || 'Free Size',
          quantity: it.quantity || b.quantity || 1,
          selling_rate: it.selling_rate || sizeRate?.selling_rate || matchedCfg.selling_rate || 0,
        };
      });
    } else if (Array.isArray(matchedCfg.size_rates) && matchedCfg.size_rates.length > 0) {
      const perSize = Math.floor(b.quantity / matchedCfg.size_rates.length);
      const rem = b.quantity % matchedCfg.size_rates.length;
      initialItems = matchedCfg.size_rates.map((sr, idx) => ({
        product_id: prodId,
        item_code: itemCode,
        product_name: prodName,
        category: category,
        size: sr.size_label || 'Free Size',
        quantity: idx === 0 ? perSize + rem : perSize,
        selling_rate: Number(sr.selling_rate || matchedCfg.selling_rate || 0),
      }));
    } else {
      initialItems = [
        {
          product_id: prodId,
          item_code: itemCode,
          product_name: prodName,
          category: category,
          size: 'Free Size',
          quantity: b.quantity || 1,
          selling_rate: Number(matchedCfg.selling_rate || 0),
        }
      ];
    }

    setFinishModalBatch(b);
    setFinishForm({
      product_id: prodId,
      item_code: itemCode,
      product_name: prodName,
      category: category,
      items: initialItems,
      notes: b.notes || ''
    });
  };

  const handleFinishProductChange = (selectedKey) => {
    const cfg = configs.find(c => String(c.id) === String(selectedKey) || c.category === selectedKey) || {};
    const prodId = cfg.id || '';
    const itemCode = cfg.item_code || '';
    const prodName = cfg.name || cfg.display_name || getProductLabel(cfg.category, configs);
    const category = cfg.category || 'salwar_suit';

    let newItems = [];
    const totalBatchQty = finishModalBatch?.quantity || 1;
    if (Array.isArray(cfg.size_rates) && cfg.size_rates.length > 0) {
      const perSize = Math.floor(totalBatchQty / cfg.size_rates.length);
      const rem = totalBatchQty % cfg.size_rates.length;
      newItems = cfg.size_rates.map((sr, idx) => ({
        product_id: prodId,
        item_code: itemCode,
        product_name: prodName,
        category: category,
        size: sr.size_label || 'Free Size',
        quantity: idx === 0 ? perSize + rem : perSize,
        selling_rate: Number(sr.selling_rate || cfg.selling_rate || 0),
      }));
    } else {
      newItems = (finishForm.items || []).map(it => ({
        ...it,
        product_id: prodId,
        item_code: itemCode,
        product_name: prodName,
        category: category,
        selling_rate: it.selling_rate || Number(cfg.selling_rate || 0),
      }));
      if (newItems.length === 0) {
        newItems = [{
          product_id: prodId,
          item_code: itemCode,
          product_name: prodName,
          category: category,
          size: 'Free Size',
          quantity: totalBatchQty,
          selling_rate: Number(cfg.selling_rate || 0),
        }];
      }
    }

    setFinishForm(f => ({
      ...f,
      product_id: prodId,
      item_code: itemCode,
      product_name: prodName,
      category: category,
      items: newItems
    }));
  };

  const handleAddFinishItemRow = () => {
    const cfg = configs.find(c => c.id === finishForm.product_id || c.category === finishForm.category) || {};
    setFinishForm(f => ({
      ...f,
      items: [
        ...f.items,
        {
          product_id: finishForm.product_id,
          item_code: finishForm.item_code,
          product_name: finishForm.product_name,
          category: finishForm.category,
          size: '',
          quantity: 0,
          selling_rate: Number(cfg.selling_rate || 0)
        }
      ]
    }));
  };

  const handleUpdateFinishItem = (idx, field, val) => {
    setFinishForm(f => {
      const updated = [...f.items];
      updated[idx] = { ...updated[idx], [field]: val };
      return { ...f, items: updated };
    });
  };

  const handleRemoveFinishItem = (idx) => {
    if (finishForm.items.length <= 1) return;
    setFinishForm(f => ({
      ...f,
      items: f.items.filter((_, i) => i !== idx)
    }));
  };

  const submitFinishBatch = async () => {
    if (!finishModalBatch) return;
    const validItems = finishForm.items.filter(it => Number(it.quantity) > 0 || it.size);
    if (validItems.length === 0) {
      alert('Please specify at least one finished item size and quantity.');
      return;
    }

    setIsFinishing(true);
    try {
      await api.put(`/production/${finishModalBatch.id}/finish`, {
        product_id: finishForm.product_id || null,
        item_code: finishForm.item_code || null,
        product_name: finishForm.product_name || null,
        category: finishForm.category || 'salwar_suit',
        notes: finishForm.notes || null,
        items: validItems.map(it => ({
          product_id: it.product_id || finishForm.product_id || null,
          item_code: it.item_code || finishForm.item_code || null,
          product_name: it.product_name || finishForm.product_name || null,
          category: it.category || finishForm.category || 'salwar_suit',
          size: it.size ? it.size.trim() : 'Free Size',
          quantity: Number(it.quantity) || 0,
          selling_rate: Number(it.selling_rate) || 0
        }))
      });

      const finishedBatchId = finishModalBatch.id;
      setFinishModalBatch(null);
      if (detail?.batch?.id === finishedBatchId) {
        setDetail(null);
      }
      load();
    } catch (err) {
      console.error(err);
      alert('Failed to finish batch: ' + (err.response?.data?.message || err.message));
    } finally {
      setIsFinishing(false);
    }
  };

  const deleteBatch = async id => {
    if (!confirm('Delete this batch? Work logs will also be removed.')) return;
    await api.delete(`/production/${id}`);
    load();
    if (detail?.batch?.id === id) setDetail(null);
  };

  const openDetail = async id => {
    const r = await api.get(`/production/${id}`);
    setDetail(r.data);
  };

  const openEditBatchModal = (b) => {
    const batchItems = Array.isArray(b.items) && b.items.length > 0
      ? b.items.map(it => {
          const cfg = configs.find(c =>
            (it.product_id && Number(c.id) === Number(it.product_id)) ||
            (c.category || '').toLowerCase() === (it.category || '').toLowerCase()
          ) || {};
          return {
            product_id: it.product_id || cfg.id || null,
            item_code: it.item_code || cfg.item_code || '',
            product_name: it.product_name || cfg.name || cfg.display_name || '',
            category: it.category,
            size: it.size || '',
            quantity: it.quantity,
            selling_rate: it.selling_rate !== undefined && it.selling_rate !== null ? it.selling_rate : (cfg.selling_rate ?? ''),
            cut_rate: it.cut_rate !== undefined && it.cut_rate !== null ? it.cut_rate : (b.cut_rate ?? cfg.cut_rate ?? 5.00),
            stitch_rate: it.stitch_rate !== undefined && it.stitch_rate !== null ? it.stitch_rate : (b.stitch_rate ?? cfg.stitch_rate ?? 15.00),
            zip_cost: cfg.zip_cost ?? it.zip_cost ?? 0,
            thread_cost: cfg.thread_cost ?? it.thread_cost ?? 0,
            canvas_cost: cfg.canvas_cost ?? it.canvas_cost ?? 0,
            plastic_cost: cfg.plastic_cost ?? it.plastic_cost ?? 0,
            lace_cost: cfg.lace_cost ?? it.lace_cost ?? 0,
            logistics_cost: cfg.logistics_cost ?? it.logistics_cost ?? 0,
            showCustomRates: false,
          };
        })
      : [
          defaultItemRow(b.category, configs)
        ];

    setEditBatch({
      id: b.id,
      batch_number: b.batch_number,
      status: b.status,
      batch_date: b.batch_date ? b.batch_date.slice(0, 10) : new Date().toISOString().slice(0, 10),
      raw_material_name: b.raw_material_name || '',
      raw_quantity_used: b.raw_quantity_used !== undefined && b.raw_quantity_used !== null ? String(b.raw_quantity_used) : String(b.quantity || ''),
      notes: b.notes || '',
      items: batchItems,
    });
  };

  const handleAddEditBatchItem = () => {
    setEditBatch(prev => ({
      ...prev,
      items: [...prev.items, defaultItemRow(pickDefaultProductCat(configs), configs)]
    }));
  };

  const handleUpdateEditBatchItem = (idx, field, value) => {
    setEditBatch(prev => {
      const updated = [...prev.items];
      updated[idx] = { ...updated[idx], [field]: value };
      if (field === 'category') {
        const cfg = configs.find(c => (c.category || '').toLowerCase() === (value || '').toLowerCase()) || {};
        updated[idx].cut_rate = cfg.cut_rate ?? 5.00;
        updated[idx].stitch_rate = cfg.stitch_rate ?? 15.00;
        updated[idx].zip_cost = cfg.zip_cost ?? 0.00;
        updated[idx].thread_cost = cfg.thread_cost ?? 0.00;
        updated[idx].canvas_cost = cfg.canvas_cost ?? 0.00;
        updated[idx].plastic_cost = cfg.plastic_cost ?? 0.00;
        updated[idx].lace_cost = cfg.lace_cost ?? 0.00;
        updated[idx].logistics_cost = cfg.logistics_cost ?? 0.00;
      }
      return { ...prev, items: updated };
    });
  };

  const handleRemoveEditBatchItem = (idx) => {
    if (editBatch.items.length <= 1) return;
    setEditBatch(prev => ({
      ...prev,
      items: prev.items.filter((_, i) => i !== idx)
    }));
  };

  const saveBatchEdit = async () => {
    const validItems = editBatch.items.filter(it => parseFloat(it.quantity) > 0 || it.category);
    const totalPcs = validItems.reduce((s, it) => s + (parseFloat(it.quantity) || 0), 0);
    await api.put(`/production/${editBatch.id}`, {
      status: editBatch.status,
      batch_date: editBatch.batch_date,
      raw_material_name: editBatch.raw_material_name || null,
      raw_quantity_used: editBatch.raw_quantity_used !== '' ? parseFloat(editBatch.raw_quantity_used) : totalPcs,
      notes: editBatch.notes,
      items: validItems.map(it => ({
        product_id: it.product_id || null,
        item_code: it.item_code || null,
        product_name: it.product_name || null,
        selling_rate: it.selling_rate !== '' && it.selling_rate !== undefined ? parseFloat(it.selling_rate) : undefined,
        category: it.category,
        size: it.size ? it.size.trim() : null,
        quantity: parseFloat(it.quantity) || 0,
        cut_rate: parseFloat(it.cut_rate) || 0,
        stitch_rate: parseFloat(it.stitch_rate) || 0,
        zip_cost: parseFloat(it.zip_cost) || 0,
        thread_cost: parseFloat(it.thread_cost) || 0,
        canvas_cost: parseFloat(it.canvas_cost) || 0,
        plastic_cost: parseFloat(it.plastic_cost) || 0,
        lace_cost: parseFloat(it.lace_cost) || 0,
        logistics_cost: parseFloat(it.logistics_cost) || 0,
      }))
    });
    setEditBatch(null);
    load();
  };

  const cutters = staff.filter(s => s.role === 'cutting_master');
  const tailors  = staff.filter(s => s.role === 'tailor');

  const totalPcs        = statsPcs;
  const finishedPcs     = statsFinishedPcs;
  const cardTotalPcs    = Object.values(cardQty).reduce((s, v) => s + Number(v), 0);
  const histSlice       = batches;

  if (loading) return <div className="spinner">Loading…</div>;

  const formCostPreview = calculateItemsBreakdown(form.items, configs);
  const editCostPreview = editBatch ? calculateItemsBreakdown(editBatch.items, configs) : null;

  return (
    <>
      {/* Header */}
      <div className="sec-hd mb16">
        <div>
          <div className="sec-title">Production Log</div>
          <div className="sec-sub">
            {batches.length} batch{batches.length !== 1 ? 'es' : ''} · {totalPcs} pcs total · {finishedPcs} finished
          </div>
        </div>
        <button className="btn btn-primary" onClick={() => {
          setForm(emptyForm(configs));
          setShowNew(true);
        }}>+ New Batch</button>
      </div>

      {/* Summary stats */}
      <div className="g4 mb16">
        <div className="stat s-accent">
          <div className="s-label">Total Batches</div>
          <div className="s-val">{histTotal}</div>
          <div className="s-sub">{totalPcs} pcs across all</div>
        </div>
        <div className="stat s-yellow">
          <div className="s-label">Active</div>
          <div className="s-val">{statsActiveCount}</div>
          <div className="s-sub">{statsActivePcs} pcs in progress</div>
        </div>
        <div className="stat s-green">
          <div className="s-label">Finished</div>
          <div className="s-val">{histTotal - statsActiveCount}</div>
          <div className="s-sub">{finishedPcs} pcs done</div>
        </div>
        <div className="stat s-cyan">
          <div className="s-label">Staff Assigned</div>
          <div className="s-val">{staff.length}</div>
          <div className="s-sub">{cutters.length} cutters · {tailors.length} tailors</div>
        </div>
      </div>

      {/* ── Tabs ── */}
      <div className="tabs">
        <div className={`tab${activeTab === 'batches' ? ' active' : ''}`} onClick={() => setActiveTab('batches')}>Batches</div>
        <div className={`tab${activeTab === 'costs' ? ' active' : ''}`} onClick={() => setActiveTab('costs')}>Cost Calculator</div>
      </div>

      {/* ── Cost Calculator tab ── */}
      {activeTab === 'costs' && <>

      {/* ── Monthly Overhead Banner ── */}
      <div style={{
        background: 'var(--accent-l)', border: '1px solid #c4b5fd', borderRadius: 10,
        padding: '11px 16px', marginBottom: 14, display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap',
      }}>
        <div>
          <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--accent)' }}>📐 Monthly Overhead</div>
          <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 1 }}>Rent + Electricity ÷ total pcs from all batches</div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginLeft: 'auto', flexWrap: 'wrap' }}>
          <span style={{ fontSize: 12, color: 'var(--muted)' }}>Rent ₹</span>
          <input
            type="number"
            value={rent}
            onChange={e => setRent(parseFloat(e.target.value) || 0)}
            style={{
              width: 72, border: '1px solid #c4b5fd', borderRadius: 7, padding: '5px 9px',
              fontSize: 14, fontWeight: 800, textAlign: 'center', background: '#fff',
              outline: 'none', color: 'var(--accent)',
            }}
          />
          <span style={{ fontSize: 12, color: 'var(--muted)' }}>Electricity ₹</span>
          <input
            type="number"
            value={electricity}
            onChange={e => setElectricity(parseFloat(e.target.value) || 0)}
            style={{
              width: 72, border: '1px solid #c4b5fd', borderRadius: 7, padding: '5px 9px',
              fontSize: 14, fontWeight: 800, textAlign: 'center', background: '#fff',
              outline: 'none', color: 'var(--yellow)',
            }}
          />
          <div style={{ width: 1, height: 24, background: '#c4b5fd' }} />
          <div style={{ fontSize: 12, color: 'var(--muted)' }}>
            Total: <strong style={{ color: 'var(--accent)' }}>{cardTotalPcs.toLocaleString('en-IN')}</strong> pcs
            &nbsp;→&nbsp;
            <strong style={{ color: 'var(--accent)' }}>
              ₹{cardTotalPcs > 0 ? f2((rent + electricity) / cardTotalPcs) : '0.00'}/pc
            </strong>
          </div>
        </div>
      </div>

      {/* ── Cost Per Piece Cards ── */}
      {configs.length > 0 && (
        <>
          <div style={{ marginBottom: 8, fontSize: 11, fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '.8px' }}>
            Cost Per Piece
          </div>
          <div className="g3 mb16">
            {configs.map(cfg => {
              const cat = cfg.category;
              return (
                <CostCard
                  key={cat}
                  cfg={cfg}
                  configs={configs}
                  cardQty={cardQty[cat] || 0}
                  totalPcs={cardTotalPcs}
                  rent={rent}
                  electricity={electricity}
                  onQtyChange={v => setCardQty(q => ({ ...q, [cat]: v }))}
                  fabricRate={fabricRates[cat]}
                  onFabricRateChange={v => setFabricRates(r => ({ ...r, [cat]: v }))}
                  onSaveFabric={handleSaveFabric}
                  isSavingFabric={savingFabric[cat]}
                  sellingRate={sellingRates[cat]}
                  onSellingRateChange={v => setSellingRates(r => ({ ...r, [cat]: v }))}
                  onSaveSelling={handleSaveSelling}
                  isSavingSelling={savingSelling[cat]}
                />
              );
            })}
          </div>
        </>
      )}
      {configs.length === 0 && (
        <div className="card mb16" style={{ textAlign: 'center', padding: 32 }}>
          <div style={{ fontSize: 32, marginBottom: 8 }}>⚙️</div>
          <div style={{ fontWeight: 700, marginBottom: 6 }}>No product configs set up yet</div>
          <div style={{ fontSize: 13, color: 'var(--muted)', marginBottom: 16 }}>
            Go to Settings → Product Cost Configuration to set fabric cost, labour rates and accessories per category.
          </div>
          <a href="/settings" style={{ color: 'var(--accent)', fontWeight: 600, fontSize: 13 }}>Go to Settings →</a>
        </div>
      )}

      </>}

      {/* ── Batches tab ── */}
      {activeTab === 'batches' && <>

      {/* ── Active Batches ── */}
      <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '.8px', marginBottom: 10 }}>
        Active Batches <span style={{ color: 'var(--accent)' }}>({activeBatches.length})</span>
      </div>

      {activeBatches.length === 0 && (
        <div className="empty-state mb16">No active batches. Click + New Batch to start.</div>
      )}

      {activeBatches.map(b => {
        const bItems = Array.isArray(b.items) && b.items.length > 0
          ? b.items
          : [{ category: b.category, size: null, quantity: b.quantity, cut_rate: b.cut_rate, stitch_rate: b.stitch_rate }];
        
        const bBreakdown = calculateItemsBreakdown(bItems, configs);
        const qty = bBreakdown.totalQty || Number(b.quantity || 0);
        const bCfg = configs.find(c => (c.category || '').toLowerCase() === (b.category || '').toLowerCase()) || {};

        return (
          <div key={b.id} className="card mb16" style={{ borderTop: `3px solid ${getProductColor(b.category)}` }}>
            {/* Header */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 6, flexWrap: 'wrap', gap: 8 }}>
              <div>
                <div style={{ fontWeight: 800, fontSize: 16, display: 'flex', alignItems: 'center', gap: 8 }}>
                  {b.batch_number}
                  <span className={`badge ${b.status === 'cutting' ? 'b-accent' : 'b-yellow'}`}>{STATUS_LABEL[b.status] || b.status}</span>
                </div>
                <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 3 }}>
                  {fmtDate(b.batch_date)} {b.notes ? ` · ${b.notes}` : ''}
                </div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <div style={{ fontSize: 22, fontWeight: 800, color: getProductColor(b.category) }}>{qty} pcs</div>
              </div>
            </div>

            {/* Items & Sizes breakdown pills */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, margin: '8px 0 10px' }}>
              {bItems.map((it, idx) => {
                const { sku, sellPrice, name } = getItemSkuAndPrice(it);
                return (
                  <div key={idx} style={{
                    background: '#f8fafc',
                    border: '1px solid #e2e8f0',
                    borderRadius: 6,
                    padding: '4px 8px',
                    fontSize: 12,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6
                  }}>
                    <span style={{ width: 7, height: 7, borderRadius: '50%', background: getProductColor(it.category) }} />
                    <span style={{ fontWeight: 600 }}>{name}</span>
                    {sku && (
                      <span style={{ fontFamily: 'monospace', fontSize: 10, background: '#e2e8f0', padding: '1px 5px', borderRadius: 4, color: '#334155', fontWeight: 700 }} title="SKU Code">
                        {sku}
                      </span>
                    )}
                    {it.size && <span style={{ background: '#e0e7ff', color: '#3730a3', padding: '1px 5px', borderRadius: 4, fontWeight: 700, fontSize: 11 }}>{it.size}</span>}
                    <span style={{ color: 'var(--muted)', fontWeight: 700 }}>× {it.quantity} pcs</span>
                    {sellPrice > 0 && (
                      <span style={{ color: '#059669', fontWeight: 800, fontSize: 11, background: '#ecfdf5', padding: '1px 5px', borderRadius: 4, border: '1px solid #a7f3d0' }} title="Product Selling Price">
                        ₹{sellPrice.toLocaleString('en-IN')}/pc
                      </span>
                    )}
                  </div>
                );
              })}
            </div>

            <BatchFlow status={b.status} quantity={qty} cut_pcs={b.cut_pcs || 0} stitch_pcs={b.stitch_pcs || 0} />

            {/* Daily Live Cut & Stitch Progress */}
            <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 8, padding: '10px 14px', margin: '10px 0' }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '.05em', marginBottom: 8, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span>⚡ Daily Live Progress (from Staff Work Logs)</span>
                {b.status !== 'finished' && <span className="badge b-yellow" style={{ fontSize: 10 }}>Live Auto-Updating</span>}
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, fontWeight: 700, marginBottom: 4 }}>
                    <span style={{ color: 'var(--accent)' }}>✂️ Cut Progress</span>
                    <span>{b.cut_pcs || 0} / {qty} pcs ({b.cut_pct || 0}%)</span>
                  </div>
                  <div style={{ background: '#e2e8f0', height: 8, borderRadius: 4, overflow: 'hidden' }}>
                    <div style={{ background: 'var(--accent)', width: `${Math.min(100, b.cut_pct || 0)}%`, height: '100%', borderRadius: 4, transition: 'width .4s' }} />
                  </div>
                </div>
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, fontWeight: 700, marginBottom: 4 }}>
                    <span style={{ color: 'var(--cyan)' }}>🧵 Stitch Progress</span>
                    <span>{b.stitch_pcs || 0} / {qty} pcs ({b.stitch_pct || 0}%)</span>
                  </div>
                  <div style={{ background: '#e2e8f0', height: 8, borderRadius: 4, overflow: 'hidden' }}>
                    <div style={{ background: 'var(--cyan)', width: `${Math.min(100, b.stitch_pct || 0)}%`, height: '100%', borderRadius: 4, transition: 'width .4s' }} />
                  </div>
                </div>
              </div>
            </div>

            {/* Labour + Accessories breakdown */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 10, marginTop: 10 }}>
              <div className="calc-box" style={{ margin: 0 }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '.6px', marginBottom: 6 }}>👷 Labour</div>
                <div className="calc-row"><span className="cl">Cutting Total</span><span className="cv">{fmt(bBreakdown.cutTotal)}</span></div>
                <div className="calc-row"><span className="cl">Stitching Total</span><span className="cv">{fmt(bBreakdown.stitchTotal)}</span></div>
                <hr className="calc-divider" />
                <div className="calc-row"><span className="cl">Labour Total</span><span className="cv" style={{ color: 'var(--accent)' }}>{fmt(bBreakdown.labourTotal)}</span></div>
              </div>
              <div className="calc-box" style={{ margin: 0, background: '#f0fdf4', borderColor: '#86efac' }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '.6px', marginBottom: 6 }}>🧰 Accessories</div>
                {bBreakdown.zipTotal > 0 && <div className="calc-row"><span className="cl">Zip</span><span className="cv">{fmt(bBreakdown.zipTotal)}</span></div>}
                {bBreakdown.threadTotal > 0 && <div className="calc-row"><span className="cl">Thread</span><span className="cv">{fmt(bBreakdown.threadTotal)}</span></div>}
                {bBreakdown.canvasTotal > 0 && <div className="calc-row"><span className="cl">Canvas</span><span className="cv">{fmt(bBreakdown.canvasTotal)}</span></div>}
                {bBreakdown.plasticTotal > 0 && <div className="calc-row"><span className="cl">Packaging</span><span className="cv">{fmt(bBreakdown.plasticTotal)}</span></div>}
                {bBreakdown.laceTotal > 0 && <div className="calc-row" style={{ color: 'var(--cyan)', fontWeight: 600 }}><span className="cl">Lace</span><span className="cv">{fmt(bBreakdown.laceTotal)}</span></div>}
                {bBreakdown.logisticsTotal > 0 && <div className="calc-row"><span className="cl">Other</span><span className="cv">{fmt(bBreakdown.logisticsTotal)}</span></div>}
                {bBreakdown.accTotal === 0 && <div className="calc-row" style={{ color: 'var(--muted)', fontSize: 12 }}><span className="cl">No accessories</span><span className="cv">₹0.00</span></div>}
                <hr className="calc-divider" />
                <div className="calc-row"><span className="cl">Accessories Total</span><span className="cv" style={{ color: 'var(--green)' }}>{fmt(bBreakdown.accTotal)}</span></div>
              </div>
            </div>
            <div className="calc-box" style={{ marginTop: 8 }}>
              <div className="calc-row bold"><span className="cl">Labour + Accessories Total</span><span className="cv">{fmt(bBreakdown.grandTotal)}</span></div>
            </div>

            {/* Actions */}
            <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap', alignItems: 'center' }}>
              <button className="btn btn-ghost btn-sm" onClick={() => openDetail(b.id)}>View Details →</button>
              <button className="btn btn-ghost btn-sm" onClick={() => openEditBatchModal(b)}>✏️ Edit Batch</button>
              <button
                className="btn btn-sm"
                style={{ background: '#dcfce7', border: '1px solid #86efac', color: '#15803d', fontWeight: 700 }}
                onClick={() => openFinishModal(b)}
              >
                ✓ Mark Finished
              </button>
              <button className="btn btn-red btn-sm" style={{ marginLeft: 'auto' }} onClick={() => deleteBatch(b.id)}>Delete</button>
            </div>
          </div>
        );
      })}

      {/* ── Batch History ── */}
      <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '.8px', margin: '8px 0 10px' }}>
        Batch History <span style={{ color: 'var(--accent)' }}>({histTotal})</span>
      </div>
      {batches.length === 0 ? (
        <div className="empty-state">No batches yet.</div>
      ) : (
        <div className="card">
          <table>
            <thead>
              <tr>
                <th>Batch</th>
                <th>Products, SKU &amp; Sizes</th>
                <th style={{ textAlign: 'right' }}>Total Qty</th>
                <th style={{ textAlign: 'right', color: 'var(--green)' }}>Selling Price</th>
                <th>Date</th>
                <th style={{ textAlign: 'right' }}>Avg Cut</th>
                <th style={{ textAlign: 'right' }}>Avg Stitch</th>
                <th>Status</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {histSlice.map(b => {
                const bItems = Array.isArray(b.items) && b.items.length > 0
                  ? b.items
                  : [{ category: b.category, size: null, quantity: b.quantity }];
                return (
                  <tr key={b.id}>
                    <td style={{ fontWeight: 700 }}>{b.batch_number}</td>
                    <td>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                        {bItems.map((it, idx) => {
                          const { sku, sellPrice, name } = getItemSkuAndPrice(it);
                          return (
                            <span key={idx} style={{
                              background: '#f8fafc',
                              border: '1px solid #e2e8f0',
                              padding: '3px 7px',
                              borderRadius: 5,
                              fontSize: 11,
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 5
                            }}>
                              <span style={{ width: 6, height: 6, borderRadius: '50%', background: getProductColor(it.category) }} />
                              <strong style={{ color: '#1e293b' }}>{name}</strong>
                              {sku && (
                                <span style={{ fontFamily: 'monospace', fontSize: 10, background: '#e2e8f0', padding: '1px 4px', borderRadius: 3, color: '#334155', fontWeight: 700 }} title="SKU Code">
                                  {sku}
                                </span>
                              )}
                              {it.size && <strong style={{ color: '#4f46e5' }}>({it.size})</strong>}
                              <span style={{ color: 'var(--muted)', fontWeight: 600 }}>× {it.quantity}</span>
                              {sellPrice > 0 && (
                                <span style={{ color: '#059669', fontWeight: 800, fontSize: 11, background: '#ecfdf5', padding: '0 4px', borderRadius: 3 }} title="Product Selling Price">
                                  ₹{sellPrice.toLocaleString('en-IN')}
                                </span>
                              )}
                            </span>
                          );
                        })}
                      </div>
                    </td>
                    <td style={{ textAlign: 'right', fontWeight: 800, fontSize: 13 }}>{b.quantity} pcs</td>
                    <td style={{ textAlign: 'right', fontWeight: 800, fontSize: 12, color: 'var(--green)' }}>
                      {(() => {
                        const prices = bItems.map(it => getItemSkuAndPrice(it).sellPrice).filter(p => p > 0);
                        if (prices.length === 0) return <span style={{ color: 'var(--muted)' }}>—</span>;
                        const minP = Math.min(...prices);
                        const maxP = Math.max(...prices);
                        return minP === maxP ? `₹${minP.toLocaleString('en-IN')}` : `₹${minP.toLocaleString('en-IN')}–${maxP.toLocaleString('en-IN')}`;
                      })()}
                    </td>
                    <td style={{ color: 'var(--muted)', fontSize: 12 }}>{fmtDate(b.batch_date)}</td>
                    <td style={{ textAlign: 'right', fontWeight: 700, color: 'var(--accent)' }}>₹{Number(b.cut_rate || 0).toFixed(2)}</td>
                    <td style={{ textAlign: 'right', fontWeight: 700, color: 'var(--cyan)' }}>₹{Number(b.stitch_rate || 0).toFixed(2)}</td>
                    <td>
                      <span className={`badge ${b.status === 'finished' ? 'b-green' : b.status === 'cutting' ? 'b-accent' : 'b-yellow'}`}>
                        {STATUS_LABEL[b.status] || b.status}
                      </span>
                    </td>
                    <td>
                      <div style={{ display: 'flex', gap: 4 }}>
                        <button className="btn btn-ghost btn-sm" style={{ padding: '2px 8px', fontSize: 11 }} onClick={() => openDetail(b.id)}>View</button>
                        <button className="btn btn-ghost btn-sm" style={{ padding: '2px 8px', fontSize: 11 }} onClick={() => openEditBatchModal(b)}>Edit</button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          {/* Pagination */}
          {histPages > 1 && (
            <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 6, marginTop: 14 }}>
              <button className="btn btn-ghost btn-sm" disabled={histPage === 1} onClick={() => setHistPage(p => p - 1)}>‹ Prev</button>
              {Array.from({ length: histPages }, (_, i) => i + 1).map(p => (
                <button key={p} onClick={() => setHistPage(p)} style={{
                  width: 30, height: 30, borderRadius: 6, border: 'none', cursor: 'pointer', fontSize: 13, fontWeight: 700,
                  background: histPage === p ? 'var(--accent)' : 'var(--light)',
                  color: histPage === p ? '#fff' : 'var(--muted)',
                }}>{p}</button>
              ))}
              <button className="btn btn-ghost btn-sm" disabled={histPage === histPages} onClick={() => setHistPage(p => p + 1)}>Next ›</button>
            </div>
          )}
        </div>
      )}

      </>}

      {/* ── Batch detail modal ── */}
      {detail && (
        <div className="modal-overlay" onClick={() => setDetail(null)}>
          <div className="modal" style={{ width: 620 }} onClick={e => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 4, flexWrap: 'wrap', gap: 8 }}>
              <h2 style={{ margin: 0 }}>✂️ {detail.batch?.batch_number}</h2>
              <span className={`badge ${detail.batch?.status === 'finished' ? 'b-green' : 'b-yellow'}`}>
                {STATUS_LABEL[detail.batch?.status] || detail.batch?.status}
              </span>
            </div>
            <div style={{ color: 'var(--muted)', fontSize: 13, marginBottom: 16 }}>
              Total: {detail.batch?.quantity} pcs · Date: {fmtDate(detail.batch?.batch_date)} {detail.batch?.notes ? ` · Notes: ${detail.batch.notes}` : ''}
            </div>

            <BatchFlow status={detail.batch?.status} quantity={detail.batch?.quantity} cut_pcs={detail.batch?.cut_pcs || 0} stitch_pcs={detail.batch?.stitch_pcs || 0} />

            {/* Live Progress Summary */}
            <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 8, padding: '12px 16px', margin: '14px 0' }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '.05em', marginBottom: 8, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span>⚡ Staff Daily Progress</span>
                <span className="badge b-cyan" style={{ fontSize: 10 }}>Auto-Aggregated from Work Logs</span>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, fontWeight: 700, marginBottom: 4 }}>
                    <span style={{ color: 'var(--accent)' }}>✂️ Cut: {detail.batch?.cut_pcs || 0} / {detail.batch?.quantity || 0} pcs</span>
                    <span>{detail.batch?.cut_pct || 0}%</span>
                  </div>
                  <div style={{ background: '#e2e8f0', height: 8, borderRadius: 4, overflow: 'hidden' }}>
                    <div style={{ background: 'var(--accent)', width: `${Math.min(100, detail.batch?.cut_pct || 0)}%`, height: '100%', borderRadius: 4 }} />
                  </div>
                </div>
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, fontWeight: 700, marginBottom: 4 }}>
                    <span style={{ color: 'var(--cyan)' }}>🧵 Stitched: {detail.batch?.stitch_pcs || 0} / {detail.batch?.quantity || 0} pcs</span>
                    <span>{detail.batch?.stitch_pct || 0}%</span>
                  </div>
                  <div style={{ background: '#e2e8f0', height: 8, borderRadius: 4, overflow: 'hidden' }}>
                    <div style={{ background: 'var(--cyan)', width: `${Math.min(100, detail.batch?.stitch_pct || 0)}%`, height: '100%', borderRadius: 4 }} />
                  </div>
                </div>
              </div>
            </div>

            {/* Items Breakdown Table */}
            <div style={{ marginTop: 16, marginBottom: 12 }}>
              <div style={{ fontWeight: 700, fontSize: 12, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '.06em', marginBottom: 6 }}>
                Items & Sizes in Batch
              </div>
              <table>
                <thead>
                  <tr>
                    <th>Product</th>
                    <th>SKU Code</th>
                    <th>Size</th>
                    <th style={{ textAlign: 'right' }}>Selling Price</th>
                    <th style={{ textAlign: 'right' }}>Qty</th>
                    <th style={{ textAlign: 'right' }}>Cut Rate</th>
                    <th style={{ textAlign: 'right' }}>Stitch Rate</th>
                    <th style={{ textAlign: 'right' }}>Acc. / pc</th>
                  </tr>
                </thead>
                <tbody>
                  {(detail.batch?.items || [{ category: detail.batch?.category, size: null, quantity: detail.batch?.quantity, cut_rate: detail.batch?.cut_rate, stitch_rate: detail.batch?.stitch_rate }]).map((it, idx) => {
                    const { sku, sellPrice, name, itCfg } = getItemSkuAndPrice(it);
                    const itAcc = (it.zip_cost !== undefined ? Number(it.zip_cost) : Number(itCfg.zip_cost || 0)) +
                      (it.thread_cost !== undefined ? Number(it.thread_cost) : Number(itCfg.thread_cost || 0)) +
                      (it.canvas_cost !== undefined ? Number(it.canvas_cost) : Number(itCfg.canvas_cost || 0)) +
                      (it.plastic_cost !== undefined ? Number(it.plastic_cost) : Number(itCfg.plastic_cost || 0)) +
                      (it.lace_cost !== undefined ? Number(it.lace_cost) : Number(itCfg.lace_cost || 0)) +
                      (it.logistics_cost !== undefined ? Number(it.logistics_cost) : Number(itCfg.logistics_cost || 0));

                    return (
                      <tr key={idx}>
                        <td style={{ fontWeight: 600 }}>{name}</td>
                        <td>
                          {sku ? (
                            <span style={{ fontFamily: 'monospace', fontSize: 11, background: '#f1f5f9', padding: '2px 6px', borderRadius: 4, color: '#334155', fontWeight: 700 }}>
                              {sku}
                            </span>
                          ) : (
                            <span style={{ color: 'var(--muted)', fontSize: 11 }}>—</span>
                          )}
                        </td>
                        <td>{it.size ? <span style={{ background: '#e0e7ff', color: '#3730a3', padding: '1px 6px', borderRadius: 4, fontWeight: 700, fontSize: 11 }}>{it.size}</span> : <span style={{ color: 'var(--muted)' }}>—</span>}</td>
                        <td style={{ textAlign: 'right', fontWeight: 800, color: 'var(--green)' }}>
                          {sellPrice > 0 ? `₹${sellPrice.toLocaleString('en-IN')}` : '—'}
                        </td>
                        <td style={{ textAlign: 'right', fontWeight: 700 }}>{it.quantity} pcs</td>
                        <td style={{ textAlign: 'right', color: 'var(--accent)' }}>₹{Number(it.cut_rate || 0).toFixed(2)}</td>
                        <td style={{ textAlign: 'right', color: 'var(--cyan)' }}>₹{Number(it.stitch_rate || 0).toFixed(2)}</td>
                        <td style={{ textAlign: 'right', color: 'var(--green)' }}>₹{itAcc.toFixed(2)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Combined Cost breakdown */}
            {(() => {
              const bItems = detail.batch?.items || [{ category: detail.batch?.category, size: null, quantity: detail.batch?.quantity, cut_rate: detail.batch?.cut_rate, stitch_rate: detail.batch?.stitch_rate }];
              const breakdown = calculateItemsBreakdown(bItems, configs);

              return (
                <>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10, marginTop: 12 }}>
                    <div className="calc-box" style={{ margin: 0 }}>
                      <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '.6px', marginBottom: 6 }}>👷 Labour</div>
                      <div className="calc-row"><span className="cl">Cutting Total</span><span className="cv">{fmt(breakdown.cutTotal)}</span></div>
                      <div className="calc-row"><span className="cl">Stitching Total</span><span className="cv">{fmt(breakdown.stitchTotal)}</span></div>
                      <hr className="calc-divider" />
                      <div className="calc-row"><span className="cl">Labour Total</span><span className="cv" style={{ color: 'var(--accent)' }}>{fmt(breakdown.labourTotal)}</span></div>
                    </div>
                    <div className="calc-box" style={{ margin: 0, background: '#f0fdf4', borderColor: '#86efac' }}>
                      <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '.6px', marginBottom: 6 }}>🧰 Accessories</div>
                      {breakdown.zipTotal > 0 && <div className="calc-row"><span className="cl">Zip</span><span className="cv">{fmt(breakdown.zipTotal)}</span></div>}
                      {breakdown.threadTotal > 0 && <div className="calc-row"><span className="cl">Thread</span><span className="cv">{fmt(breakdown.threadTotal)}</span></div>}
                      {breakdown.canvasTotal > 0 && <div className="calc-row"><span className="cl">Canvas</span><span className="cv">{fmt(breakdown.canvasTotal)}</span></div>}
                      {breakdown.plasticTotal > 0 && <div className="calc-row"><span className="cl">Packaging</span><span className="cv">{fmt(breakdown.plasticTotal)}</span></div>}
                      {breakdown.laceTotal > 0 && <div className="calc-row" style={{ color: 'var(--cyan)', fontWeight: 600 }}><span className="cl">Lace</span><span className="cv">{fmt(breakdown.laceTotal)}</span></div>}
                      {breakdown.logisticsTotal > 0 && <div className="calc-row"><span className="cl">Other</span><span className="cv">{fmt(breakdown.logisticsTotal)}</span></div>}
                      {breakdown.accTotal === 0 && <div className="calc-row" style={{ color: 'var(--muted)', fontSize: 12 }}><span className="cl">No accessories</span><span className="cv">₹0.00</span></div>}
                      <hr className="calc-divider" />
                      <div className="calc-row"><span className="cl">Accessories Total</span><span className="cv" style={{ color: 'var(--green)' }}>{fmt(breakdown.accTotal)}</span></div>
                    </div>
                  </div>
                  <div className="calc-box" style={{ marginTop: 10 }}>
                    <div className="calc-row bold"><span className="cl">Total Batch Cost (Labour + Accessories)</span><span className="cv" style={{ color: 'var(--accent)' }}>{fmt(breakdown.grandTotal)}</span></div>
                  </div>
                </>
              );
            })()}

            {/* Work log table — only if staff logs exist */}
            {detail.workLogs?.length > 0 && (
              <>
                <div style={{ fontWeight: 700, fontSize: 11, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '.06em', margin: '16px 0 8px' }}>
                  Staff Daily Work Logs for this Batch ({detail.workLogs.length})
                </div>
                <table>
                  <thead>
                    <tr>
                      <th>Staff</th>
                      <th>Date</th>
                      <th>Product &amp; Size</th>
                      <th>Type</th>
                      <th style={{ textAlign:'right' }}>Done Pcs</th>
                      <th style={{ textAlign:'right' }}>Rate</th>
                      <th style={{ textAlign:'right' }}>Amount</th>
                      <th>Settled</th>
                    </tr>
                  </thead>
                  <tbody>
                    {detail.workLogs.map(w => (
                      <tr key={w.id}>
                        <td style={{ fontWeight: 600 }}>{w.staff_name}</td>
                        <td style={{ fontSize: 12, color: 'var(--muted)' }}>{fmtDate(w.date || w.entry_date)}</td>
                        <td style={{ fontSize: 12 }}>
                          {getProductLabel(w.category, configs)}
                          {w.size && <span style={{ marginLeft: 4, background: '#ede9fe', color: '#6d28d9', padding: '1px 5px', borderRadius: 4, fontWeight: 700, fontSize: 10 }}>{w.size}</span>}
                        </td>
                        <td>
                          <span className={`badge ${w.work_type === 'cutting' ? 'b-accent' : 'b-cyan'}`} style={{ fontSize: 10 }}>
                            {w.work_type === 'cutting' ? '✂️ Cut' : '🧵 Stitch'}
                          </span>
                        </td>
                        <td style={{ textAlign: 'right', fontWeight: 700, color: 'var(--green)' }}>{w.pieces}</td>
                        <td style={{ textAlign: 'right' }}>{fmt(w.rate_per_pc)}</td>
                        <td style={{ textAlign: 'right', fontWeight: 700 }}>{fmt(w.amount)}</td>
                        <td><span className={`badge ${w.is_settled ? 'b-green' : 'b-yellow'}`}>{w.is_settled ? 'Paid' : 'Pending'}</span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </>
            )}

            <div className="modal-actions">
              {detail.batch?.status !== 'finished' && (
                <button className="btn btn-primary" onClick={() => { const b = detail.batch; setDetail(null); openFinishModal(b); }}>
                  ✓ Mark Finished
                </button>
              )}
              <button className="btn btn-ghost" onClick={() => setDetail(null)}>Close</button>
            </div>
          </div>
        </div>
      )}

      {/* ── New Batch modal ── */}
      {showNew && (
        <div className="modal-overlay" onClick={() => setShowNew(false)}>
          <div className="modal" style={{ width: 680, maxWidth: '95vw' }} onClick={e => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <h2 style={{ margin: 0 }}>➕ New Production Batch</h2>
              <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--accent)' }}>
                Total: {formCostPreview.totalQty} pcs
              </div>
            </div>

            <div className="form-grid mb16">
              <div className="field">
                <label>Batch Date</label>
                <input type="date" value={form.batch_date} onChange={e => setForm(f => ({ ...f, batch_date: e.target.value }))} />
              </div>
              <div className="field">
                <label>Notes / Batch Remarks (Optional)</label>
                <input type="text" placeholder="e.g. Eid Festive Collection" value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} />
              </div>
            </div>

            {/* Step 1: Issue Semi-Stitched / Raw Fabric from Stock */}
            <RawMaterialIssueBox
              stockRawMaterials={stockRawMaterials}
              rawMaterialName={form.raw_material_name}
              rawQuantityUsed={form.raw_quantity_used}
              totalBatchPcs={formCostPreview.totalQty}
              onChangeName={val => setForm(f => ({ ...f, raw_material_name: val }))}
              onChangeQty={val => setForm(f => ({ ...f, raw_quantity_used: val }))}
              isEdit={false}
            />

            {/* Step 2: Stitching Quantities & Labour Rates */}
            <div style={{ marginBottom: 16 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6, flexWrap: 'wrap', gap: 6 }}>
                <label style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', color: 'var(--muted)', letterSpacing: '.5px' }}>
                  ✂️ 2. Stitching Quantities &amp; Labour Rates
                </label>
                <button type="button" className="btn btn-ghost btn-sm" onClick={handleAddItemRow} style={{ color: 'var(--accent)', fontWeight: 700 }}>
                  + Add Size / Line
                </button>
              </div>
              <div style={{ fontSize: 11, color: '#475569', background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 6, padding: '6px 10px', marginBottom: 10 }}>
                Stitching <b>{form.raw_material_name || 'selected raw fabric'}</b> using the labour rate card below. You will confirm the exact finished garment name, sizes &amp; selling price when clicking <b>✓ Mark Finished</b>.
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {(form.items || []).map((it, idx) => (
                  <BatchItemRowEditor
                    key={idx}
                    item={it}
                    idx={idx}
                    configs={configs}
                    hideSellingPriceOnRow={true}
                    onUpdate={(field, val) => handleUpdateItemRow(idx, field, val)}
                    onRemove={() => handleRemoveItemRow(idx)}
                    onResetRates={() => handleResetItemRatesToDefault(idx, false)}
                    canRemove={(form.items || []).length > 1}
                  />
                ))}
              </div>
            </div>

            {/* Live Cost Preview */}
            {formCostPreview.totalQty > 0 && (
              <>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 10, marginTop: 12 }}>
                  <div className="calc-box" style={{ margin: 0 }}>
                    <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '.6px', marginBottom: 6 }}>👷 Labour ({formCostPreview.totalQty} pcs)</div>
                    <div className="calc-row"><span className="cl">Cutting Total</span><span className="cv">{fmt(formCostPreview.cutTotal)}</span></div>
                    <div className="calc-row"><span className="cl">Stitching Total</span><span className="cv">{fmt(formCostPreview.stitchTotal)}</span></div>
                    <hr className="calc-divider" />
                    <div className="calc-row"><span className="cl">Labour Total</span><span className="cv" style={{ color: 'var(--accent)' }}>{fmt(formCostPreview.labourTotal)}</span></div>
                  </div>
                  <div className="calc-box" style={{ margin: 0, background: '#f0fdf4', borderColor: '#86efac' }}>
                    <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '.6px', marginBottom: 6 }}>🧰 Accessories</div>
                    {formCostPreview.zipTotal > 0 && <div className="calc-row"><span className="cl">Zip</span><span className="cv">{fmt(formCostPreview.zipTotal)}</span></div>}
                    {formCostPreview.threadTotal > 0 && <div className="calc-row"><span className="cl">Thread</span><span className="cv">{fmt(formCostPreview.threadTotal)}</span></div>}
                    {formCostPreview.canvasTotal > 0 && <div className="calc-row"><span className="cl">Canvas</span><span className="cv">{fmt(formCostPreview.canvasTotal)}</span></div>}
                    {formCostPreview.plasticTotal > 0 && <div className="calc-row"><span className="cl">Packaging</span><span className="cv">{fmt(formCostPreview.plasticTotal)}</span></div>}
                    {formCostPreview.laceTotal > 0 && <div className="calc-row" style={{ color: 'var(--cyan)', fontWeight: 600 }}><span className="cl">Lace</span><span className="cv">{fmt(formCostPreview.laceTotal)}</span></div>}
                    {formCostPreview.logisticsTotal > 0 && <div className="calc-row"><span className="cl">Other</span><span className="cv">{fmt(formCostPreview.logisticsTotal)}</span></div>}
                    {formCostPreview.accTotal === 0 && <div className="calc-row" style={{ color: 'var(--muted)', fontSize: 12 }}><span className="cl">No accessories</span><span className="cv">₹0.00</span></div>}
                    <hr className="calc-divider" />
                    <div className="calc-row"><span className="cl">Accessories Total</span><span className="cv" style={{ color: 'var(--green)' }}>{fmt(formCostPreview.accTotal)}</span></div>
                  </div>
                </div>
                <div className="calc-box" style={{ marginTop: 8 }}>
                  <div className="calc-row bold"><span className="cl">Total Batch Cost (Labour + Accessories)</span><span className="cv" style={{ color: 'var(--accent)' }}>{fmt(formCostPreview.grandTotal)}</span></div>
                </div>
              </>
            )}

            <div className="modal-actions">
              <button className="btn btn-ghost" onClick={() => { setShowNew(false); setForm(emptyForm(configs)); }}>Cancel</button>
              <button className="btn btn-primary" onClick={createBatch} disabled={formCostPreview.totalQty <= 0}>
                Create Batch ({formCostPreview.totalQty} pcs)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Edit Batch modal ── */}
      {editBatch && (
        <div className="modal-overlay" onClick={() => setEditBatch(null)}>
          <div className="modal" style={{ width: 680, maxWidth: '95vw' }} onClick={e => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, flexWrap: 'wrap', gap: 8 }}>
              <h2 style={{ margin: 0 }}>✏️ Edit Batch — {editBatch.batch_number}</h2>
              <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--accent)' }}>
                Total: {editCostPreview?.totalQty || 0} pcs
              </div>
            </div>

            <div className="form-grid mb16">
              <div className="field">
                <label>Status</label>
                <select value={editBatch.status} onChange={e => setEditBatch(b => ({ ...b, status: e.target.value }))}>
                  {STATUS_STEPS.map(s => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
                </select>
              </div>
              <div className="field">
                <label>Date</label>
                <input type="date" value={editBatch.batch_date} onChange={e => setEditBatch(b => ({ ...b, batch_date: e.target.value }))} />
              </div>
              <div className="field form-full">
                <label>Notes / Batch Remarks</label>
                <input type="text" value={editBatch.notes} onChange={e => setEditBatch(b => ({ ...b, notes: e.target.value }))} placeholder="Optional notes" />
              </div>
            </div>

            {/* Raw Material Issued */}
            <RawMaterialIssueBox
              stockRawMaterials={stockRawMaterials}
              rawMaterialName={editBatch.raw_material_name}
              rawQuantityUsed={editBatch.raw_quantity_used}
              totalBatchPcs={editCostPreview?.totalQty || 0}
              onChangeName={val => setEditBatch(b => ({ ...b, raw_material_name: val }))}
              onChangeQty={val => setEditBatch(b => ({ ...b, raw_quantity_used: val }))}
              isEdit={true}
            />

            {/* Batch Items List */}
            <div style={{ marginBottom: 16 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, flexWrap: 'wrap', gap: 6 }}>
                <label style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', color: 'var(--muted)', letterSpacing: '.5px' }}>
                  {editBatch.status === 'finished'
                    ? '🏁 2. Finished Garments, Sizes & Selling Prices'
                    : '✂️ 2. Stitching Quantities & Labour Rates'}
                </label>
                <button type="button" className="btn btn-ghost btn-sm" onClick={handleAddEditBatchItem} style={{ color: 'var(--accent)', fontWeight: 700 }}>
                  + Add Size / Line
                </button>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {(editBatch.items || []).map((it, idx) => (
                  <BatchItemRowEditor
                    key={idx}
                    item={it}
                    idx={idx}
                    configs={configs}
                    hideSellingPriceOnRow={editBatch.status !== 'finished'}
                    onUpdate={(field, val) => handleUpdateEditBatchItem(idx, field, val)}
                    onRemove={() => handleRemoveEditBatchItem(idx)}
                    onResetRates={() => handleResetItemRatesToDefault(idx, true)}
                    canRemove={(editBatch.items || []).length > 1}
                  />
                ))}
              </div>
            </div>

            {/* Live Cost Preview */}
            {editCostPreview && editCostPreview.totalQty > 0 && (
              <div className="calc-box" style={{ marginTop: 8 }}>
                <div className="calc-row bold"><span className="cl">Updated Batch Cost (Labour + Accessories)</span><span className="cv" style={{ color: 'var(--accent)' }}>{fmt(editCostPreview.grandTotal)}</span></div>
              </div>
            )}

            <div className="modal-actions">
              <button className="btn btn-ghost" onClick={() => setEditBatch(null)}>Cancel</button>
              <button className="btn btn-primary" onClick={saveBatchEdit}>Save Changes</button>
            </div>
          </div>
        </div>
      )}

      {/* ── Finish Batch: Confirm Ready Garment Output Modal (Approach 2) ── */}
      {finishModalBatch && (
        <div className="modal-overlay" onClick={() => !isFinishing && setFinishModalBatch(null)}>
          <div className="modal" style={{ width: 720, maxWidth: '96vw', maxHeight: '92vh', overflowY: 'auto' }} onClick={e => e.stopPropagation()}>
            {/* Header */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <h2 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 8, fontSize: 18 }}>
                <span>🏁</span> Finish Batch: Map Ready Garments
              </h2>
              <button className="btn btn-ghost btn-sm" onClick={() => !isFinishing && setFinishModalBatch(null)}>✕</button>
            </div>

            {/* Batch Raw Info banner */}
            <div style={{
              background: '#f8fafc',
              border: '1.5px solid #e2e8f0',
              borderRadius: 10,
              padding: '12px 16px',
              marginBottom: 16
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                <div>
                  <span style={{ fontSize: 13, fontWeight: 800, color: 'var(--text)' }}>
                    Batch #{finishModalBatch.batch_number}
                  </span>
                  <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 2 }}>
                    🧵 Consumed: <strong>{finishModalBatch.raw_material_name || getProductLabel(finishModalBatch.category, configs)}</strong>
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                  <span className="badge b-blue" style={{ fontSize: 12, padding: '4px 10px' }}>
                    Raw Input: {finishModalBatch.quantity} pcs
                  </span>
                  <span className="badge b-green" style={{ fontSize: 12, padding: '4px 10px' }}>
                    Stitched: {finishModalBatch.stitch_pcs || finishModalBatch.quantity} pcs
                  </span>
                </div>
              </div>
            </div>

            {/* Step 1: Finished Product Selection */}
            <div style={{ marginBottom: 16 }}>
              <label style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', color: 'var(--muted)', display: 'block', marginBottom: 6 }}>
                👗 1. Target Finished Product (Catalog Mapping)
              </label>
              <select
                value={finishForm.product_id || finishForm.category}
                onChange={e => handleFinishProductChange(e.target.value)}
                style={{ width: '100%', padding: '9px 12px', borderRadius: 8, border: '1.5px solid var(--border)', fontWeight: 700, fontSize: 14 }}
              >
                {configs.map(c => (
                  <option key={c.id || c.category} value={c.id || c.category}>
                    {c.item_code ? `[${c.item_code}] ` : ''}{c.display_name || c.name || getProductLabel(c.category, configs)} {c.selling_rate ? `(Base ₹${c.selling_rate})` : ''}
                  </option>
                ))}
              </select>
              <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 4 }}>
                This maps the finished garments into your stock catalog with product code, name, and size.
              </div>
            </div>

            {/* Step 2: Size Breakdown & Selling Prices */}
            <div style={{ marginBottom: 16 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <label style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', color: 'var(--muted)' }}>
                  📏 2. Finished Output Breakdown &amp; Selling Prices
                </label>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={handleAddFinishItemRow}
                  style={{ color: 'var(--accent)', fontWeight: 700 }}
                >
                  + Add Size Line
                </button>
              </div>

              {/* Items Table */}
              <div style={{ border: '1px solid var(--border)', borderRadius: 8, overflow: 'hidden' }}>
                <table style={{ margin: 0, width: '100%', fontSize: 13 }}>
                  <thead>
                    <tr style={{ background: '#f8fafc' }}>
                      <th style={{ width: '34%' }}>Size / Variation</th>
                      <th style={{ width: '22%', textAlign: 'right' }}>Finished Pcs</th>
                      <th style={{ width: '28%', textAlign: 'right' }}>Selling Price (₹)</th>
                      <th style={{ width: '16%', textAlign: 'center' }}>Remove</th>
                    </tr>
                  </thead>
                  <tbody>
                    {finishForm.items.map((it, idx) => (
                      <tr key={idx}>
                        <td>
                          <input
                            type="text"
                            placeholder="e.g. Free Size, M, L, XL"
                            value={it.size}
                            onChange={e => handleUpdateFinishItem(idx, 'size', e.target.value)}
                            style={{ width: '100%', padding: '6px 8px', borderRadius: 6, border: '1px solid var(--border)', fontWeight: 600 }}
                          />
                          <div style={{ display: 'flex', gap: 4, marginTop: 4, flexWrap: 'wrap' }}>
                            {['Free Size', 'M', 'L', 'XL', 'XXL'].map(sz => (
                              <button
                                key={sz}
                                type="button"
                                onClick={() => handleUpdateFinishItem(idx, 'size', sz)}
                                style={{
                                  fontSize: 10,
                                  padding: '1px 5px',
                                  borderRadius: 4,
                                  border: '1px solid #cbd5e1',
                                  background: it.size === sz ? 'var(--accent)' : '#fff',
                                  color: it.size === sz ? '#fff' : 'var(--muted)',
                                  cursor: 'pointer'
                                }}
                              >
                                {sz}
                              </button>
                            ))}
                          </div>
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          <input
                            type="number"
                            min="0"
                            placeholder="0"
                            value={it.quantity}
                            onChange={e => handleUpdateFinishItem(idx, 'quantity', e.target.value)}
                            style={{ width: '90px', textAlign: 'right', padding: '6px 8px', borderRadius: 6, border: '1px solid var(--border)', fontWeight: 700 }}
                          />
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                            <span style={{ fontSize: 12, color: 'var(--muted)' }}>₹</span>
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              placeholder="0.00"
                              value={it.selling_rate}
                              onChange={e => handleUpdateFinishItem(idx, 'selling_rate', e.target.value)}
                              style={{ width: '90px', textAlign: 'right', padding: '6px 8px', borderRadius: 6, border: '1px solid var(--border)', fontWeight: 700, color: '#059669' }}
                            />
                          </div>
                        </td>
                        <td style={{ textAlign: 'center' }}>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            disabled={finishForm.items.length <= 1}
                            onClick={() => handleRemoveFinishItem(idx)}
                            style={{ color: 'var(--red)', opacity: finishForm.items.length <= 1 ? 0.3 : 1 }}
                          >
                            ✕
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Total & Reconciliation Bar */}
              {(() => {
                const totalFinishedPcs = finishForm.items.reduce((s, it) => s + (Number(it.quantity) || 0), 0);
                const rawPcs = Number(finishModalBatch.quantity || 0);
                const diff = totalFinishedPcs - rawPcs;
                const totalInventoryVal = finishForm.items.reduce((s, it) => s + ((Number(it.quantity) || 0) * (Number(it.selling_rate) || 0)), 0);

                return (
                  <div style={{
                    marginTop: 12,
                    background: diff === 0 ? '#f0fdf4' : (diff < 0 ? '#fffbeb' : '#eff6ff'),
                    border: `1.5px solid ${diff === 0 ? '#86efac' : (diff < 0 ? '#fde68a' : '#bfdbfe')}`,
                    borderRadius: 8,
                    padding: '10px 14px',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: 10
                  }}>
                    <div>
                      <div style={{ fontSize: 13, fontWeight: 800, color: diff === 0 ? '#15803d' : (diff < 0 ? '#b45309' : '#1d4ed8') }}>
                        {diff === 0 && `✅ Total Output: ${totalFinishedPcs} pcs (100% Matched)`}
                        {diff < 0 && `⚠️ Total Output: ${totalFinishedPcs} pcs (${Math.abs(diff)} pcs less than raw input - Wastage/Scrap)`}
                        {diff > 0 && `ℹ️ Total Output: ${totalFinishedPcs} pcs (${diff} extra pcs)`}
                      </div>
                      <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 2 }}>
                        Raw pieces consumed: {rawPcs} pcs
                      </div>
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase' }}>
                        Ready Stock Value
                      </div>
                      <div style={{ fontSize: 15, fontWeight: 800, color: '#059669' }}>
                        ₹{totalInventoryVal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </div>
                    </div>
                  </div>
                );
              })()}
            </div>

            {/* Optional Completion Notes */}
            <div style={{ marginBottom: 20 }}>
              <label style={{ fontSize: 12, fontWeight: 700, color: 'var(--muted)', display: 'block', marginBottom: 4 }}>
                Notes / Inspection Remarks (Optional)
              </label>
              <input
                type="text"
                placeholder="e.g. Inspected, standard packaging completed"
                value={finishForm.notes}
                onChange={e => setFinishForm(f => ({ ...f, notes: e.target.value }))}
                style={{ width: '100%', padding: '7px 10px', borderRadius: 6, border: '1px solid var(--border)' }}
              />
            </div>

            {/* Actions */}
            <div className="modal-actions" style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button
                type="button"
                className="btn btn-ghost"
                disabled={isFinishing}
                onClick={() => setFinishModalBatch(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={isFinishing || finishForm.items.reduce((s, it) => s + (Number(it.quantity) || 0), 0) <= 0}
                onClick={submitFinishBatch}
                style={{ fontWeight: 800 }}
              >
                {isFinishing ? 'Moving to Ready Stock…' : '🏁 Confirm & Move to Ready Stock'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
