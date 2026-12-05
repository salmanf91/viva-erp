import { Response } from 'express';
import { query } from '../config/db';
import { AuthRequest } from '../middleware/auth';

export async function getStockSummary(req: AuthRequest, res: Response): Promise<void> {
  const { tenantId } = req.user!;
  const safe = <T>(p: Promise<T>, fallback: any = []): Promise<T> => p.catch((err) => {
    console.warn('getStockSummary subquery error:', err?.message || err);
    return fallback;
  });

  try {
    // 1. Total raw fabric received per category (canonical purchase_items + direct manual stock_movements)
    const received = await safe(query<any[]>(
      `SELECT 
         category, 
         SUM(quantity) AS qty
       FROM (
         SELECT
           (CASE 
             WHEN LOWER(TRIM(pi.category)) IN ('salwar', 'salwar_suit', 'salwar suit', 'mixed fabric (salwar)') THEN 'Mixed Fabric (Salwar)'
             WHEN LOWER(pi.category) LIKE '%nighty%' THEN 'Mixed Fabric (Nighty)'
             WHEN pi.category = 'shawl_nighty_lace' THEN 'Mixed Fabric (Nighty)'
             WHEN pi.category = '' OR pi.category IS NULL OR LOWER(pi.category) = 'mixed' THEN 'Mixed Fabric'
             ELSE TRIM(pi.category)
           END) COLLATE utf8mb4_unicode_ci AS category,
           pi.quantity
         FROM purchase_items pi
         JOIN purchases p ON p.id = pi.purchase_id
         WHERE (p.tenant_id = ? OR p.tenant_id IS NULL)
         UNION ALL
         SELECT 
           (CASE 
             WHEN LOWER(TRIM(sm.category)) IN ('salwar', 'salwar_suit', 'salwar suit', 'mixed fabric (salwar)') THEN 'Mixed Fabric (Salwar)'
             WHEN LOWER(sm.category) LIKE '%nighty%' THEN 'Mixed Fabric (Nighty)'
             WHEN sm.category = 'shawl_nighty_lace' THEN 'Mixed Fabric (Nighty)'
             WHEN sm.category = '' OR sm.category IS NULL OR LOWER(sm.category) = 'mixed' THEN 'Mixed Fabric'
             ELSE TRIM(sm.category)
           END) COLLATE utf8mb4_unicode_ci AS category, 
           sm.quantity
         FROM stock_movements sm
         WHERE (sm.tenant_id = ? OR sm.tenant_id IS NULL) AND sm.type='in' AND (sm.reference IS NULL OR sm.reference NOT LIKE 'PUR-%')
       ) t
       GROUP BY category`,
      [tenantId, tenantId]
    ));

    // 2. Fabric in active production (tracked from active production_batches + direct manual allocations)
    let allocated: any[] = [];
    try {
      allocated = await query<any[]>(
        `SELECT 
           category,
           SUM(qty) AS qty
         FROM (
           SELECT 
             (CASE 
               WHEN LOWER(TRIM(sm.category)) IN ('salwar', 'salwar_suit', 'salwar suit', 'mixed fabric (salwar)') THEN 'Mixed Fabric (Salwar)'
               WHEN LOWER(sm.category) LIKE '%nighty%' THEN 'Mixed Fabric (Nighty)'
               WHEN sm.category = 'shawl_nighty_lace' THEN 'Mixed Fabric (Nighty)'
               WHEN sm.category = '' OR sm.category IS NULL OR LOWER(sm.category) = 'mixed' THEN 'Mixed Fabric'
               ELSE TRIM(sm.category)
             END) COLLATE utf8mb4_unicode_ci AS category,
             sm.quantity AS qty
           FROM stock_movements sm
           WHERE (sm.tenant_id = ? OR sm.tenant_id IS NULL) 
             AND sm.type = 'allocated'
             AND (sm.reference IS NULL OR (sm.reference NOT LIKE 'BATCH-%' AND sm.reference NOT LIKE '%(Fabric Issued%'))
           UNION ALL
           SELECT
             (CASE 
               WHEN pb.raw_material_name IS NOT NULL AND TRIM(pb.raw_material_name) != '' THEN TRIM(pb.raw_material_name)
               WHEN LOWER(TRIM(pb.category)) IN ('salwar', 'salwar_suit', 'salwar suit', 'mixed fabric (salwar)') THEN 'Mixed Fabric (Salwar)'
               WHEN LOWER(pb.category) LIKE '%nighty%' THEN 'Mixed Fabric (Nighty)'
               WHEN pb.category = 'shawl_nighty_lace' THEN 'Mixed Fabric (Nighty)'
               WHEN pb.category = '' OR pb.category IS NULL OR LOWER(pb.category) = 'mixed' THEN 'Mixed Fabric'
               ELSE TRIM(pb.category)
             END) COLLATE utf8mb4_unicode_ci AS category,
             COALESCE(NULLIF(pb.raw_quantity_used, 0), pb.quantity, 0) AS qty
           FROM production_batches pb
           WHERE (pb.tenant_id = ? OR pb.tenant_id IS NULL)
             AND (LOWER(COALESCE(pb.status, 'active')) NOT IN ('finished', 'completed', 'delivered'))
         ) a
         GROUP BY category`,
        [tenantId, tenantId]
      );
    } catch {
      allocated = await safe(query<any[]>(
        `SELECT 
           category,
           SUM(qty) AS qty
         FROM (
           SELECT 
             (CASE 
               WHEN LOWER(TRIM(sm.category)) IN ('salwar', 'salwar_suit', 'salwar suit', 'mixed fabric (salwar)') THEN 'Mixed Fabric (Salwar)'
               WHEN LOWER(sm.category) LIKE '%nighty%' THEN 'Mixed Fabric (Nighty)'
               WHEN sm.category = 'shawl_nighty_lace' THEN 'Mixed Fabric (Nighty)'
               WHEN sm.category = '' OR sm.category IS NULL OR LOWER(sm.category) = 'mixed' THEN 'Mixed Fabric'
               ELSE TRIM(sm.category)
             END) COLLATE utf8mb4_unicode_ci AS category,
             sm.quantity AS qty
           FROM stock_movements sm
           WHERE (sm.tenant_id = ? OR sm.tenant_id IS NULL) 
             AND sm.type = 'allocated'
             AND (sm.reference IS NULL OR (sm.reference NOT LIKE 'BATCH-%' AND sm.reference NOT LIKE '%(Fabric Issued%'))
           UNION ALL
           SELECT
             (CASE 
               WHEN LOWER(TRIM(pb.category)) IN ('salwar', 'salwar_suit', 'salwar suit', 'mixed fabric (salwar)') THEN 'Mixed Fabric (Salwar)'
               WHEN LOWER(pb.category) LIKE '%nighty%' THEN 'Mixed Fabric (Nighty)'
               WHEN pb.category = 'shawl_nighty_lace' THEN 'Mixed Fabric (Nighty)'
               WHEN pb.category = '' OR pb.category IS NULL OR LOWER(pb.category) = 'mixed' THEN 'Mixed Fabric'
               ELSE TRIM(pb.category)
             END) COLLATE utf8mb4_unicode_ci AS category,
             COALESCE(NULLIF(pb.raw_quantity_used, 0), pb.quantity, 0) AS qty
           FROM production_batches pb
           WHERE (pb.tenant_id = ? OR pb.tenant_id IS NULL)
             AND (LOWER(COALESCE(pb.status, 'active')) NOT IN ('finished', 'completed', 'delivered'))
         ) a
         GROUP BY category`,
        [tenantId, tenantId]
      ), []);
    }

    // 3. Finished goods produced per raw material category
    let finished: any[] = [];
    try {
      finished = await query<any[]>(
        `SELECT
           t.category,
           SUM(t.qty) AS qty
         FROM (
           SELECT
             (CASE 
               WHEN pb.raw_material_name IS NOT NULL AND TRIM(pb.raw_material_name) != '' THEN TRIM(pb.raw_material_name)
               WHEN LOWER(TRIM(pb.category)) IN ('salwar', 'salwar_suit', 'salwar suit', 'mixed fabric (salwar)') THEN 'Mixed Fabric (Salwar)'
               WHEN LOWER(pb.category) LIKE '%nighty%' THEN 'Mixed Fabric (Nighty)'
               WHEN pb.category = 'shawl_nighty_lace' THEN 'Mixed Fabric (Nighty)'
               WHEN pb.category = '' OR pb.category IS NULL OR LOWER(pb.category) = 'mixed' THEN 'Mixed Fabric'
               ELSE TRIM(pb.category)
             END) COLLATE utf8mb4_unicode_ci AS category,
             COALESCE(pb.quantity, 0) AS qty
           FROM production_batches pb
           WHERE (pb.tenant_id = ? OR pb.tenant_id IS NULL)
             AND (LOWER(COALESCE(pb.status, '')) IN ('finished', 'completed', 'delivered'))
         ) t
         GROUP BY t.category`,
        [tenantId]
      );
    } catch {
      finished = await safe(query<any[]>(
        `SELECT
           t.category,
           SUM(t.qty) AS qty
         FROM (
           SELECT
             (CASE 
               WHEN LOWER(TRIM(pb.category)) IN ('salwar', 'salwar_suit', 'salwar suit', 'mixed fabric (salwar)') THEN 'Mixed Fabric (Salwar)'
               WHEN LOWER(pb.category) LIKE '%nighty%' THEN 'Mixed Fabric (Nighty)'
               WHEN pb.category = 'shawl_nighty_lace' THEN 'Mixed Fabric (Nighty)'
               WHEN pb.category = '' OR pb.category IS NULL OR LOWER(pb.category) = 'mixed' THEN 'Mixed Fabric'
               ELSE TRIM(pb.category)
             END) COLLATE utf8mb4_unicode_ci AS category,
             COALESCE(pb.quantity, 0) AS qty
           FROM production_batches pb
           WHERE (pb.tenant_id = ? OR pb.tenant_id IS NULL)
             AND (LOWER(COALESCE(pb.status, '')) IN ('finished', 'completed', 'delivered'))
         ) t
         GROUP BY t.category`,
        [tenantId]
      ), []);
    }

    // 4. Shawl nighty sub-breakdown: lace vs plain in active production
    const shawlBreakdown = await safe(query<any[]>(
      `SELECT
         COALESCE(NULLIF(pb.category, ''), 'shawl_nighty') AS category,
         SUM(COALESCE(pb.quantity, 0)) AS qty
       FROM production_batches pb
       WHERE (pb.tenant_id = ? OR pb.tenant_id IS NULL)
         AND (LOWER(COALESCE(pb.status, 'active')) NOT IN ('finished', 'completed', 'delivered')) 
         AND pb.category IN ('shawl_nighty', 'shawl_nighty_lace')
       GROUP BY pb.category`,
      [tenantId]
    ));

    // 5. Fetch core tables cleanly (schema-resilient: uses SELECT * to avoid failing on optional migration columns or collation mismatches)
    const [configs, sizeRatesA, sizeRatesB, allBatches, allBatchItems, allSalesOrderItems, rawMaterialsList] = await Promise.all([
      safe(query<any[]>(`SELECT * FROM product_config WHERE tenant_id = ?`, [tenantId]), []),
      safe(query<any[]>(`SELECT * FROM product_size_rates WHERE tenant_id = ?`, [tenantId]), []),
      safe(query<any[]>(`SELECT * FROM product_size_selling_rates WHERE tenant_id = ?`, [tenantId]), []),
      safe(query<any[]>(`SELECT * FROM production_batches WHERE (tenant_id = ? OR tenant_id IS NULL) ORDER BY id DESC`, [tenantId]), []),
      safe(query<any[]>(
        `SELECT pbi.*
         FROM production_batch_items pbi
         JOIN production_batches pb ON pb.id = pbi.batch_id
         WHERE (pb.tenant_id = ? OR pb.tenant_id IS NULL)`,
        [tenantId]
      ), []),
      safe(query<any[]>(
        `SELECT
           i.*,
           o.id AS order_id,
           o.invoice_number,
           o.order_date,
           o.status,
           COALESCE(c.name, 'Direct Client') AS client_name
         FROM sales_order_items i
         JOIN sales_orders o ON o.id = i.order_id
         LEFT JOIN clients c ON c.id = o.client_id
         WHERE (o.tenant_id = ? OR o.tenant_id IS NULL)
         ORDER BY o.order_date DESC, o.id DESC`,
        [tenantId]
      ), []),
      safe(query<any[]>(
        `SELECT * FROM raw_materials WHERE (tenant_id = ? OR tenant_id IS NULL) AND is_active=1 ORDER BY id ASC`,
        [tenantId]
      ), [])
    ]);

    const cleanStr = (v: any): string => (v === null || v === undefined ? '' : String(v).trim());
    const normCat = (cat: string, name: string): string => {
      const c = cat.toLowerCase();
      const n = name.toLowerCase();
      if (c.includes('salwar') || n.includes('salwar')) return 'salwar_suit';
      if (c.includes('nighty') || n.includes('nighty')) return 'ordinary_nighty';
      return cat;
    };

    const configById   = new Map<number, any>();
    const configByCat  = new Map<string, any>();
    const configByCode = new Map<string, any>();
    const configByName = new Map<string, any>();
    for (const c of configs) {
      if (c.id) configById.set(Number(c.id), c);
      if (c.category) configByCat.set(cleanStr(c.category).toLowerCase(), c);
      if (c.item_code) configByCode.set(cleanStr(c.item_code).toLowerCase(), c);
      if (c.name) configByName.set(cleanStr(c.name).toLowerCase(), c);
    }

    const sizeRateMap = new Map<string, number>();
    for (const sr of sizeRatesA) {
      sizeRateMap.set(`${cleanStr(sr.category).toLowerCase()}__${cleanStr(sr.size_label).toLowerCase()}`, Number(sr.selling_rate || 0));
    }
    for (const sr of sizeRatesB) {
      const cfg = sr.product_config_id ? configById.get(Number(sr.product_config_id)) : null;
      if (cfg?.category) {
        const k = `${cleanStr(cfg.category).toLowerCase()}__${cleanStr(sr.size_label).toLowerCase()}`;
        if (!sizeRateMap.has(k)) sizeRateMap.set(k, Number(sr.selling_rate || 0));
      }
    }

    const batchItemsByBatchId = new Map<number, any[]>();
    for (const pbi of allBatchItems) {
      const bId = Number(pbi.batch_id);
      if (!batchItemsByBatchId.has(bId)) batchItemsByBatchId.set(bId, []);
      batchItemsByBatchId.get(bId)!.push(pbi);
    }

    const deriveBatchRawMat = (pb: any): string => {
      const rm = cleanStr(pb.raw_material_name);
      if (rm) return rm;
      const c = cleanStr(pb.category);
      const cl = c.toLowerCase();
      if (['salwar', 'salwar_suit', 'salwar suit', 'mixed fabric (salwar)'].includes(cl)) return 'Mixed Fabric (Salwar)';
      if (cl.includes('nighty') || c === 'shawl_nighty_lace') return 'Mixed Fabric (Nighty)';
      if (!c || cl === 'mixed') return 'Mixed Fabric';
      return c;
    };

    // Build producedBreakdown, activeBatchesByRm, finishedBatchesByRm, and chronological finished batch pool
    const producedGroupMap = new Map<string, any>();
    const activeBatchesByRm: Record<string, Array<{ id: number; batch_number: string; batch_date: any; status: string; qty: number }>> = {};
    const finishedBatchesByRm: Record<string, Array<{ id: number; batch_number: string; batch_date: any; qty: number }>> = {};
    const finishedBatchPool: Array<{
      id: number;
      batchNumber: string;
      batchDate: string;
      rawMat: string;
      isNighty: boolean;
      totalProduced: number;
      remaining: number;
      productIds: Set<number>;
      codes: Set<string>;
      names: Set<string>;
      categories: Set<string>;
    }> = [];

    const chronoBatches = [...allBatches].sort((a, b) => {
      const dA = cleanStr(a.batch_date);
      const dB = cleanStr(b.batch_date);
      if (dA !== dB) return dA.localeCompare(dB);
      return Number(a.id) - Number(b.id);
    });

    for (const pb of chronoBatches) {
      const statusLc = cleanStr(pb.status || 'active').toLowerCase();
      const isFin = ['finished', 'completed', 'delivered'].includes(statusLc);
      const rmName = deriveBatchRawMat(pb);
      const batchNo = cleanStr(pb.batch_number) || `BATCH-${pb.id}`;

      if (!isFin) {
        const activeQty = Number(pb.raw_quantity_used || 0) > 0
          ? Number(pb.raw_quantity_used)
          : Number(pb.quantity || 0);
        if (!activeBatchesByRm[rmName]) activeBatchesByRm[rmName] = [];
        activeBatchesByRm[rmName].push({
          id: Number(pb.id),
          batch_number: batchNo,
          batch_date: pb.batch_date || null,
          status: statusLc || 'allocated',
          qty: activeQty
        });
        continue;
      }

      const batchQty = Number(pb.quantity || 0);
      const bItems = batchItemsByBatchId.get(Number(pb.id)) || [];
      const lineItems = bItems.length > 0 ? bItems : [{
        product_id: null,
        item_code: null,
        product_name: null,
        category: pb.category,
        size: 'Free Size',
        quantity: batchQty,
        selling_rate: null
      }];

      if (!finishedBatchesByRm[rmName]) finishedBatchesByRm[rmName] = [];
      finishedBatchesByRm[rmName].push({
        id: Number(pb.id),
        batch_number: batchNo,
        batch_date: pb.batch_date || null,
        qty: batchQty
      });

      const isNightyBatch = rmName.toLowerCase().includes('nighty')
        || cleanStr(pb.category).toLowerCase().includes('nighty');

      const poolEntry = {
        id: Number(pb.id),
        batchNumber: batchNo,
        batchDate: cleanStr(pb.batch_date),
        rawMat: rmName,
        isNighty: isNightyBatch,
        totalProduced: batchQty,
        remaining: batchQty,
        productIds: new Set<number>(),
        codes: new Set<string>(),
        names: new Set<string>(),
        categories: new Set<string>(),
      };

      const pbCatLc = cleanStr(pb.category).toLowerCase();
      if (pbCatLc) poolEntry.categories.add(pbCatLc);

      for (const pbi of lineItems) {
        const rawCat = cleanStr(pbi.category) || cleanStr(pb.category);
        const cfg = (pbi.product_id ? configById.get(Number(pbi.product_id)) : null)
          || (cleanStr(pbi.item_code) ? configByCode.get(cleanStr(pbi.item_code).toLowerCase()) : null)
          || configByCat.get(rawCat.toLowerCase());

        const prodId = pbi.product_id ? Number(pbi.product_id) : (cfg?.id ? Number(cfg.id) : null);
        const itemCode = cleanStr(pbi.item_code) || cleanStr(cfg?.item_code) || null;
        const prodName = cleanStr(pbi.product_name) || cleanStr(cfg?.name) || rawCat;
        const normCategory = normCat(rawCat, prodName);
        const sizeVal = cleanStr(pbi.size) || cleanStr(pbi.size_label) || 'Free Size';
        const lineQty = Number(pbi.quantity || 0) > 0
          ? Number(pbi.quantity)
          : (lineItems.length === 1 ? batchQty : 0);
        const lineRate = Number(pbi.selling_rate || cfg?.selling_rate || 0);

        if (prodId) poolEntry.productIds.add(prodId);
        if (itemCode) poolEntry.codes.add(itemCode.toLowerCase());
        if (prodName) poolEntry.names.add(prodName.toLowerCase());
        if (rawCat) poolEntry.categories.add(rawCat.toLowerCase());
        if (normCategory) poolEntry.categories.add(normCategory.toLowerCase());

        if (lineQty > 0) {
          const gKey = `${(itemCode || '').toLowerCase()}__${prodName.toLowerCase()}__${normCategory.toLowerCase()}__${sizeVal.toLowerCase()}`;
          if (!producedGroupMap.has(gKey)) {
            producedGroupMap.set(gKey, {
              item_code: itemCode,
              product_name: prodName,
              category: normCategory,
              size: sizeVal,
              selling_rate: lineRate,
              produced_qty: 0,
              batchNumbers: new Set<string>()
            });
          }
          const grp = producedGroupMap.get(gKey)!;
          grp.produced_qty += lineQty;
          grp.batchNumbers.add(batchNo);
          if (lineRate > grp.selling_rate) grp.selling_rate = lineRate;
        }
      }

      if (batchQty > 0) {
        finishedBatchPool.push(poolEntry);
      }
    }
    const producedBreakdown = Array.from(producedGroupMap.values()).map(g => ({
      ...g,
      batch_numbers: Array.from(g.batchNumbers)
    }));

    // Build soldBreakdown in JS from allSalesOrderItems
    const soldGroupMap = new Map<string, any>();
    for (const i of allSalesOrderItems) {
      const rawCat = cleanStr(i.category);
      const rawName = cleanStr(i.item_name);
      const rawCode = cleanStr(i.item_code);
      const cfg = (i.product_id ? configById.get(Number(i.product_id)) : null)
        || (rawCode ? configByCode.get(rawCode.toLowerCase()) : null)
        || (rawName ? configByName.get(rawName.toLowerCase()) : null)
        || configByCat.get(rawCat.toLowerCase());

      const itemCode = rawCode || cleanStr(cfg?.item_code) || null;
      const prodName = rawName || cleanStr(cfg?.name) || rawCat;
      const normCategory = normCat(rawCat, prodName);
      const sizeVal = cleanStr(i.size) || 'Free Size';
      const lineQty = Number(i.quantity || 0);
      const lineRate = Number(i.rate_per_pc || cfg?.selling_rate || 0);

      const gKey = `${(itemCode || '').toLowerCase()}__${prodName.toLowerCase()}__${normCategory.toLowerCase()}__${sizeVal.toLowerCase()}`;
      if (!soldGroupMap.has(gKey)) {
        soldGroupMap.set(gKey, {
          item_code: itemCode,
          product_name: prodName,
          category: normCategory,
          size: sizeVal,
          selling_rate: lineRate,
          sold_qty: 0
        });
      }
      const grp = soldGroupMap.get(gKey)!;
      grp.sold_qty += lineQty;
      if (lineRate > grp.selling_rate) grp.selling_rate = lineRate;
    }
    const soldBreakdown = Array.from(soldGroupMap.values());

    const breakdownMap = new Map<string, any>();
    const byCodeAndSize = new Map<string, any>();
    const byNameAndSize = new Map<string, any>();
    const byCatAndSize  = new Map<string, any[]>();
    const byCodeList    = new Map<string, any[]>();
    const byNameList    = new Map<string, any[]>();
    const byCatList     = new Map<string, any[]>();

    for (const r of producedBreakdown) {
      const catKey = (r.category || '').toLowerCase().trim();
      const sizeKey = (r.size || 'free size').toLowerCase().trim();
      const codeKey = (r.item_code || '').toLowerCase().trim();
      const nameKey = (r.product_name || '').toLowerCase().trim();
      const primaryKey = `${codeKey || nameKey || catKey}__${catKey}__${sizeKey}`;

      const cfg = configByCat.get(catKey);
      const configuredRate = sizeRateMap.get(`${catKey}__${sizeKey}`);
      const sellingPrice = Number(r.selling_rate || configuredRate || cfg?.selling_rate || 0);

      const entry = {
        item_code: r.item_code || cfg?.item_code || null,
        product_name: r.product_name || cfg?.name || r.category,
        category: r.category,
        size: r.size,
        batch_numbers: r.batch_numbers || [],
        selling_rate: sellingPrice,
        price: sellingPrice,
        produced_qty: Number(r.produced_qty || 0),
        sold_qty: 0,
        on_hand_qty: Number(r.produced_qty || 0),
        qty: Number(r.produced_qty || 0),
        inventory_value: Number(r.produced_qty || 0) * sellingPrice
      };

      breakdownMap.set(primaryKey, entry);
      if (codeKey) {
        byCodeAndSize.set(`${codeKey}__${sizeKey}`, entry);
        if (!byCodeList.has(codeKey)) byCodeList.set(codeKey, []);
        byCodeList.get(codeKey)!.push(entry);
      }
      if (nameKey) {
        byNameAndSize.set(`${nameKey}__${sizeKey}`, entry);
        if (!byNameList.has(nameKey)) byNameList.set(nameKey, []);
        byNameList.get(nameKey)!.push(entry);
      }
      if (!byCatAndSize.has(`${catKey}__${sizeKey}`)) byCatAndSize.set(`${catKey}__${sizeKey}`, []);
      byCatAndSize.get(`${catKey}__${sizeKey}`)!.push(entry);
      if (!byCatList.has(catKey)) byCatList.set(catKey, []);
      byCatList.get(catKey)!.push(entry);
    }

    for (const s of soldBreakdown) {
      const catKey = (s.category || '').toLowerCase().trim();
      const sizeKey = (s.size || 'free size').toLowerCase().trim();
      const codeKey = (s.item_code || '').toLowerCase().trim();
      const nameKey = (s.product_name || '').toLowerCase().trim();
      let remainingSold = Number(s.sold_qty || 0);

      // 1. Try exact match by code+size, name+size, or cat+size (deduct up to on_hand_qty first, then overflow to next candidate)
      let exactItem: any = null;
      if (codeKey && byCodeAndSize.has(`${codeKey}__${sizeKey}`)) {
        exactItem = byCodeAndSize.get(`${codeKey}__${sizeKey}`);
      } else if (nameKey && byNameAndSize.has(`${nameKey}__${sizeKey}`)) {
        exactItem = byNameAndSize.get(`${nameKey}__${sizeKey}`);
      } else if (byCatAndSize.has(`${catKey}__${sizeKey}`)) {
        const candidates = byCatAndSize.get(`${catKey}__${sizeKey}`)!;
        exactItem = candidates.find(c => c.on_hand_qty > 0) || candidates[0];
      } else if (breakdownMap.has(`${codeKey || nameKey || catKey}__${catKey}__${sizeKey}`)) {
        exactItem = breakdownMap.get(`${codeKey || nameKey || catKey}__${catKey}__${sizeKey}`);
      }

      if (exactItem) {
        exactItem.sold_qty += remainingSold;
        exactItem.on_hand_qty = Math.max(0, exactItem.produced_qty - exactItem.sold_qty);
        exactItem.qty = exactItem.on_hand_qty;
        if (!exactItem.item_code && (s.item_code || codeKey)) exactItem.item_code = s.item_code || codeKey;
        exactItem.inventory_value = exactItem.on_hand_qty * (exactItem.selling_rate || exactItem.price || 0);
        remainingSold = 0;
      } else {
        // 2. Flexible size match: find candidates of the same product with available stock
        let candidates: any[] = [];
        if (codeKey && byCodeList.has(codeKey)) {
          candidates = byCodeList.get(codeKey)!;
        } else if (nameKey && byNameList.has(nameKey)) {
          candidates = byNameList.get(nameKey)!;
        } else if (byCatList.has(catKey)) {
          candidates = byCatList.get(catKey)!;
        } else if (catKey.includes('salwar')) {
          candidates = Array.from(breakdownMap.values()).filter(it =>
            (it.category || '').toLowerCase().includes('salwar') ||
            (it.product_name || '').toLowerCase().includes('salwar')
          );
        } else if (catKey.includes('nighty')) {
          candidates = Array.from(breakdownMap.values()).filter(it =>
            (it.category || '').toLowerCase().includes('nighty') ||
            (it.product_name || '').toLowerCase().includes('nighty')
          );
        }

        // Deduct from available candidates
        for (const cand of candidates) {
          if (remainingSold <= 0) break;
          if (cand.on_hand_qty > 0) {
            const deduct = Math.min(cand.on_hand_qty, remainingSold);
            cand.sold_qty += deduct;
            cand.on_hand_qty = Math.max(0, cand.produced_qty - cand.sold_qty);
            cand.qty = cand.on_hand_qty;
            cand.inventory_value = cand.on_hand_qty * (cand.selling_rate || cand.price || 0);
            remainingSold -= deduct;
          }
        }

        // If candidates exist but remainingSold still > 0, allocate to primary candidate
        if (remainingSold > 0 && candidates.length > 0) {
          const primaryCand = candidates[0];
          primaryCand.sold_qty += remainingSold;
          primaryCand.on_hand_qty = Math.max(0, primaryCand.produced_qty - primaryCand.sold_qty);
          primaryCand.qty = primaryCand.on_hand_qty;
          primaryCand.inventory_value = primaryCand.on_hand_qty * (primaryCand.selling_rate || primaryCand.price || 0);
          remainingSold = 0;
        }
      }

      // If no candidate exists at all in produced stock, record as unmatched sold item
      if (remainingSold > 0) {
        const cfg = configByCat.get(catKey);
        const configuredRate = sizeRateMap.get(`${catKey}__${sizeKey}`);
        const sellingPrice = Number(s.selling_rate || configuredRate || cfg?.selling_rate || 0);
        const primaryKey = `${codeKey || nameKey || catKey}__${catKey}__${sizeKey}`;
        breakdownMap.set(primaryKey, {
          item_code: s.item_code || cfg?.item_code || null,
          product_name: s.product_name || cfg?.name || s.category,
          category: s.category,
          size: s.size,
          batch_numbers: [],
          selling_rate: sellingPrice,
          price: sellingPrice,
          produced_qty: 0,
          sold_qty: remainingSold,
          on_hand_qty: 0,
          qty: 0,
          inventory_value: 0
        });
      }
    }
    const finishedBreakdown = Array.from(breakdownMap.values());

    // 6 & 7. Chronological FIFO allocation of sold goods against finished batches per raw material
    const chronoSales = [...allSalesOrderItems].sort((a, b) => {
      const dA = cleanStr(a.order_date);
      const dB = cleanStr(b.order_date);
      if (dA !== dB) return dA.localeCompare(dB);
      const oA = Number(a.order_id || 0);
      const oB = Number(b.order_id || 0);
      if (oA !== oB) return oA - oB;
      return Number(a.id || 0) - Number(b.id || 0);
    });

    const soldByRawMat = new Map<string, number>();
    const allocatedRmBySaleRow = new Map<any, { primaryRm: string; matchedBatches: string[] }>();

    const deductFromPool = (candidates: typeof finishedBatchPool, qtyNeeded: number, matchedBatches: string[]): number => {
      let rem = qtyNeeded;
      for (const b of candidates) {
        if (rem <= 0) break;
        if (b.remaining > 0) {
          const take = Math.min(b.remaining, rem);
          b.remaining -= take;
          rem -= take;
          soldByRawMat.set(b.rawMat, (soldByRawMat.get(b.rawMat) || 0) + take);
          if (!matchedBatches.includes(b.batchNumber)) matchedBatches.push(b.batchNumber);
        }
      }
      return rem;
    };

    for (const i of chronoSales) {
      const rawCat = cleanStr(i.category);
      const rawName = cleanStr(i.item_name);
      const rawCode = cleanStr(i.item_code);
      const cfg = (i.product_id ? configById.get(Number(i.product_id)) : null)
        || (rawCode ? configByCode.get(rawCode.toLowerCase()) : null)
        || (rawName ? configByName.get(rawName.toLowerCase()) : null)
        || configByCat.get(rawCat.toLowerCase());

      const prodId = i.product_id ? Number(i.product_id) : (cfg?.id ? Number(cfg.id) : null);
      const itemCode = (rawCode || cleanStr(cfg?.item_code)).toLowerCase();
      const itemName = (rawName || cleanStr(cfg?.name) || rawCat).toLowerCase();
      const catLc = rawCat.toLowerCase();
      const normCatLc = normCat(rawCat, itemName).toLowerCase();
      const sIsNighty = catLc.includes('nighty') || itemName.includes('nighty');

      let rem = Number(i.quantity || 0);
      if (rem <= 0) continue;

      const familyBatches = finishedBatchPool.filter(b => b.isNighty === sIsNighty);
      const matchedBatches: string[] = [];

      // Tier 1: Exact SKU / Product ID / Product Name match (chronological FIFO within matching batches)
      const exactMatches = familyBatches.filter(b =>
        (prodId && b.productIds.has(prodId)) ||
        (itemCode && b.codes.has(itemCode)) ||
        (itemName && b.names.has(itemName))
      );
      rem = deductFromPool(exactMatches, rem, matchedBatches);

      // Tier 2: Category match (chronological FIFO within matching category batches)
      if (rem > 0) {
        const catMatches = familyBatches.filter(b =>
          (catLc && b.categories.has(catLc)) ||
          (normCatLc && b.categories.has(normCatLc))
        );
        rem = deductFromPool(catMatches, rem, matchedBatches);
      }

      // Tier 3: Same-family fallback (any remaining finished stock in nighty or salwar family)
      if (rem > 0) {
        rem = deductFromPool(familyBatches, rem, matchedBatches);
      }

      // Tier 4: Genuine oversale beyond all finished batches (attribute once, never double-counted)
      let overflowRm = '';
      if (rem > 0) {
        if (sIsNighty) {
          overflowRm = 'Mixed Fabric (Nighty)';
        } else {
          const lastExact = [...exactMatches].pop();
          const lastFamily = [...familyBatches].pop();
          overflowRm = lastExact?.rawMat || lastFamily?.rawMat || 'Mixed Fabric (Salwar)';
        }
        soldByRawMat.set(overflowRm, (soldByRawMat.get(overflowRm) || 0) + rem);
      }

      const firstBatch = exactMatches[0] || familyBatches[0];
      allocatedRmBySaleRow.set(i, {
        primaryRm: firstBatch?.rawMat || overflowRm || (sIsNighty ? 'Mixed Fabric (Nighty)' : 'Mixed Fabric (Salwar)'),
        matchedBatches
      });
    }

    const soldDetails = allSalesOrderItems.map((i: any) => {
      const rawCat = cleanStr(i.category);
      const rawName = cleanStr(i.item_name);
      const rawCode = cleanStr(i.item_code);
      const cfg = (i.product_id ? configById.get(Number(i.product_id)) : null)
        || (rawCode ? configByCode.get(rawCode.toLowerCase()) : null)
        || (rawName ? configByName.get(rawName.toLowerCase()) : null)
        || configByCat.get(rawCat.toLowerCase());

      const itemCode = rawCode || cleanStr(cfg?.item_code) || null;
      const itemName = rawName || cleanStr(cfg?.name) || rawCat;
      const qty = Number(i.quantity || 0);
      const ratePerPc = Number(i.rate_per_pc || 0);
      const allocInfo = allocatedRmBySaleRow.get(i);

      return {
        order_id: i.order_id,
        invoice_number: i.invoice_number,
        order_date: i.order_date,
        client_name: i.client_name || 'Direct Client',
        item_code: itemCode,
        item_name: itemName,
        category: i.category,
        size: i.size,
        raw_material_name: allocInfo?.primaryRm || 'Mixed Fabric (Salwar)',
        batch_numbers: allocInfo?.matchedBatches || [],
        quantity: qty,
        rate_per_pc: ratePerPc,
        total_amount: qty * ratePerPc,
        status: i.status
      };
    });

    const sold = Array.from(soldByRawMat.entries()).map(([category, qty]) => ({ category, qty }));

    // 8. Active raw materials master list
    const rawMaterials = rawMaterialsList;

    res.json({ received, allocated, finished, shawlBreakdown, finishedBreakdown, activeBatchesByRm, finishedBatchesByRm, sold, soldDetails, rawMaterials });
  } catch (error) {
    console.error('getStockSummary error:', error);
    res.status(500).json({ message: 'Server error', error: error instanceof Error ? error.message : String(error) });
  }
}

export async function getStockByVendor(req: AuthRequest, res: Response): Promise<void> {
  const { tenantId } = req.user!;
  try {
    const rows = await query(
      `SELECT 
         category, 
         vendor_name, 
         SUM(quantity) AS received
       FROM (
         SELECT
           (CASE 
             WHEN LOWER(TRIM(pi.category)) IN ('salwar', 'salwar_suit', 'salwar suit', 'mixed fabric (salwar)') THEN 'Mixed Fabric (Salwar)'
             WHEN LOWER(pi.category) LIKE '%nighty%' THEN 'Mixed Fabric (Nighty)'
             WHEN pi.category = 'shawl_nighty_lace' THEN 'Mixed Fabric (Nighty)'
             WHEN pi.category = '' OR pi.category IS NULL OR LOWER(pi.category) = 'mixed' THEN 'Mixed Fabric'
             ELSE TRIM(pi.category)
           END) COLLATE utf8mb4_unicode_ci AS category,
           COALESCE(v.name, 'Direct Vendor') COLLATE utf8mb4_unicode_ci AS vendor_name,
           pi.quantity
         FROM purchase_items pi
         JOIN purchases p ON p.id = pi.purchase_id
         LEFT JOIN vendors v ON v.id = p.vendor_id
         WHERE (p.tenant_id = ? OR p.tenant_id IS NULL)
         UNION ALL
         SELECT 
           (CASE 
             WHEN LOWER(TRIM(sm.category)) IN ('salwar', 'salwar_suit', 'salwar suit', 'mixed fabric (salwar)') THEN 'Mixed Fabric (Salwar)'
             WHEN LOWER(sm.category) LIKE '%nighty%' THEN 'Mixed Fabric (Nighty)'
             WHEN sm.category = 'shawl_nighty_lace' THEN 'Mixed Fabric (Nighty)'
             WHEN sm.category = '' OR sm.category IS NULL OR LOWER(sm.category) = 'mixed' THEN 'Mixed Fabric'
             ELSE TRIM(sm.category)
           END) COLLATE utf8mb4_unicode_ci AS category, 
           COALESCE(v.name, 'Direct Vendor') COLLATE utf8mb4_unicode_ci AS vendor_name,
           sm.quantity
         FROM stock_movements sm
         LEFT JOIN vendors v ON v.id = sm.vendor_id
         WHERE (sm.tenant_id = ? OR sm.tenant_id IS NULL) AND sm.type='in' AND (sm.reference IS NULL OR sm.reference NOT LIKE 'PUR-%')
       ) vt
       GROUP BY category, vendor_name`,
      [tenantId, tenantId]
    ).catch(() => []);
    res.json(rows);
  } catch (error) {
    console.error('getStockByVendor error:', error);
    res.json([]);
  }
}

export async function getDashboardStats(req: AuthRequest, res: Response): Promise<void> {
  const { tenantId } = req.user!;
  const safe = (p: Promise<any[]>) => p.catch(() => [{}]);
  const num  = (v: any) => Number(v || 0);
  const earningExpr = `e.completed_pcs * CASE
    WHEN e.work_type='stitching' THEN COALESCE((SELECT pc.stitch_rate FROM product_config pc WHERE pc.tenant_id=e.tenant_id AND pc.category=e.category LIMIT 1), 0)
    ELSE                              COALESCE((SELECT pc.cut_rate FROM product_config pc WHERE pc.tenant_id=e.tenant_id AND pc.category=e.category LIMIT 1), s.rate_per_pc, 0)
  END`;

  try {
    const [capitalRow, salesRow, purchasesRow, expCompanyRow, expReimbRow, payrollRow, laborRow, advancesRow, stock, batches] = await Promise.all([
      safe(query<any[]>(`
        SELECT
          COALESCE(SUM(CASE WHEN type='investment' THEN amount ELSE 0 END),0) AS total_invested,
          COALESCE(SUM(CASE WHEN type='drawing'    THEN amount ELSE 0 END),0) AS total_drawn
        FROM capital_payments WHERE tenant_id=?`, [tenantId])),
      safe(query<any[]>(`
        SELECT COALESCE(SUM(amount_paid),0) AS total
        FROM sales_orders WHERE tenant_id=?`, [tenantId])),
      safe(query<any[]>(`
        SELECT COALESCE(SUM(
          CASE
            WHEN status='paid' THEN (CASE WHEN total > 0 THEN total ELSE advance_paid END)
            ELSE COALESCE(advance_paid, 0)
          END
        ), 0) AS total FROM purchases
        WHERE tenant_id=?`, [tenantId])),
      safe(query<any[]>(`
        SELECT COALESCE(SUM(amount),0) AS total FROM expenses
        WHERE tenant_id=? AND (paid_by IS NULL OR paid_by='')`, [tenantId])),
      safe(query<any[]>(`
        SELECT COALESCE(SUM(amount),0) AS total FROM expenses
        WHERE tenant_id=? AND reimbursed_at IS NOT NULL`, [tenantId])),
      safe(query<any[]>(`
        SELECT COALESCE(SUM(${earningExpr}),0) AS total
        FROM staff_work_entries e JOIN staff s ON s.id=e.staff_id
        WHERE e.tenant_id=? AND e.is_settled=1`, [tenantId])),
      safe(query<any[]>(`
        SELECT COALESCE(SUM(${earningExpr}),0) AS total
        FROM staff_work_entries e JOIN staff s ON s.id=e.staff_id
        WHERE e.tenant_id=? AND e.is_settled=0 AND e.completed_pcs>0`, [tenantId])),
      safe(query<any[]>(`
        SELECT
          COALESCE(SUM(amount), 0) AS total_advances,
          COALESCE(SUM(CASE WHEN is_deducted=0 THEN amount ELSE 0 END), 0) AS pending_advances,
          COALESCE(SUM(CASE WHEN is_deducted=1 THEN amount ELSE 0 END), 0) AS deducted_advances
        FROM staff_advances
        WHERE tenant_id=?`, [tenantId])),
      safe(query<any[]>(`
        SELECT
          (SELECT COALESCE(SUM(quantity),0) FROM (
            SELECT quantity FROM stock_movements WHERE tenant_id=? AND type='in'
            UNION ALL
            SELECT pi.quantity FROM purchase_items pi JOIN purchases p ON p.id=pi.purchase_id WHERE p.tenant_id=? AND NOT EXISTS (
              SELECT 1 FROM stock_movements sm WHERE sm.tenant_id=p.tenant_id AND sm.reference=CONCAT('PUR-',p.id)
            )
          ) tin) AS total_in,
          (SELECT COALESCE(SUM(COALESCE(NULLIF(pb.raw_quantity_used, 0), pb.quantity, 0)), 0) FROM production_batches pb WHERE pb.tenant_id=? AND (LOWER(COALESCE(pb.status,'active')) NOT IN ('finished','completed','delivered'))) AS total_in_production,
          (SELECT COALESCE(SUM(COALESCE(NULLIF(pb.raw_quantity_used, 0), pb.quantity, 0)), 0) FROM production_batches pb WHERE pb.tenant_id=?) AS total_allocated,
          (SELECT COALESCE(SUM(COALESCE(NULLIF(pb.raw_quantity_used, 0), pb.quantity, 0)), 0) FROM production_batches pb WHERE pb.tenant_id=? AND LOWER(COALESCE(pb.status,'')) IN ('finished','completed','delivered')) AS total_finished,
          (SELECT COALESCE(SUM(i.quantity),0) FROM sales_order_items i JOIN sales_orders o ON o.id=i.order_id WHERE o.tenant_id=?) AS total_sold`,
        [tenantId, tenantId, tenantId, tenantId, tenantId, tenantId])),
      safe(query<any[]>(`
        SELECT COUNT(*) AS active FROM production_batches
        WHERE tenant_id=? AND (LOWER(COALESCE(status,'active')) NOT IN ('finished','completed'))`, [tenantId])),
    ]);

    const totalInvested   = num(capitalRow[0]?.total_invested);
    const totalDrawn      = num(capitalRow[0]?.total_drawn);
    const capital         = totalInvested - totalDrawn;
    const salesReceived   = num(salesRow[0]?.total);
    const fabricPurchases = num(purchasesRow[0]?.total);
    const otherExpenses   = num(expCompanyRow[0]?.total);
    const reimbursements  = num(expReimbRow[0]?.total);
    const payrollSettled  = num(payrollRow[0]?.total);
    const laborUnsettled  = num(laborRow[0]?.total);
    const pendingAdvances = num(advancesRow[0]?.pending_advances);
    const totalPaidToStaff= payrollSettled + pendingAdvances;
    const laborLiability  = Math.max(0, laborUnsettled - pendingAdvances);

    const cashInHand = totalInvested + salesReceived
                     - totalDrawn - fabricPurchases - otherExpenses
                     - reimbursements - totalPaidToStaff;

    res.json({
      capital,
      cash_in_hand:     cashInHand,
      fabric_purchases: fabricPurchases,
      other_expenses:   otherExpenses,
      labor_liability:  laborLiability,
      stock_in:         num(stock[0]?.total_in),
      stock_allocated:  num(stock[0]?.total_in_production),
      stock_available:  num(stock[0]?.total_in) - num(stock[0]?.total_allocated),
      stock_finished:   num(stock[0]?.total_finished),
      stock_sold:       num(stock[0]?.total_sold),
      stock_remaining:  Math.max(0, num(stock[0]?.total_finished) - num(stock[0]?.total_sold)),
      active_batches:   num(batches[0]?.active),
    });
  } catch (err) {
    console.error('getDashboardStats error:', err);
    res.status(500).json({ message: 'Server error' });
  }
}
