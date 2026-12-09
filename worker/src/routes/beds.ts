import { Hono, type Context } from 'hono';
import { requireAuth } from '../auth';
import { fetchAdmissionsDetailed, fetchBedsDetailed, fetchWardsWithBeds } from '../serializers';
import {
  AppEnv,
  fail,
  fullName,
  isAdminUser,
  isClinicalStaffUser,
  isPatientAllocatedToDoctor,
  isReceptionOrAdmin,
  isUniqueConstraintError,
  nowIso,
  parseBooleanFlag,
  parseIntId,
  parseNonNegMoney,
  parsePositiveInt,
  recordAuditLog,
} from '../utils';

const VALID_WARD_TYPES = new Set(['general', 'icu', 'semi', 'private', 'pediatric', 'maternity', 'emergency']);
const VALID_BED_STATUSES = ['available', 'occupied', 'cleaning', 'maintenance', 'reserved'];

export const bedsRoutes = new Hono<AppEnv>({ strict: false });

bedsRoutes.get('/overview', requireAuth, async (c) => {
  const user = c.get('user')!;
  if (!isClinicalStaffUser(user)) return c.json({ detail: 'Clinical staff authorization required.' }, 403);

  const wards = await fetchWardsWithBeds(c.env.DB, true);
  const allBeds = wards.flatMap((w) => w.beds);

  const totalBeds = allBeds.length;
  const availableBeds = allBeds.filter((b) => b.status === 'available').length;
  const occupiedBeds = allBeds.filter((b) => b.status === 'occupied').length;
  const cleaningBeds = allBeds.filter((b) => b.status === 'cleaning').length;
  const maintenanceBeds = allBeds.filter((b) => b.status === 'maintenance' || b.status === 'reserved').length;

  const wardTypesSummary: Record<string, { total: number; available: number; occupied: number; cleaning: number }> = {
    general: { total: 0, available: 0, occupied: 0, cleaning: 0 },
    icu: { total: 0, available: 0, occupied: 0, cleaning: 0 },
    private: { total: 0, available: 0, occupied: 0, cleaning: 0 },
    emergency: { total: 0, available: 0, occupied: 0, cleaning: 0 },
    other: { total: 0, available: 0, occupied: 0, cleaning: 0 },
  };

  for (const w of wards) {
    const cat = ['general', 'icu', 'private', 'emergency'].includes(w.ward_type) ? w.ward_type : 'other';
    wardTypesSummary[cat].total += w.total_beds_count;
    wardTypesSummary[cat].available += w.available_beds_count;
    wardTypesSummary[cat].occupied += w.occupied_beds_count;
    wardTypesSummary[cat].cleaning += w.cleaning_beds_count;
  }

  return c.json({
    summary: {
      total_beds: totalBeds,
      available_beds: availableBeds,
      occupied_beds: occupiedBeds,
      cleaning_beds: cleaningBeds,
      maintenance_beds: maintenanceBeds,
      occupancy_rate: totalBeds > 0 ? Math.round((occupiedBeds / totalBeds) * 1000) / 10 : 0.0,
    },
    ward_types: wardTypesSummary,
    wards: user.role === 'doctor' && !isAdminUser(user) ? [] : wards,
    timestamp: nowIso(),
  });
});

bedsRoutes.get('/wards', requireAuth, async (c) => {
  const user = c.get('user')!;
  if (!isReceptionOrAdmin(user)) return c.json({ detail: 'Reception or admin access required.' }, 403);
  const wardType = c.req.query('ward_type') || undefined;
  return c.json(await fetchWardsWithBeds(c.env.DB, true, { wardType }));
});

bedsRoutes.post('/wards', requireAuth, async (c) => {
  if (!isAdminUser(c.get('user')!)) return c.json({ detail: 'Admin access required.' }, 403);
  const body = await c.req.json<Record<string, unknown>>().catch((): Record<string, unknown> => ({}));
  const name = String(body.name || '').trim();
  const wardType = String(body.ward_type || 'general').trim();
  if (!name) return fail(c, 400, 'Ward name is required.', 'name');
  if (!VALID_WARD_TYPES.has(wardType)) return fail(c, 400, 'Invalid ward type.', 'ward_type');

  let deptId: number | null = null;
  if (body.department !== undefined && body.department !== null && body.department !== '') {
    deptId = parseIntId(body.department);
    if (!deptId) return fail(c, 400, 'Invalid department ID.', 'department');
    const deptExists = await c.env.DB.prepare('SELECT id FROM departments WHERE id = ?').bind(deptId).first();
    if (!deptExists) return fail(c, 400, 'Selected department does not exist.', 'department');
  }
  const totalBeds = body.total_beds === undefined || body.total_beds === '' ? 0 : parseNonNegMoney(body.total_beds);
  if (totalBeds === null || !Number.isInteger(totalBeds)) return fail(c, 400, 'total_beds must be a non-negative integer.', 'total_beds');
  const floorNum = body.floor_number === undefined || body.floor_number === '' ? 1 : parsePositiveInt(body.floor_number);
  if (floorNum === null) return fail(c, 400, 'floor_number must be at least 1.', 'floor_number');

  const dup = await c.env.DB.prepare('SELECT id FROM wards WHERE name = ?').bind(name).first();
  if (dup) return fail(c, 400, 'Ward with this name already exists.', 'name');

  const res = await c.env.DB
    .prepare('INSERT INTO wards (name, ward_type, department_id, total_beds, floor_number, is_active) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(
      name,
      wardType,
      deptId,
      totalBeds,
      floorNum,
      parseBooleanFlag(body.is_active, true) ? 1 : 0
    )
    .run();

  const [created] = await fetchWardsWithBeds(c.env.DB, true, { id: Number(res.meta.last_row_id) });
  return c.json(created, 201);
});

bedsRoutes.get('/wards/:pk', requireAuth, async (c) => {
  if (!isReceptionOrAdmin(c.get('user')!)) return c.json({ detail: 'Reception or admin access required.' }, 403);
  const id = parseIntId(c.req.param('pk'));
  const [ward] = id ? await fetchWardsWithBeds(c.env.DB, true, { id }) : [];
  if (!ward) return c.json({ detail: 'Not found.' }, 404);
  return c.json(ward);
});

async function updateWardHandler(c: Context<AppEnv>) {
  if (!isAdminUser(c.get('user')!)) return c.json({ detail: 'Admin access required.' }, 403);
  const id = parseIntId(c.req.param('pk'));
  const existing = id ? await c.env.DB.prepare('SELECT * FROM wards WHERE id = ?').bind(id).first<Record<string, unknown>>() : null;
  if (!existing) return c.json({ detail: 'Not found.' }, 404);
  const body = await c.req.json<Record<string, unknown>>().catch((): Record<string, unknown> => ({}));

  const nextName = body.name !== undefined ? String(body.name).trim() : String(existing.name);
  if (!nextName) return fail(c, 400, 'Ward name cannot be empty.', 'name');
  const dupWard = await c.env.DB.prepare('SELECT id FROM wards WHERE name = ? AND id != ?').bind(nextName, id).first();
  if (dupWard) return fail(c, 400, 'Ward with this name already exists.', 'name');
  const nextType = body.ward_type !== undefined ? String(body.ward_type).trim() : String(existing.ward_type);
  if (!VALID_WARD_TYPES.has(nextType)) return fail(c, 400, 'Invalid ward type.', 'ward_type');
  const nextTotalBeds = body.total_beds !== undefined ? parseNonNegMoney(body.total_beds) : Number(existing.total_beds);
  if (nextTotalBeds === null || !Number.isInteger(nextTotalBeds)) return fail(c, 400, 'total_beds must be a non-negative integer.', 'total_beds');
  const nextFloor = body.floor_number !== undefined ? parsePositiveInt(body.floor_number) : Number(existing.floor_number);
  if (nextFloor === null) return fail(c, 400, 'floor_number must be at least 1.', 'floor_number');

  await c.env.DB
    .prepare('UPDATE wards SET name = ?, ward_type = ?, department_id = ?, total_beds = ?, floor_number = ?, is_active = ? WHERE id = ?')
    .bind(
      nextName,
      nextType,
      body.department !== undefined ? parseIntId(body.department as string) : (existing.department_id as number | null),
      nextTotalBeds,
      nextFloor,
      parseBooleanFlag(body.is_active, Boolean(existing.is_active)) ? 1 : 0,
      id
    )
    .run();

  const [updated] = await fetchWardsWithBeds(c.env.DB, true, { id: id! });
  return c.json(updated);
}

bedsRoutes.put('/wards/:pk', requireAuth, updateWardHandler);
bedsRoutes.patch('/wards/:pk', requireAuth, updateWardHandler);

bedsRoutes.delete('/wards/:pk', requireAuth, async (c) => {
  if (!isAdminUser(c.get('user')!)) return c.json({ detail: 'Admin access required.' }, 403);
  const id = parseIntId(c.req.param('pk'));
  const existing = id ? await c.env.DB.prepare('SELECT id FROM wards WHERE id = ?').bind(id).first() : null;
  if (!existing) return c.json({ detail: 'Not found.' }, 404);
  const activeOrOccupied = await c.env.DB
    .prepare(
      `SELECT 1 FROM beds b
       LEFT JOIN admissions a ON a.bed_id = b.id AND a.status = 'admitted'
       WHERE b.ward_id = ? AND (b.status = 'occupied' OR a.id IS NOT NULL) LIMIT 1`
    )
    .bind(id)
    .first();
  if (activeOrOccupied) {
    return fail(c, 400, 'Cannot delete a ward that has occupied beds or active inpatient admissions.');
  }
  await c.env.DB.prepare('DELETE FROM wards WHERE id = ?').bind(id).run();
  return c.body(null, 204);
});

bedsRoutes.get('/admissions/active', requireAuth, async (c) => {
  const user = c.get('user')!;
  if (user.role === 'patient' && !isAdminUser(user)) {
    if (!user.patient_profile_id) return c.json([]);
    return c.json(await fetchAdmissionsDetailed(c.env.DB, "WHERE a.status = 'admitted' AND a.patient_id = ?", [user.patient_profile_id]));
  }
  if (!isClinicalStaffUser(user)) return c.json({ detail: 'Not authorized.' }, 403);

  const clauses = ["a.status = 'admitted'"];
  const binds: unknown[] = [];
  if (user.role === 'doctor' && !isAdminUser(user)) {
    if (!user.doctor_profile_id) return c.json([]);
    clauses.push('a.attending_doctor_id = ?');
    binds.push(user.doctor_profile_id);
  } else {
    if (c.req.query('my_patients') && user.doctor_profile_id) {
      clauses.push('a.attending_doctor_id = ?');
      binds.push(user.doctor_profile_id);
    }
    const docId = parseIntId(c.req.query('doctor'));
    if (docId) {
      clauses.push('a.attending_doctor_id = ?');
      binds.push(docId);
    }
  }
  const wt = c.req.query('ward_type');
  if (wt) {
    clauses.push('w.ward_type = ?');
    binds.push(wt);
  }
  const search = c.req.query('search');
  if (search) {
    const q = `%${search}%`;
    clauses.push('(pu.first_name LIKE ? OR pu.last_name LIKE ? OR b.bed_number LIKE ? OR w.name LIKE ?)');
    binds.push(q, q, q, q);
  }
  return c.json(await fetchAdmissionsDetailed(c.env.DB, `WHERE ${clauses.join(' AND ')}`, binds));
});

bedsRoutes.post('/admissions/auto-admit', requireAuth, async (c) => {
  const user = c.get('user')!;
  if (!isClinicalStaffUser(user)) return c.json({ detail: 'Clinical staff authorization required.' }, 403);

  const body = await c.req.json<Record<string, unknown>>().catch((): Record<string, unknown> => ({}));
  const tokenId = parseIntId(body.token_id as string);
  let patientId = parseIntId(body.patient_id as string);
  const wardType = String(body.ward_type || 'general').trim();
  const diagnosis = String(body.diagnosis || '').trim();
  let docId = parseIntId(body.attending_doctor_id as string);
  const preferredWardId = parseIntId(body.preferred_ward_id as string);

  if (!VALID_WARD_TYPES.has(wardType)) return fail(c, 400, 'Invalid ward type.', 'ward_type');
  if (!diagnosis) return fail(c, 400, 'Diagnosis is required.', 'diagnosis');

  if (tokenId) {
    const tok = await c.env.DB.prepare('SELECT id, patient_id, doctor_id, status FROM opd_tokens WHERE id = ?').bind(tokenId).first<Record<string, unknown>>();
    if (!tok) return fail(c, 404, 'Token not found.');
    if (['cancelled', 'skipped', 'admitted'].includes(String(tok.status))) {
      return fail(c, 400, `Cannot admit from a token with status '${String(tok.status)}'.`);
    }
    patientId = Number(tok.patient_id);
    if (!docId && tok.doctor_id) docId = Number(tok.doctor_id);
  } else if (!patientId) {
    return fail(c, 400, 'Either token_id or patient_id must be provided.');
  }

  const pat = await c.env.DB
    .prepare('SELECT p.id, u.first_name, u.last_name, u.username FROM patients p JOIN users u ON u.id = p.user_id WHERE p.id = ?')
    .bind(patientId)
    .first<Record<string, unknown>>();
  if (!pat) return fail(c, 404, 'Patient not found.');

  if (user.role === 'doctor' && !isAdminUser(user)) {
    if (!(await isPatientAllocatedToDoctor(c.env.DB, user.doctor_profile_id, patientId))) {
      return c.json({ detail: 'Access denied. You can only admit patients allocated to you.' }, 403);
    }
    docId = user.doctor_profile_id;
  }

  const patName = fullName(pat.first_name as string, pat.last_name as string, pat.username as string);

  const existingAdm = await c.env.DB
    .prepare(
      `SELECT b.bed_number, w.name AS ward_name FROM admissions a
       JOIN beds b ON b.id = a.bed_id JOIN wards w ON w.id = b.ward_id
       WHERE a.patient_id = ? AND a.status = 'admitted' LIMIT 1`
    )
    .bind(patientId)
    .first<Record<string, unknown>>();
  if (existingAdm) {
    return fail(c, 400, `Patient ${patName} is already admitted to Bed ${String(existingAdm.bed_number)} in ${String(existingAdm.ward_name)}.`);
  }

  if (!docId && user.doctor_profile_id) docId = user.doctor_profile_id;

  const availBeds = (
    await c.env.DB
      .prepare(
        `SELECT b.id, b.bed_number, w.id AS ward_id, w.name AS ward_name, w.ward_type, w.floor_number
         FROM beds b JOIN wards w ON w.id = b.ward_id
         WHERE w.ward_type = ? AND w.is_active = 1 AND b.status = 'available'
         ORDER BY w.floor_number ASC, b.bed_number ASC`
      )
      .bind(wardType)
      .all<Record<string, unknown>>()
  ).results;

  const assigned = (preferredWardId ? availBeds.find((b) => Number(b.ward_id) === preferredWardId) : undefined) ?? availBeds[0];
  if (!assigned) {
    const counts = await c.env.DB
      .prepare(
        `SELECT COUNT(*) AS total, SUM(CASE WHEN b.status = 'occupied' THEN 1 ELSE 0 END) AS occupied
         FROM beds b JOIN wards w ON w.id = b.ward_id WHERE w.ward_type = ?`
      )
      .bind(wardType)
      .first<Record<string, unknown>>();
    const total = Number(counts?.total || 0);
    return fail(
      c,
      400,
      total > 0
        ? `No free bed in the ${wardType} ward. All ${total} beds are occupied or being cleaned.`
        : `The hospital has no ${wardType} ward.`
    );
  }

  let bedId = 0;
  let claimedBed = assigned;
  const candidates = preferredWardId
    ? [assigned, ...availBeds.filter((b) => Number(b.id) !== Number(assigned.id))]
    : availBeds;
  const ts = nowIso();
  for (const cand of candidates) {
    const claim = await c.env.DB
      .prepare("UPDATE beds SET status = 'occupied', updated_at = ? WHERE id = ? AND status = 'available'")
      .bind(ts, Number(cand.id))
      .run();
    if (Number(claim.meta.changes || 0) > 0) {
      bedId = Number(cand.id);
      claimedBed = cand;
      break;
    }
  }
  if (!bedId) {
    return fail(c, 409, 'Available beds were occupied concurrently; please retry.');
  }

  let admId = 0;
  try {
    const admRes = await c.env.DB
      .prepare(
        `INSERT INTO admissions (patient_id, bed_id, attending_doctor_id, token_id, diagnosis, status, admission_date, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 'admitted', ?, ?, ?)`
      )
      .bind(patientId, bedId, docId, tokenId, diagnosis, ts, ts, ts)
      .run();
    admId = Number(admRes.meta.last_row_id);
    if (tokenId) {
      await c.env.DB.prepare("UPDATE opd_tokens SET status = 'admitted', updated_at = ? WHERE id = ?").bind(ts, tokenId).run();
    }
  } catch (err) {
    await c.env.DB.prepare("UPDATE beds SET status = 'available', updated_at = ? WHERE id = ?").bind(nowIso(), bedId).run().catch(() => {});
    throw err;
  }

  await recordAuditLog(c, {
    action: 'CREATE',
    resource_type: 'BedAdmission',
    resource_id: admId,
    patient_id: patientId,
    details: `Admitted to ${String(claimedBed.ward_name)} Bed ${String(claimedBed.bed_number)}.`,
  });

  const [admissionData] = await fetchAdmissionsDetailed(c.env.DB, 'WHERE a.id = ?', [admId]);
  return c.json(
    {
      message: `${patName} admitted to bed ${String(claimedBed.bed_number)} in ${String(claimedBed.ward_name)}.`,
      admission: admissionData,
      assigned_bed: {
        id: bedId,
        bed_number: String(claimedBed.bed_number),
        ward_name: String(claimedBed.ward_name),
        ward_type: String(claimedBed.ward_type),
        floor_number: Number(claimedBed.floor_number || 1),
      },
    },
    201
  );
});

bedsRoutes.post('/admissions/:pk/discharge', requireAuth, async (c) => {
  const user = c.get('user')!;
  if (!isClinicalStaffUser(user)) return c.json({ detail: 'Not authorized.' }, 403);
  const id = parseIntId(c.req.param('pk'));
  const adm = id
    ? await c.env.DB
        .prepare(
          `SELECT a.*, b.bed_number, u.first_name, u.last_name, u.username
           FROM admissions a JOIN beds b ON b.id = a.bed_id
           JOIN patients p ON p.id = a.patient_id JOIN users u ON u.id = p.user_id
           WHERE a.id = ?`
        )
        .bind(id)
        .first<Record<string, unknown>>()
    : null;
  if (!adm) return c.json({ detail: 'Not found.' }, 404);
  if (user.role === 'doctor' && !isAdminUser(user)) {
    const ownAdm = Number(adm.attending_doctor_id) === user.doctor_profile_id;
    const allocated = ownAdm || (await isPatientAllocatedToDoctor(c.env.DB, user.doctor_profile_id, Number(adm.patient_id)));
    if (!allocated) {
      return c.json({ detail: 'Access denied. You can only discharge patients allocated to you.' }, 403);
    }
  }
  if (adm.status === 'discharged') return fail(c, 400, 'Patient has already been discharged.');

  const body = await c.req.json<Record<string, unknown>>().catch((): Record<string, unknown> => ({}));
  const notes = String(body.discharge_notes || '');
  const ts = nowIso();
  const bedId = Number(adm.bed_id);

  await c.env.DB.batch([
    c.env.DB.prepare("UPDATE admissions SET status = 'discharged', discharge_date = ?, discharge_notes = ?, updated_at = ? WHERE id = ?").bind(ts, notes, ts, id),
    c.env.DB.prepare("UPDATE beds SET status = 'available', updated_at = ? WHERE id = ?").bind(ts, bedId),
  ]);

  await recordAuditLog(c, {
    action: 'UPDATE',
    resource_type: 'BedDischarge',
    resource_id: id!,
    patient_id: Number(adm.patient_id),
    details: `Discharged from Bed ${String(adm.bed_number)}. Notes: ${notes.slice(0, 120)}`,
  });

  const [admData] = await fetchAdmissionsDetailed(c.env.DB, 'WHERE a.id = ?', [id]);
  const [bedData] = await fetchBedsDetailed(c.env.DB, true, { id: bedId });
  const patName = fullName(adm.first_name as string, adm.last_name as string, adm.username as string);

  return c.json({
    message: `${patName} is discharged. Bed ${String(adm.bed_number)} is free again.`,
    admission: admData,
    bed: bedData,
  });
});

bedsRoutes.get('/admissions', requireAuth, async (c) => {
  const user = c.get('user')!;
  if (user.role === 'patient' && !isAdminUser(user)) {
    if (!user.patient_profile_id) return c.json([]);
    return c.json(await fetchAdmissionsDetailed(c.env.DB, 'WHERE a.patient_id = ?', [user.patient_profile_id]));
  }
  if (user.role === 'doctor' && !isAdminUser(user)) {
    if (!user.doctor_profile_id) return c.json([]);
    return c.json(await fetchAdmissionsDetailed(c.env.DB, 'WHERE a.attending_doctor_id = ?', [user.doctor_profile_id]));
  }
  if (!isReceptionOrAdmin(user)) return c.json({ detail: 'Not authorized.' }, 403);
  return c.json(await fetchAdmissionsDetailed(c.env.DB, '', []));
});

bedsRoutes.post('/admissions', requireAuth, async (c) => {
  if (!isReceptionOrAdmin(c.get('user')!)) return c.json({ detail: 'Reception or admin access required.' }, 403);
  const body = await c.req.json<Record<string, unknown>>().catch((): Record<string, unknown> => ({}));
  const patientId = parseIntId(body.patient as string);
  const bedId = parseIntId(body.bed as string);
  if (!patientId || !bedId) return c.json({ detail: 'patient and bed are required.' }, 400);

  const [patRow, bedRow, existingAdm] = await Promise.all([
    c.env.DB.prepare('SELECT id FROM patients WHERE id = ?').bind(patientId).first(),
    c.env.DB.prepare('SELECT id, bed_number, status FROM beds WHERE id = ?').bind(bedId).first<Record<string, unknown>>(),
    c.env.DB.prepare("SELECT id FROM admissions WHERE patient_id = ? AND status = 'admitted' LIMIT 1").bind(patientId).first(),
  ]);
  if (!patRow) return fail(c, 404, 'Patient not found.', 'patient');
  if (!bedRow) return fail(c, 404, 'Bed not found.', 'bed');
  if (existingAdm) return fail(c, 400, 'Patient already has an active ward admission.');
  if (bedRow.status !== 'available') return fail(c, 400, `Bed ${String(bedRow.bed_number)} is currently ${String(bedRow.status)}.`);

  const docId = parseIntId(body.attending_doctor as string);
  if (body.attending_doctor !== undefined && body.attending_doctor !== null && body.attending_doctor !== '' && !docId) {
    return fail(c, 400, 'Invalid attending_doctor ID.', 'attending_doctor');
  }
  const tokenId = parseIntId(body.token as string);

  const ts = nowIso();
  const claim = await c.env.DB
    .prepare("UPDATE beds SET status = 'occupied', updated_at = ? WHERE id = ? AND status = 'available'")
    .bind(ts, bedId)
    .run();
  if (!claim.meta.changes) {
    return fail(c, 409, 'Bed was occupied concurrently; please select another bed.');
  }

  let admId = 0;
  try {
    const res = await c.env.DB
      .prepare(
        `INSERT INTO admissions (patient_id, bed_id, attending_doctor_id, token_id, diagnosis, status, admission_date, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 'admitted', ?, ?, ?)`
      )
      .bind(patientId, bedId, docId, tokenId, String(body.diagnosis || ''), ts, ts, ts)
      .run();
    admId = Number(res.meta.last_row_id);
    if (tokenId) {
      await c.env.DB.prepare("UPDATE opd_tokens SET status = 'admitted', updated_at = ? WHERE id = ?").bind(ts, tokenId).run();
    }
  } catch (err) {
    await c.env.DB.prepare("UPDATE beds SET status = 'available', updated_at = ? WHERE id = ?").bind(nowIso(), bedId).run().catch(() => {});
    throw err;
  }

  await recordAuditLog(c, {
    action: 'CREATE',
    resource_type: 'BedAdmission',
    resource_id: admId,
    patient_id: patientId,
    details: `Admitted patient #${patientId} to bed ${String(bedRow.bed_number)}.`,
  });
  const [created] = await fetchAdmissionsDetailed(c.env.DB, 'WHERE a.id = ?', [admId]);
  return c.json(created, 201);
});

bedsRoutes.patch('/:pk/status', requireAuth, async (c) => {
  if (!isReceptionOrAdmin(c.get('user')!)) return c.json({ detail: 'Reception or admin access required.' }, 403);
  const id = parseIntId(c.req.param('pk'));
  const bed = id ? await c.env.DB.prepare('SELECT id, bed_number, status FROM beds WHERE id = ?').bind(id).first<Record<string, unknown>>() : null;
  if (!bed) return c.json({ detail: 'Not found.' }, 404);

  const body = await c.req.json<Record<string, unknown>>().catch((): Record<string, unknown> => ({}));
  const newStatus = String(body.status || '');
  if (!VALID_BED_STATUSES.includes(newStatus)) return fail(c, 400, `Invalid status '${newStatus}'. Allowed: ${VALID_BED_STATUSES.join(', ')}`);

  if (newStatus !== 'occupied') {
    const activeAdm = await c.env.DB.prepare("SELECT id FROM admissions WHERE bed_id = ? AND status = 'admitted' LIMIT 1").bind(id).first();
    if (activeAdm) return fail(c, 400, 'Cannot change status of an occupied bed. Discharge the admitted patient first.');
  } else {
    const activeAdm = await c.env.DB.prepare("SELECT id FROM admissions WHERE bed_id = ? AND status = 'admitted' LIMIT 1").bind(id).first();
    if (!activeAdm) return fail(c, 400, 'Cannot mark a bed occupied without an active inpatient admission.');
  }

  await c.env.DB.prepare('UPDATE beds SET status = ?, updated_at = ? WHERE id = ?').bind(newStatus, nowIso(), id).run();
  const [updated] = await fetchBedsDetailed(c.env.DB, true, { id: id! });
  return c.json({ message: `Bed ${String(bed.bed_number)} set to ${String(updated.status_display).toLowerCase()}.`, bed: updated });
});

bedsRoutes.get('/', requireAuth, async (c) => {
  if (!isReceptionOrAdmin(c.get('user')!)) return c.json({ detail: 'Reception or admin access required.' }, 403);
  return c.json(
    await fetchBedsDetailed(c.env.DB, true, {
      wardId: parseIntId(c.req.query('ward')) ?? undefined,
      status: c.req.query('status') || undefined,
      wardType: c.req.query('ward_type') || undefined,
    })
  );
});

bedsRoutes.post('/', requireAuth, async (c) => {
  if (!isAdminUser(c.get('user')!)) return c.json({ detail: 'Admin access required.' }, 403);
  const body = await c.req.json<unknown>().catch((): Record<string, unknown> => ({}));
  const items = Array.isArray(body) ? body : [body];
  if (items.length === 0) return c.json({ detail: 'Provide at least one bed object.' }, 400);

  const preparedItems: Array<{ wardId: number; bedNumber: string; status: string; hasO2: number; hasVent: number; hasMon: number }> = [];
  const seenKeys = new Set<string>();
  const affectedWards = new Set<number>();

  for (const item of items) {
    const obj = item as Record<string, unknown>;
    const wardId = parseIntId(obj.ward as string);
    const bedNumber = String(obj.bed_number || '').trim().toUpperCase();
    const status = String(obj.status || 'available').trim();
    if (!wardId || !bedNumber) return c.json({ detail: 'ward and bed_number are required.' }, 400);
    if (!VALID_BED_STATUSES.includes(status) || status === 'occupied') {
      return fail(c, 400, `Invalid initial bed status '${status}'. New beds cannot start occupied.`, 'status');
    }
    const key = `${wardId}:${bedNumber}`;
    if (seenKeys.has(key)) return fail(c, 400, `Duplicate bed number '${bedNumber}' in request.`, 'bed_number');
    seenKeys.add(key);
    preparedItems.push({
      wardId,
      bedNumber,
      status,
      hasO2: parseBooleanFlag(obj.has_oxygen, true) ? 1 : 0,
      hasVent: parseBooleanFlag(obj.has_ventilator, false) ? 1 : 0,
      hasMon: parseBooleanFlag(obj.has_monitor, false) ? 1 : 0,
    });
    affectedWards.add(wardId);
  }

  for (const wId of affectedWards) {
    const wardRow = await c.env.DB.prepare('SELECT id FROM wards WHERE id = ?').bind(wId).first();
    if (!wardRow) return fail(c, 404, `Ward #${wId} does not exist.`, 'ward');
  }

  try {
    const stmts = preparedItems.map((it) =>
      c.env.DB
        .prepare('INSERT INTO beds (ward_id, bed_number, status, has_oxygen, has_ventilator, has_monitor) VALUES (?, ?, ?, ?, ?, ?)')
        .bind(it.wardId, it.bedNumber, it.status, it.hasO2, it.hasVent, it.hasMon)
    );
    for (const wId of affectedWards) {
      stmts.push(c.env.DB.prepare('UPDATE wards SET total_beds = (SELECT COUNT(*) FROM beds WHERE ward_id = ?) WHERE id = ?').bind(wId, wId));
    }
    const results = await c.env.DB.batch(stmts);
    const createdIds = results.slice(0, preparedItems.length).map((r) => Number(r.meta.last_row_id));
    const all = await fetchBedsDetailed(c.env.DB, true);
    const created = all.filter((b) => createdIds.includes(b.id));
    return c.json(Array.isArray(body) ? created : created[0], 201);
  } catch (err) {
    if (isUniqueConstraintError(err)) {
      return fail(c, 400, 'A bed with that number already exists in the ward.', 'bed_number');
    }
    throw err;
  }
});

bedsRoutes.get('/:pk', requireAuth, async (c) => {
  if (!isReceptionOrAdmin(c.get('user')!)) return c.json({ detail: 'Reception or admin access required.' }, 403);
  const id = parseIntId(c.req.param('pk'));
  const [bed] = id ? await fetchBedsDetailed(c.env.DB, true, { id }) : [];
  if (!bed) return c.json({ detail: 'Not found.' }, 404);
  return c.json(bed);
});

async function updateBedHandler(c: Context<AppEnv>) {
  if (!isReceptionOrAdmin(c.get('user')!)) return c.json({ detail: 'Reception or admin access required.' }, 403);
  const id = parseIntId(c.req.param('pk'));
  const existing = id ? await c.env.DB.prepare('SELECT * FROM beds WHERE id = ?').bind(id).first<Record<string, unknown>>() : null;
  if (!existing) return c.json({ detail: 'Not found.' }, 404);
  const body = await c.req.json<Record<string, unknown>>().catch((): Record<string, unknown> => ({}));

  const nextStatus = body.status !== undefined ? String(body.status) : String(existing.status);
  if (!VALID_BED_STATUSES.includes(nextStatus)) {
    return fail(c, 400, `Invalid status '${nextStatus}'. Allowed: ${VALID_BED_STATUSES.join(', ')}`, 'status');
  }
  const activeAdm = await c.env.DB.prepare("SELECT id FROM admissions WHERE bed_id = ? AND status = 'admitted' LIMIT 1").bind(id).first();
  if (activeAdm && nextStatus !== 'occupied') {
    return fail(c, 400, 'Cannot change status while an inpatient is admitted to this bed.', 'status');
  }
  if (!activeAdm && nextStatus === 'occupied') {
    return fail(c, 400, 'Cannot mark a bed occupied without an active inpatient admission.', 'status');
  }

  const nextBedNumber = body.bed_number !== undefined ? String(body.bed_number).trim().toUpperCase() : String(existing.bed_number);
  if (!nextBedNumber) return fail(c, 400, 'Bed number cannot be empty.', 'bed_number');
  const dupBed = await c.env.DB.prepare('SELECT id FROM beds WHERE ward_id = ? AND bed_number = ? AND id != ?').bind(Number(existing.ward_id), nextBedNumber, id).first();
  if (dupBed) return fail(c, 400, `Bed ${nextBedNumber} already exists in this ward.`, 'bed_number');

  await c.env.DB
    .prepare('UPDATE beds SET bed_number = ?, status = ?, has_oxygen = ?, has_ventilator = ?, has_monitor = ?, updated_at = ? WHERE id = ?')
    .bind(
      nextBedNumber,
      nextStatus,
      parseBooleanFlag(body.has_oxygen, Boolean(existing.has_oxygen)) ? 1 : 0,
      parseBooleanFlag(body.has_ventilator, Boolean(existing.has_ventilator)) ? 1 : 0,
      parseBooleanFlag(body.has_monitor, Boolean(existing.has_monitor)) ? 1 : 0,
      nowIso(),
      id
    )
    .run();
  const [updated] = await fetchBedsDetailed(c.env.DB, true, { id: id! });
  return c.json(updated);
}

bedsRoutes.put('/:pk', requireAuth, updateBedHandler);
bedsRoutes.patch('/:pk', requireAuth, updateBedHandler);

bedsRoutes.delete('/:pk', requireAuth, async (c) => {
  if (!isAdminUser(c.get('user')!)) return c.json({ detail: 'Admin access required.' }, 403);
  const id = parseIntId(c.req.param('pk'));
  const existing = id ? await c.env.DB.prepare('SELECT id, ward_id, status FROM beds WHERE id = ?').bind(id).first<Record<string, unknown>>() : null;
  if (!existing) return c.json({ detail: 'Not found.' }, 404);
  const activeAdm = await c.env.DB.prepare("SELECT id FROM admissions WHERE bed_id = ? AND status = 'admitted' LIMIT 1").bind(id).first();
  if (existing.status === 'occupied' || activeAdm) {
    return fail(c, 400, 'Cannot delete a bed with an active inpatient admission. Discharge the patient first.');
  }
  const wId = Number(existing.ward_id);
  await c.env.DB.batch([
    c.env.DB.prepare('DELETE FROM beds WHERE id = ?').bind(id),
    c.env.DB.prepare('UPDATE wards SET total_beds = (SELECT COUNT(*) FROM beds WHERE ward_id = ?) WHERE id = ?').bind(wId, wId),
  ]);
  return c.body(null, 204);
});
