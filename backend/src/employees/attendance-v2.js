// Pure candidate policy engine. Not wired to current v1 attendance until 019–020
// and the self-service HTTP/repository workflow are approved and integrated.
import { hrError } from './domain.js';
const ms = value => {
  if (typeof value!=='string' || !/^20\d{2}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(value)) throw hrError();
  const n=Date.parse(value+'Z');if(!Number.isFinite(n)||new Date(n).toISOString().slice(0,19)!==value)throw hrError();return n;
};
const overlap = (a,b) => Math.max(0,Math.min(a[1],b[1])-Math.max(a[0],b[0]));
function union(intervals) {
  const result=[];
  for(const item of intervals.slice().sort((a,b)=>a[0]-b[0])) {
    if(item[0]>=item[1])throw hrError();const last=result.at(-1);
    if(last&&item[0]<=last[1])last[1]=Math.max(last[1],item[1]);else result.push([...item]);
  }return result;
}
export function attendanceV2({startAt,endAt,inAt=null,outAt=null,breaks=[],approvals=[],lateGrace=5,earlyGrace=5,leaveApproved=false},now) {
  const scheduled=[ms(startAt),ms(endAt)], clockNow=ms(now);
  if(scheduled[1]<=scheduled[0]||scheduled[1]-scheduled[0]>86400000||![lateGrace,earlyGrace].every(n=>Number.isInteger(n)&&n>=0))throw hrError();
  const rests=union(breaks.map(b=>[ms(b.startAt),ms(b.endAt)]));
  const approved=union(approvals.filter(a=>['Approved','Finalized'].includes(a.status)).map(a=>[ms(a.startAt),ms(a.endAt)]));
  if(approved.some(a=>overlap(a,scheduled)>0))throw hrError('HR_OT_OVERLAP');
  const arrival=inAt===null?null:ms(inAt),departure=outAt===null?null:ms(outAt);
  if(departure!==null&&(arrival===null||departure<=arrival))throw hrError();
  const lateMs=arrival===null?0:Math.max(0,arrival-scheduled[0]), earlyMs=departure===null?0:Math.max(0,scheduled[1]-departure);
  const late=lateMs>lateGrace*60000,early=earlyMs>earlyGrace*60000;
  const complete=arrival!==null&&departure!==null;
  const work=complete?[arrival,departure]:null;
  const net = interval => Math.max(0,interval[1]-interval[0]-rests.reduce((sum,r)=>sum+overlap(interval,r),0));
  const worked=work?net(work):0;
  const inShift=work?[Math.max(work[0],scheduled[0]),Math.min(work[1],scheduled[1])]:null;
  const scheduledWork=inShift&&inShift[1]>inShift[0]?net(inShift):0;
  const overtimeMs=work?approved.reduce((sum,a)=>{const i=[Math.max(work[0],a[0]),Math.min(work[1],a[1])];return sum+(i[1]>i[0]?net(i):0);},0):0;
  const outsideMs=Math.max(0,worked-scheduledWork);
  const expected=net(scheduled);
  return { rawLateMinutes:Math.ceil(lateMs/60000),rawEarlyMinutes:Math.ceil(earlyMs/60000),late,early,
    expectedMinutes:Math.floor(expected/60000),workMinutes:leaveApproved?0:Math.floor(worked/60000),
    outsideMinutes:leaveApproved?0:Math.floor(outsideMs/60000),approvedOvertimeMinutes:leaveApproved?0:Math.floor(overtimeMs/60000),
    unapprovedOutsideMinutes:leaveApproved?0:Math.floor(Math.max(0,outsideMs-overtimeMs)/60000),complete,
    status:leaveApproved?'Nghỉ phép':!complete?(clockNow>=scheduled[1]?'Chờ xác minh':arrival===null?'Chưa vào ca':'Đang làm việc'):[late?'Đi trễ':'',early?'Về sớm':''].filter(Boolean).join(', ')||'Đúng giờ / Trong dung sai' };
}
