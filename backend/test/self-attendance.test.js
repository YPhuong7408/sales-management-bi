import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import {createApp} from '../src/app.js';
import {canViewPage} from '../../frontend/src/navigation.mjs';
import {canAccessModule} from '../src/auth/permissions.js';
import {shiftBody} from '../src/employees/domain.js';
import {checkWindow,validateExplanation,present,summarizeV2} from '../src/employees/self-service-domain.js';
import {createSelfAttendanceRouter} from '../src/employees/self-service-routes.js';

test('self attendance boundaries, exact breaks, overlays and summary preserve evidence',()=>{
  const row={id:1,policyVersion:2,startAt:'2026-11-21T08:00:00',endAt:'2026-11-21T17:00:00',rule:{lateGrace:5,earlyGrace:5,breaks:[{startMinute:240,endMinute:300}]},inAt:'2026-11-21T08:15:00',outAt:'2026-11-21T16:45:00'};
  checkWindow(row,'2026-11-21T07:00:00');checkWindow(row,'2026-11-22T17:00:00');
  assert.throws(()=>checkWindow(row,'2026-11-21T06:59:59'),{code:'HR_CLOCK_WINDOW'});
  assert.throws(()=>checkWindow(row,'2026-11-22T17:00:01'),{code:'HR_CLOCK_WINDOW'});
  const result=present(row,[],[{assignmentId:1,kind:'LateEarly',status:'Approved',fingerprint:Buffer.alloc(32)}],'2026-11-21T20:00:00');
  assert.equal(result.rawLateMinutes,15);assert.equal(result.rawEarlyMinutes,15);assert.equal(result.workMinutes,450);assert.deepEqual(result.excused,['LateEarly']);assert.equal('fingerprint' in result.explanations[0],false);
  const summary=summarizeV2([result],[],[{status:'Pending'}]);assert.equal(summary.scheduledShifts,1);assert.equal(summary.rawLateMinutes,15);assert.equal(summary.pendingRequests,1);
  validateExplanation({...row,inAt:null,outAt:null},{kind:'MissingIn',inAt:'2026-11-21T08:00:00',outAt:null},'2026-11-21T10:00:00');
  assert.throws(()=>validateExplanation({...row,inAt:null,outAt:null},{kind:'MissingBoth',inAt:'2026-11-21T08:00:00',outAt:'2026-11-21T17:00:00'},'2026-11-21T10:00:00'),{code:'HR_FUTURE'});
  assert.throws(()=>validateExplanation({...row,leaveApproved:true},{kind:'Late'},'2026-11-21T20:00:00'),{code:'HR_LEAVE_CONFLICT'});
  const base={name:'Test',start:'08:00',end:'17:00',breakMinutes:60,lateGrace:5,earlyGrace:5,overtimeMinimum:0,active:true};
  assert.equal(shiftBody({...base,breaks:[{startMinute:240,endMinute:300}]}).breaks.length,1);
  assert.throws(()=>shiftBody({...base,breaks:[{startMinute:240,endMinute:270}]}));
  assert.throws(()=>shiftBody({...base,breaks:[{startMinute:240,endMinute:280},{startMinute:270,endMinute:290}]}));
  assert.equal(canViewPage({role:'Staff'},'employees'),false);assert.equal(canViewPage({role:'Staff'},'attendance'),false);
  assert.equal(canAccessModule({role:'WarehouseStaff',location:'Central'},'attendance','POST'),false);
});

test('self attendance HTTP stays blocked on live app and standalone router rejects spoofed clocks and escapes CSV',async()=>{
  const user={id:1,employeeId:1,storeId:1,role:'Staff',active:true,employeeActive:true,storeActive:true};let capture;
  const selfAttendanceStore={async ready(){return true;},async options(){return {stores:[],employees:[]};},async list(u,f){capture={u,f};return {data:[{name:' =FORMULA()',policyVersion:2}],summary:{},overtime:[],explanations:[]};},async clock(u,id,kind){capture={u,id,kind};return {};},async createOvertime(u,b){capture={u,b};return 1;},async createExplanation(u,b){capture={u,b};return 2;},async decide(){},async history(){throw Object.assign(new Error(),{code:'HR_NOT_FOUND'});}};
  const live=createApp({origin:'http://localhost:5173',repository:{async findSession(){return user;}}}).listen(0,'127.0.0.1');
  await new Promise(r=>live.once('listening',r));
  const liveBase='http://127.0.0.1:'+live.address().port+'/api/attendance';
  try{
    assert.equal((await fetch(liveBase)).status,401);
    assert.equal((await fetch(liveBase,{headers:{Cookie:`salesbi_session=${'a'.repeat(64)}`}})).status,403);
  }finally{live.closeAllConnections();await new Promise(r=>live.close(r));}
  const isolated=express();isolated.use(express.json());isolated.use((q,_r,next)=>{q.user=user;next();});isolated.use('/api/attendance',createSelfAttendanceRouter({selfAttendanceStore}));
  const server=isolated.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));
  const base='http://127.0.0.1:'+server.address().port+'/api/attendance';
  const call=(path='',method='GET',body)=>fetch(base+path,{method,headers:{'Content-Type':'application/json'},...(body!==undefined?{body:JSON.stringify(body)}:{})});
  try{
    for(const body of [{inAt:'2026-11-21T08:00'}, {employeeId:2},{storeId:2},[]])assert.equal((await call('/assignments/1/check-in','POST',body)).status,400);
    assert.equal((await call('/assignments/1/check-in','POST',{})).status,200);assert.equal(capture.kind,'In');assert.equal(capture.u.employeeId,1);
    assert.equal((await call('?from=2026-02-30')).status,400);assert.equal((await call('?own=invalid')).status,400);
    const overtime={assignmentId:1,startAt:'2026-11-21T17:00',endAt:'2026-11-21T19:00',reason:'Work'};
    assert.equal((await call('/overtime','POST',overtime)).status,201);assert.equal(capture.b.startAt,'2026-11-21T17:00:00');
    assert.equal((await call('/overtime','POST',{...overtime,employeeId:2})).status,400);
    assert.equal((await call('/explanations','POST',{assignmentId:1,kind:'Late',reason:'Reason',inAt:'2026-11-21T08:00'})).status,400);
    assert.equal((await call('/explanations','POST',{assignmentId:1,kind:'MissingIn',reason:'Reason',inAt:'2026-11-21T08:00'})).status,201);
    assert.equal((await call('/overtime/1/approve','POST',{version:'a'.repeat(16),note:'Reviewed'})).status,403);
    user.role='StoreManager';assert.equal((await call('/overtime/1/approve','POST',{version:'a'.repeat(16),note:'Reviewed'})).status,200);
    assert.equal((await call('/overtime/1/approve','POST',{version:'a'.repeat(16),note:''})).status,400);
    assert.equal((await call('/assignments/2/history')).status,404);
    assert.ok((await(await call('/report.csv')).text()).includes("' =FORMULA()"));
  }finally{server.closeAllConnections();await new Promise(r=>server.close(r));}
});
