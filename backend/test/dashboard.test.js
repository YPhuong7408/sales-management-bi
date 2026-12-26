import test from 'node:test';
import assert from 'node:assert/strict';
import { dashboardFilters, fillTrend, stockLevel } from '../src/dashboard/domain.js';
import { createApp } from '../src/app.js';
test('dashboard filters bind branch, validate calendar and use Vietnam half-open UTC boundaries',()=>{
  const admin={role:'Admin'},staff={role:'Staff',storeId:1};
  const f=dashboardFilters({from:'2026-11-01',to:'2026-11-30'},admin);
  assert.equal(f.start.toISOString(),'2026-10-31T17:00:00.000Z');assert.equal(f.end.toISOString(),'2026-11-30T17:00:00.000Z');
  assert.equal(dashboardFilters({},staff).storeId,1);
  for(const role of ['Staff','StoreManager'])assert.throws(()=>dashboardFilters({storeId:'2'},{role,storeId:1}),{code:'DASHBOARD_FORBIDDEN'});
  assert.equal(dashboardFilters({from:'2024-12-01',to:'2026-11-30'},{role:'WarehouseManager',location:'Central',storeId:null}).storeId,null);
  assert.throws(()=>dashboardFilters({storeId:'1'},{role:'WarehouseManager',location:'Central',storeId:null}),{code:'DASHBOARD_FORBIDDEN'});
  assert.equal(dashboardFilters({from:'2024-12-01',to:'2026-12-21'},admin).from,'2024-12-01');
  for(const query of [{from:'2026-02-30'},{from:'2025-01-01',to:'2027-03-01'},{group:'DROP'},{storeId:'1 OR 1=1'},{from:['2026-11-01']}]) assert.throws(()=>dashboardFilters(query,admin));
  assert.deepEqual([20,21,24,25].map(n=>stockLevel(n,20)),['red','yellow','yellow','green']);
  assert.deepEqual([50,51,60,61].map(n=>stockLevel(n,50)),['red','yellow','yellow','green']);
  assert.equal(stockLevel(0,null),'unconfigured');
  assert.deepEqual(fillTrend([],{from:'2026-11-29',to:'2026-12-01',group:'month'}).map(r=>r.period),['2026-11','2026-12']);
  assert.equal(fillTrend([],{from:'2026-11-01',to:'2026-11-03',group:'day'}).length,3);
});
test('dashboard HTTP rejects cross-branch and invalid inputs, requires auth, maps service failure',async()=>{
  let role='Staff',failure=false,calls=0;
  const server=createApp({origin:'http://localhost:5173',repository:{async findSession(){return {id:2,employeeId:2,storeId:1,role,active:true,employeeActive:true,storeActive:true};}},
    dashboardStore:{async read(user,filters){calls++;if(failure)throw new Error('private detail');return {role:user.role,storeId:filters.storeId};}}}).listen(0,'127.0.0.1');
  await new Promise(resolve=>server.once('listening',resolve));const base=`http://127.0.0.1:${server.address().port}/api/dashboard`;
  const get=q=>fetch(base+q,{headers:{Cookie:`salesbi_session=${'a'.repeat(64)}`}});
  try{
    assert.equal((await fetch(base)).status,401);
    assert.equal((await get('?storeId=2')).status,403);assert.equal(calls,0);
    assert.equal((await get('?from=bad')).status,400);
    assert.equal((await get('/view/history24?storeId=2')).status,403);
    assert.equal((await get('/view/unknown')).status,404);
    assert.deepEqual(await(await get('/view/sales25?from=2024-12-01&to=2026-12-21')).json(),{role:'Staff',storeId:1});
    assert.deepEqual(await(await get('')).json(),{role:'Staff',storeId:1});
    role='StoreManager';assert.equal((await get('?storeId=2')).status,403);
    role='Admin';assert.deepEqual(await(await get('?storeId=2')).json(),{role:'Admin',storeId:2});
    failure=true;const response=await get('');assert.equal(response.status,503);assert.ok(!(await response.text()).includes('private detail'));
  }finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
});
