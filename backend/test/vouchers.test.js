import test from 'node:test';
import assert from 'node:assert/strict';
import sql from 'mssql';
import {validate,priceVoucher} from '../src/vouchers/domain.js';
import {validateDraft,version,cents} from '../src/sales/domain.js';
import {canAccessModule} from '../src/auth/permissions.js';
import {createSalesRepository} from '../src/sales/repository.js';

const config={code:'sale',name:'Test',description:'',active:true,type:'percent',value:'10',minimum:'0',
  start:'2026-01-01T00:00:00.000Z',end:'2026-02-01T00:00:00.000Z',limit:1};
const voucher={...validate(config),id:1,now:new Date(config.start),used:0,customerUsed:0};
const quote={total:'10.00',items:[{total:'3.33'},{total:'6.67'}]};
test('validate dates, amounts and reject client discount injection',()=>{
  for(const patch of [{value:'0'},{value:'101'},{value:'-1',type:'fixed'},{end:config.start},{limit:0},{cap:'0'}])
    assert.throws(()=>validate({...config,...patch}));
  const draft={voucherCode:' sale ',items:[{productId:1,quantity:2}],clientToken:'a'.repeat(24)};
  assert.equal(validateDraft(draft).voucherCode,'SALE');
  assert.throws(()=>validateDraft({...draft,voucherDiscount:'99.00'}));
});
test('invalid campaign states, thresholds and customer limits',()=>{
  assert.throws(()=>priceVoucher(quote,null),/không tồn tại/);
  for(const [patch,pattern,id] of [[{active:false},/ngừng/],[{now:voucher.end},/hết hạn/],
    [{now:new Date(0)},/chưa bắt đầu/],[{used:1},/hết lượt/],[{minimum:'10.01'},/tối thiểu/],
    [{perCustomer:1},/chọn khách/],[{perCustomer:1,customerUsed:1},/hết lượt/,2]])
    assert.throws(()=>priceVoucher(quote,{...voucher,...patch},id),pattern);
});
test('percent, fixed, cap, exact allocation and repricing',()=>{
  for(const [patch,expected] of [[{},'9.00'],[{cap:'0.55'},'9.45'],[{type:'fixed',value:'12.00'},'0.00']]){
    const r=priceVoucher(quote,{...voucher,...patch});
    assert.equal(r.total,expected);
    assert.equal(r.items.reduce((s,i)=>s+cents(i.total),0n),cents(expected));
  }
  assert.equal(priceVoucher({total:'5.05',items:[{total:'5.05'}]},voucher).voucherDiscount,'0.51');
});
test('only Admin manages global campaigns',()=>{
  for(const role of ['Admin','Staff','StoreManager','WarehouseManager','WarehouseStaff'])
    for(const method of ['GET','POST','PUT']) assert.equal(canAccessModule({role},'vouchers',method),role==='Admin');
});

// Exercise real repository control flow with a deterministic stand-in for SQL locks.
test('cancel, failed FEFO, concurrent last use and rollback',async t=>{
  const order={id:1,employeeId:1,storeId:1,status:'Draft',voucherCode:'SALE',voucherDiscount:'1.00',total:'9.00'};
  const items=[{productId:1,quantity:1,discount:'0.00',price:'10.00',voucherDiscount:'1.00'}];
  let used=0,stockError=true,tail=Promise.resolve(),rollbacks=0;
  const tx=sql.Transaction.prototype,req=sql.Request.prototype;
  t.mock.method(tx,'begin',async isolation=>assert.equal(isolation,sql.ISOLATION_LEVEL.SERIALIZABLE));
  t.mock.method(tx,'commit',async function(){if(this.pending)used++;this.release?.();});
  t.mock.method(tx,'rollback',async function(){rollbacks++;this.release?.();});
  t.mock.method(req,'execute',async function(proc){
    assert.equal(proc,'dbo.usp_HoanTatDonHangBan');
    if(stockError)throw Error('stock');
    this.parent.completed=true;
  });
  t.mock.method(req,'query',async function(q){
    if(q.includes('SELECT d.MaDonHangBan AS id'))return {recordsets:[[{...order,id:this.parameters.id.value}],items]};
    if(q.includes('Cancelled'))return;
    if(q.includes('SELECT n.MaNhanVien'))return {recordset:[{}]};
    if(q.includes('p.GiaBan'))return {recordset:[{...items[0],active:true,unit:'hộp'}]};
    if(q.includes('dbo.MaGiamGia')){
      assert.match(q,/UPDLOCK,HOLDLOCK/);
      const prev=tail;
      tail=new Promise(resolve=>{this.parent.release=resolve;});
      await prev;
      return {recordset:[{...voucher,used}]};
    }
    assert.match(q,/INSERT dbo.LuotDungMa/);
    assert.ok(this.parent.completed);
    this.parent.pending=true;
  });
  const repo=createSalesRepository(async()=>({request:()=>({query:async()=>({recordset:[{name:'SalesBI_WarehouseTest_1'}]})})}));
  const act=(id,action='complete')=>repo.action({role:'Admin'},id,version({...order,id},items),action);
  await act(1,'cancel');
  await assert.rejects(act(2),/stock/);
  assert.equal(used,0);
  stockError=false;
  const results=await Promise.allSettled([act(3),act(4)]);
  assert.equal(used,1);
  assert.equal(rollbacks,2);
  assert.match(results.find(r=>r.status==='rejected').reason.message,/hết lượt/);
});
