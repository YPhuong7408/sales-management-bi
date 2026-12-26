// Candidate two-level workflow policy, deliberately NOT wired to live routes.
// Actor/document context must be freshly loaded and locked by server/SQL,
// never accepted as trusted role/location/state flags from a request body.
export const workflowError = code => Object.assign(new Error(code),{code});
export const workflowStages=['Draft','PendingManagerApproval','Rejected','ManagerApproved','WarehouseReview','InsufficientStock','StockReserved','Prepared',
  'PendingDispatchApproval','DispatchRejected','DispatchApproved','InTransit','PendingBranchReceipt','Discrepancy','Completed','Cancelled'];
const holding=new Set(['StockReserved','Prepared','PendingDispatchApproval','DispatchRejected','DispatchApproved','InTransit','PendingBranchReceipt','Discrepancy']);
const transitions={
  submit:['Draft','PendingManagerApproval','branchOwner'],
  managerApprove:['PendingManagerApproval','ManagerApproved','branchManager'],managerReject:['PendingManagerApproval','Rejected','branchManager'],
  claim:['ManagerApproved','WarehouseReview','centralStaff'],shortage:['WarehouseReview','InsufficientStock','assignedStaff'],
  retry:['InsufficientStock','WarehouseReview','centralManager'],reserve:['WarehouseReview','StockReserved','assignedStaff'],
  pack:['StockReserved','Prepared','assignedStaff'],requestDispatch:['Prepared','PendingDispatchApproval','assignedStaff'],
  approveDispatch:['PendingDispatchApproval','DispatchApproved','centralManager'],rejectDispatch:['PendingDispatchApproval','DispatchRejected','centralManager'],
  releaseForRecount:['DispatchRejected','WarehouseReview','centralManager'],repack:['DispatchRejected','StockReserved','centralManager'],
  dispatch:['DispatchApproved','InTransit','centralManager'],arrive:['InTransit','PendingBranchReceipt','branchReceiver'],
  receive:['PendingBranchReceipt','Completed','branchReceiver'],discrepancy:['PendingBranchReceipt','Discrepancy','branchReceiver'],
  resolve:['Discrepancy','PendingBranchReceipt','centralManager'],
};
function location(actor,doc,type){return actor.location===type&&actor.warehouseId===(type==='Central'?doc.sourceId:doc.destinationId);}
export function canReadWorkflow(actor,doc){
  if(actor.role==='Admin')return true;
  if(!['Staff','StoreManager','WarehouseManager','WarehouseStaff'].includes(actor.role)||!actor.employeeId||!actor.accountId)return false;
  if(['StoreManager','Staff'].includes(actor.role)&&location(actor,doc,'Branch'))return true;
  if(!['WarehouseManager','WarehouseStaff'].includes(actor.role)||!location(actor,doc,'Central')||['Draft','PendingManagerApproval','Rejected'].includes(doc.stage))return false;
  if(doc.stage==='Cancelled'&&doc.managerApproved!==true)return false;
  return actor.role==='WarehouseManager'||doc.assignedAccountId===actor.accountId||(!doc.assignedAccountId&&doc.stage==='ManagerApproved');
}
function permitted(actor,doc,capability){
  if(actor.role==='Admin')return true; // Stage/evidence checks below still mandatory.
  if(!actor.employeeId||!actor.accountId)return false;
  const branch=location(actor,doc,'Branch'),central=location(actor,doc,'Central');
  if(capability==='branchOwner')return branch&&['StoreManager','Staff'].includes(actor.role)&&actor.employeeId===doc.creatorEmployeeId;
  if(capability==='branchManager')return branch&&actor.role==='StoreManager';
  if(capability==='branchReceiver')return branch&&(actor.role==='StoreManager'||(actor.role==='Staff'&&actor.canReceive===true));
  if(capability==='centralManager')return central&&actor.role==='WarehouseManager';
  if(capability==='centralStaff')return central&&actor.role==='WarehouseStaff'&&!doc.assignedAccountId;
  if(capability==='assignedStaff')return central&&actor.role==='WarehouseStaff'&&doc.assignedAccountId===actor.accountId;
  return false;
}
export function transitionWorkflow(actor,doc,action,evidence={}){
  if(!workflowStages.includes(doc.stage)||!['Admin','StoreManager','Staff','WarehouseManager','WarehouseStaff'].includes(actor.role))throw workflowError('WORKFLOW_FORBIDDEN');
  if(action==='cancel'){
    if(['InTransit','PendingBranchReceipt','Discrepancy','Completed','Rejected','Cancelled'].includes(doc.stage))throw workflowError('WORKFLOW_STATE');
    const capability=['Draft','PendingManagerApproval'].includes(doc.stage)?'branchOwner':'centralManager';
    if(!permitted(actor,doc,capability)&&!(doc.stage==='PendingManagerApproval'&&permitted(actor,doc,'branchManager')))throw workflowError('WORKFLOW_FORBIDDEN');
    if(!evidence.reason?.trim())throw workflowError('WORKFLOW_REASON');
    return {stage:'Cancelled',reservation:holding.has(doc.stage)?'release':'none',postInventory:false};
  }
  const rule=transitions[action];if(!rule||rule[0]!==doc.stage)throw workflowError('WORKFLOW_STATE');
  if(!permitted(actor,doc,rule[2]))throw workflowError('WORKFLOW_FORBIDDEN');
  if(['managerApprove','managerReject'].includes(action)&&actor.employeeId!=null&&actor.employeeId===doc.creatorEmployeeId)throw workflowError('WORKFLOW_SELF_APPROVAL');
  if(['managerReject','shortage','rejectDispatch','releaseForRecount','discrepancy','resolve'].includes(action)&&!evidence.reason?.trim())throw workflowError('WORKFLOW_REASON');
  if(action==='managerApprove'&&evidence.confirmed!==true)throw workflowError('WORKFLOW_CONFIRMATION');
  if(action==='reserve'&&(evidence.countMatches!==true||evidence.availableValidatedUnderLock!==true))throw workflowError('WORKFLOW_STOCK');
  if(action==='pack'&&(evidence.countMatches!==true||evidence.packed!==true))throw workflowError('WORKFLOW_COUNT');
  if(action==='approveDispatch'&&evidence.packingVerified!==true)throw workflowError('WORKFLOW_COUNT');
  if(action==='receive'&&(evidence.countMatches!==true||evidence.hasOpenIncident!==false))throw workflowError('WORKFLOW_COUNT');
  if(action==='resolve'&&(evidence.centralResolutionRecorded!==true||evidence.branchManagerAccepted!==true))throw workflowError('WORKFLOW_RECONCILIATION');
  return {stage:rule[1],reservation:action==='reserve'?'reserve':action==='receive'||action==='releaseForRecount'?'release':holding.has(doc.stage)?'keep':'none',postInventory:action==='receive'};
}
export function toBaseQuantity(quantity,factor){
  if(!Number.isSafeInteger(quantity)||quantity<1||quantity>1000000||!Number.isSafeInteger(factor)||factor<1||factor>1000000)throw workflowError('WORKFLOW_QUANTITY');
  const result=BigInt(quantity)*BigInt(factor);if(result>1000000n)throw workflowError('WORKFLOW_QUANTITY');return Number(result);
}
