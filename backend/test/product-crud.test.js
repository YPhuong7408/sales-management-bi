import test from 'node:test';
import assert from 'node:assert/strict';
import {productBody} from '../src/products/mutations.js';
import {createApp} from '../src/app.js';
const body={sku:'TEST-01',name:'Test product',categoryId:1,price:'123.45',active:true,unit:'Hộp'};
test('product validation preserves exact decimals and rejects inventory, conversion and unknown fields',()=>{
  assert.equal(productBody({...body,price:'00001.2'}).price,'1.20');assert.equal(productBody({...body,price:null}).price,null);
  for(const patch of [{sku:''},{name:' '},{categoryId:0},{price:-1},{price:'1e3'},{price:'1.234'},{price:'10000000000000000'},{stock:100},{conversion:6},{sourceUrl:'javascript:alert(1)'},{active:'true'}])assert.throws(()=>productBody({...body,...patch}),{code:'PRODUCT_VALIDATION'});
});
test('product CRUD HTTP: Admin only writes; details, safe errors and optimistic version required',async()=>{
  let role='Admin',called=0;
  const store={async getProduct(id){return {id,version:'a'.repeat(64),...body};},async saveProduct(id,data){called++;return id??9;},
    async deleteProduct(id){called++;if(id===1)throw Object.assign(new Error(),{code:'PRODUCT_IN_USE'});},async productStatus(){called++;}};
  const server=createApp({origin:'http://localhost:5173',repository:{async findSession(){return {id:1,employeeId:1,storeId:1,role,active:true,employeeActive:true,storeActive:true};}},productStore:store}).listen(0,'127.0.0.1');
  await new Promise(resolve=>server.once('listening',resolve));const base=`http://127.0.0.1:${server.address().port}/api/products`;
  const send=(path='',method='GET',data)=>fetch(base+path,{method,headers:{Cookie:`salesbi_session=${'a'.repeat(64)}`,Origin:'http://localhost:5173','Content-Type':'application/json'},...(data===undefined?{}:{body:JSON.stringify(data)})});
  try{
    assert.equal((await fetch(base+'/1')).status,401);
    assert.equal((await send('', 'POST',body)).status,201);
    assert.equal((await send('/1','PATCH',body)).status,400);
    assert.equal((await send('/1','PATCH',{...body,version:'a'.repeat(64)})).status,200);
    assert.equal((await send('/1','DELETE',{version:'a'.repeat(64)})).status,409);
    assert.equal((await send('/2','DELETE',{version:'a'.repeat(64)})).status,204);
    assert.equal((await send('/2/status','PATCH',{active:false,version:'a'.repeat(64)})).status,200);
    const before=called;
    for(const actor of ['Staff','StoreManager']){role=actor;assert.equal((await send('/1')).status,200);
      for(const [path,method,data] of [['','POST',body],['/1','PATCH',{...body,version:'a'.repeat(64)}],['/1','DELETE',{version:'a'.repeat(64)}],['/1/status','PATCH',{active:false,version:'a'.repeat(64)}]])assert.equal((await send(path,method,data)).status,403);
    }assert.equal(called,before);
  }finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
});
