import test from 'node:test';
import assert from 'node:assert/strict';
import {stockHistory} from '../src/warehouse/history.js';

function request(path,method='GET',remoteAddress='127.0.0.1') {
  return new Promise((resolve,reject)=>stockHistory({
    url:'/view/'+path,method,query:{},socket:{remoteAddress},user:{role:'Staff',storeId:null}
  },{set(){},sendStatus:resolve},err=>reject(err??Error('Unexpected route'))));
}
test('stock history restricts origin, source, method, product and assigned branch',async()=>{
  assert.equal(await request('live/stock'),404);
  assert.equal(await request('sales25/stock','POST'),404);
  assert.equal(await request('history24/stock','GET','192.0.2.1'),404);
  assert.equal(await request('sales25/stock/1'),400);
  assert.equal(await request('sales25/stock'),403);
  assert.equal(await request('history24/documents'),403);
});
