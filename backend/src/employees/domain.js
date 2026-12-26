export const hrError = (code = 'HR_VALIDATION') => Object.assign(new Error(code), { code });
export function id(value) { const n = Number(value); if (!/^\d+$/.test(String(value)) || !Number.isSafeInteger(n) || n < 1 || n > 2147483647) throw hrError(); return n; }
export function integer(value, min = 0, max = 1440) { if (!Number.isInteger(value) || value < min || value > max) throw hrError(); return value; }
export function text(value, max = 500, required = false) { if (typeof value !== 'string' || value.trim().length > max || (required && !value.trim())) throw hrError(); return value.trim(); }
export function date(value) {
  if (typeof value !== 'string' || !/^20\d{2}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(Date.parse(value + 'T00:00:00Z')) || new Date(value + 'T00:00:00Z').toISOString().slice(0, 10) !== value) throw hrError();
  return value;
}
export function localStamp(value) {
  if (typeof value !== 'string' || !/^20\d{2}-\d{2}-\d{2}T\d{2}:\d{2}(:00)?$/.test(value)) throw hrError();
  date(value.slice(0, 10)); const hh = Number(value.slice(11, 13)), mm = Number(value.slice(14, 16));
  if (hh > 23 || mm > 59) throw hrError(); return value.slice(0, 16) + ':00';
}
export const timestamp = value => Date.parse(value.slice(0, 19) + 'Z'); // Calendar arithmetic; all stored wall times are UTC+7.
export const localNow = () => new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 19);
export function version(value, optional = false) { if (optional && value == null) return null; if (!/^[a-f0-9]{16}$/.test(value ?? '')) throw hrError(); return value; }
export function filters(query) {
  const from = date(query.from ?? localNow().slice(0, 10)), to = date(query.to ?? from);
  if (from > to || (timestamp(to + 'T00:00:00') - timestamp(from + 'T00:00:00')) / 86400000 > 92) throw hrError('HR_RANGE');
  return { from, to, employeeId: query.employeeId ? id(query.employeeId) : null, storeId: query.storeId ? id(query.storeId) : null };
}
export function shiftBody(body) {
  const time = value => { if (!/^\d{2}:\d{2}$/.test(value ?? '')) throw hrError(); const [h, m] = value.split(':').map(Number); if (h > 23 || m > 59) throw hrError(); return h * 60 + m; };
  const start = time(body?.start), end = time(body?.end), duration = (end - start + 1440) % 1440;
  const breakMinutes = integer(body.breakMinutes), lateGrace = integer(body.lateGrace), earlyGrace = integer(body.earlyGrace), overtimeMinimum = integer(body.overtimeMinimum);
  if (!duration || breakMinutes >= duration || lateGrace >= duration || earlyGrace >= duration) throw hrError();
  if (typeof body.active !== 'boolean') throw hrError();
  let breaks;
  if(body.breaks!==undefined){
    if(!Array.isArray(body.breaks)||body.breaks.length>12)throw hrError();
    breaks=body.breaks.map(b=>{if(!b||Object.keys(b).some(k=>!['startMinute','endMinute'].includes(k)))throw hrError();return {startMinute:integer(b.startMinute,0,duration),endMinute:integer(b.endMinute,0,duration)};}).sort((a,b)=>a.startMinute-b.startMinute);
    if(breaks.some((b,i)=>b.startMinute>=b.endMinute||(i>0&&breaks[i-1].endMinute>b.startMinute))||breaks.reduce((s,b)=>s+b.endMinute-b.startMinute,0)!==breakMinutes)throw hrError();
  }
  return { name: text(body.name, 120, true), start, end, breakMinutes, lateGrace, earlyGrace, overtimeMinimum, active: body.active,...(breaks?{breaks}:{}) };
}
export function schedule(day, shift) {
  const base = timestamp(date(day) + 'T00:00:00');
  const start = base + shift.start * 60000, end = base + (shift.end > shift.start ? shift.end : shift.end + 1440) * 60000;
  return { startAt: new Date(start).toISOString().slice(0, 19), endAt: new Date(end).toISOString().slice(0, 19) };
}
export function attendanceBody(body) {
  if (typeof body?.absent !== 'boolean') throw hrError();
  const result = { absent: body.absent, note: text(body.note ?? ''), version: version(body.version, true) };
  if (result.absent) { if (body.inAt || body.outAt) throw hrError(); return { ...result, inAt: null, outAt: null }; }
  const inAt = localStamp(body.inAt), outAt = localStamp(body.outAt);
  if (timestamp(outAt) <= timestamp(inAt) || timestamp(outAt) - timestamp(inAt) > 86400000) throw hrError();
  return { ...result, inAt, outAt };
}
export function calculateAttendance(row, now = localNow()) {
  const rule = typeof row.rule === 'string' ? JSON.parse(row.rule) : row.rule;
  const ended = row.endAt <= now;
  if (row.leaveApproved) return { ...row, workMinutes: 0, overtimeMinutes: 0, lateMinutes: 0, earlyMinutes: 0, status: 'Nghỉ phép', ended };
  if (!row.inAt || !row.outAt) return { ...row, workMinutes: 0, overtimeMinutes: 0, lateMinutes: 0, earlyMinutes: 0, status: ended ? 'Vắng mặt' : 'Chưa chấm công', ended };
  const elapsed = Math.floor((timestamp(row.outAt) - timestamp(row.inAt)) / 60000);
  const workMinutes = Math.max(0, elapsed - rule.breakMinutes);
  const expected = Math.floor((timestamp(row.endAt) - timestamp(row.startAt)) / 60000) - rule.breakMinutes;
  const extra = Math.max(0, workMinutes - expected);
  const late = Math.max(0, Math.floor((timestamp(row.inAt) - timestamp(row.startAt)) / 60000));
  const early = Math.max(0, Math.floor((timestamp(row.endAt) - timestamp(row.outAt)) / 60000));
  const lateMinutes = late > rule.lateGrace ? late : 0, earlyMinutes = early > rule.earlyGrace ? early : 0;
  return { ...row, ended, workMinutes, overtimeMinutes: extra >= rule.overtimeMinimum ? extra : 0, lateMinutes, earlyMinutes,
    status: [lateMinutes ? 'Đi trễ' : '', earlyMinutes ? 'Về sớm' : ''].filter(Boolean).join(', ') || 'Đúng giờ' };
}
export function summarize(rows) {
  const eligible = rows.filter(row => row.ended && !row.leaveApproved), present = eligible.filter(row => row.inAt && row.outAt);
  return { workDays: new Set(rows.filter(row => row.inAt && row.outAt && !row.leaveApproved).map(row => `${row.employeeId}|${row.day}`)).size,
    workMinutes: rows.reduce((sum, row) => sum + row.workMinutes, 0), overtimeMinutes: rows.reduce((sum, row) => sum + row.overtimeMinutes, 0),
    leaveDays: new Set(rows.filter(row => row.leaveApproved).map(row => `${row.employeeId}|${row.day}`)).size,
    lateCount: rows.filter(row => row.lateMinutes > 0).length, absentCount: eligible.filter(row => !row.inAt).length,
    attendanceRate: eligible.length ? Math.round(present.length * 10000 / eligible.length) / 100 : null, scheduledShifts: eligible.length };
}
