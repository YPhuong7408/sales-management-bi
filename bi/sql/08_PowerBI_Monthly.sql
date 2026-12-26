-- Import from QuanLyBanHangBI_DW. Aggregate each fact separately to avoid multiplying lines.
WITH sales AS (
 SELECT DateKey/100 AS PeriodKey, COUNT(DISTINCT OrderId) Orders,
 SUM(NetRevenue) Revenue, SUM(GrossProfit) Profit, SUM(Quantity) Sold
 FROM dw.FactSales WHERE OrderStatus='Completed' GROUP BY DateKey/100
), intake AS (
 SELECT DateKey/100 AS PeriodKey, SUM(Quantity) Intake
 FROM dw.FactCentralIntake GROUP BY DateKey/100
), transfers AS (
 SELECT DateKey/100 AS PeriodKey, SUM(Quantity) Transferred
 FROM dw.FactBranchTransfer GROUP BY DateKey/100
), daily AS (
 SELECT SnapshotDateKey/100 AS PeriodKey, SnapshotDateKey, SUM(OnHandQty) Stock
 FROM dw.FactInventorySnapshot GROUP BY SnapshotDateKey
), inventory AS (
 SELECT *, ROW_NUMBER() OVER(PARTITION BY PeriodKey ORDER BY SnapshotDateKey DESC) rn,
 AVG(CAST(Stock AS decimal(18,2))) OVER(PARTITION BY PeriodKey) AverageStock
 FROM daily
), periods AS (
 SELECT PeriodKey FROM sales UNION SELECT PeriodKey FROM intake
 UNION SELECT PeriodKey FROM transfers UNION SELECT PeriodKey FROM daily
)
SELECT p.PeriodKey, s.Orders, s.Revenue, s.Profit, s.Sold, i.Intake, t.Transferred,
 d.SnapshotDateKey ClosingDate, d.Stock ClosingStock, CAST(d.AverageStock AS decimal(18,2)) AverageStock
FROM periods p
LEFT JOIN sales s ON p.PeriodKey=s.PeriodKey
LEFT JOIN intake i ON p.PeriodKey=i.PeriodKey
LEFT JOIN transfers t ON p.PeriodKey=t.PeriodKey
LEFT JOIN inventory d ON p.PeriodKey=d.PeriodKey AND d.rn=1
ORDER BY p.PeriodKey;
