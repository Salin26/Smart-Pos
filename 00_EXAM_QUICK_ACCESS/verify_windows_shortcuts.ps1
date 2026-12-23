<#
.SYNOPSIS
  Verifies all 70 shortcuts (symlinks and .cmd launchers) in 00_EXAM_QUICK_ACCESS on Windows 11.
.DESCRIPTION
  Checks Developer Mode / Administrator status, VS Code CLI availability, every symbolic link
  (ensuring it is a real SymbolicLink, relative, and resolves to the exact original project file/folder),
  and every .cmd launcher (ensuring target resolution, quoting, code.cmd discovery, and target existence).
  Read-only: does not modify any files.
#>

[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$QuickAccessRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$ProjectRoot = [System.IO.Path]::GetFullPath((Join-Path $QuickAccessRoot '..'))

$Manifest = @(
    [PSCustomObject]@{ Category = '01_BUTTON_AND_STYLING'; Sym = 'EDIT_ANIMATIONS_AND_ACCESS_DENIED.tsx'; Cmd = 'EDIT_ANIMATIONS_AND_ACCESS_DENIED.cmd'; WinTarget = '..\..\src\ui\motion.tsx'; PosixTarget = '../../src/ui/motion.tsx'; ProjectRel = 'src\ui\motion.tsx'; IsDir = $false }
    [PSCustomObject]@{ Category = '01_BUTTON_AND_STYLING'; Sym = 'EDIT_BUTTON_STYLES.tsx'; Cmd = 'EDIT_BUTTON_STYLES.cmd'; WinTarget = '..\..\src\ui\kit.tsx'; PosixTarget = '../../src/ui/kit.tsx'; ProjectRel = 'src\ui\kit.tsx'; IsDir = $false }
    [PSCustomObject]@{ Category = '01_BUTTON_AND_STYLING'; Sym = 'EDIT_GLOBAL_STYLES.css'; Cmd = 'EDIT_GLOBAL_STYLES.cmd'; WinTarget = '..\..\src\index.css'; PosixTarget = '../../src/index.css'; ProjectRel = 'src\index.css'; IsDir = $false }
    [PSCustomObject]@{ Category = '01_BUTTON_AND_STYLING'; Sym = 'EDIT_SIDEBAR_AND_NAV_STYLES.tsx'; Cmd = 'EDIT_SIDEBAR_AND_NAV_STYLES.cmd'; WinTarget = '..\..\src\App.tsx'; PosixTarget = '../../src/App.tsx'; ProjectRel = 'src\App.tsx'; IsDir = $false }
    [PSCustomObject]@{ Category = '02_INPUT_AND_FORMS'; Sym = 'EDIT_ADMIN_SALE_EDIT_FORM.tsx'; Cmd = 'EDIT_ADMIN_SALE_EDIT_FORM.cmd'; WinTarget = '..\..\src\pages\adminSales.tsx'; PosixTarget = '../../src/pages/adminSales.tsx'; ProjectRel = 'src\pages\adminSales.tsx'; IsDir = $false }
    [PSCustomObject]@{ Category = '02_INPUT_AND_FORMS'; Sym = 'EDIT_CREDIT_FORMS.tsx'; Cmd = 'EDIT_CREDIT_FORMS.cmd'; WinTarget = '..\..\src\pages\adminCredit.tsx'; PosixTarget = '../../src/pages/adminCredit.tsx'; ProjectRel = 'src\pages\adminCredit.tsx'; IsDir = $false }
    [PSCustomObject]@{ Category = '02_INPUT_AND_FORMS'; Sym = 'EDIT_CUSTOMER_FORMS.tsx'; Cmd = 'EDIT_CUSTOMER_FORMS.cmd'; WinTarget = '..\..\src\pages\customers.tsx'; PosixTarget = '../../src/pages/customers.tsx'; ProjectRel = 'src\pages\customers.tsx'; IsDir = $false }
    [PSCustomObject]@{ Category = '02_INPUT_AND_FORMS'; Sym = 'EDIT_EXPENSE_FORM.tsx'; Cmd = 'EDIT_EXPENSE_FORM.cmd'; WinTarget = '..\..\src\pages\money.tsx'; PosixTarget = '../../src/pages/money.tsx'; ProjectRel = 'src\pages\money.tsx'; IsDir = $false }
    [PSCustomObject]@{ Category = '02_INPUT_AND_FORMS'; Sym = 'EDIT_INVENTORY_FORMS.tsx'; Cmd = 'EDIT_INVENTORY_FORMS.cmd'; WinTarget = '..\..\src\pages\inventory.tsx'; PosixTarget = '../../src/pages/inventory.tsx'; ProjectRel = 'src\pages\inventory.tsx'; IsDir = $false }
    [PSCustomObject]@{ Category = '02_INPUT_AND_FORMS'; Sym = 'EDIT_LOGIN_FORMS.tsx'; Cmd = 'EDIT_LOGIN_FORMS.cmd'; WinTarget = '..\..\src\pages\authPortals.tsx'; PosixTarget = '../../src/pages/authPortals.tsx'; ProjectRel = 'src\pages\authPortals.tsx'; IsDir = $false }
    [PSCustomObject]@{ Category = '02_INPUT_AND_FORMS'; Sym = 'EDIT_POS_FORMS.tsx'; Cmd = 'EDIT_POS_FORMS.cmd'; WinTarget = '..\..\src\pages\pos.tsx'; PosixTarget = '../../src/pages/pos.tsx'; ProjectRel = 'src\pages\pos.tsx'; IsDir = $false }
    [PSCustomObject]@{ Category = '02_INPUT_AND_FORMS'; Sym = 'EDIT_PRODUCT_FORMS.tsx'; Cmd = 'EDIT_PRODUCT_FORMS.cmd'; WinTarget = '..\..\src\pages\products.tsx'; PosixTarget = '../../src/pages/products.tsx'; ProjectRel = 'src\pages\products.tsx'; IsDir = $false }
    [PSCustomObject]@{ Category = '02_INPUT_AND_FORMS'; Sym = 'EDIT_SHARED_INPUT_AND_FIELD.tsx'; Cmd = 'EDIT_SHARED_INPUT_AND_FIELD.cmd'; WinTarget = '..\..\src\ui\kit.tsx'; PosixTarget = '../../src/ui/kit.tsx'; ProjectRel = 'src\ui\kit.tsx'; IsDir = $false }
    [PSCustomObject]@{ Category = '02_INPUT_AND_FORMS'; Sym = 'EDIT_SUPPLIER_FORMS.tsx'; Cmd = 'EDIT_SUPPLIER_FORMS.cmd'; WinTarget = '..\..\src\pages\suppliers.tsx'; PosixTarget = '../../src/pages/suppliers.tsx'; ProjectRel = 'src\pages\suppliers.tsx'; IsDir = $false }
    [PSCustomObject]@{ Category = '02_INPUT_AND_FORMS'; Sym = 'EDIT_USERS_AND_SETTINGS_FORMS.tsx'; Cmd = 'EDIT_USERS_AND_SETTINGS_FORMS.cmd'; WinTarget = '..\..\src\pages\admin.tsx'; PosixTarget = '../../src/pages/admin.tsx'; ProjectRel = 'src\pages\admin.tsx'; IsDir = $false }
    [PSCustomObject]@{ Category = '03_TABLES'; Sym = 'EDIT_AUDIT_LOG_TABLE.tsx'; Cmd = 'EDIT_AUDIT_LOG_TABLE.cmd'; WinTarget = '..\..\src\pages\adminAuditLog.tsx'; PosixTarget = '../../src/pages/adminAuditLog.tsx'; ProjectRel = 'src\pages\adminAuditLog.tsx'; IsDir = $false }
    [PSCustomObject]@{ Category = '03_TABLES'; Sym = 'EDIT_CREDIT_TABLES.tsx'; Cmd = 'EDIT_CREDIT_TABLES.cmd'; WinTarget = '..\..\src\pages\adminCredit.tsx'; PosixTarget = '../../src/pages/adminCredit.tsx'; ProjectRel = 'src\pages\adminCredit.tsx'; IsDir = $false }
    [PSCustomObject]@{ Category = '03_TABLES'; Sym = 'EDIT_CUSTOMERS_TABLE.tsx'; Cmd = 'EDIT_CUSTOMERS_TABLE.cmd'; WinTarget = '..\..\src\pages\customers.tsx'; PosixTarget = '../../src/pages/customers.tsx'; ProjectRel = 'src\pages\customers.tsx'; IsDir = $false }
    [PSCustomObject]@{ Category = '03_TABLES'; Sym = 'EDIT_EXPENSES_TABLE.tsx'; Cmd = 'EDIT_EXPENSES_TABLE.cmd'; WinTarget = '..\..\src\pages\money.tsx'; PosixTarget = '../../src/pages/money.tsx'; ProjectRel = 'src\pages\money.tsx'; IsDir = $false }
    [PSCustomObject]@{ Category = '03_TABLES'; Sym = 'EDIT_GLOBAL_TABLE_STYLES.css'; Cmd = 'EDIT_GLOBAL_TABLE_STYLES.cmd'; WinTarget = '..\..\src\index.css'; PosixTarget = '../../src/index.css'; ProjectRel = 'src\index.css'; IsDir = $false }
    [PSCustomObject]@{ Category = '03_TABLES'; Sym = 'EDIT_INVENTORY_TABLE.tsx'; Cmd = 'EDIT_INVENTORY_TABLE.cmd'; WinTarget = '..\..\src\pages\inventory.tsx'; PosixTarget = '../../src/pages/inventory.tsx'; ProjectRel = 'src\pages\inventory.tsx'; IsDir = $false }
    [PSCustomObject]@{ Category = '03_TABLES'; Sym = 'EDIT_PRODUCTS_TABLE.tsx'; Cmd = 'EDIT_PRODUCTS_TABLE.cmd'; WinTarget = '..\..\src\pages\products.tsx'; PosixTarget = '../../src/pages/products.tsx'; ProjectRel = 'src\pages\products.tsx'; IsDir = $false }
    [PSCustomObject]@{ Category = '03_TABLES'; Sym = 'EDIT_REPORTS_TABLE.tsx'; Cmd = 'EDIT_REPORTS_TABLE.cmd'; WinTarget = '..\..\src\pages\reports.tsx'; PosixTarget = '../../src/pages/reports.tsx'; ProjectRel = 'src\pages\reports.tsx'; IsDir = $false }
    [PSCustomObject]@{ Category = '03_TABLES'; Sym = 'EDIT_SALES_TABLE.tsx'; Cmd = 'EDIT_SALES_TABLE.cmd'; WinTarget = '..\..\src\pages\sales.tsx'; PosixTarget = '../../src/pages/sales.tsx'; ProjectRel = 'src\pages\sales.tsx'; IsDir = $false }
    [PSCustomObject]@{ Category = '03_TABLES'; Sym = 'EDIT_SUPPLIERS_TABLE.tsx'; Cmd = 'EDIT_SUPPLIERS_TABLE.cmd'; WinTarget = '..\..\src\pages\suppliers.tsx'; PosixTarget = '../../src/pages/suppliers.tsx'; ProjectRel = 'src\pages\suppliers.tsx'; IsDir = $false }
    [PSCustomObject]@{ Category = '03_TABLES'; Sym = 'EDIT_USERS_AND_BACKUPS_TABLES.tsx'; Cmd = 'EDIT_USERS_AND_BACKUPS_TABLES.cmd'; WinTarget = '..\..\src\pages\admin.tsx'; PosixTarget = '../../src/pages/admin.tsx'; ProjectRel = 'src\pages\admin.tsx'; IsDir = $false }
    [PSCustomObject]@{ Category = '04_CALCULATIONS'; Sym = 'EDIT_BACKEND_BAKI_MATH.ts'; Cmd = 'EDIT_BACKEND_BAKI_MATH.cmd'; WinTarget = '..\..\server\routes\customersBaki.ts'; PosixTarget = '../../server/routes/customersBaki.ts'; ProjectRel = 'server\routes\customersBaki.ts'; IsDir = $false }
    [PSCustomObject]@{ Category = '04_CALCULATIONS'; Sym = 'EDIT_BACKEND_PURCHASE_MATH.ts'; Cmd = 'EDIT_BACKEND_PURCHASE_MATH.cmd'; WinTarget = '..\..\server\routes\suppliersPurchases.ts'; PosixTarget = '../../server/routes/suppliersPurchases.ts'; ProjectRel = 'server\routes\suppliersPurchases.ts'; IsDir = $false }
    [PSCustomObject]@{ Category = '04_CALCULATIONS'; Sym = 'EDIT_BACKEND_REPORT_MATH.ts'; Cmd = 'EDIT_BACKEND_REPORT_MATH.cmd'; WinTarget = '..\..\server\routes\financeReports.ts'; PosixTarget = '../../server/routes/financeReports.ts'; ProjectRel = 'server\routes\financeReports.ts'; IsDir = $false }
    [PSCustomObject]@{ Category = '04_CALCULATIONS'; Sym = 'EDIT_BACKEND_SALES_MATH.ts'; Cmd = 'EDIT_BACKEND_SALES_MATH.cmd'; WinTarget = '..\..\server\routes\salesReturns.ts'; PosixTarget = '../../server/routes/salesReturns.ts'; ProjectRel = 'server\routes\salesReturns.ts'; IsDir = $false }
    [PSCustomObject]@{ Category = '04_CALCULATIONS'; Sym = 'EDIT_FORMAT_AND_ROUND_HELPERS.ts'; Cmd = 'EDIT_FORMAT_AND_ROUND_HELPERS.cmd'; WinTarget = '..\..\src\lib\util.ts'; PosixTarget = '../../src/lib/util.ts'; ProjectRel = 'src\lib\util.ts'; IsDir = $false }
    [PSCustomObject]@{ Category = '04_CALCULATIONS'; Sym = 'EDIT_MONEY_HELPERS.ts'; Cmd = 'EDIT_MONEY_HELPERS.cmd'; WinTarget = '..\..\server\money.ts'; PosixTarget = '../../server/money.ts'; ProjectRel = 'server\money.ts'; IsDir = $false }
    [PSCustomObject]@{ Category = '04_CALCULATIONS'; Sym = 'EDIT_POS_CALCULATIONS.tsx'; Cmd = 'EDIT_POS_CALCULATIONS.cmd'; WinTarget = '..\..\src\pages\pos.tsx'; PosixTarget = '../../src/pages/pos.tsx'; ProjectRel = 'src\pages\pos.tsx'; IsDir = $false }
    [PSCustomObject]@{ Category = '04_CALCULATIONS'; Sym = 'EDIT_TYPES_AND_MONEY_DISPLAY.ts'; Cmd = 'EDIT_TYPES_AND_MONEY_DISPLAY.cmd'; WinTarget = '..\..\src\lib\types.ts'; PosixTarget = '../../src/lib/types.ts'; ProjectRel = 'src\lib\types.ts'; IsDir = $false }
    [PSCustomObject]@{ Category = '05_VALIDATION_AND_ERRORS'; Sym = 'EDIT_API_ERROR_HANDLER.ts'; Cmd = 'EDIT_API_ERROR_HANDLER.cmd'; WinTarget = '..\..\src\lib\api.ts'; PosixTarget = '../../src/lib/api.ts'; ProjectRel = 'src\lib\api.ts'; IsDir = $false }
    [PSCustomObject]@{ Category = '05_VALIDATION_AND_ERRORS'; Sym = 'EDIT_INLINE_FIELD_ERRORS.tsx'; Cmd = 'EDIT_INLINE_FIELD_ERRORS.cmd'; WinTarget = '..\..\src\ui\kit.tsx'; PosixTarget = '../../src/ui/kit.tsx'; ProjectRel = 'src\ui\kit.tsx'; IsDir = $false }
    [PSCustomObject]@{ Category = '05_VALIDATION_AND_ERRORS'; Sym = 'EDIT_LOGIN_ZOD_VALIDATION.tsx'; Cmd = 'EDIT_LOGIN_ZOD_VALIDATION.cmd'; WinTarget = '..\..\src\pages\authPortals.tsx'; PosixTarget = '../../src/pages/authPortals.tsx'; ProjectRel = 'src\pages\authPortals.tsx'; IsDir = $false }
    [PSCustomObject]@{ Category = '05_VALIDATION_AND_ERRORS'; Sym = 'EDIT_POS_VALIDATION.tsx'; Cmd = 'EDIT_POS_VALIDATION.cmd'; WinTarget = '..\..\src\pages\pos.tsx'; PosixTarget = '../../src/pages/pos.tsx'; ProjectRel = 'src\pages\pos.tsx'; IsDir = $false }
    [PSCustomObject]@{ Category = '05_VALIDATION_AND_ERRORS'; Sym = 'EDIT_PRODUCT_VALIDATION.tsx'; Cmd = 'EDIT_PRODUCT_VALIDATION.cmd'; WinTarget = '..\..\src\pages\products.tsx'; PosixTarget = '../../src/pages/products.tsx'; ProjectRel = 'src\pages\products.tsx'; IsDir = $false }
    [PSCustomObject]@{ Category = '05_VALIDATION_AND_ERRORS'; Sym = 'EDIT_SALES_VALIDATION.tsx'; Cmd = 'EDIT_SALES_VALIDATION.cmd'; WinTarget = '..\..\src\pages\sales.tsx'; PosixTarget = '../../src/pages/sales.tsx'; ProjectRel = 'src\pages\sales.tsx'; IsDir = $false }
    [PSCustomObject]@{ Category = '05_VALIDATION_AND_ERRORS'; Sym = 'EDIT_TOASTS_AND_OVERRIDE_MODAL.tsx'; Cmd = 'EDIT_TOASTS_AND_OVERRIDE_MODAL.cmd'; WinTarget = '..\..\src\ctx.tsx'; PosixTarget = '../../src/ctx.tsx'; ProjectRel = 'src\ctx.tsx'; IsDir = $false }
    [PSCustomObject]@{ Category = '05_VALIDATION_AND_ERRORS'; Sym = 'OPEN_BACKEND_ROUTES_FOLDER'; Cmd = 'OPEN_BACKEND_ROUTES_FOLDER.cmd'; WinTarget = '..\..\server\routes'; PosixTarget = '../../server/routes'; ProjectRel = 'server\routes'; IsDir = $true }
    [PSCustomObject]@{ Category = '06_FRONTEND_COMPONENTS'; Sym = 'EDIT_ADMIN_DASHBOARD.tsx'; Cmd = 'EDIT_ADMIN_DASHBOARD.cmd'; WinTarget = '..\..\src\pages\adminDashboard.tsx'; PosixTarget = '../../src/pages/adminDashboard.tsx'; ProjectRel = 'src\pages\adminDashboard.tsx'; IsDir = $false }
    [PSCustomObject]@{ Category = '06_FRONTEND_COMPONENTS'; Sym = 'EDIT_APP_CONTEXT.tsx'; Cmd = 'EDIT_APP_CONTEXT.cmd'; WinTarget = '..\..\src\ctx.tsx'; PosixTarget = '../../src/ctx.tsx'; ProjectRel = 'src\ctx.tsx'; IsDir = $false }
    [PSCustomObject]@{ Category = '06_FRONTEND_COMPONENTS'; Sym = 'EDIT_APP_SHELL_AND_ROUTES.tsx'; Cmd = 'EDIT_APP_SHELL_AND_ROUTES.cmd'; WinTarget = '..\..\src\App.tsx'; PosixTarget = '../../src/App.tsx'; ProjectRel = 'src\App.tsx'; IsDir = $false }
    [PSCustomObject]@{ Category = '06_FRONTEND_COMPONENTS'; Sym = 'EDIT_IMAGE_FALLBACK_HELPER.ts'; Cmd = 'EDIT_IMAGE_FALLBACK_HELPER.cmd'; WinTarget = '..\..\src\lib\productImageFallback.ts'; PosixTarget = '../../src/lib/productImageFallback.ts'; ProjectRel = 'src\lib\productImageFallback.ts'; IsDir = $false }
    [PSCustomObject]@{ Category = '06_FRONTEND_COMPONENTS'; Sym = 'EDIT_INVOICE_MODAL.tsx'; Cmd = 'EDIT_INVOICE_MODAL.cmd'; WinTarget = '..\..\src\pages\invoice.tsx'; PosixTarget = '../../src/pages/invoice.tsx'; ProjectRel = 'src\pages\invoice.tsx'; IsDir = $false }
    [PSCustomObject]@{ Category = '06_FRONTEND_COMPONENTS'; Sym = 'EDIT_MOTION_COMPONENTS.tsx'; Cmd = 'EDIT_MOTION_COMPONENTS.cmd'; WinTarget = '..\..\src\ui\motion.tsx'; PosixTarget = '../../src/ui/motion.tsx'; ProjectRel = 'src\ui\motion.tsx'; IsDir = $false }
    [PSCustomObject]@{ Category = '06_FRONTEND_COMPONENTS'; Sym = 'EDIT_OWNER_DASHBOARD.tsx'; Cmd = 'EDIT_OWNER_DASHBOARD.cmd'; WinTarget = '..\..\src\pages\ownerDashboard.tsx'; PosixTarget = '../../src/pages/ownerDashboard.tsx'; ProjectRel = 'src\pages\ownerDashboard.tsx'; IsDir = $false }
    [PSCustomObject]@{ Category = '06_FRONTEND_COMPONENTS'; Sym = 'EDIT_PRODUCT_IMAGE_COMPONENT.tsx'; Cmd = 'EDIT_PRODUCT_IMAGE_COMPONENT.cmd'; WinTarget = '..\..\src\components\ProductImage.tsx'; PosixTarget = '../../src/components/ProductImage.tsx'; ProjectRel = 'src\components\ProductImage.tsx'; IsDir = $false }
    [PSCustomObject]@{ Category = '06_FRONTEND_COMPONENTS'; Sym = 'EDIT_STAFF_DASHBOARD.tsx'; Cmd = 'EDIT_STAFF_DASHBOARD.cmd'; WinTarget = '..\..\src\pages\dashboard.tsx'; PosixTarget = '../../src/pages/dashboard.tsx'; ProjectRel = 'src\pages\dashboard.tsx'; IsDir = $false }
    [PSCustomObject]@{ Category = '06_FRONTEND_COMPONENTS'; Sym = 'EDIT_UI_KIT_COMPONENTS.tsx'; Cmd = 'EDIT_UI_KIT_COMPONENTS.cmd'; WinTarget = '..\..\src\ui\kit.tsx'; PosixTarget = '../../src/ui/kit.tsx'; ProjectRel = 'src\ui\kit.tsx'; IsDir = $false }
    [PSCustomObject]@{ Category = '07_BACKEND_AND_API'; Sym = 'EDIT_API_CLIENT.ts'; Cmd = 'EDIT_API_CLIENT.cmd'; WinTarget = '..\..\src\lib\api.ts'; PosixTarget = '../../src/lib/api.ts'; ProjectRel = 'src\lib\api.ts'; IsDir = $false }
    [PSCustomObject]@{ Category = '07_BACKEND_AND_API'; Sym = 'EDIT_BACKEND_AUTH_HELPERS.ts'; Cmd = 'EDIT_BACKEND_AUTH_HELPERS.cmd'; WinTarget = '..\..\server\auth.ts'; PosixTarget = '../../server/auth.ts'; ProjectRel = 'server\auth.ts'; IsDir = $false }
    [PSCustomObject]@{ Category = '07_BACKEND_AND_API'; Sym = 'EDIT_BACKEND_MONEY_HELPERS.ts'; Cmd = 'EDIT_BACKEND_MONEY_HELPERS.cmd'; WinTarget = '..\..\server\money.ts'; PosixTarget = '../../server/money.ts'; ProjectRel = 'server\money.ts'; IsDir = $false }
    [PSCustomObject]@{ Category = '07_BACKEND_AND_API'; Sym = 'EDIT_PRODUCT_IMAGE_SERVICE.ts'; Cmd = 'EDIT_PRODUCT_IMAGE_SERVICE.cmd'; WinTarget = '..\..\server\services\productImages.ts'; PosixTarget = '../../server/services/productImages.ts'; ProjectRel = 'server\services\productImages.ts'; IsDir = $false }
    [PSCustomObject]@{ Category = '07_BACKEND_AND_API'; Sym = 'EDIT_ROUTE_ADMIN_BACKUP.ts'; Cmd = 'EDIT_ROUTE_ADMIN_BACKUP.cmd'; WinTarget = '..\..\server\routes\adminMigrationBackup.ts'; PosixTarget = '../../server/routes/adminMigrationBackup.ts'; ProjectRel = 'server\routes\adminMigrationBackup.ts'; IsDir = $false }
    [PSCustomObject]@{ Category = '07_BACKEND_AND_API'; Sym = 'EDIT_ROUTE_AUTH.ts'; Cmd = 'EDIT_ROUTE_AUTH.cmd'; WinTarget = '..\..\server\routes\auth.ts'; PosixTarget = '../../server/routes/auth.ts'; ProjectRel = 'server\routes\auth.ts'; IsDir = $false }
    [PSCustomObject]@{ Category = '07_BACKEND_AND_API'; Sym = 'EDIT_ROUTE_CATALOG.ts'; Cmd = 'EDIT_ROUTE_CATALOG.cmd'; WinTarget = '..\..\server\routes\catalog.ts'; PosixTarget = '../../server/routes/catalog.ts'; ProjectRel = 'server\routes\catalog.ts'; IsDir = $false }
    [PSCustomObject]@{ Category = '07_BACKEND_AND_API'; Sym = 'EDIT_ROUTE_CUSTOMERS_BAKI.ts'; Cmd = 'EDIT_ROUTE_CUSTOMERS_BAKI.cmd'; WinTarget = '..\..\server\routes\customersBaki.ts'; PosixTarget = '../../server/routes/customersBaki.ts'; ProjectRel = 'server\routes\customersBaki.ts'; IsDir = $false }
    [PSCustomObject]@{ Category = '07_BACKEND_AND_API'; Sym = 'EDIT_ROUTE_FINANCE_REPORTS.ts'; Cmd = 'EDIT_ROUTE_FINANCE_REPORTS.cmd'; WinTarget = '..\..\server\routes\financeReports.ts'; PosixTarget = '../../server/routes/financeReports.ts'; ProjectRel = 'server\routes\financeReports.ts'; IsDir = $false }
    [PSCustomObject]@{ Category = '07_BACKEND_AND_API'; Sym = 'EDIT_ROUTE_SALES_RETURNS.ts'; Cmd = 'EDIT_ROUTE_SALES_RETURNS.cmd'; WinTarget = '..\..\server\routes\salesReturns.ts'; PosixTarget = '../../server/routes/salesReturns.ts'; ProjectRel = 'server\routes\salesReturns.ts'; IsDir = $false }
    [PSCustomObject]@{ Category = '07_BACKEND_AND_API'; Sym = 'EDIT_ROUTE_SUPPLIERS_PURCHASES.ts'; Cmd = 'EDIT_ROUTE_SUPPLIERS_PURCHASES.cmd'; WinTarget = '..\..\server\routes\suppliersPurchases.ts'; PosixTarget = '../../server/routes/suppliersPurchases.ts'; ProjectRel = 'server\routes\suppliersPurchases.ts'; IsDir = $false }
    [PSCustomObject]@{ Category = '07_BACKEND_AND_API'; Sym = 'EDIT_SERVER_ENTRY.ts'; Cmd = 'EDIT_SERVER_ENTRY.cmd'; WinTarget = '..\..\server.ts'; PosixTarget = '../../server.ts'; ProjectRel = 'server.ts'; IsDir = $false }
    [PSCustomObject]@{ Category = '07_BACKEND_AND_API'; Sym = 'EDIT_SHARED_TYPES.ts'; Cmd = 'EDIT_SHARED_TYPES.cmd'; WinTarget = '..\..\src\lib\types.ts'; PosixTarget = '../../src/lib/types.ts'; ProjectRel = 'src\lib\types.ts'; IsDir = $false }
    [PSCustomObject]@{ Category = '08_DATABASE_AND_SAFETY'; Sym = 'EDIT_CLI_BACKUP_SCRIPT.ts'; Cmd = 'EDIT_CLI_BACKUP_SCRIPT.cmd'; WinTarget = '..\..\server\cli-backup.ts'; PosixTarget = '../../server/cli-backup.ts'; ProjectRel = 'server\cli-backup.ts'; IsDir = $false }
    [PSCustomObject]@{ Category = '08_DATABASE_AND_SAFETY'; Sym = 'EDIT_DB_HELPER.ts'; Cmd = 'EDIT_DB_HELPER.cmd'; WinTarget = '..\..\server\db.ts'; PosixTarget = '../../server/db.ts'; ProjectRel = 'server\db.ts'; IsDir = $false }
    [PSCustomObject]@{ Category = '08_DATABASE_AND_SAFETY'; Sym = 'EDIT_PRISMA_SCHEMA.prisma'; Cmd = 'EDIT_PRISMA_SCHEMA.cmd'; WinTarget = '..\..\prisma\schema.prisma'; PosixTarget = '../../prisma/schema.prisma'; ProjectRel = 'prisma\schema.prisma'; IsDir = $false }
    [PSCustomObject]@{ Category = '08_DATABASE_AND_SAFETY'; Sym = 'VIEW_DEPLOYMENT_GUIDE.md'; Cmd = 'VIEW_DEPLOYMENT_GUIDE.cmd'; WinTarget = '..\..\DEPLOYMENT.md'; PosixTarget = '../../DEPLOYMENT.md'; ProjectRel = 'DEPLOYMENT.md'; IsDir = $false }
    [PSCustomObject]@{ Category = '08_DATABASE_AND_SAFETY'; Sym = 'VIEW_MIGRATIONS_READONLY'; Cmd = 'VIEW_MIGRATIONS_READONLY.cmd'; WinTarget = '..\..\prisma\migrations'; PosixTarget = '../../prisma/migrations'; ProjectRel = 'prisma\migrations'; IsDir = $true }
)

function Get-NormalizedFullPath([string]$PathValue) {
    return [System.IO.Path]::GetFullPath($PathValue).TrimEnd('\', '/')
}

function Test-IsAdmin {
    $identity = [Security.Principal.WindowsIdentity]::GetCurrent()
    $principal = New-Object Security.Principal.WindowsPrincipal($identity)
    return $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
}

function Test-DeveloperMode {
    try {
        $key = 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\AppModelUnlock'
        $val = (Get-ItemProperty -Path $key -Name 'AllowDevelopmentWithoutDevLicense' -ErrorAction Stop).AllowDevelopmentWithoutDevLicense
        return ($val -eq 1)
    } catch {
        return $false
    }
}

function Find-VsCodeCli {
    $candidates = @()
    $cmdObj = Get-Command 'code.cmd' -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($cmdObj) { $candidates += $cmdObj.Source }
    if ($env:LOCALAPPDATA) { $candidates += (Join-Path $env:LOCALAPPDATA 'Programs\Microsoft VS Code\bin\code.cmd') }
    if ($env:ProgramFiles) { $candidates += (Join-Path $env:ProgramFiles 'Microsoft VS Code\bin\code.cmd') }
    $pf86 = ${env:ProgramFiles(x86)}
    if ($pf86) { $candidates += (Join-Path $pf86 'Microsoft VS Code\bin\code.cmd') }
    $exeObj = Get-Command 'code.exe' -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($exeObj) { $candidates += $exeObj.Source }
    foreach ($c in $candidates) {
        if ($c -and (Test-Path -LiteralPath $c)) { return $c }
    }
    return $null
}

Write-Host '==========================================================' -ForegroundColor Cyan
Write-Host ' Smart POS - 00_EXAM_QUICK_ACCESS Windows 11 Verification ' -ForegroundColor Cyan
Write-Host '==========================================================' -ForegroundColor Cyan
Write-Host "Project Root     : $ProjectRoot"
Write-Host "Quick Access Dir : $QuickAccessRoot"
Write-Host "Total Expected   : $($Manifest.Count) symlink + .cmd pairs"

$isAdmin = Test-IsAdmin
$devMode = Test-DeveloperMode
$codeCli = Find-VsCodeCli

Write-Host ("Developer Mode   : {0}" -f $(if ($devMode) { 'ENABLED' } else { 'NOT ENABLED' })) -ForegroundColor $(if ($devMode) { 'Green' } else { 'Yellow' })
Write-Host ("Elevated (Admin) : {0}" -f $(if ($isAdmin) { 'YES' } else { 'NO' })) -ForegroundColor $(if ($isAdmin) { 'Green' } else { 'Yellow' })
if (-not $devMode -and -not $isAdmin) {
    Write-Host '[WARN] Creating or repairing symlinks requires Developer Mode OR Run as Administrator.' -ForegroundColor Yellow
}
if ($codeCli) {
    Write-Host "VS Code CLI      : FOUND ($codeCli)" -ForegroundColor Green
} else {
    Write-Host '[WARN] VS Code CLI (code.cmd) NOT FOUND in PATH or standard install folders.' -ForegroundColor Yellow
    Write-Host '       Fix: In VS Code, press Ctrl+Shift+P -> Shell Command: Install code command in PATH' -ForegroundColor Yellow
}
Write-Host ''

$results = @()
$symPass = 0; $symFail = 0
$cmdPass = 0; $cmdFail = 0

foreach ($e in $Manifest) {
    $catDir = Join-Path $QuickAccessRoot $e.Category
    $symPath = Join-Path $catDir $e.Sym
    $cmdPath = Join-Path $catDir $e.Cmd
    $expectedFull = Get-NormalizedFullPath (Join-Path $ProjectRoot $e.ProjectRel)

    $origExists = Test-Path -LiteralPath $expectedFull

    $symStatus = 'PASS'
    $symNote = 'OK'
    if (-not $origExists) {
        $symStatus = 'FAIL'
        $symNote = "Original target missing: $expectedFull"
    } elseif (-not (Test-Path -LiteralPath $symPath)) {
        $symStatus = 'FAIL'
        $symNote = 'Symlink missing'
    } else {
        $item = Get-Item -LiteralPath $symPath -Force
        if ($item.LinkType -ne 'SymbolicLink') {
            $symStatus = 'FAIL'
            if ($item.PSIsContainer) {
                $symNote = 'Not a SymbolicLink (directory copy or junction)'
            } else {
                $symNote = 'Not a SymbolicLink (possible ZIP-flattened text stub or copied file)'
            }
        } else {
            $rawTargets = @($item.Target)
            $rawTarget = if ($rawTargets.Count -gt 0) { [string]$rawTargets[0] } else { '' }
            if ([string]::IsNullOrWhiteSpace($rawTarget)) {
                $symStatus = 'FAIL'
                $symNote = 'SymbolicLink has empty Target'
            } else {
                $isRelative = -not [System.IO.Path]::IsPathRooted($rawTarget)
                $resolvedTarget = if ($isRelative) {
                    Get-NormalizedFullPath (Join-Path $catDir $rawTarget)
                } else {
                    Get-NormalizedFullPath $rawTarget
                }
                if (-not $isRelative) {
                    $symStatus = 'FAIL'
                    $symNote = "Target is absolute instead of relative: $rawTarget"
                } elseif ($resolvedTarget -ine $expectedFull) {
                    $symStatus = 'FAIL'
                    $symNote = "Resolved mismatch: got $resolvedTarget, expected $expectedFull"
                } elseif ($e.IsDir -and -not $item.PSIsContainer) {
                    $symStatus = 'FAIL'
                    $symNote = 'Expected directory symlink but item is a file'
                } elseif (-not $e.IsDir -and $item.PSIsContainer) {
                    $symStatus = 'FAIL'
                    $symNote = 'Expected file symlink but item is a directory'
                }
            }
        }
    }
    if ($symStatus -eq 'PASS') { $symPass++ } else { $symFail++ }

    $cmdStatus = 'PASS'
    $cmdNote = 'OK'
    if (-not (Test-Path -LiteralPath $cmdPath)) {
        $cmdStatus = 'FAIL'
        $cmdNote = 'Launcher .cmd missing'
    } else {
        $content = Get-Content -LiteralPath $cmdPath -Raw
        $m = [regex]::Match($content, '(?m)^set "RAW_TARGET=%~dp0(.+)"\s*$')
        if (-not $m.Success) {
            $cmdStatus = 'FAIL'
            $cmdNote = 'Missing quoted RAW_TARGET=%~dp0... line'
        } else {
            $cmdRel = $m.Groups[1].Value.Trim()
            $cmdResolved = Get-NormalizedFullPath (Join-Path $catDir $cmdRel)
            if ($cmdResolved -ine $expectedFull) {
                $cmdStatus = 'FAIL'
                $cmdNote = "CMD resolves to $cmdResolved, expected $expectedFull"
            } elseif (-not (Test-Path -LiteralPath $cmdResolved)) {
                $cmdStatus = 'FAIL'
                $cmdNote = "CMD target does not exist: $cmdResolved"
            } elseif ($content -notmatch 'where code\.cmd') {
                $cmdStatus = 'FAIL'
                $cmdNote = 'Missing where code.cmd detection'
            } elseif ($content -notmatch 'call "%CODE_BIN%"') {
                $cmdStatus = 'FAIL'
                $cmdNote = 'Missing quoted call "%CODE_BIN%" invocation'
            }
        }
    }
    if ($cmdStatus -eq 'PASS') { $cmdPass++ } else { $cmdFail++ }

    $results += [PSCustomObject]@{
        Category = $e.Category
        Shortcut = $e.Sym
        Symlink  = $symStatus
        Launcher = $cmdStatus
        Target   = $e.ProjectRel
        Details  = if ($symStatus -ne 'PASS' -or $cmdStatus -ne 'PASS') { "SYM: $symNote | CMD: $cmdNote" } else { 'OK' }
    }
}

$failures = $results | Where-Object { $_.Symlink -ne 'PASS' -or $_.Launcher -ne 'PASS' }
if ($failures.Count -gt 0) {
    Write-Host 'Failures detected:' -ForegroundColor Red
    $failures | Format-Table -AutoSize -Wrap Category, Shortcut, Symlink, Launcher, Details
} else {
    Write-Host 'All 70 symlinks and 70 .cmd launchers resolved to the exact original project files/folders.' -ForegroundColor Green
}

$allowedExt = @('.cmd', '.md', '.ps1')
$strayFiles = @()
Get-ChildItem -LiteralPath $QuickAccessRoot -Recurse -Force | Where-Object { -not $_.PSIsContainer } | ForEach-Object {
    if ($_.LinkType -ne 'SymbolicLink' -and ($allowedExt -notcontains $_.Extension.ToLowerInvariant())) {
        $strayFiles += $_.FullName
    }
}
if ($strayFiles.Count -gt 0) {
    Write-Host ""
    Write-Host "[WARN] Non-symlink source/other files found inside 00_EXAM_QUICK_ACCESS: $($strayFiles.Count)" -ForegroundColor Yellow
    $strayFiles | Select-Object -First 20 | ForEach-Object { Write-Host "  - $_" -ForegroundColor Yellow }
}

Write-Host ''
Write-Host 'Summary:' -ForegroundColor Cyan
Write-Host ("  Symlinks  : {0} PASS / {1} FAIL" -f $symPass, $symFail) -ForegroundColor $(if ($symFail -eq 0) { 'Green' } else { 'Red' })
Write-Host ("  Launchers : {0} PASS / {1} FAIL" -f $cmdPass, $cmdFail) -ForegroundColor $(if ($cmdFail -eq 0) { 'Green' } else { 'Red' })
Write-Host ("  VS Code   : {0}" -f $(if ($codeCli) { 'READY' } else { 'MISSING CLI' })) -ForegroundColor $(if ($codeCli) { 'Green' } else { 'Yellow' })

if ($symFail -gt 0) {
    Write-Host ''
    Write-Host 'Tip: If symlinks were flattened by a ZIP extractor, enable Developer Mode (or run as Admin) and execute:' -ForegroundColor Yellow
    Write-Host '  .\00_EXAM_QUICK_ACCESS\repair_windows_symlinks.ps1' -ForegroundColor Yellow
}

if ($symFail -gt 0 -or $cmdFail -gt 0) {
    exit 1
}
if (-not $codeCli) {
    exit 2
}
exit 0
