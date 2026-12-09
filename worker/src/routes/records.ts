import { Hono, type Context } from 'hono';
import { requireAuth } from '../auth';
import { fetchMedicalRecordsDetailed } from '../serializers';
import {
  AppEnv,
  fail,
  AuthUser,
  DOCTOR_ALLOCATED_PATIENTS_SQL,
  isAdminUser,
  isPatientAllocatedToDoctor,
  nowIso,
  parseIntId,
  recordAuditLog,
} from '../utils';

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const EXT_MIME_MAP: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.txt': 'text/plain; charset=utf-8',
};
const ALLOWED_EXTS = Object.keys(EXT_MIME_MAP);
const VALID_RECORD_TYPES = new Set(['visit_note', 'prescription', 'lab_report', 'discharge_summary', 'imaging']);

function bytesToBase64Chunked(bytes: Uint8Array): string {
  const chunkSize = 8192;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    for (let j = 0; j < slice.length; j++) {
      binary += String.fromCharCode(slice[j]);
    }
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

async function checkRecordAccess(db: D1Database, user: AuthUser, patientId: number, write = false): Promise<boolean> {
  if (isAdminUser(user)) return true;
  if (user.role === 'doctor') {
    return isPatientAllocatedToDoctor(db, user.doctor_profile_id, patientId);
  }
  if (!write && user.role === 'patient' && user.patient_profile_id) {
    return patientId === user.patient_profile_id;
  }
  return false;
}

function parsePrescriptionItems(raw: unknown): { items: unknown[]; error?: string } {
  if (raw === undefined || raw === null || raw === '') return { items: [] };
  if (Array.isArray(raw)) return { items: raw };
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return { items: [] };
    try {
      const parsed = JSON.parse(trimmed);
      if (!Array.isArray(parsed)) return { items: [], error: 'prescription_items must be a list of medication entries.' };
      return { items: parsed };
    } catch {
      return { items: [], error: 'prescription_items must be valid JSON array.' };
    }
  }
  return { items: [], error: 'prescription_items must be a list of medication entries.' };
}

async function parseRecordPayload(c: { req: { header: (n: string) => string | undefined; json: <T>() => Promise<T>; parseBody: () => Promise<Record<string, unknown>> } }) {
  const ct = (c.req.header('content-type') || '').toLowerCase();
  if (ct.includes('multipart/form-data')) {
    const body = await c.req.parseBody();
    const fileVal = body.attachment;
    let fileMeta: { name: string; contentType: string; size: number; base64: string } | null = null;
    if (fileVal && typeof fileVal === 'object' && 'arrayBuffer' in fileVal) {
      const f = fileVal as File;
      const lowerName = (f.name || 'report.pdf').toLowerCase();
      const dotIdx = lowerName.lastIndexOf('.');
      const ext = dotIdx >= 0 ? lowerName.slice(dotIdx) : '';
      if (!ALLOWED_EXTS.includes(ext)) {
        return {
          failure: { detail: 'Only .pdf, .png, .jpg, .jpeg, and .txt files are allowed.', field: 'attachment' },
        };
      }
      if (f.size > MAX_UPLOAD_BYTES) {
        return {
          failure: { detail: 'Uploaded lab report exceeds the 5 MB safety limit.', field: 'attachment' },
        };
      }
      const bytes = new Uint8Array(await f.arrayBuffer());
      fileMeta = {
        name: f.name || 'lab_report.pdf',
        contentType: EXT_MIME_MAP[ext] || 'application/octet-stream',
        size: bytes.byteLength,
        base64: bytesToBase64Chunked(bytes),
      };
    }
    return { fields: body, fileMeta };
  }
  const fields = await c.req.json<Record<string, unknown>>().catch((): Record<string, unknown> => ({}));
  return { fields, fileMeta: null };
}

export const recordsRoutes = new Hono<AppEnv>({ strict: false });

recordsRoutes.get('/', requireAuth, async (c) => {
  const user = c.get('user')!;
  const clauses: string[] = [];
  const binds: unknown[] = [];

  if (user.role === 'patient' && !isAdminUser(user)) {
    if (!user.patient_profile_id) return c.json([]);
    clauses.push('mr.patient_id = ?');
    binds.push(user.patient_profile_id);
  } else if (user.role === 'doctor' && !isAdminUser(user)) {
    if (!user.doctor_profile_id) return c.json([]);
    clauses.push(`mr.patient_id IN ${DOCTOR_ALLOCATED_PATIENTS_SQL}`);
    binds.push(user.doctor_profile_id, user.doctor_profile_id, user.doctor_profile_id);
    const patFilter = parseIntId(c.req.query('patient'));
    if (patFilter) {
      clauses.push('mr.patient_id = ?');
      binds.push(patFilter);
    }
  } else if (!isAdminUser(user)) {
    return c.json({ detail: 'Not authorized to access clinical records.' }, 403);
  } else {
    const patFilter = parseIntId(c.req.query('patient'));
    if (patFilter) {
      clauses.push('mr.patient_id = ?');
      binds.push(patFilter);
    }
  }

  const recordType = c.req.query('record_type');
  if (recordType) {
    clauses.push('mr.record_type = ?');
    binds.push(recordType);
  }

  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  return c.json(await fetchMedicalRecordsDetailed(c.env.DB, where, binds));
});

recordsRoutes.post('/', requireAuth, async (c) => {
  const user = c.get('user')!;
  if (user.role !== 'doctor' && !isAdminUser(user)) {
    return c.json({ detail: 'Only doctors or administrators can create medical records.' }, 403);
  }

  const parsed = await parseRecordPayload(c);
  if ('failure' in parsed) return c.json(parsed.failure, 400);

  const { fields, fileMeta } = parsed;
  const patientId = parseIntId(fields.patient as string);
  const title = String(fields.title || '').trim();
  const recordType = String(fields.record_type || 'visit_note').trim();
  if (!patientId) return fail(c, 400, 'Patient ID is required.', 'patient');
  const patExists = await c.env.DB.prepare('SELECT id FROM patients WHERE id = ?').bind(patientId).first();
  if (!patExists) return fail(c, 404, 'Selected patient profile does not exist.', 'patient');
  if (user.role === 'doctor' && !isAdminUser(user)) {
    const allocated = await isPatientAllocatedToDoctor(c.env.DB, user.doctor_profile_id, patientId);
    if (!allocated) {
      return c.json({ detail: 'Access denied. You can only create medical records for patients allocated to you.' }, 403);
    }
  }
  if (!title) return fail(c, 400, 'Title is required.', 'title');
  if (!VALID_RECORD_TYPES.has(recordType)) return fail(c, 400, 'Invalid record_type.', 'record_type');

  const tokenId = parseIntId(fields.token as string);
  if (tokenId) {
    const tokRow = await c.env.DB.prepare('SELECT patient_id FROM opd_tokens WHERE id = ?').bind(tokenId).first<Record<string, unknown>>();
    if (!tokRow || Number(tokRow.patient_id) !== patientId) {
      return fail(c, 400, 'Linked OPD token does not belong to the selected patient.', 'token');
    }
  }
  const admissionId = parseIntId(fields.admission as string);
  if (admissionId) {
    const admRow = await c.env.DB.prepare('SELECT patient_id FROM admissions WHERE id = ?').bind(admissionId).first<Record<string, unknown>>();
    if (!admRow || Number(admRow.patient_id) !== patientId) {
      return fail(c, 400, 'Linked admission does not belong to the selected patient.', 'admission');
    }
  }

  const rxParsed = parsePrescriptionItems(fields.prescription_items);
  if (rxParsed.error) return fail(c, 400, rxParsed.error, 'prescription_items');

  const ts = nowIso();
  const res = await c.env.DB
    .prepare(
      `INSERT INTO medical_records
       (patient_id, doctor_id, token_id, admission_id, record_type, title, diagnosis, visit_notes, prescription_items, attachment_name, created_by_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(
      patientId,
      user.doctor_profile_id,
      tokenId,
      admissionId,
      recordType,
      title,
      String(fields.diagnosis || ''),
      String(fields.visit_notes || ''),
      JSON.stringify(rxParsed.items),
      fileMeta ? fileMeta.name : null,
      user.id,
      ts,
      ts
    )
    .run();

  const recordId = Number(res.meta.last_row_id);
  if (fileMeta) {
    try {
      await c.env.DB
        .prepare('INSERT INTO medical_record_files (record_id, filename, content_type, size_bytes, data_base64) VALUES (?, ?, ?, ?, ?)')
        .bind(recordId, fileMeta.name, fileMeta.contentType, fileMeta.size, fileMeta.base64)
        .run();
    } catch {
      await c.env.DB.prepare('DELETE FROM medical_records WHERE id = ?').bind(recordId).run().catch(() => {});
      return fail(c, 400, 'Attachment could not be stored (file may exceed D1 row limit). Use a smaller file under 1 MB.', 'attachment');
    }
  }

  await recordAuditLog(c, {
    action: 'CREATE',
    resource_type: 'MedicalRecord',
    resource_id: recordId,
    patient_id: patientId,
    details: `Created ${recordType}: ${title}`,
  });

  const [created] = await fetchMedicalRecordsDetailed(c.env.DB, 'WHERE mr.id = ?', [recordId]);
  return c.json(created, 201);
});

recordsRoutes.get('/:pk/download', requireAuth, async (c) => {
  const user = c.get('user')!;
  const id = parseIntId(c.req.param('pk'));
  const rec = id ? await c.env.DB.prepare('SELECT id, patient_id FROM medical_records WHERE id = ?').bind(id).first<Record<string, unknown>>() : null;
  if (!rec) return c.json({ detail: 'Not found.' }, 404);

  if (!(await checkRecordAccess(c.env.DB, user, Number(rec.patient_id), false))) {
    return c.json({ detail: "Access denied. You cannot download another patient's lab report." }, 403);
  }

  const fileRow = await c.env.DB.prepare('SELECT filename, content_type, data_base64 FROM medical_record_files WHERE record_id = ?').bind(id).first<Record<string, unknown>>();
  if (!fileRow) return c.json({ detail: 'No attachment found for this medical record.' }, 404);

  await recordAuditLog(c, {
    action: 'EXPORT',
    resource_type: 'LabReportDownload',
    resource_id: id!,
    patient_id: Number(rec.patient_id),
    details: `Downloaded attachment ${String(fileRow.filename)}`,
  });

  const bytes = base64ToBytes(String(fileRow.data_base64));
  const safeName = String(fileRow.filename || 'lab_report.pdf').replace(/["\r\n]/g, '');
  const ext = safeName.includes('.') ? safeName.slice(safeName.lastIndexOf('.')).toLowerCase() : '';
  return new Response(bytes, {
    headers: {
      'Content-Type': EXT_MIME_MAP[ext] || 'application/octet-stream',
      'Content-Disposition': `attachment; filename="${safeName}"`,
      'X-Content-Type-Options': 'nosniff',
    },
  });
});

recordsRoutes.get('/:pk', requireAuth, async (c) => {
  const user = c.get('user')!;
  const id = parseIntId(c.req.param('pk'));
  if (!id) return c.json({ detail: 'Not found.' }, 404);
  const [rec] = await fetchMedicalRecordsDetailed(c.env.DB, 'WHERE mr.id = ?', [id]);
  if (!rec) return c.json({ detail: 'Not found.' }, 404);

  if (!(await checkRecordAccess(c.env.DB, user, rec.patient, false))) {
    await recordAuditLog(c, {
      action: 'VIEW',
      resource_type: 'MedicalRecordDenied',
      resource_id: id,
      details: 'Blocked unauthorized access to medical record.',
    });
    return c.json({ detail: 'You do not have permission to access this medical record.' }, 403);
  }

  await recordAuditLog(c, {
    action: 'VIEW',
    resource_type: 'MedicalRecord',
    resource_id: id,
    patient_id: rec.patient,
    details: `Viewed ${rec.record_type} #${id}.`,
  });
  return c.json(rec);
});

const updateRecordHandler = async (c: Context<AppEnv>) => {
  const user = c.get('user')!;
  const id = parseIntId(c.req.param('pk'));
  const existing = id ? await c.env.DB.prepare('SELECT * FROM medical_records WHERE id = ?').bind(id).first<Record<string, unknown>>() : null;
  if (!existing) return c.json({ detail: 'Not found.' }, 404);
  if (!(await checkRecordAccess(c.env.DB, user, Number(existing.patient_id), true))) {
    return c.json({ detail: 'You do not have permission to modify this medical record.' }, 403);
  }

  const parsed = await parseRecordPayload(c);
  if ('failure' in parsed) return c.json(parsed.failure, 400);
  const { fields, fileMeta } = parsed;

  let rxJson = String(existing.prescription_items || '[]');
  if (fields.prescription_items !== undefined) {
    const rxParsed = parsePrescriptionItems(fields.prescription_items);
    if (rxParsed.error) return fail(c, 400, rxParsed.error, 'prescription_items');
    rxJson = JSON.stringify(rxParsed.items);
  }

  const nextType = fields.record_type !== undefined ? String(fields.record_type).trim() : String(existing.record_type);
  if (!VALID_RECORD_TYPES.has(nextType)) return fail(c, 400, 'Invalid record_type.', 'record_type');
  const nextTitle = fields.title !== undefined ? String(fields.title).trim() : String(existing.title);
  if (!nextTitle) return fail(c, 400, 'Title cannot be blank.', 'title');

  const ops = [
    c.env.DB
      .prepare(
        `UPDATE medical_records
         SET record_type = ?, title = ?, diagnosis = ?, visit_notes = ?, prescription_items = ?, attachment_name = ?, updated_at = ?
         WHERE id = ?`
      )
      .bind(
        nextType,
        nextTitle,
        fields.diagnosis !== undefined ? String(fields.diagnosis) : String(existing.diagnosis),
        fields.visit_notes !== undefined ? String(fields.visit_notes) : String(existing.visit_notes),
        rxJson,
        fileMeta ? fileMeta.name : (existing.attachment_name as string | null),
        nowIso(),
        id
      ),
  ];
  if (fileMeta) {
    ops.push(
      c.env.DB
        .prepare('INSERT OR REPLACE INTO medical_record_files (record_id, filename, content_type, size_bytes, data_base64) VALUES (?, ?, ?, ?, ?)')
        .bind(id, fileMeta.name, fileMeta.contentType, fileMeta.size, fileMeta.base64)
    );
  }
  await c.env.DB.batch(ops);

  await recordAuditLog(c, {
    action: 'UPDATE',
    resource_type: 'MedicalRecord',
    resource_id: id!,
    patient_id: Number(existing.patient_id),
    details: `Updated ${String(existing.record_type)} #${id}.`,
  });

  const [updated] = await fetchMedicalRecordsDetailed(c.env.DB, 'WHERE mr.id = ?', [id]);
  return c.json(updated);
};

recordsRoutes.put('/:pk', requireAuth, updateRecordHandler);
recordsRoutes.patch('/:pk', requireAuth, updateRecordHandler);

recordsRoutes.delete('/:pk', requireAuth, async (c) => {
  const user = c.get('user')!;
  const id = parseIntId(c.req.param('pk'));
  const existing = id ? await c.env.DB.prepare('SELECT id, patient_id, record_type, title FROM medical_records WHERE id = ?').bind(id).first<Record<string, unknown>>() : null;
  if (!existing) return c.json({ detail: 'Not found.' }, 404);
  if (!(await checkRecordAccess(c.env.DB, user, Number(existing.patient_id), true))) {
    return c.json({ detail: 'You do not have permission to delete this medical record.' }, 403);
  }

  await c.env.DB.prepare('DELETE FROM medical_records WHERE id = ?').bind(id).run();
  await recordAuditLog(c, {
    action: 'DELETE',
    resource_type: 'MedicalRecord',
    resource_id: id!,
    patient_id: Number(existing.patient_id),
    details: `Deleted ${String(existing.record_type)}: ${String(existing.title)}`,
  });
  return c.body(null, 204);
});
