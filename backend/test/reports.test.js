import test from 'node:test';
import assert from 'node:assert/strict';
import {reportFilters,reportCsv,seasonalInventoryFilters} from '../src/reports/domain.js';
import {createApp} from '../src/app.js';

test('report filters enforce role/store, calendar boundaries, grouping and safe parameters',()=>{
  const manager={role:'StoreManager',storeId:1};
  const f=reportFilters({from:'2026-11-20',to:'2026-11-20',group:'quarter'},manager,'sales');
  assert.equal(f.storeId,1);assert.equal(f.start.toISOString(),'2026-11-19T17:00:00.000Z');assert.equal(f.end.toISOString(),'2026-11-20T17:00:00.000Z');
  assert.equal(reportFilters({group:'year'},manager,'sales').group,'year');
  assert.equal(reportFilters({from:'2024-12-01',to:'2026-12-21'},manager,'sales').from,'2024-12-01');
  for(const q of [{from:'2026-02-30'},{from:'2024-01-01',to:'2026-03-01'},{page:'0'},{pageSize:'101'},{categoryId:'1 OR 1=1'},{group:'day; DROP TABLE x'},{sort:'slow'},{anything:'x'}])assert.throws(()=>reportFilters(q,manager,'sales'),{code:'REPORT_FILTER'});
  assert.throws(()=>reportFilters({storeId:'2'},manager,'sales'),{code:'REPORT_FORBIDDEN'});
  assert.throws(()=>reportFilters({}, {role:'Staff',storeId:1},'sales'),{code:'REPORT_FORBIDDEN'});
  assert.throws(()=>reportFilters({}, {role:'StoreManager',location:'Central',storeId:null},'sales'),{code:'REPORT_FORBIDDEN'});
  const centralMgr={role:'WarehouseManager',location:'Central',storeId:null};
  assert.equal(reportFilters({},centralMgr,'purchases').storeId,null);
  assert.equal(reportFilters({},centralMgr,'inventory').storeId,null);
  assert.throws(()=>reportFilters({},centralMgr,'sales'),{code:'REPORT_FORBIDDEN'});
  assert.throws(()=>reportFilters({storeId:'1'},centralMgr,'purchases'),{code:'REPORT_FORBIDDEN'});
  assert.throws(()=>reportFilters({}, {role:'WarehouseStaff',location:'Central',storeId:null},'purchases'),{code:'REPORT_FORBIDDEN'});
  assert.equal(reportFilters({sort:'slow'},manager,'products').sort,'slow');
  assert.equal(reportFilters({alert:'expiring'},manager,'inventory').alert,'expiring');
  const seasonal=seasonalInventoryFilters({eventName:'Noel',eventFrom:'2026-12-01',eventTo:'2026-12-30',referenceFrom:'2026-10-01',referenceTo:'2026-10-30'},manager,new Date('2026-11-30T12:00:00Z'));
  assert.equal(seasonal.eventDays,30);assert.equal(seasonal.referenceDays,30);assert.equal(seasonal.storeId,1);
  for(const q of [{eventFrom:'2026-11-01'},{referenceTo:'2026-12-02'},{eventTo:'2027-04-01'},{eventName:' '},{eventName:'Noel',eventFrom:'2026-12-01',eventTo:'2026-12-02',referenceFrom:'2026-10-01',referenceTo:'2026-10-02',storeId:'2'}])assert.throws(()=>seasonalInventoryFilters({...{eventName:'Noel',eventFrom:'2026-12-01',eventTo:'2026-12-02',referenceFrom:'2026-10-01',referenceTo:'2026-10-02'},...q},manager,new Date('2026-11-30T12:00:00Z')));
  assert.throws(()=>seasonalInventoryFilters({eventName:'Noel',eventFrom:'2026-12-01',eventTo:'2026-12-02',referenceFrom:'2026-10-01',referenceTo:'2026-10-02'},{role:'Staff',storeId:1},new Date('2026-11-30T12:00:00Z')),{code:'REPORT_FORBIDDEN'});
  const csv=reportCsv('products',[{sku:' =FORMULA()',name:'A,"B"',revenue:'90071992547409.92'}]);
  assert.ok(csv.includes("' =FORMULA()"));assert.ok(csv.includes('A,""B""'));assert.ok(csv.includes('90071992547409.92'));
});

test('report HTTP is scoped and read-only, validates exports and maps service errors',async()=>{
  const user={id:1,role:'StoreManager',employeeId:1,storeId:1,active:true,employeeActive:true,storeActive:true};let captured,fail=false;
  const reportStore={async options(){return {stores:[],categories:[]};},async read(actor,filters,options){if(fail)throw Object.assign(new Error(),{code:'REPORT_TOO_MANY'});captured={actor,filters,options};return {data:[{sku:'=FORMULA()',name:'Test',revenue:'1.00'}]};},async seasonalInventory(actor,filters){captured={actor,filters};return {event:{name:filters.eventName},data:[],summary:{productCount:0}};}};
  const server=createApp({origin:'http://localhost:5173',repository:{async findSession(){return user;}},reportStore}).listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));
  const base='http://127.0.0.1:'+server.address().port+'/api/reports';
  const call=(path='',method='GET')=>fetch(base+path,{method,headers:{Cookie:`salesbi_session=${'a'.repeat(64)}`,Origin:'http://localhost:5173','Content-Type':'application/json'}});
  try{
    assert.equal((await fetch(base+'/sales')).status,401);
    assert.equal((await call('/options')).status,200);
    assert.equal((await call('/sales?from=2026-11-20&to=2026-11-20')).status,200);assert.equal(captured.filters.storeId,1);assert.equal(captured.actor.id,1);
    assert.equal((await call('/sales?storeId=2')).status,403);
    assert.equal((await call('/unknown')).status,400);
    assert.equal((await call('/sales?pageSize=101')).status,400);
    const day=offset=>new Date(Date.now()+7*3600000+offset*86400000).toISOString().slice(0,10);
    const seasonal=await call(`/inventory/seasonal?eventName=Noel&eventFrom=${day(1)}&eventTo=${day(30)}&referenceFrom=${day(-60)}&referenceTo=${day(-31)}`);assert.equal(seasonal.status,200);assert.equal(captured.filters.storeId,1);assert.equal(captured.filters.eventName,'Noel');
    const csv=await call('/products.csv');assert.equal(csv.status,200);assert.match(csv.headers.get('content-type'),/text\/csv/);assert.equal(captured.options.exportAll,true);assert.ok((await csv.text()).includes("'=FORMULA()"));
    fail=true;assert.equal((await call('/products.csv')).status,413);fail=false;
    user.role='Staff';assert.equal((await call('/sales')).status,403);
    user.role='WarehouseManager';user.location='Central';user.storeId=null;user.warehouseId=1;user.warehouseActive=true;
    assert.equal((await call('/sales')).status,403);
    assert.equal((await call('/purchases?from=2026-11-20&to=2026-11-20')).status,200);assert.equal(captured.filters.storeId,null);
    user.role='WarehouseStaff';assert.equal((await call('/purchases?from=2026-11-20&to=2026-11-20')).status,403);
    delete user.location;user.storeId=1;delete user.warehouseId;delete user.warehouseActive;
    user.role='Admin';assert.equal((await call('/sales','POST')).status,405);
  }finally{server.closeAllConnections();await new Promise(r=>server.close(r));}
});
