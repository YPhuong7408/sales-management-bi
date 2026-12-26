-- Only for the zero-opening, short replenishment cycles of 05_Backfill_Simulation25M_Stock.
-- Run after SSIS. Keep the ETL closing snapshot intact, never replace conflicting history.
SET NOCOUNT ON;
SET XACT_ABORT ON;
IF DB_NAME()<>N'QuanLyBanHangBI_DW' THROW 56210,'Wrong DW',1;
BEGIN TRAN;
IF (SELECT COUNT(*) FROM (SELECT TOP(1) * FROM etl.BatchLog WITH(HOLDLOCK) ORDER BY BatchId DESC) b
 WHERE SourceDatabase=N'SalesBI_Simulation_25M' AND Status='Success' AND ReconciliationPassed=1)<>1
 THROW 56211,'Run 25M SSIS first',1;
IF (SELECT COUNT(*) FROM dw.FactInventorySnapshot WITH(UPDLOCK,HOLDLOCK) WHERE SnapshotDateKey=20261221)<>924
 OR (SELECT COUNT(*) FROM dw.FactInventoryMovement WITH(HOLDLOCK))<>277558
 OR EXISTS(SELECT 1 FROM dw.FactInventoryMovement WHERE DateKey NOT BETWEEN 20241201 AND 20261221 OR MovementType NOT IN('TRANSFER_IN','TRANSFER_OUT','SALE_OUT','PURCHASE_IN'))
 OR EXISTS(SELECT 1 FROM dw.FactCentralIntake WHERE ExpiryDate IS NULL OR DATEDIFF(day,ConfirmedAtVN,ExpiryDate)<90)
 OR (SELECT COUNT(*) FROM dw.DimDate WHERE DateKey BETWEEN 20241201 AND 20261221)<>751
 THROW 56212,'Unexpected simulation inputs',1;

SELECT WarehouseKey,StoreKey,ProductKey,MinThreshold,MaxThreshold,IsConfigured,CAST(0 AS bigint) qty
INTO #balance FROM dw.FactInventorySnapshot WHERE SnapshotDateKey=20261221;
CREATE UNIQUE CLUSTERED INDEX ix ON #balance(WarehouseKey,ProductKey);
CREATE TABLE #moves(DateKey int,WarehouseKey int,ProductKey int,delta bigint,
 PRIMARY KEY CLUSTERED(DateKey,WarehouseKey,ProductKey));
INSERT #moves
SELECT DateKey,WarehouseKey,ProductKey,SUM(CONVERT(bigint,QuantityDelta)) delta
FROM dw.FactInventoryMovement
GROUP BY DateKey,WarehouseKey,ProductKey OPTION(MAXDOP 1,MAX_GRANT_PERCENT=1);
IF EXISTS(SELECT 1 FROM #moves m LEFT JOIN #balance b ON b.WarehouseKey=m.WarehouseKey AND b.ProductKey=m.ProductKey WHERE b.ProductKey IS NULL)
 THROW 56213,'Unmapped movement',1;
DECLARE @d date='20241201',@k int,@added int=0,@existing int;
WHILE @d<='20261221'
BEGIN
 SET @k=CONVERT(int,CONVERT(char(8),@d,112));
 -- All previous lots must be exhausted before the next cycle. Lots last at least 90 days.
 IF DAY(@d) IN(1,8,15,22) AND EXISTS(SELECT 1 FROM #balance WHERE qty<>0)
  THROW 56214,'Carryover would require lot-level expiry history',1;
 UPDATE b SET qty=qty+m.delta FROM #balance b JOIN #moves m ON m.DateKey=@k AND m.WarehouseKey=b.WarehouseKey AND m.ProductKey=b.ProductKey
 OPTION(MAXDOP 1);
 IF EXISTS(SELECT 1 FROM #balance WHERE qty<0) THROW 56215,'Negative closing balance',1;
 SELECT @existing=COUNT(*) FROM dw.FactInventorySnapshot WHERE SnapshotDateKey=@k;
 IF @existing=0
 BEGIN
  -- 05 only records same-day completed transfers, with no open reservations at close.
  INSERT dw.FactInventorySnapshot(SnapshotDateKey,WarehouseKey,StoreKey,ProductKey,OnHandQty,ReservedQty,ShippingQty,
    AvailableQty,UsableQty,MinThreshold,MaxThreshold,IsConfigured,Expiring7DaysQty,ExpiredQty,AlertStatus)
  SELECT @k,WarehouseKey,StoreKey,ProductKey,qty,0,0,qty,qty,MinThreshold,MaxThreshold,IsConfigured,0,0,
    CASE WHEN IsConfigured=0 THEN 'Unconfigured' WHEN qty<=MinThreshold THEN 'Red'
         WHEN qty<=CEILING(MinThreshold*1.2) THEN 'Yellow' ELSE 'Green' END FROM #balance OPTION(MAXDOP 1);
  SET @added+=@@ROWCOUNT;
 END
 ELSE IF @existing<>924 OR EXISTS(SELECT 1 FROM #balance b LEFT JOIN dw.FactInventorySnapshot s
   ON s.SnapshotDateKey=@k AND s.WarehouseKey=b.WarehouseKey AND s.ProductKey=b.ProductKey
   WHERE s.SnapshotKey IS NULL OR b.qty<>s.OnHandQty OR b.qty<>s.AvailableQty OR b.qty<>s.UsableQty
   OR s.ReservedQty<>0 OR s.ShippingQty<>0 OR s.ExpiredQty<>0 OR s.Expiring7DaysQty<>0)
  THROW 56216,'Existing snapshot differs from ledger',1;
 SET @d=DATEADD(day,1,@d);
END;
IF (SELECT COUNT(*) FROM dw.FactInventorySnapshot WHERE SnapshotDateKey BETWEEN 20241201 AND 20261221)<>693924
 THROW 56217,'Invalid daily row count',1;
COMMIT;
SELECT @added insertedRows,COUNT_BIG(*) totalRows,MIN(SnapshotDateKey) firstDay,MAX(SnapshotDateKey) lastDay,
 MIN(OnHandQty) minimumBalance,SUM(CASE WHEN SnapshotDateKey=20261221 THEN OnHandQty ELSE 0 END) closingStock
FROM dw.FactInventorySnapshot WHERE SnapshotDateKey BETWEEN 20241201 AND 20261221 OPTION(MAXDOP 1);
