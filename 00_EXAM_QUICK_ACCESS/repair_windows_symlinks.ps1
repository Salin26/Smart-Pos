<#
.SYNOPSIS
  Recreates relative NTFS symbolic links for all 70 shortcuts in 00_EXAM_QUICK_ACCESS on Windows 11.
.DESCRIPTION
  Use ONLY if a ZIP extractor or non-symlink copy flattened symlinks into small text stub files.
  Requires Windows Developer Mode OR an elevated (Run as Administrator) PowerShell session.
  NEVER copies source code and refuses to overwrite a non-stub regular file or directory.
.PARAMETER DryRun
  Preview what would be created or repaired without making any changes.
#>

[CmdletBinding()]
param(
    [switch]$DryRun
)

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

$isAdmin = Test-IsAdmin
$devMode = Test-DeveloperMode
if (-not $DryRun -and -not $isAdmin -and -not $devMode) {
    Write-Host '[ERROR] Windows requires Developer Mode OR Administrator privileges to create symbolic links.' -ForegroundColor Red
    Write-Host '  Option A (Recommended): Settings -> System -> For developers -> Developer Mode = ON' -ForegroundColor Yellow
    Write-Host '  Option B: Re-open PowerShell using "Run as administrator" and run this script again.' -ForegroundColor Yellow
    exit 1
}

$ok = 0; $repaired = 0; $skipped = 0; $failed = 0

foreach ($e in $Manifest) {
    $catDir = Join-Path $QuickAccessRoot $e.Category
    $symPath = Join-Path $catDir $e.Sym
    $expectedFull = Get-NormalizedFullPath (Join-Path $ProjectRoot $e.ProjectRel)

    if (-not (Test-Path -LiteralPath $expectedFull)) {
        Write-Host "[FAIL] Original target missing: $expectedFull" -ForegroundColor Red
        $failed++
        continue
    }

    if (Test-Path -LiteralPath $symPath) {
        $existing = Get-Item -LiteralPath $symPath -Force
        if ($existing.LinkType -eq 'SymbolicLink') {
            $rawTargets = @($existing.Target)
            $rawTarget = if ($rawTargets.Count -gt 0) { [string]$rawTargets[0] } else { '' }
            if ($rawTarget -and -not [System.IO.Path]::IsPathRooted($rawTarget)) {
                $resolved = Get-NormalizedFullPath (Join-Path $catDir $rawTarget)
                if ($resolved -ieq $expectedFull) {
                    $ok++
                    continue
                }
            }
            if ($DryRun) {
                Write-Host "[DRY-RUN] Would replace wrong symlink: $($e.Category)\$($e.Sym) -> $($e.WinTarget)" -ForegroundColor Cyan
                $repaired++
                continue
            }
            Remove-Item -LiteralPath $symPath -Force
        } else {
            $isStub = $false
            if (-not $existing.PSIsContainer -and $existing.Length -lt 512) {
                $stubText = (Get-Content -LiteralPath $symPath -Raw -ErrorAction SilentlyContinue)
                if ($null -ne $stubText) {
                    $trimmed = $stubText.Trim()
                    if ($trimmed -eq $e.PosixTarget -or $trimmed -eq $e.WinTarget) {
                        $isStub = $true
                    }
                }
            }
            if (-not $isStub) {
                Write-Host "[SKIP] Existing non-symlink is NOT a recognized stub (refusing to overwrite): $($e.Category)\$($e.Sym)" -ForegroundColor Yellow
                $skipped++
                continue
            }
            if ($DryRun) {
                Write-Host "[DRY-RUN] Would replace text stub with relative symlink: $($e.Category)\$($e.Sym) -> $($e.WinTarget)" -ForegroundColor Cyan
                $repaired++
                continue
            }
            Remove-Item -LiteralPath $symPath -Force
        }
    } elseif ($DryRun) {
        Write-Host "[DRY-RUN] Would create relative symlink: $($e.Category)\$($e.Sym) -> $($e.WinTarget)" -ForegroundColor Cyan
        $repaired++
        continue
    }

    try {
        Push-Location -LiteralPath $catDir
        New-Item -ItemType SymbolicLink -Path $e.Sym -Target $e.WinTarget -ErrorAction Stop | Out-Null
        Write-Host "[REPAIRED] $($e.Category)\$($e.Sym) -> $($e.WinTarget)" -ForegroundColor Green
        $repaired++
    } catch {
        Write-Host "[FAIL] $($e.Category)\$($e.Sym): $($_.Exception.Message)" -ForegroundColor Red
        $failed++
    } finally {
        Pop-Location
    }
}

Write-Host ''
Write-Host "Summary: $ok already OK, $repaired $(if ($DryRun) { 'would repair' } else { 'repaired' }), $skipped skipped, $failed failed." -ForegroundColor Cyan
if ($failed -gt 0 -or $skipped -gt 0) { exit 1 }
exit 0
