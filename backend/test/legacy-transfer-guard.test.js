import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import {createTransferRouter} from '../src/transfers/routes.js';

test('enabled v2 blocks only legacy transfer writes and leaves other modules reachable',async()=>{
  const app=express();let checks=0;
  app.use(createTransferRouter({workflowReady:async()=>{checks++;return true;}}));
  for(const path of ['/supply-workflow/requests/1/actions/submit','/employees/leave-requests','/stock-adjustments/1/approve'])app.post(path,(_q,r)=>r.sendStatus(204));
  const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));
  try{
    const base='http://127.0.0.1:'+server.address().port;
    for(const path of ['/stock-requests','/transfers/1/dispatch'])assert.equal((await fetch(base+path,{method:'POST'})).status,409);
    for(const path of ['/supply-workflow/requests/1/actions/submit','/employees/leave-requests','/stock-adjustments/1/approve'])assert.equal((await fetch(base+path,{method:'POST'})).status,204);
    assert.equal(checks,2);
  }finally{server.closeAllConnections();await new Promise(r=>server.close(r));}
});
