import json
import os
import shutil

ROOT = os.path.join("bi", "PowerBI_StarSchema")
REPORT_DIR = os.path.join(ROOT, "QuanLyBanHangBI.Report")
MODEL_DIR = os.path.join(ROOT, "QuanLyBanHangBI.SemanticModel")
DEF_DIR = os.path.join(REPORT_DIR, "definition")
PAGES_DIR = os.path.join(DEF_DIR, "pages")
THEME_DST = os.path.join(REPORT_DIR, "StaticResources", "SharedResources", "BaseThemes")
THEME_SRC = os.path.join("bi", "DieuHanh25M", "DieuHanh.Report", "StaticResources", "SharedResources", "BaseThemes", "Fluent2-CY26SU12.json")

os.makedirs(PAGES_DIR, exist_ok=True)
os.makedirs(MODEL_DIR, exist_ok=True)
os.makedirs(THEME_DST, exist_ok=True)
if os.path.exists(THEME_SRC):
    shutil.copy2(THEME_SRC, os.path.join(THEME_DST, "Fluent2-CY26SU12.json"))


def write_json(path, data):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)


# 1. Root PBIP, PBIR, PBISM, version, report
write_json(os.path.join(ROOT, "QuanLyBanHangBI.pbip"), {
    "version": "1.0",
    "artifacts": [{"report": {"path": "QuanLyBanHangBI.Report"}}],
    "settings": {"enableAutoRecovery": True}
})

write_json(os.path.join(REPORT_DIR, "definition.pbir"), {
    "version": "4.0",
    "datasetReference": {"byPath": {"path": "../QuanLyBanHangBI.SemanticModel"}}
})

write_json(os.path.join(MODEL_DIR, "definition.pbism"), {
    "version": "1.0",
    "settings": {}
})

write_json(os.path.join(DEF_DIR, "version.json"), {
    "$schema": "https://developer.microsoft.com/json-schemas/fabric/item/report/definition/versionMetadata/1.0.0/schema.json",
    "version": "2.0.0"
})

write_json(os.path.join(DEF_DIR, "report.json"), {
    "$schema": "https://developer.microsoft.com/json-schemas/fabric/item/report/definition/report/3.5.0/schema.json",
    "themeCollection": {
        "baseTheme": {
            "name": "Fluent2-CY26SU12",
            "reportVersionAtImport": {"visual": "2.16.0", "report": "3.5.0", "page": "2.4.0"},
            "type": "SharedResources"
        }
    },
    "objects": {
        "section": [{"properties": {"verticalAlignment": {"expr": {"Literal": {"Value": "'Top'"}}}}}]
    },
    "resourcePackages": [{
        "name": "SharedResources",
        "type": "SharedResources",
        "items": [{"name": "Fluent2-CY26SU12", "path": "BaseThemes/Fluent2-CY26SU12.json", "type": "BaseTheme"}]
    }],
    "settings": {
        "useStylableVisualContainerHeader": True,
        "exportDataMode": "AllowSummarized",
        "defaultDrillFilterOtherVisuals": True,
        "allowChangeFilterTypes": True,
        "useEnhancedTooltips": True,
        "useDefaultAggregateDisplayName": True
    },
    "linguisticSchemaSyncVersion": 2
})


# 2. Star Schema Semantic Model (model.bim) reading directly from QuanLyBanHangBI_DW (pbi.* views)
def sql_partition(name, schema, obj):
    return [{
        "name": name,
        "mode": "import",
        "source": {
            "type": "m",
            "expression": (
                f'let Source = Sql.Database("localhost", "QuanLyBanHangBI_DW"), '
                f'Data = Source{{[Schema="{schema}",Item="{obj}"]}}[Data] in Data'
            )
        }
    }]


def col(name, src, dtype, fmt=None, summarize="none", sort_by=None):
    c = {"name": name, "sourceColumn": src, "dataType": dtype, "summarizeBy": summarize}
    if fmt:
        c["formatString"] = fmt
    if sort_by:
        c["sortByColumn"] = sort_by
    return c


def measure(name, expr, fmt="#,0"):
    return {"name": name, "expression": expr, "formatString": fmt}


model_bim = {
    "compatibilityLevel": 1600,
    "model": {
        "culture": "vi-VN",
        "defaultPowerBIDataSourceVersion": "powerBI_V3",
        "sourceQueryCulture": "en-US",
        "tables": [
            {
                "name": "DimDate",
                "dataCategory": "Time",
                "columns": [
                    col("DateKey", "DateKey", "int64"),
                    col("Ngày", "FullDate", "dateTime", "dd/MM/yyyy"),
                    col("Thứ", "DayNameVi", "string", sort_by="DayOfWeek"),
                    col("DayOfWeek", "DayOfWeek", "int64"),
                    col("Cuối tuần", "IsWeekend", "boolean"),
                    col("Tháng số", "MonthNumber", "int64"),
                    col("Tên tháng", "MonthNameVi", "string", sort_by="Tháng số"),
                    col("Năm-Tháng", "YearMonth", "string"),
                    col("Quý", "YearQuarter", "string"),
                    col("Năm", "YearNumber", "int64"),
                ],
                "partitions": sql_partition("DimDate", "pbi", "DimDate")
            },
            {
                "name": "DimStore",
                "columns": [
                    col("StoreKey", "StoreKey", "int64"),
                    col("StoreId", "StoreId", "int64"),
                    col("Mã chi nhánh", "StoreCode", "string"),
                    col("Chi nhánh", "StoreName", "string"),
                    col("Địa chỉ", "Address", "string"),
                    col("Đang hoạt động", "IsActive", "boolean"),
                ],
                "partitions": sql_partition("DimStore", "pbi", "DimStore")
            },
            {
                "name": "DimWarehouse",
                "columns": [
                    col("WarehouseKey", "WarehouseKey", "int64"),
                    col("WarehouseId", "WarehouseId", "int64"),
                    col("Mã kho", "WarehouseCode", "string"),
                    col("Tên kho", "WarehouseName", "string"),
                    col("Loại kho", "WarehouseType", "string"),
                    col("StoreId", "StoreId", "int64"),
                    col("Đang hoạt động", "IsActive", "boolean"),
                ],
                "partitions": sql_partition("DimWarehouse", "pbi", "DimWarehouse")
            },
            {
                "name": "DimProduct",
                "columns": [
                    col("ProductKey", "ProductKey", "int64"),
                    col("ProductId", "ProductId", "int64"),
                    col("SKU", "Sku", "string"),
                    col("Sản phẩm", "ProductName", "string"),
                    col("Danh mục", "CategoryName", "string"),
                    col("Nhóm chính", "MainGroup", "string"),
                    col("Thương hiệu", "Brand", "string"),
                    col("Đơn vị tính", "Unit", "string"),
                    col("Giá niêm yết", "CurrentSalePrice", "decimal", "#,0"),
                    col("Đang kinh doanh", "IsActive", "boolean"),
                ],
                "partitions": sql_partition("DimProduct", "pbi", "DimProduct")
            },
            {
                "name": "DimCustomer",
                "columns": [
                    col("CustomerKey", "CustomerKey", "int64"),
                    col("Mã khách hàng", "CustomerCode", "string"),
                    col("Khách hàng", "CustomerName", "string"),
                    col("Khách lẻ", "IsAnonymous", "boolean"),
                ],
                "partitions": sql_partition("DimCustomer", "pbi", "DimCustomer")
            },
            {
                "name": "DimEmployee",
                "columns": [
                    col("EmployeeKey", "EmployeeKey", "int64"),
                    col("Mã nhân viên", "EmployeeCode", "string"),
                    col("Nhân viên", "EmployeeName", "string"),
                    col("Vai trò", "RoleName", "string"),
                    col("Nơi làm việc", "WorkLocation", "string"),
                ],
                "partitions": sql_partition("DimEmployee", "pbi", "DimEmployee")
            },
            {
                "name": "FactSales",
                "columns": [
                    col("SalesKey", "SalesKey", "int64"),
                    col("OrderId", "OrderId", "int64"),
                    col("OrderCode", "OrderCode", "string"),
                    col("Trạng thái đơn", "OrderStatus", "string"),
                    col("Kênh bán", "SalesChannel", "string"),
                    col("Thanh toán", "PaymentMethod", "string"),
                    col("DateKey", "DateKey", "int64"),
                    col("Giờ mua (VN)", "OrderHourVN", "int64"),
                    col("ProductKey", "ProductKey", "int64"),
                    col("StoreKey", "StoreKey", "int64"),
                    col("CustomerKey", "CustomerKey", "int64"),
                    col("EmployeeKey", "EmployeeKey", "int64"),
                    col("Quantity", "Quantity", "int64", "#,0", "sum"),
                    col("GrossAmount", "GrossAmount", "decimal", "#,0", "sum"),
                    col("DiscountAmount", "DiscountAmount", "decimal", "#,0", "sum"),
                    col("NetRevenue", "NetRevenue", "decimal", "#,0", "sum"),
                    col("COGS", "COGS", "decimal", "#,0", "sum"),
                    col("GrossProfit", "GrossProfit", "decimal", "#,0", "sum"),
                ],
                "partitions": sql_partition("FactSales", "pbi", "FactSales")
            },
            {
                "name": "FactCentralIntake",
                "columns": [
                    col("IntakeKey", "IntakeKey", "int64"),
                    col("ReceiptId", "ReceiptId", "int64"),
                    col("DateKey", "DateKey", "int64"),
                    col("ProductKey", "ProductKey", "int64"),
                    col("WarehouseKey", "WarehouseKey", "int64"),
                    col("EmployeeKey", "EmployeeKey", "int64"),
                    col("Quantity", "Quantity", "int64", "#,0", "sum"),
                    col("TotalCost", "TotalCost", "decimal", "#,0", "sum"),
                ],
                "partitions": sql_partition("FactCentralIntake", "pbi", "FactCentralIntake")
            },
            {
                "name": "FactBranchTransfer",
                "columns": [
                    col("TransferKey", "TransferKey", "int64"),
                    col("TransferId", "TransferId", "int64"),
                    col("DateKey", "DateKey", "int64"),
                    col("ProductKey", "ProductKey", "int64"),
                    col("SourceWarehouseKey", "SourceWarehouseKey", "int64"),
                    col("DestWarehouseKey", "DestWarehouseKey", "int64"),
                    col("DestStoreKey", "DestStoreKey", "int64"),
                    col("EmployeeKey", "EmployeeKey", "int64"),
                    col("Quantity", "Quantity", "int64", "#,0", "sum"),
                    col("TransferValue", "TransferValue", "decimal", "#,0", "sum"),
                ],
                "partitions": sql_partition("FactBranchTransfer", "pbi", "FactBranchTransfer")
            },
            {
                "name": "CurrentInventory",
                "columns": [
                    col("SnapshotDateKey", "SnapshotDateKey", "int64"),
                    col("WarehouseKey", "WarehouseKey", "int64"),
                    col("StoreKey", "StoreKey", "int64"),
                    col("ProductKey", "ProductKey", "int64"),
                    col("OnHandQty", "OnHandQty", "int64", "#,0", "sum"),
                    col("ReservedQty", "ReservedQty", "int64", "#,0", "sum"),
                    col("AvailableQty", "AvailableQty", "int64", "#,0", "sum"),
                    col("UsableQty", "UsableQty", "int64", "#,0", "sum"),
                    col("MinThreshold", "MinThreshold", "int64", "#,0"),
                    col("Expiring7DaysQty", "Expiring7DaysQty", "int64", "#,0", "sum"),
                    col("ExpiredQty", "ExpiredQty", "int64", "#,0", "sum"),
                    col("Trạng thái tồn", "AlertStatus", "string"),
                ],
                "partitions": sql_partition("CurrentInventory", "pbi", "vw_CurrentInventory")
            },
            {
                "name": "_Measures",
                "columns": [
                    {"name": "Placeholder", "dataType": "int64", "sourceColumn": "Placeholder", "isHidden": True}
                ],
                "measures": [
                    measure("Doanh thu thuần", "CALCULATE(SUM(FactSales[NetRevenue]), FactSales[Trạng thái đơn] = \"Completed\")", "#,0 \"₫\""),
                    measure("Giá vốn (COGS)", "CALCULATE(SUM(FactSales[COGS]), FactSales[Trạng thái đơn] = \"Completed\")", "#,0 \"₫\""),
                    measure("Lợi nhuận gộp", "CALCULATE(SUM(FactSales[GrossProfit]), FactSales[Trạng thái đơn] = \"Completed\")", "#,0 \"₫\""),
                    measure("Biên lợi nhuận %", "DIVIDE([Lợi nhuận gộp], [Doanh thu thuần], 0)", "0.0%"),
                    measure("Tổng giảm giá", "CALCULATE(SUM(FactSales[DiscountAmount]), FactSales[Trạng thái đơn] = \"Completed\")", "#,0 \"₫\""),
                    measure("Đơn hoàn tất", "CALCULATE(DISTINCTCOUNT(FactSales[OrderId]), FactSales[Trạng thái đơn] = \"Completed\")", "#,0"),
                    measure("Tổng đơn phát sinh", "DISTINCTCOUNT(FactSales[OrderId])", "#,0"),
                    measure("Đơn đã hủy", "CALCULATE(DISTINCTCOUNT(FactSales[OrderId]), FactSales[Trạng thái đơn] = \"Cancelled\")", "#,0"),
                    measure("Tỷ lệ hủy đơn %", "DIVIDE([Đơn đã hủy], [Tổng đơn phát sinh], 0)", "0.0%"),
                    measure("Giá trị đơn TB (AOV)", "DIVIDE([Doanh thu thuần], [Đơn hoàn tất], 0)", "#,0 \"₫\""),
                    measure("SL bán ra", "CALCULATE(SUM(FactSales[Quantity]), FactSales[Trạng thái đơn] = \"Completed\")", "#,0"),
                    measure("Giá trị nhập kho tổng", "SUM(FactCentralIntake[TotalCost])", "#,0 \"₫\""),
                    measure("SL nhập kho tổng", "SUM(FactCentralIntake[Quantity])", "#,0"),
                    measure("Giá trị cấp hàng CN", "SUM(FactBranchTransfer[TransferValue])", "#,0 \"₫\""),
                    measure("SL cấp hàng CN", "SUM(FactBranchTransfer[Quantity])", "#,0"),
                    measure("Tồn ghi sổ", "SUM(CurrentInventory[OnHandQty])", "#,0"),
                    measure("Tồn khả dụng", "SUM(CurrentInventory[AvailableQty])", "#,0"),
                    measure("Dòng cần bổ sung", "CALCULATE(COUNTROWS(CurrentInventory), CurrentInventory[Trạng thái tồn] IN {\"Red\", \"Yellow\"})", "#,0"),
                ],
                "partitions": [{
                    "name": "_Measures",
                    "mode": "import",
                    "source": {"type": "m", "expression": "let Source = #table({\"Placeholder\"}, {{1}}) in Source"}
                }]
            }
        ],
        "relationships": [
            {"name": "Sales_Date", "fromTable": "FactSales", "fromColumn": "DateKey", "toTable": "DimDate", "toColumn": "DateKey"},
            {"name": "Sales_Store", "fromTable": "FactSales", "fromColumn": "StoreKey", "toTable": "DimStore", "toColumn": "StoreKey"},
            {"name": "Sales_Product", "fromTable": "FactSales", "fromColumn": "ProductKey", "toTable": "DimProduct", "toColumn": "ProductKey"},
            {"name": "Sales_Customer", "fromTable": "FactSales", "fromColumn": "CustomerKey", "toTable": "DimCustomer", "toColumn": "CustomerKey"},
            {"name": "Sales_Employee", "fromTable": "FactSales", "fromColumn": "EmployeeKey", "toTable": "DimEmployee", "toColumn": "EmployeeKey"},

            {"name": "Intake_Date", "fromTable": "FactCentralIntake", "fromColumn": "DateKey", "toTable": "DimDate", "toColumn": "DateKey"},
            {"name": "Intake_Product", "fromTable": "FactCentralIntake", "fromColumn": "ProductKey", "toTable": "DimProduct", "toColumn": "ProductKey"},
            {"name": "Intake_Warehouse", "fromTable": "FactCentralIntake", "fromColumn": "WarehouseKey", "toTable": "DimWarehouse", "toColumn": "WarehouseKey"},
            {"name": "Intake_Employee", "fromTable": "FactCentralIntake", "fromColumn": "EmployeeKey", "toTable": "DimEmployee", "toColumn": "EmployeeKey"},

            {"name": "Transfer_Date", "fromTable": "FactBranchTransfer", "fromColumn": "DateKey", "toTable": "DimDate", "toColumn": "DateKey"},
            {"name": "Transfer_Product", "fromTable": "FactBranchTransfer", "fromColumn": "ProductKey", "toTable": "DimProduct", "toColumn": "ProductKey"},
            {"name": "Transfer_DestWh", "fromTable": "FactBranchTransfer", "fromColumn": "DestWarehouseKey", "toTable": "DimWarehouse", "toColumn": "WarehouseKey"},
            {"name": "Transfer_SourceWh", "fromTable": "FactBranchTransfer", "fromColumn": "SourceWarehouseKey", "toTable": "DimWarehouse", "toColumn": "WarehouseKey", "isActive": False},
            {"name": "Transfer_DestStore", "fromTable": "FactBranchTransfer", "fromColumn": "DestStoreKey", "toTable": "DimStore", "toColumn": "StoreKey"},
            {"name": "Transfer_Employee", "fromTable": "FactBranchTransfer", "fromColumn": "EmployeeKey", "toTable": "DimEmployee", "toColumn": "EmployeeKey"},

            {"name": "Inv_Warehouse", "fromTable": "CurrentInventory", "fromColumn": "WarehouseKey", "toTable": "DimWarehouse", "toColumn": "WarehouseKey"},
            {"name": "Inv_Store", "fromTable": "CurrentInventory", "fromColumn": "StoreKey", "toTable": "DimStore", "toColumn": "StoreKey"},
            {"name": "Inv_Product", "fromTable": "CurrentInventory", "fromColumn": "ProductKey", "toTable": "DimProduct", "toColumn": "ProductKey"},
        ]
    }
}

write_json(os.path.join(MODEL_DIR, "model.bim"), model_bim)


# 3. Helper builders for PBIR Visuals
def col_ref(entity, prop, display=None):
    return {
        "field": {"Column": {"Expression": {"SourceRef": {"Entity": entity}}, "Property": prop}},
        "queryRef": f"{entity}.{prop}",
        "displayName": display or prop
    }


def msr_ref(prop, display=None):
    return {
        "field": {"Measure": {"Expression": {"SourceRef": {"Entity": "_Measures"}}, "Property": prop}},
        "queryRef": f"_Measures.{prop}",
        "displayName": display or prop
    }


def visual_container(vid, x, y, w, h, z, vtype, query_state, title=None, sort_by=None):
    v = {
        "$schema": "https://developer.microsoft.com/json-schemas/fabric/item/report/definition/visualContainer/2.16.0/schema.json",
        "name": vid,
        "position": {"x": x, "y": y, "z": z, "width": w, "height": h, "tabOrder": z},
        "visual": {
            "visualType": vtype,
            "query": {"queryState": query_state}
        }
    }
    if sort_by:
        v["visual"]["query"]["sortDefinition"] = {"sort": [sort_by]}
    if title:
        v["visual"]["visualContainerObjects"] = {
            "title": [{"properties": {"show": {"expr": {"Literal": {"Value": "true"}}}, "text": {"expr": {"Literal": {"Value": f"'{title}'"}}}}}]
        }
    return v


def card(vid, x, y, w, h, z, measure_name, title=None):
    return visual_container(vid, x, y, w, h, z, "card", {"Values": {"projections": [msr_ref(measure_name)]}}, title=title)


def slicer(vid, x, y, w, h, z, entity, prop, title):
    return visual_container(vid, x, y, w, h, z, "slicer", {"Values": {"projections": [col_ref(entity, prop)]}}, title=title)


pages = [
    ("p01_overview", "1. Tổng quan điều hành"),
    ("p02_products", "2. Sản phẩm & Hành vi mua"),
    ("p03_customers", "3. Khách hàng & Nhân sự"),
    ("p04_supply", "4. Cung - Xuất - Tồn"),
]

write_json(os.path.join(PAGES_DIR, "pages.json"), {
    "$schema": "https://developer.microsoft.com/json-schemas/fabric/item/report/definition/pagesMetadata/1.1.0/schema.json",
    "pageOrder": [p[0] for p in pages],
    "activePageName": pages[0][0]
})

for pid, pname in pages:
    write_json(os.path.join(PAGES_DIR, pid, "page.json"), {
        "$schema": "https://developer.microsoft.com/json-schemas/fabric/item/report/definition/page/2.2.0/schema.json",
        "name": pid,
        "displayName": pname,
        "displayOption": "FitToPage",
        "width": 1280,
        "height": 720
    })


def save_visuals(pid, vlist):
    for idx, v in enumerate(vlist, start=1):
        vid = v["name"]
        write_json(os.path.join(PAGES_DIR, pid, "visuals", vid, "visual.json"), v)


# Page 1: Executive Overview
save_visuals("p01_overview", [
    slicer("p1v01", 16, 12, 220, 68, 1, "DimDate", "Năm", "Năm"),
    slicer("p1v02", 248, 12, 300, 68, 2, "DimStore", "Chi nhánh", "Chi nhánh"),
    slicer("p1v03", 560, 12, 240, 68, 3, "FactSales", "Kênh bán", "Kênh bán"),
    card("p1v04", 16, 92, 240, 100, 4, "Doanh thu thuần"),
    card("p1v05", 268, 92, 240, 100, 5, "Lợi nhuận gộp"),
    card("p1v06", 520, 92, 175, 100, 6, "Biên lợi nhuận %"),
    card("p1v07", 707, 92, 175, 100, 7, "Đơn hoàn tất"),
    card("p1v08", 894, 92, 195, 100, 8, "Giá trị đơn TB (AOV)"),
    card("p1v09", 1101, 92, 163, 100, 9, "Tỷ lệ hủy đơn %"),
    visual_container(
        "p1v10", 16, 206, 790, 498, 10, "lineChart",
        {"Category": {"projections": [col_ref("DimDate", "Năm-Tháng")]},
         "Y": {"projections": [msr_ref("Doanh thu thuần"), msr_ref("Lợi nhuận gộp")]}},
        title="Xu hướng Doanh thu thuần & Lợi nhuận gộp theo tháng",
        sort_by={"field": col_ref("DimDate", "Năm-Tháng")["field"], "direction": "Ascending"}
    ),
    visual_container(
        "p1v11", 820, 206, 444, 498, 11, "clusteredBarChart",
        {"Category": {"projections": [col_ref("DimStore", "Chi nhánh")]},
         "Y": {"projections": [msr_ref("Doanh thu thuần"), msr_ref("Lợi nhuận gộp")]}},
        title="So sánh Doanh thu & Lợi nhuận theo Chi nhánh",
        sort_by={"field": msr_ref("Doanh thu thuần")["field"], "direction": "Descending"}
    ),
])

# Page 2: Products & Buying Behavior
save_visuals("p02_products", [
    slicer("p2v01", 16, 12, 220, 68, 1, "DimDate", "Năm", "Năm"),
    slicer("p2v02", 248, 12, 320, 68, 2, "DimProduct", "Nhóm chính", "Nhóm sản phẩm"),
    slicer("p2v03", 580, 12, 280, 68, 3, "DimStore", "Chi nhánh", "Chi nhánh"),
    visual_container(
        "p2v04", 16, 92, 690, 300, 4, "clusteredBarChart",
        {"Category": {"projections": [col_ref("DimProduct", "Sản phẩm")]},
         "Y": {"projections": [msr_ref("Doanh thu thuần"), msr_ref("Lợi nhuận gộp")]}},
        title="Xếp hạng Sản phẩm theo Doanh thu & Lợi nhuận gộp",
        sort_by={"field": msr_ref("Doanh thu thuần")["field"], "direction": "Descending"}
    ),
    visual_container(
        "p2v05", 720, 92, 544, 300, 5, "donutChart",
        {"Category": {"projections": [col_ref("DimProduct", "Nhóm chính")]},
         "Y": {"projections": [msr_ref("Doanh thu thuần")]}},
        title="Cơ cấu Doanh thu theo Nhóm sản phẩm chính"
    ),
    visual_container(
        "p2v06", 16, 404, 690, 300, 6, "clusteredColumnChart",
        {"Category": {"projections": [col_ref("FactSales", "Giờ mua (VN)")]},
         "Y": {"projections": [msr_ref("Đơn hoàn tất")]}},
        title="Phân bổ đơn hàng theo Giờ cao điểm (7h - 21h)",
        sort_by={"field": col_ref("FactSales", "Giờ mua (VN)")["field"], "direction": "Ascending"}
    ),
    visual_container(
        "p2v07", 720, 404, 266, 300, 7, "donutChart",
        {"Category": {"projections": [col_ref("FactSales", "Kênh bán")]},
         "Y": {"projections": [msr_ref("Doanh thu thuần")]}},
        title="Tỷ trọng theo Kênh bán"
    ),
    visual_container(
        "p2v08", 998, 404, 266, 300, 8, "donutChart",
        {"Category": {"projections": [col_ref("FactSales", "Thanh toán")]},
         "Y": {"projections": [msr_ref("Doanh thu thuần")]}},
        title="Phương thức thanh toán"
    ),
])

# Page 3: Customers & Employees
save_visuals("p03_customers", [
    slicer("p3v01", 16, 12, 220, 68, 1, "DimDate", "Năm", "Năm"),
    slicer("p3v02", 248, 12, 300, 68, 2, "DimStore", "Chi nhánh", "Chi nhánh"),
    visual_container(
        "p3v03", 16, 92, 420, 290, 3, "donutChart",
        {"Category": {"projections": [col_ref("DimCustomer", "Khách lẻ")]},
         "Y": {"projections": [msr_ref("Doanh thu thuần")]}},
        title="Tỷ trọng Khách thành viên (False) vs Khách lẻ (True)"
    ),
    visual_container(
        "p3v04", 450, 92, 814, 290, 4, "tableEx",
        {"Values": {"projections": [
            col_ref("DimEmployee", "Nhân viên"),
            col_ref("DimStore", "Chi nhánh"),
            msr_ref("Đơn hoàn tất"),
            msr_ref("Doanh thu thuần"),
            msr_ref("Lợi nhuận gộp"),
            msr_ref("Biên lợi nhuận %")
        ]}},
        title="Hiệu suất bán hàng theo Nhân viên & Chi nhánh",
        sort_by={"field": msr_ref("Doanh thu thuần")["field"], "direction": "Descending"}
    ),
    visual_container(
        "p3v05", 16, 396, 1248, 308, 5, "tableEx",
        {"Values": {"projections": [
            col_ref("DimCustomer", "Mã khách hàng"),
            col_ref("DimCustomer", "Khách hàng"),
            msr_ref("Đơn hoàn tất"),
            msr_ref("Doanh thu thuần"),
            msr_ref("Giá trị đơn TB (AOV)")
        ]}},
        title="Xếp hạng Khách hàng theo Doanh thu & Tần suất mua",
        sort_by={"field": msr_ref("Doanh thu thuần")["field"], "direction": "Descending"}
    ),
])

# Page 4: Supply, Transfers & Inventory Alerts
save_visuals("p04_supply", [
    slicer("p4v01", 16, 12, 220, 68, 1, "DimWarehouse", "Loại kho", "Loại kho"),
    slicer("p4v02", 248, 12, 240, 68, 2, "CurrentInventory", "Trạng thái tồn", "Cảnh báo tồn"),
    slicer("p4v03", 500, 12, 280, 68, 3, "DimProduct", "Nhóm chính", "Nhóm sản phẩm"),
    card("p4v04", 16, 92, 255, 96, 4, "Giá trị nhập kho tổng"),
    card("p4v05", 283, 92, 255, 96, 5, "Giá trị cấp hàng CN"),
    card("p4v06", 550, 92, 230, 96, 6, "Tồn ghi sổ"),
    card("p4v07", 792, 92, 230, 96, 7, "Tồn khả dụng"),
    card("p4v08", 1034, 92, 230, 96, 8, "Dòng cần bổ sung"),
    visual_container(
        "p4v09", 16, 200, 620, 504, 9, "clusteredColumnChart",
        {"Category": {"projections": [col_ref("DimDate", "Năm-Tháng")]},
         "Y": {"projections": [msr_ref("SL nhập kho tổng"), msr_ref("SL cấp hàng CN"), msr_ref("SL bán ra")]}},
        title="Đối chiếu lưu lượng Nhập kho tổng - Cấp hàng CN - Bán ra",
        sort_by={"field": col_ref("DimDate", "Năm-Tháng")["field"], "direction": "Ascending"}
    ),
    visual_container(
        "p4v10", 650, 200, 614, 504, 10, "tableEx",
        {"Values": {"projections": [
            col_ref("DimWarehouse", "Tên kho"),
            col_ref("DimProduct", "SKU"),
            col_ref("DimProduct", "Sản phẩm"),
            msr_ref("Tồn ghi sổ"),
            msr_ref("Tồn khả dụng"),
            col_ref("CurrentInventory", "MinThreshold", "Ngưỡng thấp"),
            col_ref("CurrentInventory", "Trạng thái tồn")
        ]}},
        title="Danh sách tồn kho hiện tại & cảnh báo ngưỡng"
    ),
])

print("Generated Star Schema PBIP project at:", ROOT)
