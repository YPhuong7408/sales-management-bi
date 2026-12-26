import test from 'node:test';
import assert from 'node:assert/strict';
import {attendanceV2} from '../src/employees/attendance-v2.js';
const at=t=>'2026-11-19T'+t+':00',base={startAt:at('08:00'),endAt:at('17:00'),breaks:[{startAt:at('12:00'),endAt:at('13:00')}]};
const calc=(data={})=>attendanceV2({...base,inAt:at('08:00'),outAt:at('17:00'),...data},at('23:00'));
test('v2 preserves actual late/early minutes independently of 5-minute tolerance',()=>{
  for(const [time,minutes,late] of [['07:55',0,false],['08:00',0,false],['08:03',3,false],['08:05',5,false],['08:06',6,true],['08:15',15,true]]){
    const r=calc({inAt:at(time)});assert.equal(r.rawLateMinutes,minutes,time);assert.equal(r.late,late,time);
  }
  for(const [time,minutes,early] of [['17:00',0,false],['16:56',4,false],['16:55',5,false],['16:54',6,true],['16:45',15,true]]){
    const r=calc({outAt:at(time)});assert.equal(r.rawEarlyMinutes,minutes,time);assert.equal(r.early,early,time);
  }
  const both=calc({inAt:at('08:15'),outAt:at('16:45')});assert.equal(both.rawLateMinutes,15);assert.equal(both.rawEarlyMinutes,15);assert.equal(both.status,'Đi trễ, Về sớm');
  assert.equal(calc({inAt:'2026-11-19T08:05:01'}).late,true);
});
test('v2 overtime is actual overlap with approval, never offset against lateness; exact breaks',()=>{
  const approvals=[{startAt:at('17:00'),endAt:at('19:00'),status:'Approved'}];
  for(const [time,minutes] of [['19:00',120],['18:30',90],['17:30',30],['20:00',120]])assert.equal(calc({outAt:at(time),approvals}).approvedOvertimeMinutes,minutes);
  const late=calc({inAt:at('08:15'),outAt:at('19:00'),approvals});assert.equal(late.rawLateMinutes,15);assert.equal(late.approvedOvertimeMinutes,120);
  const noApproval=calc({outAt:at('19:00')});assert.equal(noApproval.approvedOvertimeMinutes,0);assert.equal(noApproval.unapprovedOutsideMinutes,120);
  assert.equal(calc({outAt:at('19:00'),approvals:[{...approvals[0],status:'Pending'}]}).approvedOvertimeMinutes,0);
  assert.equal(calc({outAt:at('19:00'),approvals:[...approvals,...approvals],breaks:[...base.breaks,{startAt:at('18:00'),endAt:at('18:30')}]}).approvedOvertimeMinutes,90);
  assert.equal(calc({inAt:at('12:30'),outAt:at('13:30')}).workMinutes,30);
  assert.equal(calc().expectedMinutes,480);
  assert.throws(()=>calc({approvals:[{startAt:at('16:00'),endAt:at('18:00'),status:'Approved'}]}),{code:'HR_OT_OVERLAP'});
});
test('v2 overnight shifts count once; incomplete records require verification and never imply absence',()=>{
  const night=attendanceV2({startAt:at('22:00'),endAt:'2026-11-20T06:00:00',inAt:at('22:06'),outAt:'2026-11-20T05:54:00'},'2026-11-20T08:00:00');
  assert.equal(night.rawLateMinutes,6);assert.equal(night.rawEarlyMinutes,6);assert.equal(night.workMinutes,468);
  assert.equal(calc({inAt:null,outAt:null}).status,'Chờ xác minh');assert.equal(calc({outAt:null}).status,'Chờ xác minh');
  assert.equal(attendanceV2({...base,inAt:at('08:00')},at('09:00')).status,'Đang làm việc');
  assert.equal(attendanceV2(base,at('07:00')).status,'Chưa vào ca');
  assert.throws(()=>calc({inAt:null}));assert.equal(calc({leaveApproved:true}).workMinutes,0);
  const old=JSON.stringify(base);calc();assert.equal(JSON.stringify(base),old);
});
