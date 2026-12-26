import test from 'node:test';
import assert from 'node:assert/strict';
import {createApp} from '../src/app.js';
import {usableUser} from '../src/auth/security.js';
import {canViewPage} from '../../frontend/src/navigation.mjs';
test('central staff authenticate only with valid exclusive location; branch sales/HR menus hidden',()=>{
 const user={role:'WarehouseStaff',active:true,employeeActive:true,storeId:null,location:'Central',warehouseId:1,warehouseActive:true};assert.equal(Boolean(usableUser(user)),true);
 const manager={role:'WarehouseManager',active:true,employeeActive:true,storeId:null,location:'Central',warehouseId:1,warehouseActive:true};assert.equal(Boolean(usableUser(manager)),true);
 for(const patch of [{warehouseActive:false},{warehouseId:null},{storeId:1},{location:'Unknown'},{role:'Staff'}])assert.equal(Boolean(usableUser({...user,...patch})),false);
 for(const page of ['sales','customers','employees','reports'])assert.equal(canViewPage(user,page),false);
 for(const page of ['sales','customers','employees'])assert.equal(canViewPage(manager,page),false);
 assert.equal(canViewPage(manager,'reports'),true);
 assert.equal(canViewPage(user,'purchases'),true);assert.equal(canViewPage(user,'inventory'),true);
});
test('workflow HTTP validates actor/payloads; Admin-only location/packs; stock errors mapped and readiness explicit',async()=>{
 let role='Staff',captured;
 const store={async ready(){return false;},async options(){throw Object.assign(Error(),{code:'WORKFLOW_NOT_READY'});},async get(_u,id){return {id};},async save(_u,d){captured=d;return 7;},async action(_u,_id,action,d){captured={action,...d};if(action==='reserve')throw Object.assign(Error(),{number:55208});},async assign(){},async savePack(){return 1;}};
 const server=createApp({origin:'http://localhost:5173',repository:{async findSession(){return {id:2,employeeId:2,storeId:1,role,active:true,employeeActive:true,storeActive:true};}},workflowStore:store}).listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));
 const base=`http://127.0.0.1:${server.address().port}/api/supply-workflow`,send=(path,method='GET',body)=>fetch(base+path,{method,headers:{Origin:'http://localhost:5173',Cookie:`salesbi_session=${'a'.repeat(64)}`,'Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});
 try{assert.equal((await fetch(base+'/ready')).status,401);assert.equal((await(await send('/ready')).json()).ready,false);assert.equal((await send('/options')).status,503);
  const body={warehouseId:1,reason:'Need stock',key:'a'.repeat(24),items:[{productId:1,quantity:1}]};
  assert.equal((await send('/requests','POST',{...body,actor:'Admin'})).status,400);assert.equal((await send('/requests','POST',{...body,employeeId:9})).status,403);
  assert.equal((await send('/requests','POST',{...body,items:[{productId:1,quantity:1.5}]})).status,400);assert.equal((await send('/requests','POST',body)).status,201);assert.equal(captured.reason,'Need stock');
  const action={key:'b'.repeat(24),version:'c'.repeat(16),payload:{items:[{productId:1,quantity:0}]},reason:'Missing stock'};
  assert.equal((await send('/requests/7/actions/shortage','POST',action)).status,200);assert.equal(captured.payload.items[0].quantity,0);
  assert.equal((await send('/requests/7/actions/reserve','POST',action)).status,409);
  assert.equal((await send('/requests/7/actions/reserve','POST',{...action,payload:{availableValidatedUnderLock:true}})).status,400);
  for(const actor of ['Staff','StoreManager']){role=actor;assert.equal((await send('/accounts/1/location','PUT',{warehouseId:1})).status,403);assert.equal((await send('/products/1/packs','POST',{code:'BOX',name:'Thùng',factor:24,active:true})).status,403);}
  role='Admin';assert.equal((await send('/accounts/1/location','PUT',{warehouseId:1})).status,200);
 }finally{server.closeAllConnections();await new Promise(r=>server.close(r));}
});
