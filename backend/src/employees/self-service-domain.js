import {createHash} from 'node:crypto';
import {hrError,timestamp,calculateAttendance} from './domain.js';
import {attendanceV2} from './attendance-v2.js';
export const addMinutes=(stamp,minutes)=>new Date(timestamp(stamp)+minutes*60000).toISOString().slice(0,19);
export function breaksFor(row){const rule=typeof row.rule==='string'?JSON.parse(row.rule):row.rule;return (rule.breaks??[]).map(b=>({startAt:addMinutes(row.startAt,b.startMinute),endAt:addMinutes(row.startAt,b.endMinute)}));}
export function inputFor(row,approvals=[]){const rule=typeof row.rule==='string'?JSON.parse(row.rule):row.rule;return {startAt:row.startAt,endAt:row.endAt,inAt:row.inAt??null,outAt:row.outAt??null,breaks:breaksFor(row),approvals,lateGrace:rule.lateGrace??5,earlyGrace:rule.earlyGrace??5,leaveApproved:row.leaveApproved};}
export const fingerprint=row=>createHash('sha256').update(JSON.stringify([row.assignmentVersion,row.rawIn,row.rawOut,row.correctionId,row.inAt,row.outAt])).digest();
export function present(row,requests,explanations,now){
 const ot=requests.filter(r=>r.assignmentId===row.id),ex=explanations.filter(r=>r.assignmentId===row.id).map(({fingerprint,...r})=>r);
 if(row.policyVersion!==2){const old=calculateAttendance(row,now);return {...old,policyVersion:1,complete:Boolean(row.inAt&&row.outAt),rawLateMinutes:row.inAt?Math.max(0,Math.ceil((timestamp(row.inAt)-timestamp(row.startAt))/60000)):0,rawEarlyMinutes:row.outAt?Math.max(0,Math.ceil((timestamp(row.endAt)-timestamp(row.outAt))/60000)):0,late:old.lateMinutes>0,early:old.earlyMinutes>0,approvedOvertimeMinutes:0,confirmedOvertimeMinutes:0,legacyOvertimeMinutes:old.overtimeMinutes,overtimeMinutes:0,status:row.absent?'Vắng đã ghi nhận':!row.inAt||!row.outAt?(now>=row.endAt?'Chờ xác minh':'Chưa chấm công'):old.status,legacy:true,overtime:[],explanations:[]};}
 const calculated=attendanceV2(inputFor(row,ot),now);
 return {...row,...calculated,confirmedOvertimeMinutes:ot.filter(r=>r.status==='Finalized').reduce((s,r)=>s+r.confirmedMinutes,0),overtime:ot,explanations:ex,excused:ex.filter(r=>r.status==='Approved').map(r=>r.kind),legacy:false};
}
export function summarizeV2(rows,requests,explanations){return {scheduledShifts:rows.length,completedShifts:rows.filter(r=>r.complete&&!r.leaveApproved).length,verificationShifts:rows.filter(r=>r.status==='Chờ xác minh').length,lateCount:rows.filter(r=>r.late).length,earlyCount:rows.filter(r=>r.early).length,rawLateMinutes:rows.reduce((s,r)=>s+r.rawLateMinutes,0),rawEarlyMinutes:rows.reduce((s,r)=>s+r.rawEarlyMinutes,0),workMinutes:rows.reduce((s,r)=>s+r.workMinutes,0),confirmedOvertimeMinutes:rows.reduce((s,r)=>s+r.confirmedOvertimeMinutes,0),pendingRequests:[...requests,...explanations].filter(r=>r.status==='Pending').length};}
export function checkWindow(row,now){if(now<addMinutes(row.startAt,-60)||now>addMinutes(row.endAt,1440))throw hrError('HR_CLOCK_WINDOW');}
export function validateExplanation(row,data,now){
 if(row.policyVersion!==2)throw hrError('HR_LEGACY');
 if(row.leaveApproved)throw hrError('HR_LEAVE_CONFLICT');
 const missingIn=!row.inAt,missingOut=!row.outAt;
 const missing=data.kind.startsWith('Missing');
 const types={MissingIn:missingIn,MissingOut:missingOut&&!missingIn,MissingBoth:missingIn&&missingOut,Late:row.late,Early:row.early,LateEarly:row.late&&row.early};
 if(!types[data.kind])throw hrError('HR_EXPLANATION');
 if(missing){const arrival=data.inAt??row.inAt,departure=data.outAt??row.outAt;
  for(const time of [data.inAt,data.outAt].filter(Boolean))if(time>now||time<addMinutes(row.startAt,-60)||time>addMinutes(row.endAt,1440))throw hrError('HR_FUTURE');
  if(!arrival||(departure!==null&&departure!==undefined&&departure<=arrival)||(data.kind!=='MissingIn'&&!departure))throw hrError('HR_EXPLANATION');
 }
}
