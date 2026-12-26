import test from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import { readFile } from 'node:fs/promises';
import { validateCustomer, headers } from '../src/customers/validation.js';
import { validateRows, decodeFile, readUpload, signPreview, verifyPreview } from '../src/customers/import.js';
import { createApp } from '../src/app.js';

test('customer validation, duplicates, text phone, header/formula rejection and preview binding', async()=>{
  assert.ok(validateCustomer({name:''}).errors.length);
  assert.equal(validateCustomer({code:'kh_a',name:' A ',phone:'090 123 4567'}).value.phone,'0901234567');
  assert.ok(validateCustomer({code:'KH',name:'A',id:1}).errors.length);
  const rows=validateRows([headers,['KH1','Test','0901234567','',''],['KH2','Test2','0901234567','',''],['KH3','','','',''],['KH4','Test',901234567,'','']]);
  assert.deepEqual(rows.map(r=>r.status),['valid','duplicate','invalid','invalid']);
  assert.throws(()=>validateRows([['HoTen'],['A']]));
  assert.throws(()=>decodeFile({filename:'x.exe',content:'AAAA'}));
  const file=decodeFile({filename:'a.csv',content:Buffer.from(headers.join(',')+'\nKH1,Test,0901234567,,').toString('base64')});
  assert.equal((await readUpload(file))[1][2],'0901234567');
  const user={id:1,role:'Admin'},ticket=signPreview(file,user);
  assert.equal(verifyPreview(ticket,file,user),true);
  assert.equal(verifyPreview(ticket,{...file,bytes:Buffer.from('modified')},user),false);
  assert.equal(verifyPreview(ticket,file,{id:2,role:'Admin'}),false);
  assert.equal(verifyPreview(signPreview(file,user,Date.now()-100),file,user),false);
  const wb=new ExcelJS.Workbook();const ws=wb.addWorksheet('KhachHang');ws.addRow(headers);ws.addRow(['X1','Test','0901234567','','']);
  let data=await wb.xlsx.writeBuffer();
  assert.equal(validateRows(await readUpload({bytes:Buffer.from(data),extension:'xlsx'}))[0].status,'valid');
  ws.getCell('B2').value={formula:'1+1',result:2};data=await wb.xlsx.writeBuffer();
  assert.equal(validateRows(await readUpload({bytes:Buffer.from(data),extension:'xlsx'}))[0].status,'invalid');
  const template=new ExcelJS.Workbook();await template.xlsx.load(await readFile(new URL('../assets/KhachHang_Mau.xlsx',import.meta.url)));
  assert.deepEqual(template.getWorksheet('KhachHang').getRow(1).values.slice(1),headers);
  assert.equal(template.getWorksheet('KhachHang').getCell('C2').numFmt,'@');
});

test('customer API scopes permissions, validates requests and requires a preview before import',async()=>{
  const user={id:1,role:'Admin',employeeId:1,storeId:1,storeActive:true,active:true,employeeActive:true,name:'Test'};
  const saved=[];
  const customerStore={
    async list(){return {data:[],pagination:{page:1,pageSize:20,total:0}};},
    async save(id,row){if(row.code==='DUP')throw Object.assign(new Error(),{code:'CUSTOMER_DUPLICATE'});saved.push(row);return id??1;},
    async get(id){if(id===99)throw Object.assign(new Error(),{code:'CUSTOMER_NOT_FOUND'});return {id,code:'KH1',name:'Test'};},
    async existing(){return [];},
    async importRows(rows){return rows.map(r=>({...r,status:r.status==='duplicate'?'skipped':r.errors.length?'failed':'success'}));},
    async orders(_id,actor){return {data:[{storeId:actor.storeId}],pagination:{total:1}};},
  };
  const server=createApp({origin:'http://localhost:5173',repository:{async findSession(){return user;}},customerStore}).listen(0,'127.0.0.1');
  await new Promise(r=>server.once('listening',r));const base=`http://127.0.0.1:${server.address().port}`;
  const call=(path='',method='GET',body)=>fetch(base+'/api/customers'+path,{method,headers:{Cookie:`salesbi_session=${'a'.repeat(64)}`,Origin:'http://localhost:5173','Content-Type':'application/json'},...(method==='GET'?{}:{body:JSON.stringify(body??{})})});
  try{
    assert.equal((await fetch(base+'/api/customers')).status,401);
    assert.equal((await call('?page=0')).status,400);
    assert.equal((await call('','POST',{name:''})).status,400);
    assert.equal((await call('','POST',{name:'Test'})).status,201);
    assert.match(saved[0].code,/^KH_/);
    assert.equal((await call('','POST',{name:'Test',code:'DUP'})).status,409);
    assert.equal((await call('/1','PATCH',{name:'Edit',code:'KH1'})).status,200);
    assert.equal((await call('/99')).status,404);
    const file={filename:'a.csv',content:Buffer.from(headers.join(',')+'\nKH1,Test,0901234567,,\nKH1,Test,0901234567,,\nKH2,,,,').toString('base64')};
    const preview=await call('/import/preview','POST',file);assert.equal(preview.status,200);const p=await preview.json();
    assert.deepEqual(p.summary,{valid:1,duplicates:1,invalid:1});
    assert.equal((await call('/import/commit','POST',{...file,ticket:'bad',mode:'skip'})).status,409);
    assert.equal((await call('/import/commit','POST',{...file,ticket:p.ticket,mode:'strict'})).status,409);
    const commit=await call('/import/commit','POST',{...file,ticket:p.ticket,mode:'skip'});assert.equal(commit.status,200);assert.deepEqual((await commit.json()).summary,{success:1,skipped:1,failed:1});
    assert.equal((await call('/template')).status,200);
    for(const role of ['Staff','StoreManager']){
      user.role=role;
      assert.equal((await call('/1','PATCH',{code:'KH1',name:'A'})).status,403);
      assert.equal((await call('/import/preview','POST',file)).status,403);
      assert.equal((await call('/1/orders?storeId=2')).status,403);
      assert.equal((await call('/1/orders')).status,200);
      assert.equal((await call('','POST',{name:'Test'})).status,201);
    }
  }finally{await new Promise(r=>server.close(r));}
});
