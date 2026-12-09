import { Hono } from 'hono';
import { requireAuth } from '../auth';
import {
  ALL_BLOOD_GROUPS,
  COMPATIBLE_DONORS,
  ensureAndFetchBloodStock,
  fetchBloodRequestsDetailed,
  serializeBloodStockRow,
  serializeDonorRow,
} from '../serializers';
import {
  AppEnv,
  AuthUser,
  DOCTOR_ALLOCATED_PATIENTS_SQL,
  addDaysDateStr,
  fullName,
  isAdminUser,
  isAnyStaffUser,
  isPatientAllocatedToDoctor,
  isUniqueConstraintError,
  isValidYmd,
  nowIso,
  parseBooleanFlag,
  parseIntId,
  parseNonNegMoney,
  parsePositiveInt,
  recordAuditLog,
  todayIstDate,
  fail,
} from '../utils';

const VALID_PURPOSES = new Set(['surgery', 'trauma', 'anemia', 'delivery', 'oncology', 'emergency', 'other']);
const VALID_DONOR_GENDERS = new Set(['M', 'F', 'O', 'prefer_not_to_say']);

function canManageBloodBank(user: AuthUser): boolean {
  return ['bloodbank_staff', 'admin'].includes(user.role) || isAdminUser(user);
}

function canViewDonors(user: AuthUser): boolean {
  return ['bloodbank_staff', 'admin', 'reception'].includes(user.role) || isAdminUser(user);
}

export const bloodBankRoutes = new Hono<AppEnv>({ strict: false });

bloodBankRoutes.get('/stock', requireAuth, async (c) => {
  const stock = await ensureAndFetchBloodStock(c.env.DB);
  const totalUnits = stock.reduce((acc, s) => acc + s.units_available, 0);
  const criticalGroups = stock.filter((s) => s.units_available < (s.minimum_threshold || 3)).map((s) => s.blood_group);

  return c.json({
    summary: {
      total_units: totalUnits,
      critical_count: criticalGroups.length,
      critical_groups: criticalGroups,
      has_red_alert: criticalGroups.length > 0,
      threshold_rule: 'Red Alert triggered when stock is below its configured minimum threshold',
    },
    stock,
    timestamp: nowIso(),
  });
});

bloodBankRoutes.post('/stock/update', requireAuth, async (c) => {
  const user = c.get('user')!;
  if (!canManageBloodBank(user)) return c.json({ detail: 'Blood bank staff or admin access required.' }, 403);

  const body = await c.req.json<Record<string, unknown>>().catch((): Record<string, unknown> => ({}));
  const bloodGroup = String(body.blood_group || '').trim();
  const units = Number(body.units);
  const action = String(body.action || 'set').trim();
  const rawExpiry = String(body.expiry_date || '').trim();
  const notes = String(body.notes || '');
  const donorName = String(body.donor_name || '');

  if (!ALL_BLOOD_GROUPS.includes(bloodGroup)) return fail(c, 400, 'Invalid blood group.', 'blood_group');
  if (!Number.isInteger(units) || units < 0) return fail(c, 400, 'Units must be a non-negative integer.', 'units');
  if (!['set', 'add', 'deduct'].includes(action)) return fail(c, 400, 'Invalid action.', 'action');

  let expiryDate = rawExpiry || addDaysDateStr(todayIstDate(), 35);
  if (action !== 'deduct' && !isValidYmd(expiryDate)) {
    return fail(c, 400, 'Valid expiry_date (YYYY-MM-DD) is required.', 'expiry_date');
  }
  if (action === 'deduct' && rawExpiry && !isValidYmd(rawExpiry)) {
    return fail(c, 400, 'Valid expiry_date (YYYY-MM-DD) is required.', 'expiry_date');
  }

  let stock = await c.env.DB.prepare('SELECT * FROM blood_stock WHERE blood_group = ?').bind(bloodGroup).first<Record<string, unknown>>();
  if (!stock) {
    await c.env.DB
      .prepare('INSERT INTO blood_stock (blood_group, units_available, units_reserved, minimum_threshold, expiry_date) VALUES (?, 0, 0, 3, ?)')
      .bind(bloodGroup, expiryDate)
      .run();
    stock = await c.env.DB.prepare('SELECT * FROM blood_stock WHERE blood_group = ?').bind(bloodGroup).first<Record<string, unknown>>();
  }

  const prevUnits = Number(stock!.units_available || 0);
  const ts = nowIso();
  const existingExp = stock?.expiry_date ? String(stock.expiry_date) : null;

  if (action === 'deduct') {
    const upd = await c.env.DB
      .prepare('UPDATE blood_stock SET units_available = units_available - ?, last_updated = ? WHERE blood_group = ? AND units_available >= ?')
      .bind(units, ts, bloodGroup, units)
      .run();
    if (!upd.meta.changes) {
      const latest = await c.env.DB.prepare('SELECT units_available FROM blood_stock WHERE blood_group = ?').bind(bloodGroup).first<Record<string, unknown>>();
      const availNow = Number(latest?.units_available ?? 0);
      return fail(c, 400, `Cannot deduct ${units} units. Only ${availNow} units of ${bloodGroup} are available in stock.`);
    }
  } else if (action === 'add') {
    const nextExpiry = !existingExp || expiryDate < existingExp ? expiryDate : existingExp;
    await c.env.DB
      .prepare('UPDATE blood_stock SET units_available = units_available + ?, expiry_date = ?, last_updated = ? WHERE blood_group = ?')
      .bind(units, nextExpiry, ts, bloodGroup)
      .run();
    expiryDate = nextExpiry;
  } else {
    await c.env.DB
      .prepare('UPDATE blood_stock SET units_available = ?, expiry_date = ?, last_updated = ? WHERE blood_group = ?')
      .bind(units, expiryDate, ts, bloodGroup)
      .run();
  }

  const batchUnits = action === 'add' ? units : action === 'set' ? Math.max(0, units - prevUnits) : 0;
  if ((action === 'add' || (action === 'set' && batchUnits > 0)) && units > 0) {
    const stamp = ts.replace(/[^0-9]/g, '').slice(0, 14);
    const suffix = crypto.randomUUID().slice(0, 4).toUpperCase();
    const batchNum = `BB-${bloodGroup.replace('+', 'P').replace('-', 'N')}-${stamp}-${suffix}`;
    await c.env.DB
      .prepare(
        `INSERT INTO blood_batches (blood_group, units, batch_number, donor_name, collection_date, expiry_date, recorded_by_id, is_disposed, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)`
      )
      .bind(bloodGroup, batchUnits, batchNum, donorName, todayIstDate(), rawExpiry || expiryDate, user.id, notes)
      .run();
  }

  const updatedRow = await c.env.DB.prepare('SELECT * FROM blood_stock WHERE blood_group = ?').bind(bloodGroup).first<Record<string, unknown>>();
  const serialized = serializeBloodStockRow(updatedRow!);
  const actualUnits = serialized.units_available;
  return c.json({
    message: `${bloodGroup} stock updated from ${prevUnits} to ${actualUnits} units.`,
    stock: serialized,
    is_critical: serialized.is_critical,
  });
});

bloodBankRoutes.get('/batches', requireAuth, async (c) => {
  if (!canViewDonors(c.get('user')!)) {
    return c.json({ detail: 'Not authorized to view blood batch inventory.' }, 403);
  }
  const rows = await c.env.DB
    .prepare(
      `SELECT bb.*, u.first_name, u.last_name, u.username
       FROM blood_batches bb
       LEFT JOIN users u ON u.id = bb.recorded_by_id
       ORDER BY bb.expiry_date ASC, bb.created_at DESC`
    )
    .all<Record<string, unknown>>();
  const today = todayIstDate();

  return c.json(
    rows.results.map((r) => {
      const exp = String(r.expiry_date);
      return {
        id: Number(r.id),
        blood_group: String(r.blood_group),
        units: Number(r.units),
        batch_number: String(r.batch_number),
        donor_name: String(r.donor_name || ''),
        collection_date: String(r.collection_date),
        expiry_date: exp,
        recorded_by: r.recorded_by_id ? Number(r.recorded_by_id) : null,
        recorded_by_name: r.recorded_by_id
          ? fullName(r.first_name as string, r.last_name as string, r.username as string)
          : 'System Staff',
        is_disposed: Boolean(r.is_disposed),
        notes: String(r.notes || ''),
        days_until_expiry: Math.round((Date.parse(`${exp}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86400000),
        created_at: String(r.created_at),
      };
    })
  );
});

bloodBankRoutes.post('/batches', requireAuth, async (c) => {
  const user = c.get('user')!;
  if (!canManageBloodBank(user)) return c.json({ detail: 'Not authorized.' }, 403);
  const body = await c.req.json<Record<string, unknown>>().catch((): Record<string, unknown> => ({}));
  const bloodGroup = String(body.blood_group || '').trim();
  const units = parsePositiveInt(body.units === undefined ? 1 : body.units);
  const batchNumber = String(body.batch_number || `BB-${Date.now()}`).trim();
  const expiryDate = String(body.expiry_date || addDaysDateStr(todayIstDate(), 35)).trim();
  if (!ALL_BLOOD_GROUPS.includes(bloodGroup)) return fail(c, 400, 'Invalid blood group.', 'blood_group');
  if (units === null) return fail(c, 400, 'Units must be a positive integer.', 'units');
  if (!isValidYmd(expiryDate)) {
    return fail(c, 400, 'Valid expiry_date (YYYY-MM-DD) is required.', 'expiry_date');
  }

  const dupBatch = await c.env.DB.prepare('SELECT id FROM blood_batches WHERE batch_number = ?').bind(batchNumber).first();
  if (dupBatch) return fail(c, 400, 'A blood batch with that batch number already exists.', 'batch_number');

  const existing = await c.env.DB.prepare('SELECT * FROM blood_stock WHERE blood_group = ?').bind(bloodGroup).first<Record<string, unknown>>();
  const ts = nowIso();
  const today = todayIstDate();

  try {
    const batchStmt = c.env.DB
      .prepare(
        `INSERT INTO blood_batches (blood_group, units, batch_number, donor_name, collection_date, expiry_date, recorded_by_id, is_disposed, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)`
      )
      .bind(bloodGroup, units, batchNumber, String(body.donor_name || ''), today, expiryDate, user.id, String(body.notes || ''));
    const stockStmt = !existing
      ? c.env.DB
          .prepare('INSERT INTO blood_stock (blood_group, units_available, minimum_threshold, expiry_date) VALUES (?, ?, 3, ?)')
          .bind(bloodGroup, units, expiryDate)
      : c.env.DB
          .prepare('UPDATE blood_stock SET units_available = units_available + ?, expiry_date = ?, last_updated = ? WHERE blood_group = ?')
          .bind(
            units,
            !existing.expiry_date || expiryDate < String(existing.expiry_date) ? expiryDate : String(existing.expiry_date),
            ts,
            bloodGroup
          );

    const results = await c.env.DB.batch([batchStmt, stockStmt]);
    const row = await c.env.DB.prepare('SELECT * FROM blood_batches WHERE id = ?').bind(Number(results[0].meta.last_row_id)).first<Record<string, unknown>>();
    return c.json(
      {
        id: Number(row?.id),
        blood_group: bloodGroup,
        units,
        batch_number: batchNumber,
        donor_name: String(row?.donor_name || ''),
        collection_date: String(row?.collection_date),
        expiry_date: expiryDate,
        recorded_by: user.id,
        recorded_by_name: fullName(user.first_name, user.last_name, user.username),
        is_disposed: false,
        notes: String(row?.notes || ''),
        created_at: String(row?.created_at || ts),
      },
      201
    );
  } catch (err) {
    if (isUniqueConstraintError(err)) return fail(c, 400, 'A blood batch with that batch number already exists.', 'batch_number');
    throw err;
  }
});

bloodBankRoutes.get('/donors/matching', requireAuth, async (c) => {
  if (!canViewDonors(c.get('user')!)) return c.json({ detail: 'Not authorized to view donor registry.' }, 403);
  const bloodGroup = (c.req.query('blood_group') || '').trim().toUpperCase();
  const city = (c.req.query('city') || '').trim();
  if (!bloodGroup || !ALL_BLOOD_GROUPS.includes(bloodGroup)) {
    return fail(c, 400, 'Valid blood_group parameter is required (e.g. ?blood_group=O-)');
  }

  const compatible = COMPATIBLE_DONORS[bloodGroup] ?? [bloodGroup];
  const placeholders = compatible.map(() => '?').join(', ');
  const rows = (
    await c.env.DB
      .prepare(`SELECT * FROM donors WHERE blood_group IN (${placeholders}) AND is_eligible = 1 ORDER BY created_at DESC`)
      .bind(...compatible)
      .all<Record<string, unknown>>()
  ).results;

  const today = todayIstDate();
  const eligibleNow = rows.map((r) => serializeDonorRow(r, today)).filter((d) => d.can_donate_now);
  const sorted = city
    ? [...eligibleNow].sort((a, b) => {
        const aHit = a.city.toLowerCase().includes(city.toLowerCase()) ? 0 : 1;
        const bHit = b.city.toLowerCase().includes(city.toLowerCase()) ? 0 : 1;
        return aHit - bHit;
      })
    : eligibleNow;

  const donors = sorted.slice(0, 20);
  const stockRow = await c.env.DB.prepare('SELECT units_available, minimum_threshold FROM blood_stock WHERE blood_group = ?').bind(bloodGroup).first<Record<string, unknown>>();
  const avail = Number(stockRow?.units_available || 0);
  const threshold = Number(stockRow?.minimum_threshold ?? 3);

  return c.json({
    requested_blood_group: bloodGroup,
    compatible_blood_groups: compatible,
    available_stock_units: avail,
    is_stock_low: avail < threshold,
    matching_donors_count: donors.length,
    donors,
  });
});

bloodBankRoutes.get('/donors', requireAuth, async (c) => {
  if (!canViewDonors(c.get('user')!)) return c.json({ detail: 'Not authorized to view donor registry.' }, 403);
  const bg = c.req.query('blood_group');
  const city = c.req.query('city');
  const canDonate = c.req.query('can_donate');
  const clauses: string[] = [];
  const binds: unknown[] = [];
  if (bg) {
    clauses.push('blood_group = ?');
    binds.push(bg);
  }
  if (city) {
    clauses.push('city LIKE ?');
    binds.push(`%${city}%`);
  }
  if (canDonate === 'true') {
    clauses.push('is_eligible = 1');
  }
  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const rows = await c.env.DB.prepare(`SELECT * FROM donors ${where} ORDER BY created_at DESC`).bind(...binds).all<Record<string, unknown>>();
  const today = todayIstDate();
  const serialized = rows.results.map((r) => serializeDonorRow(r, today));
  return c.json(canDonate === 'true' ? serialized.filter((d) => d.can_donate_now) : serialized);
});

bloodBankRoutes.post('/donors', requireAuth, async (c) => {
  const user = c.get('user')!;
  if (!canViewDonors(user)) return c.json({ detail: 'Not authorized.' }, 403);
  const body = await c.req.json<Record<string, unknown>>().catch((): Record<string, unknown> => ({}));
  const name = String(body.name || '').trim();
  const bg = String(body.blood_group || '').trim();
  const phone = String(body.phone || '').trim();
  if (!name || !bg || !phone) return c.json({ detail: 'name, blood_group, and phone are required.' }, 400);
  if (!ALL_BLOOD_GROUPS.includes(bg)) return fail(c, 400, 'Invalid blood group.', 'blood_group');

  const age = body.age === undefined || body.age === '' ? 28 : parsePositiveInt(body.age);
  if (age === null || age > 100) return fail(c, 400, 'Please provide a valid donor age (1-100).', 'age');
  const gender = String(body.gender || 'M').trim();
  if (!VALID_DONOR_GENDERS.has(gender)) return fail(c, 400, 'Invalid gender option.', 'gender');
  const lastDonation = body.last_donation_date ? String(body.last_donation_date).trim() : '';
  if (lastDonation && (!isValidYmd(lastDonation) || lastDonation > todayIstDate())) {
    return fail(c, 400, 'Valid past last_donation_date (YYYY-MM-DD) is required.', 'last_donation_date');
  }

  const res = await c.env.DB
    .prepare(
      `INSERT INTO donors (name, blood_group, phone, city, age, gender, address, last_donation_date, is_eligible, recorded_by_id, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(
      name,
      bg,
      phone,
      String(body.city || ''),
      age,
      gender,
      String(body.address || ''),
      lastDonation || null,
      parseBooleanFlag(body.is_eligible, true) ? 1 : 0,
      user.id,
      String(body.notes || '')
    )
    .run();

  const row = await c.env.DB.prepare('SELECT * FROM donors WHERE id = ?').bind(Number(res.meta.last_row_id)).first<Record<string, unknown>>();
  return c.json(serializeDonorRow(row!), 201);
});

bloodBankRoutes.get('/requests', requireAuth, async (c) => {
  const user = c.get('user')!;
  const clauses: string[] = [];
  const binds: unknown[] = [];

  if (user.role === 'patient' && !isAdminUser(user)) {
    if (!user.patient_profile_id) return c.json([]);
    clauses.push('br.patient_id = ?');
    binds.push(user.patient_profile_id);
  } else if (user.role === 'doctor' && !isAdminUser(user)) {
    const docId = user.doctor_profile_id;
    if (docId) {
      clauses.push(`(br.requested_by_id = ? OR br.patient_id IN ${DOCTOR_ALLOCATED_PATIENTS_SQL})`);
      binds.push(user.id, docId, docId, docId);
    } else {
      clauses.push('br.requested_by_id = ?');
      binds.push(user.id);
    }
  }
  const priority = c.req.query('priority');
  const statusParam = c.req.query('status');
  const bg = c.req.query('blood_group');
  if (priority) {
    clauses.push('br.priority = ?');
    binds.push(priority);
  }
  if (statusParam) {
    clauses.push('br.status = ?');
    binds.push(statusParam);
  }
  if (bg) {
    clauses.push('br.blood_group = ?');
    binds.push(bg);
  }

  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  return c.json(await fetchBloodRequestsDetailed(c.env.DB, where, binds));
});

bloodBankRoutes.post('/requests', requireAuth, async (c) => {
  const user = c.get('user')!;
  const body = await c.req.json<Record<string, unknown>>().catch((): Record<string, unknown> => ({}));
  const bloodGroup = String(body.blood_group || '').trim();
  const unitsReq = parsePositiveInt(body.units_required === undefined ? 1 : body.units_required);
  const priority = ['normal', 'urgent', 'emergency'].includes(String(body.priority || 'normal')) ? String(body.priority || 'normal') : 'normal';
  const rawPurpose = String(body.purpose || 'other').trim();
  const purpose = VALID_PURPOSES.has(rawPurpose) ? rawPurpose : 'other';
  const requiredBy = body.required_by_date ? String(body.required_by_date).trim() : '';
  if (requiredBy && !isValidYmd(requiredBy)) return fail(c, 400, 'required_by_date must use YYYY-MM-DD format.', 'required_by_date');
  let patientName = String(body.patient_name || '').trim();

  if (!ALL_BLOOD_GROUPS.includes(bloodGroup)) return fail(c, 400, 'Invalid blood group.', 'blood_group');
  if (unitsReq === null) return fail(c, 400, 'units_required must be a positive integer.', 'units_required');

  const rawPatInput = body.patient_id ?? body.patient;
  let patientId: number | null = parseIntId(rawPatInput);
  if (rawPatInput !== undefined && rawPatInput !== null && rawPatInput !== '' && !patientId) {
    return fail(c, 400, 'Invalid patient ID.', 'patient_id');
  }
  const staffCaller = isAnyStaffUser(user);

  if (user.role === 'patient' && !isAdminUser(user)) {
    if (!user.patient_profile_id) return c.json({ detail: 'Patient profile required.' }, 403);
    if (patientId && patientId !== user.patient_profile_id) {
      return c.json({ detail: 'Access denied. Patients can only request blood for their own profile.' }, 403);
    }
    patientId = user.patient_profile_id;
    if (!patientName) patientName = fullName(user.first_name, user.last_name, user.username);
  } else if (patientId) {
    if (user.role === 'doctor' && !isAdminUser(user)) {
      const allocated = await isPatientAllocatedToDoctor(c.env.DB, user.doctor_profile_id, patientId);
      if (!allocated) {
        return c.json({ detail: 'Access denied. You can only request blood for patients allocated to you.' }, 403);
      }
    }
    const pat = await c.env.DB
      .prepare('SELECT p.id, u.first_name, u.last_name, u.username FROM patients p JOIN users u ON u.id = p.user_id WHERE p.id = ?')
      .bind(patientId)
      .first<Record<string, unknown>>();
    if (!pat) return fail(c, 404, 'Selected patient profile does not exist.', 'patient_id');
    if (!patientName) {
      patientName = fullName(pat.first_name as string, pat.last_name as string, pat.username as string);
    }
  } else if (user.patient_profile_id) {
    patientId = user.patient_profile_id;
    if (!patientName) patientName = fullName(user.first_name, user.last_name, user.username);
  }

  const ts = nowIso();
  const res = await c.env.DB
    .prepare(
      `INSERT INTO blood_requests
       (patient_id, patient_name, hospital_ward, requested_by_id, blood_group, units_required, units_provided, purpose, priority, status, required_by_date, notes, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, 'pending', ?, ?, ?, ?)`
    )
    .bind(
      patientId,
      patientName || 'Patient',
      String(body.hospital_ward || ''),
      user.id,
      bloodGroup,
      unitsReq,
      purpose,
      priority,
      requiredBy || null,
      String(body.notes || ''),
      ts,
      ts
    )
    .run();

  const reqId = Number(res.meta.last_row_id);
  await recordAuditLog(c, {
    action: 'CREATE',
    resource_type: 'BloodRequest',
    resource_id: reqId,
    patient_id: patientId,
    details: `Requested ${unitsReq}u of ${bloodGroup} (${priority}).`,
  });

  const stockRow = await c.env.DB.prepare('SELECT units_available, minimum_threshold FROM blood_stock WHERE blood_group = ?').bind(bloodGroup).first<Record<string, unknown>>();
  const availUnits = Number(stockRow?.units_available || 0);
  const threshold = Number(stockRow?.minimum_threshold ?? 3);
  const isStockLow = availUnits < threshold || availUnits < unitsReq;

  let matchingDonors: unknown[] = [];
  if (isStockLow && staffCaller) {
    const compat = COMPATIBLE_DONORS[bloodGroup] ?? [bloodGroup];
    const ph = compat.map(() => '?').join(', ');
    const today = todayIstDate();
    const dRows = (
      await c.env.DB
        .prepare(`SELECT * FROM donors WHERE blood_group IN (${ph}) AND is_eligible = 1 ORDER BY created_at DESC LIMIT 30`)
        .bind(...compat)
        .all<Record<string, unknown>>()
    ).results;
    matchingDonors = dRows.map((d) => serializeDonorRow(d, today)).filter((d) => d.can_donate_now).slice(0, 15);
  }

  const [createdReq] = await fetchBloodRequestsDetailed(c.env.DB, 'WHERE br.id = ?', [reqId]);
  return c.json(
    {
      message: `Blood request #${reqId} sent for ${unitsReq} ${unitsReq === 1 ? 'unit' : 'units'} of ${bloodGroup}.`,
      request: createdReq,
      stock_status: {
        blood_group: bloodGroup,
        units_available: availUnits,
        units_required: unitsReq,
        is_stock_low: isStockLow,
        alert_message: isStockLow
          ? `ATTENTION: ${bloodGroup} stock is critically low! (Available: ${availUnits} units, Required: ${unitsReq} units). Matching donors listed below for immediate outreach.`
          : `Stock sufficient (${availUnits} units available in blood bank).`,
      },
      matching_donors: matchingDonors,
    },
    201
  );
});

bloodBankRoutes.patch('/requests/:pk/status', requireAuth, async (c) => {
  const user = c.get('user')!;
  const id = parseIntId(c.req.param('pk'));
  const br = id ? await c.env.DB.prepare('SELECT * FROM blood_requests WHERE id = ?').bind(id).first<Record<string, unknown>>() : null;
  if (!br) return c.json({ detail: 'Not found.' }, 404);

  const body = await c.req.json<Record<string, unknown>>().catch((): Record<string, unknown> => ({}));
  const newStatus = String(body.status || '');
  const rejectionReason = String(body.rejection_reason || '');

  const isOwnerPatientCancel =
    user.role === 'patient' &&
    newStatus === 'cancelled' &&
    Boolean(user.patient_profile_id && Number(br.patient_id) === user.patient_profile_id) &&
    String(br.status) === 'pending';

  if (!canManageBloodBank(user) && !isOwnerPatientCancel) {
    return c.json({ detail: 'Blood bank staff or admin access required.' }, 403);
  }

  const valid = ['approved', 'rejected', 'fulfilled', 'cancelled'];
  if (!valid.includes(newStatus)) {
    return fail(c, 400, `Invalid status '${newStatus}'. Allowed: ${valid.join(', ')}`);
  }
  if (['fulfilled', 'rejected', 'cancelled'].includes(String(br.status))) {
    return fail(c, 400, `Request #${id} is already ${String(br.status)} and cannot be modified.`);
  }

  const reqUnits = Number(br.units_required || 1);
  const bg = String(br.blood_group);
  let provided = Number(br.units_provided || 0);
  const ts = nowIso();

  if (newStatus === 'fulfilled') {
    const upd = await c.env.DB
      .prepare('UPDATE blood_stock SET units_available = units_available - ?, last_updated = ? WHERE blood_group = ? AND units_available >= ?')
      .bind(reqUnits, ts, bg, reqUnits)
      .run();
    if (!upd.meta.changes) {
      return fail(c, 400, `Insufficient ${bg} blood units in stock to fulfill this request.`);
    }
    provided = reqUnits;
  }

  let reqUpd: D1Result;
  try {
    reqUpd = await c.env.DB
      .prepare(
        `UPDATE blood_requests SET status = ?, units_provided = ?, reviewed_by_id = ?, rejection_reason = COALESCE(NULLIF(?, ''), rejection_reason), updated_at = ?
         WHERE id = ? AND status = ?`
      )
      .bind(newStatus, provided, user.id, rejectionReason, ts, id, String(br.status))
      .run();
  } catch (err) {
    if (newStatus === 'fulfilled') {
      await c.env.DB.prepare('UPDATE blood_stock SET units_available = units_available + ?, last_updated = ? WHERE blood_group = ?').bind(reqUnits, ts, bg).run().catch(() => {});
    }
    throw err;
  }
  if (!reqUpd.meta.changes) {
    if (newStatus === 'fulfilled') {
      await c.env.DB
        .prepare('UPDATE blood_stock SET units_available = units_available + ?, last_updated = ? WHERE blood_group = ?')
        .bind(reqUnits, ts, bg)
        .run()
        .catch(() => {});
    }
    return fail(c, 409, `Request #${id} status changed concurrently; please refresh.`);
  }

  await recordAuditLog(c, {
    action: 'UPDATE',
    resource_type: 'BloodRequestStatus',
    resource_id: id!,
    patient_id: br.patient_id ? Number(br.patient_id) : null,
    details: `BloodRequest #${id} updated to ${newStatus}.`,
  });

  const [updated] = await fetchBloodRequestsDetailed(c.env.DB, 'WHERE br.id = ?', [id]);
  return c.json({
    message: `Blood request #${id} marked ${newStatus}.`,
    request: updated,
  });
});
