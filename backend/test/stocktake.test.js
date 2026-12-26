import test from 'node:test';
import assert from 'node:assert/strict';
import {createApp} from '../src/app.js';
test('stocktake HTTP validates counts, preserves zero, scopes documents and restricts review',async()=>{
  const user={id:1,role:'Staff',employeeId:1,storeId:1,active:true,employeeActive:true,storeActive:true};let captured;
  const stocktakeStore={async ready(){return true;},async list(){return {data:Array.from({length:21},(_,i)=>({id:i+1})),page:1};},async get(_u,id){if(id===99)throw Object.assign(new Error(),{code:'WAREHOUSE_NOT_FOUND'});return {id};},async action(u,a,b){captured={u,a,b};return 1;}};
  const server=createApp({origin:'http://localhost:5173',repository:{async findSession(){return user;}},stocktakeStore}).listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));
  const base='http://127.0.0.1:'+server.address().port+'/api/stock-adjustments';
  const call=(path='',method='GET',body)=>fetch(base+path,{method,headers:{Cookie:`salesbi_session=${'a'.repeat(64)}`,Origin:'http://localhost:5173','Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
  const body={warehouseId:1,reason:'Count',key:'a'.repeat(24),items:[{lotId:1,quantity:0,bookStock:5}]};
  try{
    assert.equal((await fetch(base)).status,401);
    const list=await(await call()).json();assert.equal(list.data.length,20);assert.equal(list.hasNext,true);
    assert.equal((await call('/99')).status,404);
    for(const bad of [{...body,items:[{lotId:1,quantity:1.5,bookStock:5}]},{...body,items:[...body.items,...body.items]},{...body,items:[{lotId:1,quantity:0}]},{...body,actorId:9}])assert.equal((await call('','POST',bad)).status,400);
    assert.equal((await call('','POST',body)).status,201);assert.equal(captured.b.items[0].quantity,0);assert.equal(captured.u.employeeId,1);
    assert.equal((await call('/1/approve','POST',{version:'a'.repeat(16),reason:'Approved'})).status,403);
    user.role='StoreManager';assert.equal((await call('/1/approve','POST',{version:'a'.repeat(16),reason:'Approved'})).status,200);
    assert.equal((await call('/1/approve','POST',{version:'wrong',reason:'Approved'})).status,400);
  }finally{server.closeAllConnections();await new Promise(r=>server.close(r));}
});
