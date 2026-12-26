import test from 'node:test';
import assert from 'node:assert/strict';
import {canReadWorkflow,transitionWorkflow,toBaseQuantity} from '../src/transfers/workflow-policy.js';
const staff={role:'Staff',accountId:1,employeeId:1,location:'Branch',warehouseId:2,canReceive:true};
const branchManager={role:'StoreManager',accountId:2,employeeId:2,location:'Branch',warehouseId:2};
const warehouseStaff={role:'WarehouseStaff',accountId:3,employeeId:3,location:'Central',warehouseId:1};
const warehouseManager={role:'WarehouseManager',accountId:4,employeeId:4,location:'Central',warehouseId:1};
const admin={role:'Admin',accountId:5,employeeId:5};
const doc={stage:'Draft',sourceId:1,destinationId:2,creatorEmployeeId:1,assignedAccountId:null};
const at=(stage,extra={})=>({...doc,stage,...extra});
const reject=(work,code)=>assert.throws(work,{code});

test('branch approval is separate, cannot be self-approved, cannot be seen by central warehouse before approval',()=>{
  assert.equal(transitionWorkflow(staff,doc,'submit').stage,'PendingManagerApproval');
  reject(()=>transitionWorkflow(staff,at('PendingManagerApproval'),'managerApprove',{confirmed:true}),'WORKFLOW_FORBIDDEN');
  reject(()=>transitionWorkflow({...branchManager,employeeId:1},at('PendingManagerApproval'),'managerApprove',{confirmed:true}),'WORKFLOW_SELF_APPROVAL');
  assert.equal(transitionWorkflow(branchManager,at('PendingManagerApproval'),'managerApprove',{confirmed:true}).reservation,'none');
  reject(()=>transitionWorkflow(branchManager,at('PendingManagerApproval'),'managerReject'),'WORKFLOW_REASON');
  assert.equal(transitionWorkflow(branchManager,at('PendingManagerApproval'),'managerReject',{reason:'Không cần bổ sung'}).stage,'Rejected');
  for(const actor of [warehouseStaff,warehouseManager])for(const stage of ['Draft','PendingManagerApproval','Rejected'])assert.equal(canReadWorkflow(actor,at(stage)),false);
  assert.equal(canReadWorkflow(warehouseManager,at('Cancelled')),false);
});
test('only assigned warehouse staff prepare; warehouse staff cannot dispatch or approve dispatch',()=>{
  assert.equal(transitionWorkflow(warehouseStaff,at('ManagerApproved'),'claim').stage,'WarehouseReview');
  reject(()=>transitionWorkflow(warehouseStaff,at('WarehouseReview'),'reserve',{countMatches:true,availableValidatedUnderLock:true}),'WORKFLOW_FORBIDDEN');
  const assigned=at('WarehouseReview',{assignedAccountId:3});
  const reserved=transitionWorkflow(warehouseStaff,assigned,'reserve',{countMatches:true,availableValidatedUnderLock:true});assert.equal(reserved.stage,'StockReserved');assert.equal(reserved.reservation,'reserve');assert.equal(reserved.postInventory,false);
  reject(()=>transitionWorkflow(warehouseStaff,assigned,'reserve',{countMatches:true}),'WORKFLOW_STOCK');
  assert.equal(transitionWorkflow(warehouseStaff,{...assigned,stage:'StockReserved'},'pack',{countMatches:true,packed:true}).stage,'Prepared');
  assert.equal(transitionWorkflow(warehouseStaff,{...assigned,stage:'Prepared'},'requestDispatch').stage,'PendingDispatchApproval');
  reject(()=>transitionWorkflow(warehouseStaff,at('PendingDispatchApproval'),'approveDispatch',{packingVerified:true}),'WORKFLOW_FORBIDDEN');
  reject(()=>transitionWorkflow(warehouseStaff,at('DispatchApproved'),'dispatch'),'WORKFLOW_FORBIDDEN');
  assert.equal(canReadWorkflow({...warehouseStaff,accountId:8},at('WarehouseReview',{assignedAccountId:3})),false);
});
test('dispatch/arrival keep reservation, only valid receipt posts inventory, all actors including Admin obey stages',()=>{
  assert.deepEqual(transitionWorkflow(warehouseManager,at('PendingDispatchApproval'),'approveDispatch',{packingVerified:true}),{stage:'DispatchApproved',reservation:'keep',postInventory:false});
  assert.deepEqual(transitionWorkflow(warehouseManager,at('DispatchApproved'),'dispatch'),{stage:'InTransit',reservation:'keep',postInventory:false});
  assert.deepEqual(transitionWorkflow(staff,at('InTransit'),'arrive'),{stage:'PendingBranchReceipt',reservation:'keep',postInventory:false});
  assert.deepEqual(transitionWorkflow(staff,at('PendingBranchReceipt'),'receive',{countMatches:true,hasOpenIncident:false}),{stage:'Completed',reservation:'release',postInventory:true});
  reject(()=>transitionWorkflow(staff,at('Completed'),'receive',{countMatches:true,hasOpenIncident:false}),'WORKFLOW_STATE');
  reject(()=>transitionWorkflow(admin,at('Draft'),'receive',{countMatches:true,hasOpenIncident:false}),'WORKFLOW_STATE');
  reject(()=>transitionWorkflow(admin,at('PendingDispatchApproval'),'approveDispatch'),'WORKFLOW_COUNT');
  reject(()=>transitionWorkflow(staff,at('PendingBranchReceipt'),'receive',{countMatches:false,hasOpenIncident:false}),'WORKFLOW_COUNT');
  reject(()=>transitionWorkflow({...staff,canReceive:false},at('PendingBranchReceipt'),'receive',{countMatches:true,hasOpenIncident:false}),'WORKFLOW_FORBIDDEN');
});
test('shortage never holds; rejections and cancellations have explicit retention/release policy',()=>{
  assert.equal(transitionWorkflow(warehouseStaff,at('WarehouseReview',{assignedAccountId:3}),'shortage',{reason:'Thiếu 5 hộp'}).reservation,'none');
  assert.equal(transitionWorkflow(warehouseManager,at('PendingDispatchApproval'),'rejectDispatch',{reason:'Đóng gói chưa đạt'}).reservation,'keep');
  assert.equal(transitionWorkflow(warehouseManager,at('DispatchRejected'),'releaseForRecount',{reason:'Kiểm đếm lại'}).reservation,'release');
  assert.equal(transitionWorkflow(warehouseManager,at('DispatchRejected'),'repack').reservation,'keep');
  assert.equal(transitionWorkflow(staff,doc,'cancel',{reason:'Không cần nữa'}).reservation,'none');
  assert.equal(transitionWorkflow(warehouseManager,at('StockReserved'),'cancel',{reason:'Không thể giao'}).reservation,'release');
  reject(()=>transitionWorkflow(warehouseManager,at('Cancelled'),'cancel',{reason:'Lặp'}),'WORKFLOW_STATE');
  for(const stage of ['InTransit','PendingBranchReceipt','Discrepancy','Completed'])reject(()=>transitionWorkflow(admin,at(stage),'cancel',{reason:'Không được giải phóng hàng đang giao'}),'WORKFLOW_STATE');
});
test('discrepancy retains all stock until both managers reconcile; no partial posting implied',()=>{
  assert.deepEqual(transitionWorkflow(staff,at('PendingBranchReceipt'),'discrepancy',{reason:'Nhận thiếu'}),{stage:'Discrepancy',reservation:'keep',postInventory:false});
  reject(()=>transitionWorkflow(warehouseManager,at('Discrepancy'),'resolve',{reason:'Đã kiểm tra',centralResolutionRecorded:true}),'WORKFLOW_RECONCILIATION');
  assert.deepEqual(transitionWorkflow(warehouseManager,at('Discrepancy'),'resolve',{reason:'Giao bổ sung đủ',centralResolutionRecorded:true,branchManagerAccepted:true}),{stage:'PendingBranchReceipt',reservation:'keep',postInventory:false});
});
test('locations restrict view/action and conversion is per SKU and bounded integer math',()=>{
  const wrong={...staff,warehouseId:9};assert.equal(canReadWorkflow(wrong,at('ManagerApproved')),false);
  reject(()=>transitionWorkflow({...branchManager,warehouseId:9},at('PendingManagerApproval'),'managerApprove',{confirmed:true}),'WORKFLOW_FORBIDDEN');
  reject(()=>transitionWorkflow({...warehouseManager,warehouseId:9},at('DispatchApproved'),'dispatch'),'WORKFLOW_FORBIDDEN');
  reject(()=>transitionWorkflow({...branchManager,location:'Central',warehouseId:1},at('PendingDispatchApproval'),'approveDispatch',{packingVerified:true}),'WORKFLOW_FORBIDDEN');
  reject(()=>transitionWorkflow({...warehouseManager,location:'Branch',warehouseId:2},at('PendingManagerApproval'),'managerApprove',{confirmed:true}),'WORKFLOW_FORBIDDEN');
  assert.equal(canReadWorkflow(staff,at('InTransit')),true);
  assert.equal(toBaseQuantity(3,24),72);assert.equal(toBaseQuantity(4,6),24);assert.equal(toBaseQuantity(7,1),7);
  for(const [q,f] of [[1.5,6],[2,0],[1000000,2],[1,1.1]])reject(()=>toBaseQuantity(q,f),'WORKFLOW_QUANTITY');
});
