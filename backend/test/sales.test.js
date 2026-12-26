import test from 'node:test';
import assert from 'node:assert/strict';
import { cents,money,validateDraft,ensureWrite,lineAmount,discountPermission } from '../src/sales/domain.js';
import {createApp} from '../src/app.js';
test('sale amounts remain exact, reject client money and enforce ownership',()=>{
  assert.equal(money(cents('10.15')*3n+cents('2.05')*2n),'34.55');
  assert.throws(()=>money(1000000000000000000n),e=>e.code==='AMOUNT_OVERFLOW');
  const body={clientToken:'a'.repeat(24),items:[{productId:1,quantity:2}]};assert.equal(validateDraft(body),body);
  for(const invalid of [{...body,total:1},{...body,items:[{productId:1,quantity:1,discount:9}]},{...body,items:[{productId:1,quantity:1},{productId:1,quantity:1}]},{...body,items:[{productId:1,quantity:0}]}])assert.throws(()=>validateDraft(invalid));
  assert.throws(()=>ensureWrite({role:'Staff',storeId:1,employeeId:1},{storeId:2,employeeId:1}),e=>e.code==='SALE_NOT_FOUND');
  assert.throws(()=>ensureWrite({role:'Staff',storeId:1,employeeId:1},{storeId:1,employeeId:2}),e=>e.code==='SALE_FORBIDDEN');
});
test('sales API validates filters/price input, preserves scope and maps business failures',async()=>{
  const user={id:1,role:'Staff',employeeId:1,storeId:1,storeActive:true,active:true,employeeActive:true,name:'Test'};
  let captured;
  const saleStore={
    async list(actor,filters,history){captured={actor,filters,history};return {data:[],pagination:{total:0}};},
    async options(){return {stores:[],employees:[]};},
    async save(){return 1;},async get(){return {id:1};},async quote(){return {items:[],total:'0.00'};},
    async action(){throw Object.assign(new Error(),{number:52004});},
  };
  const server=createApp({origin:'http://localhost:5173',repository:{async findSession(){return user;}},saleStore}).listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));
  const base=`http://127.0.0.1:${server.address().port}/api/sales`;
  const call=(path='',method='GET',body)=>fetch(base+path,{method,headers:{Cookie:`salesbi_session=${'a'.repeat(64)}`,Origin:'http://localhost:5173','Content-Type':'application/json'},...(method==='GET'?{}:{body:JSON.stringify(body??{})})});
  try{
    assert.equal((await fetch(base)).status,401);
    assert.equal((await fetch(base+'/history')).status,401);
    assert.equal((await call('/history?status=Returned')).status,200);
    assert.equal(captured.history,true);
    assert.equal((await call('/history?storeId=2')).status,403);
    assert.equal((await call('/history/1/complete','POST')).status,404);
    for(const query of ['?from=2026-02-30','?status=Fake','?pageSize=101','?from=2026-11-20&to=2026-11-19'])assert.equal((await call(query)).status,400);
    assert.equal((await call('?storeId=0')).status,403);
    assert.equal((await call('?storeId=2')).status,403);
    assert.equal((await call('?from=2026-11-16&to=2026-11-16')).status,200);
    assert.equal(captured.filters.start.toISOString(),'2026-11-15T17:00:00.000Z');
    assert.equal(captured.filters.end.toISOString(),'2026-11-16T17:00:00.000Z');
    assert.equal(captured.actor.storeId,1);
    assert.equal((await call('','POST',{})).status,400);
    assert.equal((await call('','POST',{clientToken:'a'.repeat(24),items:[{productId:1,quantity:1,price:'1.00'}]})).status,400);
    assert.equal((await call('/1/complete','POST',{version:'a'.repeat(64)})).status,409);
    assert.equal((await call('/1/complete','POST',{version:'a'.repeat(64),discount:1})).status,400);
    const created=await call('','POST',{clientToken:'a'.repeat(24),items:[{productId:1,quantity:1}]});assert.equal(created.status,201);
  }finally{await new Promise(r=>server.close(r));}
});

 test('line discount uses exact cents and manager policy without changing saved discounts',()=>{
  assert.deepEqual(lineAmount('10.15',3,'0.46'),{gross:'30.45',discount:'0.46',total:'29.99'});
  assert.equal(lineAmount('10.15',1,'10.15').total,'0.00');
  assert.throws(()=>lineAmount('10.15',1,'10.16'),{code:'DISCOUNT_INVALID'});
  assert.throws(()=>lineAmount('10.15',1,'-1.00'));
  const items=[{productId:1,quantity:2,discount:'1.00'}];
  assert.throws(()=>discountPermission({role:'Staff'},items),{code:'DISCOUNT_FORBIDDEN'});
  discountPermission({role:'Admin'},items);discountPermission({role:'StoreManager'},items);
  discountPermission({role:'Staff'},items,items);
  assert.throws(()=>discountPermission({role:'Staff'},[{...items[0],quantity:3}],items));
  assert.throws(()=>discountPermission({role:'Staff'},[],items));
 });
