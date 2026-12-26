import test from 'node:test';
import assert from 'node:assert/strict';
import {createApp} from '../src/app.js';
import {profileData} from '../src/employees/routes.js';

const profile={name:'  Test  ',nationalId:'000000000001',demo:true,birthDate:'1998-02-28',hireDate:'2023-05-04',phone:'0900000000'};
test('employee dates, identifiers, optional phone and optimistic version',()=>{
  assert.equal(profileData(profile).name,'Test');
  assert.equal(profileData({...profile,phone:''}).phone,null);
  for(const patch of [{nationalId:'123'}, {demo:false}, {phone:'wrong'}, {birthDate:'1998-02-29'}, {hireDate:'1997-01-01'}]){
    assert.throws(()=>profileData({...profile,...patch}),{code:'HR_VALIDATION'});
  }
  assert.throws(()=>profileData(profile,1),{code:'HR_VALIDATION'});
});
test('only admin can open or modify profiles and soft-delete employees',async()=>{
  let role='StoreManager';
  const repository={async findSession(){return {id:1,employeeId:1,active:true,employeeActive:true,storeActive:true,storeId:1,role};}};
  const employeeStore={
    async profile(){return profile;},
    async saveProfile(u,id,data){assert.equal(data.name,'Test');return id||3;},
    async setEmployment(u,id,active){assert.equal(id,3);assert.equal(active,false);}
  };
  const server=createApp({repository,employeeStore,origin:'http://localhost:5173'}).listen(0,'127.0.0.1');
  await new Promise(resolve=>server.once('listening',resolve));
  const send=(path,method='GET',body)=>fetch('http://127.0.0.1:'+server.address().port+'/api/employees'+path,{
    method,headers:{Origin:'http://localhost:5173',Cookie:'salesbi_session='+'a'.repeat(64),'Content-Type':'application/json'},body:JSON.stringify(body)});
  try{
    assert.equal((await send('/3')).status,403);
    assert.equal((await send('','POST',profile)).status,403);
    role='Admin';
    assert.equal((await send('/3')).status,200);
    assert.equal((await send('','POST',profile)).status,201);
    assert.equal((await send('/3','PUT',{...profile,version:'0000000000000001'})).status,200);
    assert.equal((await send('/3/status','PATCH',{active:false,version:'0000000000000001'})).status,200);
  }finally{server.close();}
});
