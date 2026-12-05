import { Response } from 'express';
import { query } from '../config/db';
import { AuthRequest } from '../middleware/auth';
import pool from '../config/db';

export async function getBatches(req: AuthRequest, res: Response): Promise<void> {
  const { tenantId } = req.user!;
  const page = parseInt(req.query.page as string) || 1;
  const limit = parseInt(req.query.limit as string) || 20;
  const offset = (page - 1) * limit;

  try {
    // 1. Count query
    const [countRows] = await query<any[]>('SELECT COUNT(*) AS total FROM production_batches WHERE tenant_id=?', [tenantId]);
    const total = countRows?.total || 0;

    // 2. Paginated data query
    const rows = await query<any[]>(
      `SELECT pb.* FROM production_batches pb
       WHERE pb.tenant_id = ?
       ORDER BY pb.batch_date DESC, pb.id DESC
       LIMIT ? OFFSET ?`,
      [tenantId, limit, offset]
    );

    // Fetch all active batches
    const activeRows = await query<any[]>(
      `SELECT pb.* FROM production_batches pb
       WHERE pb.tenant_id = ? AND pb.status != 'finished'
       ORDER BY pb.batch_date DESC, pb.id DESC`,
      [tenantId]
    );

    // Fetch batch items for rows and activeRows
    const allBatchIds = Array.from(new Set([...rows.map(r => r.id), ...activeRows.map(r => r.id)]));
    let itemsByBatch = new Map<number, any[]>();
    let staffProgressByBatch = new Map<number, { cut: number, stitch: number }>();

    // Fetch product configs and size rates to attach SKU (item_code) and selling price
    const configRows = await query<any[]>(
      `SELECT id, category, name, item_code, selling_rate FROM product_config WHERE tenant_id = ?`,
      [tenantId]
    ).catch(() => []);
    const configById  = new Map<number, any>();
    const configMap   = new Map<string, any>();
    const configBySku = new Map<string, any>();
    for (const c of configRows) {
      if (c.id) configById.set(Number(c.id), c);
      if (c.category) configMap.set((c.category || '').toLowerCase(), c);
      if (c.item_code) configBySku.set((c.item_code || '').toLowerCase().trim(), c);
    }

    const sizeRateRows = await query<any[]>(
      `SELECT category, size_label, selling_rate FROM product_size_rates WHERE tenant_id = ?`,
      [tenantId]
    ).catch(() => []);
    const sizeRateMap = new Map<string, number>();
    for (const sr of sizeRateRows) {
      sizeRateMap.set(`${(sr.category || '').toLowerCase()}__${(sr.size_label || '').toLowerCase()}`, Number(sr.selling_rate || 0));
    }

    if (allBatchIds.length > 0) {
      try {
        const batchItems = await query<any[]>(
          `SELECT * FROM production_batch_items WHERE tenant_id = ? AND batch_id IN (${allBatchIds.map(() => '?').join(',')}) ORDER BY id ASC`,
          [tenantId, ...allBatchIds]
        );
        for (const item of batchItems) {
          const cat = (item.category || '').toLowerCase();
          const size = (item.size || item.size_label || '').toLowerCase();
          const cfg = (item.product_id ? configById.get(Number(item.product_id)) : null)
            || (item.item_code ? configBySku.get(String(item.item_code).toLowerCase().trim()) : null)
            || configMap.get(cat);
          const sizePrice = sizeRateMap.get(`${cat}__${size}`);
          const savedRate = Number(item.selling_rate || 0);

          item.selling_rate = savedRate > 0
            ? savedRate
            : (sizePrice !== undefined ? sizePrice : Number(cfg?.selling_rate || 0));
          item.product_id = item.product_id || cfg?.id || null;
          item.item_code = item.item_code || cfg?.item_code || null;
          item.product_name = item.product_name || cfg?.name || null;

          if (!itemsByBatch.has(item.batch_id)) itemsByBatch.set(item.batch_id, []);
          itemsByBatch.get(item.batch_id)!.push(item);
        }
      } catch {}

      try {
        const staffProgress = await query<any[]>(
          `SELECT 
             batch_id,
             COALESCE(SUM(CASE WHEN work_type='cutting' THEN COALESCE(NULLIF(completed_pcs, 0), allocated_pcs, 0) ELSE 0 END), 0) AS cut_pcs,
             COALESCE(SUM(CASE WHEN work_type='stitching' THEN COALESCE(NULLIF(completed_pcs, 0), allocated_pcs, 0) ELSE 0 END), 0) AS stitch_pcs
           FROM staff_work_entries
           WHERE tenant_id = ? AND batch_id IN (${allBatchIds.map(() => '?').join(',')})
           GROUP BY batch_id`,
          [tenantId, ...allBatchIds]
        );
        for (const sp of staffProgress) {
          staffProgressByBatch.set(Number(sp.batch_id), {
            cut: Number(sp.cut_pcs || 0),
            stitch: Number(sp.stitch_pcs || 0),
          });
        }
      } catch {}
    }

    const enrichBatch = (b: any) => {
      const cat = (b.category || '').toLowerCase();
      const cfg = configMap.get(cat);
      const bItems = itemsByBatch.get(b.id) || [
        {
          id: null,
          category: b.category,
          product_name: cfg?.name || null,
          item_code: cfg?.item_code || null,
          selling_rate: Number(cfg?.selling_rate || 0),
          size: null,
          quantity: b.quantity,
          cut_rate: b.cut_rate,
          stitch_rate: b.stitch_rate,
          zip_cost: 0,
          thread_cost: 0,
          canvas_cost: 0,
          plastic_cost: 0,
          lace_cost: 0,
          logistics_cost: 0,
        }
      ];
      const prog = staffProgressByBatch.get(b.id) || { cut: 0, stitch: 0 };
      const totalQty = Number(b.quantity || 0);
      const cutPcs = prog.cut;
      const stitchPcs = prog.stitch;
      const cutPct = totalQty > 0 ? Math.min(100, Math.round((cutPcs / totalQty) * 100)) : 0;
      const stitchPct = totalQty > 0 ? Math.min(100, Math.round((stitchPcs / totalQty) * 100)) : 0;

      return {
        ...b,
        items: bItems,
        cut_pcs: cutPcs,
        stitch_pcs: stitchPcs,
        cut_pct: cutPct,
        stitch_pct: stitchPct,
      };
    };

    const enrichedRows = rows.map(enrichBatch);
    const enrichedActiveRows = activeRows.map(enrichBatch);

    // 3. Stats query
    const statsRows = await query<any[]>(
      `SELECT 
         COALESCE(SUM(quantity), 0) AS total_pcs,
         COALESCE(SUM(CASE WHEN status = 'finished' THEN quantity ELSE 0 END), 0) AS finished_pcs,
         COALESCE(SUM(CASE WHEN status != 'finished' THEN quantity ELSE 0 END), 0) AS active_pcs,
         COUNT(CASE WHEN status != 'finished' THEN 1 END) AS active_count,
         COUNT(CASE WHEN status = 'finished' THEN 1 END) AS finished_count
       FROM production_batches
       WHERE tenant_id = ?`,
      [tenantId]
    );
    const stats = statsRows[0] || { total_pcs: 0, finished_pcs: 0, active_pcs: 0, active_count: 0, finished_count: 0 };

    // Category totals
    const catRows = await query<any[]>(
      `SELECT category, COALESCE(SUM(quantity), 0) AS category_qty
       FROM production_batches
       WHERE tenant_id = ?
       GROUP BY category`,
      [tenantId]
    );
    const categoryTotals: Record<string, number> = {};
    for (const catRow of catRows) {
      categoryTotals[catRow.category] = Number(catRow.category_qty);
    }

    res.json({
      data: enrichedRows,
      active: enrichedActiveRows,
      total,
      page,
      pages: Math.max(1, Math.ceil(total / limit)),
      limit,
      stats: {
        totalPcs: Number(stats.total_pcs),
        finishedPcs: Number(stats.finished_pcs),
        activePcs: Number(stats.active_pcs),
        activeCount: Number(stats.active_count),
        finishedCount: Number(stats.finished_count),
        categoryTotals
      }
    });
  } catch (error) { console.error(error); res.status(500).json({ message: 'Server error', error: error instanceof Error ? error.message : String(error) }); }
}

export async function createBatch(req: AuthRequest, res: Response): Promise<void> {
  const { tenantId } = req.user!;
  const { category, quantity, cut_rate, stitch_rate, batch_date, notes, items } = req.body;

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    // auto-generate batch number
    const [maxRows] = await conn.execute(
      `SELECT COALESCE(MAX(CAST(REGEXP_REPLACE(batch_number, '[^0-9]', '') AS UNSIGNED)), 0) AS max_num,
              COUNT(*) AS cnt 
       FROM production_batches WHERE tenant_id = ?`,
      [tenantId]
    ) as any[];
    const maxNum = Number((maxRows as any[])[0]?.max_num || 0);
    const cnt = Number((maxRows as any[])[0]?.cnt || 0);
    const nextNum = Math.max(maxNum + 1, cnt + 1, 1);
    const batchNumber = `BATCH-${String(nextNum).padStart(3, '0')}`;

    // Normalize items
    let parsedItems: Array<{
      product_id?: number | null;
      item_code?: string | null;
      product_name?: string | null;
      selling_rate?: number;
      category: string;
      size?: string | null;
      quantity: number;
      cut_rate?: number;
      stitch_rate?: number;
      zip_cost?: number;
      thread_cost?: number;
      canvas_cost?: number;
      plastic_cost?: number;
      lace_cost?: number;
      logistics_cost?: number;
    }> = [];

    if (Array.isArray(items) && items.length > 0) {
      parsedItems = items
        .filter(it => it && (Number(it.quantity) > 0 || it.category))
        .map(it => ({
          product_id: it.product_id ? Number(it.product_id) : null,
          item_code: it.item_code ? String(it.item_code).trim() : null,
          product_name: it.product_name ? String(it.product_name).trim() : null,
          selling_rate: it.selling_rate !== undefined && it.selling_rate !== null && it.selling_rate !== '' ? Number(it.selling_rate) : undefined,
          category: it.category || category || 'salwar_suit',
          size: it.size ? String(it.size).trim() : null,
          quantity: Number(it.quantity) || 0,
          cut_rate: it.cut_rate !== undefined && it.cut_rate !== null ? Number(it.cut_rate) : undefined,
          stitch_rate: it.stitch_rate !== undefined && it.stitch_rate !== null ? Number(it.stitch_rate) : undefined,
          zip_cost: it.zip_cost !== undefined && it.zip_cost !== null ? Number(it.zip_cost) : undefined,
          thread_cost: it.thread_cost !== undefined && it.thread_cost !== null ? Number(it.thread_cost) : undefined,
          canvas_cost: it.canvas_cost !== undefined && it.canvas_cost !== null ? Number(it.canvas_cost) : undefined,
          plastic_cost: it.plastic_cost !== undefined && it.plastic_cost !== null ? Number(it.plastic_cost) : undefined,
          lace_cost: it.lace_cost !== undefined && it.lace_cost !== null ? Number(it.lace_cost) : undefined,
          logistics_cost: it.logistics_cost !== undefined && it.logistics_cost !== null ? Number(it.logistics_cost) : undefined,
        }));
    }

    if (parsedItems.length === 0) {
      parsedItems = [{
        product_id: req.body.product_id ? Number(req.body.product_id) : null,
        item_code: req.body.item_code ? String(req.body.item_code).trim() : null,
        product_name: req.body.product_name ? String(req.body.product_name).trim() : null,
        selling_rate: req.body.selling_rate !== undefined && req.body.selling_rate !== null && req.body.selling_rate !== '' ? Number(req.body.selling_rate) : undefined,
        category: category || 'salwar_suit',
        size: req.body.size ? String(req.body.size).trim() : null,
        quantity: Number(quantity) || 0,
        cut_rate: cut_rate !== undefined && cut_rate !== null ? Number(cut_rate) : undefined,
        stitch_rate: stitch_rate !== undefined && stitch_rate !== null ? Number(stitch_rate) : undefined,
        zip_cost: req.body.zip_cost !== undefined ? Number(req.body.zip_cost) : undefined,
        thread_cost: req.body.thread_cost !== undefined ? Number(req.body.thread_cost) : undefined,
        canvas_cost: req.body.canvas_cost !== undefined ? Number(req.body.canvas_cost) : undefined,
        plastic_cost: req.body.plastic_cost !== undefined ? Number(req.body.plastic_cost) : undefined,
        lace_cost: req.body.lace_cost !== undefined ? Number(req.body.lace_cost) : undefined,
        logistics_cost: req.body.logistics_cost !== undefined ? Number(req.body.logistics_cost) : undefined,
      }];
    }

    // Resolve rates and accessories from product_config for any item missing rates
    const [cfgRows] = await conn.execute(
      'SELECT id, category, name, item_code, selling_rate, cut_rate, stitch_rate, zip_cost, thread_cost, canvas_cost, plastic_cost, lace_cost, logistics_cost FROM product_config WHERE tenant_id=?',
      [tenantId]
    ) as any[];
    const configMap = new Map<string, any>();
    const configByIdMap = new Map<number, any>();
    for (const c of (cfgRows as any[])) {
      const entry = {
        id: c.id,
        name: c.name,
        item_code: c.item_code,
        selling_rate: Number(c.selling_rate || 0),
        cut_rate: Number(c.cut_rate ?? 5.00),
        stitch_rate: Number(c.stitch_rate ?? 15.00),
        zip_cost: Number(c.zip_cost ?? 0.00),
        thread_cost: Number(c.thread_cost ?? 0.00),
        canvas_cost: Number(c.canvas_cost ?? 0.00),
        plastic_cost: Number(c.plastic_cost ?? 0.00),
        lace_cost: Number(c.lace_cost ?? 0.00),
        logistics_cost: Number(c.logistics_cost ?? 0.00),
      };
      if (c.category) configMap.set((c.category || '').toLowerCase(), entry);
      if (c.id) configByIdMap.set(Number(c.id), entry);
    }

    const [sizeRateRows] = await conn.execute(
      'SELECT category, size_label, selling_rate FROM product_size_rates WHERE tenant_id = ?',
      [tenantId]
    ).catch(() => [[]]) as any[];
    const sizeRateMap = new Map<string, number>();
    for (const sr of (sizeRateRows as any[] || [])) {
      sizeRateMap.set(`${(sr.category || '').toLowerCase()}__${(sr.size_label || '').toLowerCase()}`, Number(sr.selling_rate || 0));
    }

    let totalQuantity = 0;
    let primaryCategory = parsedItems[0]?.category || category || 'ordinary_nighty';
    let weightedCutSum = 0;
    let weightedStitchSum = 0;

    for (const it of parsedItems) {
      const cfg = configMap.get((it.category || '').toLowerCase()) || {
        cut_rate: 5.00,
        stitch_rate: 15.00,
        zip_cost: 0,
        thread_cost: 0,
        canvas_cost: 0,
        plastic_cost: 0,
        lace_cost: 0,
        logistics_cost: 0,
      };
      if (it.cut_rate === undefined || isNaN(it.cut_rate)) it.cut_rate = cfg.cut_rate;
      if (it.stitch_rate === undefined || isNaN(it.stitch_rate)) it.stitch_rate = cfg.stitch_rate;
      if (it.zip_cost === undefined || isNaN(it.zip_cost)) it.zip_cost = cfg.zip_cost;
      if (it.thread_cost === undefined || isNaN(it.thread_cost)) it.thread_cost = cfg.thread_cost;
      if (it.canvas_cost === undefined || isNaN(it.canvas_cost)) it.canvas_cost = cfg.canvas_cost;
      if (it.plastic_cost === undefined || isNaN(it.plastic_cost)) it.plastic_cost = cfg.plastic_cost;
      if (it.lace_cost === undefined || isNaN(it.lace_cost)) it.lace_cost = cfg.lace_cost;
      if (it.logistics_cost === undefined || isNaN(it.logistics_cost)) it.logistics_cost = cfg.logistics_cost;

      totalQuantity += it.quantity;
      weightedCutSum += (it.cut_rate || 0) * (it.quantity || 1);
      weightedStitchSum += (it.stitch_rate || 0) * (it.quantity || 1);
    }

    const avgCutRate = totalQuantity > 0 ? (weightedCutSum / totalQuantity) : (parsedItems[0]?.cut_rate || 5.00);
    const avgStitchRate = totalQuantity > 0 ? (weightedStitchSum / totalQuantity) : (parsedItems[0]?.stitch_rate || 15.00);

    const rawMaterialId = req.body.raw_material_id ? Number(req.body.raw_material_id) : null;
    const rawMaterialName = req.body.raw_material_name ? String(req.body.raw_material_name).trim() : null;
    const rawQtyUsed = req.body.raw_quantity_used !== undefined ? Number(req.body.raw_quantity_used) : totalQuantity;

    let batchId: number;
    try {
      const [bRes] = await conn.execute(
        'INSERT INTO production_batches (tenant_id,batch_number,category,raw_material_id,raw_material_name,raw_quantity_used,quantity,cut_rate,stitch_rate,batch_date,notes) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
        [tenantId, batchNumber, primaryCategory, rawMaterialId, rawMaterialName, rawQtyUsed, totalQuantity, avgCutRate, avgStitchRate, batch_date, notes || null]
      );
      batchId = (bRes as any).insertId;
    } catch (e: any) {
      try {
        const [bRes] = await conn.execute(
          'INSERT INTO production_batches (tenant_id,batch_number,category,quantity,cut_rate,stitch_rate,batch_date,notes) VALUES (?,?,?,?,?,?,?,?)',
          [tenantId, batchNumber, primaryCategory, totalQuantity, avgCutRate, avgStitchRate, batch_date, notes || null]
        );
        batchId = (bRes as any).insertId;
      } catch {
        const [bRes] = await conn.execute(
          'INSERT INTO production_batches (tenant_id,batch_number,category,quantity,cut_rate,stitch_rate,batch_date) VALUES (?,?,?,?,?,?,?)',
          [tenantId, batchNumber, primaryCategory, totalQuantity, avgCutRate, avgStitchRate, batch_date]
        );
        batchId = (bRes as any).insertId;
      }
    }

    // Insert batch items
    for (const it of parsedItems) {
      const cat = (it.category || '').toLowerCase();
      const cfg = (it.product_id ? configByIdMap.get(Number(it.product_id)) : null) || configMap.get(cat);
      const prodId = it.product_id ? Number(it.product_id) : (cfg?.id || null);
      const itemCode = it.item_code || cfg?.item_code || null;
      const prodName = it.product_name || cfg?.name || null;
      const sizeVal = it.size ? String(it.size).trim() : null;
      const sizeKey = `${cat}__${(sizeVal || '').toLowerCase()}`;
      const sizeRate = sizeRateMap.get(sizeKey);
      const sellingRate = (it as any).selling_rate !== undefined && (it as any).selling_rate !== null && (it as any).selling_rate !== ''
        ? Number((it as any).selling_rate)
        : (sizeRate !== undefined ? sizeRate : Number(cfg?.selling_rate || 0));

      try {
        await conn.execute(
          `INSERT INTO production_batch_items (tenant_id, batch_id, product_id, item_code, product_name, category, size_label, size, quantity, selling_rate, cut_rate, stitch_rate, zip_cost, thread_cost, canvas_cost, plastic_cost, lace_cost, logistics_cost)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            tenantId,
            batchId,
            prodId,
            itemCode,
            prodName,
            it.category,
            sizeVal || 'Free Size',
            sizeVal,
            it.quantity,
            sellingRate,
            it.cut_rate || 0,
            it.stitch_rate || 0,
            it.zip_cost || 0,
            it.thread_cost || 0,
            it.canvas_cost || 0,
            it.plastic_cost || 0,
            it.lace_cost || 0,
            it.logistics_cost || 0,
          ]
        );
      } catch {
        try {
          await conn.execute(
            `INSERT INTO production_batch_items (tenant_id, batch_id, category, size, quantity, cut_rate, stitch_rate, zip_cost, thread_cost, canvas_cost, plastic_cost, lace_cost, logistics_cost)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              tenantId,
              batchId,
              it.category,
              sizeVal,
              it.quantity,
              it.cut_rate || 0,
              it.stitch_rate || 0,
              it.zip_cost || 0,
              it.thread_cost || 0,
              it.canvas_cost || 0,
              it.plastic_cost || 0,
              it.lace_cost || 0,
              it.logistics_cost || 0,
            ]
          );
        } catch {
          // Fallback for older schema without accessory columns
          await conn.execute(
            `INSERT INTO production_batch_items (tenant_id, batch_id, category, size, quantity, cut_rate, stitch_rate)
             VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [tenantId, batchId, it.category, sizeVal, it.quantity, it.cut_rate || 0, it.stitch_rate || 0]
          );
        }
      }
    }

    // Stock Movement: Deduct raw fabric issued to production
    if (rawMaterialName && rawQtyUsed > 0) {
      await conn.execute(
        `INSERT INTO stock_movements (tenant_id,category,type,quantity,reference,movement_date)
         VALUES (?,?,?,?,?,?)`,
        [tenantId, rawMaterialName, 'allocated', rawQtyUsed, `${batchNumber} (Fabric Issued: ${primaryCategory})`, batch_date]
      );
    } else {
      // Fallback for legacy requests: log allocated per finished product category
      for (const it of parsedItems) {
        if (it.quantity > 0) {
          await conn.execute(
            `INSERT INTO stock_movements (tenant_id,category,type,quantity,reference,movement_date)
             VALUES (?,?,?,?,?,?)`,
            [tenantId, it.category, 'allocated', it.quantity, `${batchNumber}${it.size ? ` (${it.size})` : ''}`, batch_date]
          );
        }
      }
    }

    await conn.commit();
    res.status(201).json({ id: batchId, batch_number: batchNumber, quantity: totalQuantity, items: parsedItems });
  } catch (err) {
    await conn.rollback();
    res.status(500).json({ message: 'Server error', error: err instanceof Error ? err.message : String(err) });
  } finally {
    conn.release();
  }
}

export async function getBatchDetail(req: AuthRequest, res: Response): Promise<void> {
  const { tenantId } = req.user!;
  const { id } = req.params;
  try {
    const batches = await query<any[]>(
      `SELECT pb.* FROM production_batches pb
       WHERE pb.id=? AND pb.tenant_id=?`,
      [id, tenantId]
    );
    if (!batches[0]) { res.status(404).json({ message: 'Not found' }); return; }

    const items = await query<any[]>(
      `SELECT pbi.*, pc.name AS product_name, pc.item_code, pc.selling_rate AS base_selling_rate
       FROM production_batch_items pbi
       LEFT JOIN product_config pc ON (LOWER(pc.category) = LOWER(pbi.category) AND pc.tenant_id = pbi.tenant_id)
       WHERE pbi.batch_id=? AND pbi.tenant_id=? ORDER BY pbi.id ASC`,
      [id, tenantId]
    ).catch(async () => {
      return await query<any[]>(
        `SELECT * FROM production_batch_items WHERE batch_id=? AND tenant_id=? ORDER BY id ASC`,
        [id, tenantId]
      );
    });

    const sizeRateRows = await query<any[]>(
      `SELECT category, size_label, selling_rate FROM product_size_rates WHERE tenant_id = ?`,
      [tenantId]
    ).catch(() => []);
    const sizeRateMap = new Map<string, number>();
    for (const sr of sizeRateRows) {
      sizeRateMap.set(`${(sr.category || '').toLowerCase()}__${(sr.size_label || '').toLowerCase()}`, Number(sr.selling_rate || 0));
    }

    for (const it of items) {
      const cat = (it.category || '').toLowerCase();
      const size = (it.size || '').toLowerCase();
      const sizePrice = sizeRateMap.get(`${cat}__${size}`);
      if (it.selling_rate === undefined || it.selling_rate === null || Number(it.selling_rate) === 0) {
        it.selling_rate = sizePrice !== undefined ? sizePrice : Number(it.base_selling_rate || 0);
      }
    }

    const workLogs = await query<any[]>(
      `SELECT e.id, e.entry_date, e.completion_date, e.staff_id, s.name AS staff_name, s.role,
              e.work_type, e.category, e.size, e.allocated_pcs, e.completed_pcs, e.is_settled,
              CASE
                WHEN e.work_type='cutting' THEN COALESCE(pb.cut_rate, 5.00)
                ELSE COALESCE(pb.stitch_rate, 15.00)
              END AS rate_per_pc,
              (e.completed_pcs * CASE
                WHEN e.work_type='cutting' THEN COALESCE(pb.cut_rate, 5.00)
                ELSE COALESCE(pb.stitch_rate, 15.00)
              END) AS amount
       FROM staff_work_entries e
       JOIN staff s ON s.id = e.staff_id
       LEFT JOIN production_batches pb ON pb.id = e.batch_id
       WHERE e.batch_id=? AND e.tenant_id=?
       ORDER BY e.entry_date DESC, e.id DESC`,
      [id, tenantId]
    ).catch(() => []);

    const cutPcs = workLogs.filter(w => w.work_type === 'cutting').reduce((s, w) => s + Number(w.completed_pcs || w.allocated_pcs || 0), 0);
    const stitchPcs = workLogs.filter(w => w.work_type === 'stitching').reduce((s, w) => s + Number(w.completed_pcs || w.allocated_pcs || 0), 0);
    const totalQty = Number(batches[0].quantity || 0);

    res.json({
      batch: {
        ...batches[0],
        cut_pcs: cutPcs,
        stitch_pcs: stitchPcs,
        cut_pct: totalQty > 0 ? Math.min(100, Math.round((cutPcs / totalQty) * 100)) : 0,
        stitch_pct: totalQty > 0 ? Math.min(100, Math.round((stitchPcs / totalQty) * 100)) : 0,
        items: items.length > 0 ? items : [
          {
            id: null,
            category: batches[0].category,
            size: null,
            quantity: batches[0].quantity,
            cut_rate: batches[0].cut_rate,
            stitch_rate: batches[0].stitch_rate,
            zip_cost: 0,
            thread_cost: 0,
            canvas_cost: 0,
            plastic_cost: 0,
            lace_cost: 0,
            logistics_cost: 0,
          }
        ]
      },
      workLogs
    });
  } catch (error) { console.error(error); res.status(500).json({ message: 'Server error', error: error instanceof Error ? error.message : String(error) }); }
}

export async function finishBatch(req: AuthRequest, res: Response): Promise<void> {
  const { tenantId } = req.user!;
  const { id } = req.params;
  const { product_id, item_code, product_name, category, items, notes } = req.body || {};

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [batches] = await conn.execute(
      'SELECT * FROM production_batches WHERE id=? AND tenant_id=?',
      [id, tenantId]
    ) as any[];

    if (!batches || batches.length === 0) {
      await conn.rollback();
      res.status(404).json({ message: 'Batch not found' });
      return;
    }

    const batch = batches[0];

    // If items are provided, map finished garments, sizes, quantities, and selling prices
    if (Array.isArray(items) && items.length > 0) {
      const validItems = items.filter((it: any) => it && (Number(it.quantity) > 0 || it.size));
      const totalFinQty = validItems.reduce((s: number, it: any) => s + (Number(it.quantity) || 0), 0);
      const primaryCategory = category || validItems[0]?.category || batch.category || 'salwar_suit';

      // 1. Update batch status, category, quantity, and notes
      await conn.execute(
        `UPDATE production_batches
         SET status='finished', category=?, quantity=?, notes=COALESCE(?, notes)
         WHERE id=? AND tenant_id=?`,
        [primaryCategory, totalFinQty > 0 ? totalFinQty : batch.quantity, notes || null, id, tenantId]
      );

      // 2. Fetch product config for fallback codes/names/selling rates
      const [configs] = await conn.execute(
        'SELECT id, category, name, item_code, selling_rate FROM product_config WHERE tenant_id=?',
        [tenantId]
      ).catch(() => [[]]) as any[];
      const cfgMap = new Map<string, any>();
      for (const c of (configs as any[] || [])) {
        if (c.category) cfgMap.set(c.category.toLowerCase().trim(), c);
        if (c.id) cfgMap.set(String(c.id), c);
      }

      // 3. Clear and re-populate production_batch_items
      await conn.execute('DELETE FROM production_batch_items WHERE batch_id=? AND tenant_id=?', [id, tenantId]);

      for (const it of validItems) {
        const catKey = (it.category || primaryCategory || '').toLowerCase().trim();
        const cfg = cfgMap.get(catKey) || (it.product_id ? cfgMap.get(String(it.product_id)) : null);

        const prodId = it.product_id ? Number(it.product_id) : (product_id ? Number(product_id) : (cfg?.id || null));
        const code = it.item_code ? String(it.item_code).trim() : (item_code ? String(item_code).trim() : (cfg?.item_code || null));
        const name = it.product_name ? String(it.product_name).trim() : (product_name ? String(product_name).trim() : (cfg?.name || primaryCategory));
        const sizeVal = it.size ? String(it.size).trim() : 'Free Size';
        const itQty = Number(it.quantity) || 0;
        const sellingRate = (it.selling_rate !== undefined && it.selling_rate !== null && it.selling_rate !== '')
          ? Number(it.selling_rate)
          : Number(cfg?.selling_rate || 0);

        try {
          await conn.execute(
            `INSERT INTO production_batch_items 
             (tenant_id, batch_id, product_id, item_code, product_name, category, size_label, size, quantity, selling_rate, cut_rate, stitch_rate, zip_cost, thread_cost, canvas_cost, plastic_cost, lace_cost, logistics_cost)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              tenantId,
              id,
              prodId,
              code,
              name,
              it.category || primaryCategory,
              sizeVal,
              sizeVal,
              itQty,
              sellingRate,
              batch.cut_rate || 0,
              batch.stitch_rate || 0,
              0, 0, 0, 0, 0, 0
            ]
          );
        } catch {
          try {
            await conn.execute(
              `INSERT INTO production_batch_items 
               (tenant_id, batch_id, product_id, item_code, product_name, category, size_label, size, quantity, selling_rate, cut_rate, stitch_rate)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
              [
                tenantId,
                id,
                prodId,
                code,
                name,
                it.category || primaryCategory,
                sizeVal,
                sizeVal,
                itQty,
                sellingRate,
                batch.cut_rate || 0,
                batch.stitch_rate || 0
              ]
            );
          } catch {
            await conn.execute(
              `INSERT INTO production_batch_items (tenant_id, batch_id, category, size, quantity, cut_rate, stitch_rate)
               VALUES (?, ?, ?, ?, ?, ?, ?)`,
              [tenantId, id, it.category || primaryCategory, sizeVal, itQty, batch.cut_rate || 0, batch.stitch_rate || 0]
            );
          }
        }
      }
    } else {
      // Standard finish without item override
      await conn.execute(
        "UPDATE production_batches SET status='finished' WHERE id=? AND tenant_id=?",
        [id, tenantId]
      );
    }

    await conn.commit();
    res.json({ message: 'Batch marked as finished and output items mapped to ready stock', batchId: id });
  } catch (error) {
    await conn.rollback();
    console.error('finishBatch error:', error);
    res.status(500).json({ message: 'Server error', error: error instanceof Error ? error.message : String(error) });
  } finally {
    conn.release();
  }
}

export async function getProductConfigs(req: AuthRequest, res: Response): Promise<void> {
  const { tenantId } = req.user!;
  try {
    const configs = await query<any[]>('SELECT * FROM product_config WHERE tenant_id=?', [tenantId]);
    const sizeRates = await query<any[]>('SELECT * FROM product_size_rates WHERE tenant_id=?', [tenantId]);
    const result = configs.map(cfg => ({
      ...cfg,
      size_rates: sizeRates.filter(r => r.category === cfg.category)
    }));
    res.json(result);
  } catch (error) { console.error(error); res.status(500).json({ message: 'Server error', error: error instanceof Error ? error.message : String(error) }); }
}

export async function updateBatch(req: AuthRequest, res: Response): Promise<void> {
  const { tenantId } = req.user!;
  const { id } = req.params;
  const { status, cut_rate, stitch_rate, batch_date, notes, category, quantity, items, raw_material_id, raw_material_name, raw_quantity_used } = req.body;
  const allowed = ['allocated', 'cutting', 'stitching', 'finished'];
  if (status && !allowed.includes(status)) { res.status(400).json({ message: 'Invalid status' }); return; }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    // Fetch product configs for accessories and SKU fallback
    const [configs] = await conn.execute('SELECT * FROM product_config WHERE tenant_id = ?', [tenantId]) as any[];
    const configMap = new Map<string, any>();
    const configByIdMap = new Map<number, any>();
    for (const c of (configs as any[] || [])) {
      const entry = {
        id: c.id,
        name: c.name,
        item_code: c.item_code,
        selling_rate: Number(c.selling_rate || 0),
        cut_rate: Number(c.cut_rate ?? 5.00),
        stitch_rate: Number(c.stitch_rate ?? 15.00),
        zip_cost: Number(c.zip_cost ?? 0.00),
        thread_cost: Number(c.thread_cost ?? 0.00),
        canvas_cost: Number(c.canvas_cost ?? 0.00),
        plastic_cost: Number(c.plastic_cost ?? 0.00),
        lace_cost: Number(c.lace_cost ?? 0.00),
        logistics_cost: Number(c.logistics_cost ?? 0.00),
      };
      if (c.category) configMap.set((c.category || '').toLowerCase(), entry);
      if (c.id) configByIdMap.set(Number(c.id), entry);
    }

    const [sizeRateRows] = await conn.execute(
      'SELECT category, size_label, selling_rate FROM product_size_rates WHERE tenant_id = ?',
      [tenantId]
    ).catch(() => [[]]) as any[];
    const sizeRateMap = new Map<string, number>();
    for (const sr of (sizeRateRows as any[] || [])) {
      sizeRateMap.set(`${(sr.category || '').toLowerCase()}__${(sr.size_label || '').toLowerCase()}`, Number(sr.selling_rate || 0));
    }

    const sets: string[] = [];
    const vals: any[] = [];
    if (status !== undefined)            { sets.push('status=?');            vals.push(status); }
    if (batch_date !== undefined)        { sets.push('batch_date=?');        vals.push(batch_date); }
    if (notes !== undefined)             { sets.push('notes=?');             vals.push(notes || null); }
    if (raw_material_id !== undefined)   { sets.push('raw_material_id=?');   vals.push(raw_material_id ? Number(raw_material_id) : null); }
    if (raw_material_name !== undefined) { sets.push('raw_material_name=?'); vals.push(raw_material_name ? String(raw_material_name).trim() : null); }
    if (raw_quantity_used !== undefined) { sets.push('raw_quantity_used=?'); vals.push(Number(raw_quantity_used) || 0); }

    // If items are provided, update batch items and calculate total quantity
    if (Array.isArray(items) && items.length > 0) {
      const validItems = items.filter(it => it && (Number(it.quantity) > 0 || it.category));
      let totalQty = 0;
      let weightedCut = 0;
      let weightedStitch = 0;

      for (const it of validItems) {
        const cfg = (it.product_id ? configByIdMap.get(Number(it.product_id)) : null) || configMap.get((it.category || '').toLowerCase()) || {
          cut_rate: 5.00,
          stitch_rate: 15.00,
          zip_cost: 0,
          thread_cost: 0,
          canvas_cost: 0,
          plastic_cost: 0,
          lace_cost: 0,
          logistics_cost: 0,
        };

        const itCut = (it.cut_rate !== undefined && !isNaN(Number(it.cut_rate))) ? Number(it.cut_rate) : cfg.cut_rate;
        const itStitch = (it.stitch_rate !== undefined && !isNaN(Number(it.stitch_rate))) ? Number(it.stitch_rate) : cfg.stitch_rate;

        totalQty += Number(it.quantity) || 0;
        weightedCut += itCut * (Number(it.quantity) || 1);
        weightedStitch += itStitch * (Number(it.quantity) || 1);
      }

      const avgCut = totalQty > 0 ? (weightedCut / totalQty) : (cut_rate || 0);
      const avgStitch = totalQty > 0 ? (weightedStitch / totalQty) : (stitch_rate || 0);

      sets.push('quantity=?'); vals.push(totalQty);
      sets.push('cut_rate=?'); vals.push(avgCut);
      sets.push('stitch_rate=?'); vals.push(avgStitch);
      if (validItems[0]?.category) { sets.push('category=?'); vals.push(validItems[0].category); }

      // Replace batch items
      await conn.execute('DELETE FROM production_batch_items WHERE batch_id=? AND tenant_id=?', [id, tenantId]);
      for (const it of validItems) {
        const cat = (it.category || '').toLowerCase();
        const cfg = (it.product_id ? configByIdMap.get(Number(it.product_id)) : null) || configMap.get(cat) || {
          id: null,
          name: null,
          item_code: null,
          selling_rate: 0,
          cut_rate: 5.00,
          stitch_rate: 15.00,
          zip_cost: 0,
          thread_cost: 0,
          canvas_cost: 0,
          plastic_cost: 0,
          lace_cost: 0,
          logistics_cost: 0,
        };

        const itCut = (it.cut_rate !== undefined && !isNaN(Number(it.cut_rate))) ? Number(it.cut_rate) : cfg.cut_rate;
        const itStitch = (it.stitch_rate !== undefined && !isNaN(Number(it.stitch_rate))) ? Number(it.stitch_rate) : cfg.stitch_rate;
        const itZip = (it.zip_cost !== undefined && !isNaN(Number(it.zip_cost))) ? Number(it.zip_cost) : cfg.zip_cost;
        const itThread = (it.thread_cost !== undefined && !isNaN(Number(it.thread_cost))) ? Number(it.thread_cost) : cfg.thread_cost;
        const itCanvas = (it.canvas_cost !== undefined && !isNaN(Number(it.canvas_cost))) ? Number(it.canvas_cost) : cfg.canvas_cost;
        const itPlastic = (it.plastic_cost !== undefined && !isNaN(Number(it.plastic_cost))) ? Number(it.plastic_cost) : cfg.plastic_cost;
        const itLace = (it.lace_cost !== undefined && !isNaN(Number(it.lace_cost))) ? Number(it.lace_cost) : cfg.lace_cost;
        const itLogistics = (it.logistics_cost !== undefined && !isNaN(Number(it.logistics_cost))) ? Number(it.logistics_cost) : cfg.logistics_cost;

        const prodId = (it as any).product_id ? Number((it as any).product_id) : (cfg?.id || null);
        const itemCode = (it as any).item_code || cfg?.item_code || null;
        const prodName = (it as any).product_name || cfg?.name || null;
        const sizeVal = it.size ? String(it.size).trim() : null;
        const sizeKey = `${cat}__${(sizeVal || '').toLowerCase()}`;
        const sizeRate = sizeRateMap.get(sizeKey);
        const sellingRate = (it as any).selling_rate !== undefined && (it as any).selling_rate !== null && (it as any).selling_rate !== ''
          ? Number((it as any).selling_rate)
          : (sizeRate !== undefined ? sizeRate : Number(cfg?.selling_rate || 0));

        try {
          await conn.execute(
            `INSERT INTO production_batch_items (tenant_id, batch_id, product_id, item_code, product_name, category, size_label, size, quantity, selling_rate, cut_rate, stitch_rate, zip_cost, thread_cost, canvas_cost, plastic_cost, lace_cost, logistics_cost)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              tenantId,
              id,
              prodId,
              itemCode,
              prodName,
              it.category,
              sizeVal || 'Free Size',
              sizeVal,
              Number(it.quantity) || 0,
              sellingRate,
              itCut,
              itStitch,
              itZip,
              itThread,
              itCanvas,
              itPlastic,
              itLace,
              itLogistics,
            ]
          );
        } catch {
          try {
            await conn.execute(
              `INSERT INTO production_batch_items (tenant_id, batch_id, category, size, quantity, cut_rate, stitch_rate, zip_cost, thread_cost, canvas_cost, plastic_cost, lace_cost, logistics_cost)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
              [
                tenantId,
                id,
                it.category,
                sizeVal,
                Number(it.quantity) || 0,
                itCut,
                itStitch,
                itZip,
                itThread,
                itCanvas,
                itPlastic,
                itLace,
                itLogistics,
              ]
            );
          } catch {
            await conn.execute(
              `INSERT INTO production_batch_items (tenant_id, batch_id, category, size, quantity, cut_rate, stitch_rate)
               VALUES (?, ?, ?, ?, ?, ?, ?)`,
              [tenantId, id, it.category, sizeVal, Number(it.quantity) || 0, itCut, itStitch]
            );
          }
        }
      }
    } else {
      if (quantity !== undefined)    { sets.push('quantity=?');    vals.push(Number(quantity)); }
      if (category !== undefined)    { sets.push('category=?');    vals.push(category); }
      if (cut_rate !== undefined)    { sets.push('cut_rate=?');    vals.push(Number(cut_rate)); }
      if (stitch_rate !== undefined) { sets.push('stitch_rate=?'); vals.push(Number(stitch_rate)); }
    }

    if (sets.length > 0) {
      try {
        await conn.execute(`UPDATE production_batches SET ${sets.join(',')} WHERE id=? AND tenant_id=?`, [...vals, id, tenantId]);
      } catch (err: any) {
        if (err?.message && err.message.includes('notes')) {
          const notesIdx = sets.findIndex(s => s.startsWith('notes='));
          if (notesIdx !== -1) {
            sets.splice(notesIdx, 1);
            vals.splice(notesIdx, 1);
          }
          if (sets.length > 0) {
            await conn.execute(`UPDATE production_batches SET ${sets.join(',')} WHERE id=? AND tenant_id=?`, [...vals, id, tenantId]);
          }
        } else {
          throw err;
        }
      }
    }

    await conn.commit();
    res.json({ message: 'Updated' });
  } catch (error) {
    await conn.rollback();
    console.error(error);
    res.status(500).json({ message: 'Server error', error: error instanceof Error ? error.message : String(error) });
  } finally {
    conn.release();
  }
}

export async function deleteBatch(req: AuthRequest, res: Response): Promise<void> {
  const { tenantId } = req.user!;
  const { id } = req.params;
  try {
    await query('DELETE FROM production_batches WHERE id=? AND tenant_id=?', [id, tenantId]);
    res.json({ message: 'Deleted' });
  } catch (error) { console.error(error); res.status(500).json({ message: 'Server error', error: error instanceof Error ? error.message : String(error) }); }
}

export async function updateBatchStatus(req: AuthRequest, res: Response): Promise<void> {
  const { tenantId } = req.user!;
  const { id } = req.params;
  const { status } = req.body;
  const allowed = ['allocated', 'cutting', 'stitching', 'finished'];
  if (!allowed.includes(status)) { res.status(400).json({ message: 'Invalid status' }); return; }
  try {
    await query('UPDATE production_batches SET status=? WHERE id=? AND tenant_id=?', [status, id, tenantId]);
    res.json({ message: 'Updated' });
  } catch (error) { console.error(error); res.status(500).json({ message: 'Server error', error: error instanceof Error ? error.message : String(error) }); }
}

export async function updateProductConfig(req: AuthRequest, res: Response): Promise<void> {
  const { tenantId } = req.user!;
  const { category } = req.params;
  const { size_rates, ...fields } = req.body;
  const allowed = [
    'fabric_cost','selling_rate','lace_cost','zip_cost','thread_cost','canvas_cost','plastic_cost','logistics_cost','cut_rate','stitch_rate'
  ];
  const validKeys = Object.keys(fields).filter(k => allowed.includes(k));

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    if (validKeys.length) {
      const vals = validKeys.map(k => fields[k]);
      const setClauses = validKeys.map(k => `${k}=?`).join(',');
      await conn.execute(
        `INSERT INTO product_config (tenant_id,category,${validKeys.join(',')})
         VALUES (?,?,${validKeys.map(() => '?').join(',')})
         ON DUPLICATE KEY UPDATE ${setClauses}`,
        [tenantId, category, ...vals, ...vals]
      );
    }

    if (Array.isArray(size_rates)) {
      // Delete existing size rates for this category
      await conn.execute(
        'DELETE FROM product_size_rates WHERE tenant_id=? AND category=?',
        [tenantId, category]
      );

      // Insert new size rates
      for (const rate of size_rates) {
        if (rate.size_label && rate.selling_rate !== undefined && rate.selling_rate !== null && rate.selling_rate !== '') {
          await conn.execute(
            'INSERT INTO product_size_rates (tenant_id, category, size_label, selling_rate) VALUES (?,?,?,?)',
            [tenantId, category, String(rate.size_label).trim(), rate.selling_rate]
          );
        }
      }
    }

    await conn.commit();
    res.json({ message: 'Saved' });
  } catch (error) {
    await conn.rollback();
    console.error(error);
    res.status(500).json({ message: 'Server error', error: error instanceof Error ? error.message : String(error) });
  } finally {
    conn.release();
  }
}

export async function deleteProductConfig(req: AuthRequest, res: Response): Promise<void> {
  const { tenantId } = req.user!;
  const { category } = req.params;
  try {
    await query('DELETE FROM product_config WHERE tenant_id=? AND category=?', [tenantId, category]);
    res.json({ message: 'Product deleted successfully' });
  } catch (error) { console.error(error); res.status(500).json({ message: 'Server error', error: error instanceof Error ? error.message : String(error) }); }
}
