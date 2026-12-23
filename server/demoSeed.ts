import { runWriteTx, writeActivity } from './db'
import { addDaysKey, dayKeyUTCOrLocal, toMilli, toPaisa } from './money'
import { findCuratedSpecByName } from './services/productImages'

export interface DemoProductDef {
  num: number
  name: string
  category: string
  brand: string
  unit: string
  packageSize: string
  sku: string
  barcode: string
  imageUrl: string
  purchasePrice: number
  sellingPrice: number
  discountedPrice: number | null
  minStock: number
  initialStock: number
  supplierName: string
  description: string
  expiryOffsetDays?: number
}

export interface DemoCustomerDef {
  name: string
  phone: string
  address: string
  creditLimit: number
}

export const DEMO_SUPPLIERS = [
  {
    name: 'Padma Grocery Wholesale',
    phone: '01700-910001',
    email: 'orders@padmagrocery.local',
    address: 'Moulvibazar Wholesale Market, Dhaka',
    notes: 'Rice, cooking oil, sugar, salt, and flour distributor',
  },
  {
    name: 'Bangla Spice & Masala Co.',
    phone: '01700-910002',
    email: 'supply@banglaspice.local',
    address: 'Chawk Bazar, Old Dhaka',
    notes: 'Packaged turmeric, chili, and ready-mix spice distributor',
  },
  {
    name: 'Dhaka Dairy & Beverage Supply',
    phone: '01700-910003',
    email: 'dispatch@dhakadairy.local',
    address: 'Tejgaon Industrial Area, Dhaka',
    notes: 'Pasteurized milk, UHT milk, mango milk drink, and juices supplier',
  },
  {
    name: 'Olympic & Danish Biscuit Agency',
    phone: '01700-910004',
    email: 'snacks@dhakasnacks.local',
    address: 'Badda Link Road, Dhaka',
    notes: 'Biscuits, snacks, noodles, and malt beverage distributor',
  },
  {
    name: 'Bengal Beverage & Home Care',
    phone: '01700-910005',
    email: 'trade@bengalcare.local',
    address: 'Tongi Commercial Area, Gazipur',
    notes: 'Carbonated drinks, personal care, soap, and laundry detergent distributor',
  },
] as const

export const DEMO_PRODUCTS: DemoProductDef[] = [
  {
    num: 1,
    name: 'Aarong Dairy Pasteurized Full Cream Liquid Milk',
    category: 'Dairy & Milk',
    brand: 'Aarong Dairy',
    unit: 'litre',
    packageSize: '1 Litre',
    sku: 'GRC-001',
    barcode: '8941100300011',
    imageUrl: '/assets/products/BD023.webp',
    purchasePrice: 82,
    sellingPrice: 95,
    discountedPrice: null,
    minStock: 10,
    initialStock: 36,
    supplierName: DEMO_SUPPLIERS[2].name,
    description: 'Fresh pasteurized full cream liquid cow milk in 1 Litre pouch.',
    expiryOffsetDays: 7,
  },
  {
    num: 2,
    name: 'Aarong Dairy UHT Full Cream Liquid Milk',
    category: 'Dairy & Milk',
    brand: 'Aarong Dairy',
    unit: 'packet',
    packageSize: '500 ml',
    sku: 'GRC-002',
    barcode: '8941100300028',
    imageUrl: '/assets/products/bd-02-aarong-uht-milk-500ml-carton.webp',
    purchasePrice: 50,
    sellingPrice: 60,
    discountedPrice: null,
    minStock: 12,
    initialStock: 45,
    supplierName: DEMO_SUPPLIERS[2].name,
    description: 'Ultra-heat-treated pure cow milk 500 ml shelf-stable pack.',
    expiryOffsetDays: 120,
  },
  {
    num: 3,
    name: 'Milk Vita Pasteurized Standardized Milk',
    category: 'Dairy & Milk',
    brand: 'Milk Vita',
    unit: 'litre',
    packageSize: '1 Litre',
    sku: 'GRC-003',
    barcode: '8941100300035',
    imageUrl: '/assets/products/bd-03-milk-vita-1l.webp',
    purchasePrice: 80,
    sellingPrice: 95,
    discountedPrice: null,
    minStock: 10,
    initialStock: 30,
    supplierName: DEMO_SUPPLIERS[2].name,
    description: 'Pasteurized standardized liquid milk by Milk Vita (1 Litre pouch).',
    expiryOffsetDays: 7,
  },
  {
    num: 4,
    name: 'PRAN UHT Full Cream Liquid Milk',
    category: 'Dairy & Milk',
    brand: 'PRAN',
    unit: 'packet',
    packageSize: '200 ml',
    sku: 'GRC-004',
    barcode: '8941100300042',
    imageUrl: '/assets/products/bd-04-pran-uht-milk-200ml.webp',
    purchasePrice: 24,
    sellingPrice: 30,
    discountedPrice: null,
    minStock: 15,
    initialStock: 60,
    supplierName: DEMO_SUPPLIERS[2].name,
    description: 'Single-serve UHT full cream liquid milk 200 ml tetra pack.',
    expiryOffsetDays: 150,
  },
  {
    num: 5,
    name: 'Farm Fresh Pasteurized Liquid Milk',
    category: 'Dairy & Milk',
    brand: 'Farm Fresh',
    unit: 'litre',
    packageSize: '1 Litre',
    sku: 'GRC-005',
    barcode: '8941100300059',
    imageUrl: '/assets/products/bd-05-farm-fresh-milk-1l.webp',
    purchasePrice: 80,
    sellingPrice: 95,
    discountedPrice: null,
    minStock: 10,
    initialStock: 24,
    supplierName: DEMO_SUPPLIERS[2].name,
    description: 'Akij Dairy Farm Fresh pasteurized pure cow milk 1 Litre pouch.',
    expiryOffsetDays: 7,
  },
  {
    num: 6,
    name: 'Aarong Dairy Mango Milk Drink',
    category: 'Dairy & Milk',
    brand: 'Aarong Dairy',
    unit: 'packet',
    packageSize: '200 ml',
    sku: 'GRC-006',
    barcode: '8941100300066',
    imageUrl: '/assets/products/bd-06-aarong-mango-milk-200ml.webp',
    purchasePrice: 28,
    sellingPrice: 35,
    discountedPrice: null,
    minStock: 12,
    initialStock: 48,
    supplierName: DEMO_SUPPLIERS[2].name,
    description: 'Chilled UHT mango flavoured milk drink 200 ml carton.',
    expiryOffsetDays: 120,
  },
  {
    num: 7,
    name: 'Fresh Refined Sugar',
    category: 'Cooking Essentials',
    brand: 'Fresh',
    unit: 'kg',
    packageSize: '1 kg',
    sku: 'GRC-007',
    barcode: '8941100300073',
    imageUrl: '/assets/products/BD001.webp',
    purchasePrice: 120,
    sellingPrice: 135,
    discountedPrice: null,
    minStock: 15,
    initialStock: 65,
    supplierName: DEMO_SUPPLIERS[0].name,
    description: 'Sparkling clean Fresh refined white sugar 1 kg sealed pack.',
  },
  {
    num: 8,
    name: 'ACI Pure Salt',
    category: 'Cooking Essentials',
    brand: 'ACI Pure',
    unit: 'packet',
    packageSize: '1 kg',
    sku: 'GRC-008',
    barcode: '8941100300080',
    imageUrl: '/assets/products/BD003.webp',
    purchasePrice: 34,
    sellingPrice: 42,
    discountedPrice: null,
    minStock: 20,
    initialStock: 70,
    supplierName: DEMO_SUPPLIERS[0].name,
    description: 'Vacuum evaporated iodized pure table salt 1 kg packet.',
  },
  {
    num: 9,
    name: 'Molla Super Salt',
    category: 'Cooking Essentials',
    brand: 'Molla',
    unit: 'packet',
    packageSize: '1 kg',
    sku: 'GRC-009',
    barcode: '8941100300097',
    imageUrl: '/assets/products/BD004.webp',
    purchasePrice: 33,
    sellingPrice: 40,
    discountedPrice: null,
    minStock: 15,
    initialStock: 55,
    supplierName: DEMO_SUPPLIERS[0].name,
    description: 'Molla Super Salt iodized free-flowing crystal salt 1 kg pouch.',
  },
  {
    num: 10,
    name: 'Teer Chinigura Rice',
    category: 'Cooking Essentials',
    brand: 'Teer',
    unit: 'kg',
    packageSize: '1 kg',
    sku: 'GRC-010',
    barcode: '8941100300103',
    imageUrl: '/assets/products/bd-10-teer-chinigura-1kg.webp',
    purchasePrice: 132,
    sellingPrice: 155,
    discountedPrice: 148,
    minStock: 12,
    initialStock: 42,
    supplierName: DEMO_SUPPLIERS[0].name,
    description: 'Aromatic short-grain Teer Chinigura polao rice 1 kg pouch.',
  },
  {
    num: 11,
    name: 'Radhuni Turmeric Powder',
    category: 'Spices',
    brand: 'Radhuni',
    unit: 'packet',
    packageSize: '200 g',
    sku: 'GRC-011',
    barcode: '8941100300110',
    imageUrl: '/assets/products/BD008.webp',
    purchasePrice: 78,
    sellingPrice: 95,
    discountedPrice: null,
    minStock: 12,
    initialStock: 34,
    supplierName: DEMO_SUPPLIERS[1].name,
    description: 'Pure ground Radhuni turmeric powder (Holud Gura) 200 g pack.',
    expiryOffsetDays: 240,
  },
  {
    num: 12,
    name: 'Radhuni Chili Powder',
    category: 'Spices',
    brand: 'Radhuni',
    unit: 'packet',
    packageSize: '200 g',
    sku: 'GRC-012',
    barcode: '8941100300127',
    imageUrl: '/assets/products/bd-12-radhuni-chili-200g.webp',
    purchasePrice: 96,
    sellingPrice: 115,
    discountedPrice: null,
    minStock: 12,
    initialStock: 30,
    supplierName: DEMO_SUPPLIERS[1].name,
    description: 'Sun-dried red chili powder (Morich Gura) 200 g sealed pouch.',
    expiryOffsetDays: 240,
  },
  {
    num: 13,
    name: 'Radhuni Borhani Masala',
    category: 'Spices',
    brand: 'Radhuni',
    unit: 'box',
    packageSize: '50 g',
    sku: 'GRC-013',
    barcode: '8941100300134',
    imageUrl: '/assets/products/bd-13-radhuni-borhani-50g-clean.webp',
    purchasePrice: 40,
    sellingPrice: 50,
    discountedPrice: null,
    minStock: 10,
    initialStock: 8,
    supplierName: DEMO_SUPPLIERS[1].name,
    description: 'Traditional Radhuni ready-mix Borhani masala spice 50 g box.',
    expiryOffsetDays: 240,
  },
  {
    num: 14,
    name: 'Rupchanda Fortified Soyabean Oil',
    category: 'Cooking Essentials',
    brand: 'Rupchanda',
    unit: 'bottle',
    packageSize: '1 Litre',
    sku: 'GRC-014',
    barcode: '8941100300141',
    imageUrl: '/assets/products/BD007.webp',
    purchasePrice: 162,
    sellingPrice: 178,
    discountedPrice: null,
    minStock: 15,
    initialStock: 50,
    supplierName: DEMO_SUPPLIERS[0].name,
    description: 'Vitamin A fortified Rupchanda refined soyabean oil 1 Litre bottle.',
    expiryOffsetDays: 240,
  },
  {
    num: 15,
    name: 'PRAN Frooto Mango Juice',
    category: 'Beverages & Juices',
    brand: 'PRAN',
    unit: 'bottle',
    packageSize: '250 ml',
    sku: 'GRC-015',
    barcode: '8941100300158',
    imageUrl: '/assets/products/bd-15-pran-frooto-250ml.webp',
    purchasePrice: 28,
    sellingPrice: 35,
    discountedPrice: null,
    minStock: 15,
    initialStock: 48,
    supplierName: DEMO_SUPPLIERS[2].name,
    description: 'Refreshing PRAN Frooto ripe mango fruit drink 250 ml PET bottle.',
    expiryOffsetDays: 180,
  },
  {
    num: 16,
    name: 'Frutika Mango Fruit Drink',
    category: 'Beverages & Juices',
    brand: 'Frutika',
    unit: 'bottle',
    packageSize: '1 Litre',
    sku: 'GRC-016',
    barcode: '8941100300165',
    imageUrl: '/assets/products/bd-16-frutika-mango-1l.webp',
    purchasePrice: 98,
    sellingPrice: 120,
    discountedPrice: 110,
    minStock: 10,
    initialStock: 26,
    supplierName: DEMO_SUPPLIERS[2].name,
    description: 'Akij Food Frutika pure mango juice drink 1 Litre family bottle.',
    expiryOffsetDays: 180,
  },
  {
    num: 17,
    name: 'Mojo Cola',
    category: 'Beverages & Juices',
    brand: 'Mojo',
    unit: 'bottle',
    packageSize: '500 ml',
    sku: 'GRC-017',
    barcode: '8941100300172',
    imageUrl: '/assets/products/bd-17-mojo-500ml.webp',
    purchasePrice: 30,
    sellingPrice: 40,
    discountedPrice: null,
    minStock: 15,
    initialStock: 60,
    supplierName: DEMO_SUPPLIERS[4].name,
    description: 'Classic Bangladeshi carbonated cola drink Mojo 500 ml PET bottle.',
    expiryOffsetDays: 180,
  },
  {
    num: 18,
    name: 'Coca-Cola',
    category: 'Beverages & Juices',
    brand: 'Coca-Cola',
    unit: 'bottle',
    packageSize: '500 ml',
    sku: 'GRC-018',
    barcode: '8941100300189',
    imageUrl: '/assets/products/bd-18-coca-cola-500ml.webp',
    purchasePrice: 38,
    sellingPrice: 50,
    discountedPrice: null,
    minStock: 15,
    initialStock: 52,
    supplierName: DEMO_SUPPLIERS[4].name,
    description: 'Chilled sparkling Coca-Cola original taste 500 ml PET bottle.',
    expiryOffsetDays: 180,
  },
  {
    num: 19,
    name: 'Pepsi',
    category: 'Beverages & Juices',
    brand: 'Pepsi',
    unit: 'bottle',
    packageSize: '500 ml',
    sku: 'GRC-019',
    barcode: '8941100300196',
    imageUrl: '/assets/products/bd-19-pepsi-500ml.webp',
    purchasePrice: 36,
    sellingPrice: 45,
    discountedPrice: null,
    minStock: 15,
    initialStock: 44,
    supplierName: DEMO_SUPPLIERS[4].name,
    description: 'Refreshing sparkling Pepsi cola soft drink 500 ml bottle.',
    expiryOffsetDays: 180,
  },
  {
    num: 20,
    name: 'Olympic Energy Plus Biscuits',
    category: 'Biscuits & Snacks',
    brand: 'Olympic',
    unit: 'packet',
    packageSize: '62 g',
    sku: 'GRC-020',
    barcode: '8941100300202',
    imageUrl: '/assets/products/BD027.webp',
    purchasePrice: 12,
    sellingPrice: 15,
    discountedPrice: null,
    minStock: 20,
    initialStock: 80,
    supplierName: DEMO_SUPPLIERS[3].name,
    description: 'Crisp Olympic Energy Plus glucose biscuits 62 g retail pack.',
    expiryOffsetDays: 180,
  },
  {
    num: 21,
    name: 'Olympic Coconut Plus Biscuits',
    category: 'Biscuits & Snacks',
    brand: 'Olympic',
    unit: 'packet',
    packageSize: '42 g',
    sku: 'GRC-021',
    barcode: '8941100300219',
    imageUrl: '/assets/products/bd-21-olympic-coconut-plus-42g.webp',
    purchasePrice: 8,
    sellingPrice: 10,
    discountedPrice: null,
    minStock: 20,
    initialStock: 75,
    supplierName: DEMO_SUPPLIERS[3].name,
    description: 'Rich coconut flavoured Olympic Coconut Plus biscuits 42 g pack.',
    expiryOffsetDays: 180,
  },
  {
    num: 22,
    name: 'Olympic Orange Plus Biscuits',
    category: 'Biscuits & Snacks',
    brand: 'Olympic',
    unit: 'packet',
    packageSize: '190 g',
    sku: 'GRC-022',
    barcode: '8941100300226',
    imageUrl: '/assets/products/bd-22b-olympic-orange-plus-190g.webp',
    purchasePrice: 40,
    sellingPrice: 50,
    discountedPrice: null,
    minStock: 12,
    initialStock: 38,
    supplierName: DEMO_SUPPLIERS[3].name,
    description: 'Tangy orange cream Olympic Orange Plus biscuits 190 g family pack.',
    expiryOffsetDays: 180,
  },
  {
    num: 23,
    name: 'Danish Milk Marie Biscuits',
    category: 'Biscuits & Snacks',
    brand: 'Danish',
    unit: 'packet',
    packageSize: '225 g',
    sku: 'GRC-023',
    barcode: '8941100300233',
    imageUrl: '/assets/products/bd-23-danish-milk-marie.webp',
    purchasePrice: 48,
    sellingPrice: 60,
    discountedPrice: null,
    minStock: 12,
    initialStock: 32,
    supplierName: DEMO_SUPPLIERS[3].name,
    description: 'Light tea-time Danish Milk Marie biscuits 225 g pack.',
    expiryOffsetDays: 180,
  },
  {
    num: 24,
    name: 'Danish Ovaltine Chocolate Malt',
    category: 'Beverages & Juices',
    brand: 'Danish',
    unit: 'box',
    packageSize: '350 g',
    sku: 'GRC-024',
    barcode: '8941100300240',
    imageUrl: '/assets/products/bd-24b-danish-ovaltine.jpg',
    purchasePrice: 395,
    sellingPrice: 450,
    discountedPrice: 430,
    minStock: 8,
    initialStock: 18,
    supplierName: DEMO_SUPPLIERS[3].name,
    description: 'Nutritious chocolate malted barley health drink 350 g box.',
    expiryOffsetDays: 270,
  },
  {
    num: 25,
    name: 'Bombay Sweets Potato Crackers',
    category: 'Biscuits & Snacks',
    brand: 'Bombay Sweets',
    unit: 'packet',
    packageSize: '25 g',
    sku: 'GRC-025',
    barcode: '8941100300257',
    imageUrl: '/assets/products/bd-25-bombay-potato-22g.webp',
    purchasePrice: 8,
    sellingPrice: 10,
    discountedPrice: null,
    minStock: 25,
    initialStock: 90,
    supplierName: DEMO_SUPPLIERS[3].name,
    description: 'Spicy tomato flavour crispy Bombay Sweets Potato Crackers 25 g.',
    expiryOffsetDays: 150,
  },
  {
    num: 26,
    name: 'PRAN Mr. Noodles Magic Masala',
    category: 'Biscuits & Snacks',
    brand: 'Mr. Noodles',
    unit: 'box',
    packageSize: '744 g (12 Packs)',
    sku: 'GRC-026',
    barcode: '8941100300264',
    imageUrl: '/assets/products/bd-26-mr-noodles-744g.webp',
    purchasePrice: 175,
    sellingPrice: 210,
    discountedPrice: null,
    minStock: 10,
    initialStock: 22,
    supplierName: DEMO_SUPPLIERS[3].name,
    description: 'Mr. Noodles Magic Masala 12-pack family carton (744 g).',
    expiryOffsetDays: 210,
  },
  {
    num: 27,
    name: 'Meril Petroleum Jelly',
    category: 'Personal Care',
    brand: 'Meril',
    unit: 'bottle',
    packageSize: '100 ml',
    sku: 'GRC-027',
    barcode: '8941100300271',
    imageUrl: '/assets/products/bd-27-meril-jelly-100ml.webp',
    purchasePrice: 68,
    sellingPrice: 85,
    discountedPrice: null,
    minStock: 10,
    initialStock: 7,
    supplierName: DEMO_SUPPLIERS[4].name,
    description: 'Meril lemon fresh nourishing petroleum jelly 100 ml jar.',
    expiryOffsetDays: 365,
  },
  {
    num: 28,
    name: 'Keya Beauty Soap',
    category: 'Personal Care',
    brand: 'Keya',
    unit: 'piece',
    packageSize: '100 g',
    sku: 'GRC-028',
    barcode: '8941100300288',
    imageUrl: '/assets/products/bd-28-keya-soap-100g.webp',
    purchasePrice: 34,
    sellingPrice: 45,
    discountedPrice: null,
    minStock: 15,
    initialStock: 45,
    supplierName: DEMO_SUPPLIERS[4].name,
    description: 'Moisturizing Keya Beauty toilet soap bar 100 g.',
  },
  {
    num: 29,
    name: 'Wheel Clean & Fresh Detergent Powder',
    category: 'Household & Laundry',
    brand: 'Wheel',
    unit: 'packet',
    packageSize: '500 g',
    sku: 'GRC-029',
    barcode: '8941100300295',
    imageUrl: '/assets/products/bd-29-wheel-500g.webp',
    purchasePrice: 62,
    sellingPrice: 75,
    discountedPrice: null,
    minStock: 12,
    initialStock: 36,
    supplierName: DEMO_SUPPLIERS[4].name,
    description: 'Wheel 2in1 clean & fresh lemon fragrance washing powder 500 g.',
  },
  {
    num: 30,
    name: 'Surf Excel Detergent Powder',
    category: 'Household & Laundry',
    brand: 'Surf Excel',
    unit: 'packet',
    packageSize: '500 g',
    sku: 'GRC-030',
    barcode: '8941100300301',
    imageUrl: '/assets/products/bd-30-surf-excel-500g.webp',
    purchasePrice: 98,
    sellingPrice: 120,
    discountedPrice: null,
    minStock: 10,
    initialStock: 28,
    supplierName: DEMO_SUPPLIERS[4].name,
    description: 'Surf Excel tough stain removal laundry washing powder 500 g.',
  },
]

export const DEMO_CUSTOMERS: DemoCustomerDef[] = [
  { name: 'Rahim Uddin', phone: '01711-220101', address: 'Mirpur 10, Dhaka', creditLimit: 10000 },
  { name: 'Karim Ahmed', phone: '01712-220102', address: 'Dhanmondi 27, Dhaka', creditLimit: 12000 },
  { name: 'Hasan Mahmud', phone: '01813-220103', address: 'Uttara Sector 7, Dhaka', creditLimit: 8000 },
  { name: 'Abdullah Hossain', phone: '01914-220104', address: 'Mohammadpur, Dhaka', creditLimit: 15000 },
  { name: 'Tanvir Islam', phone: '01715-220105', address: 'Banani, Dhaka', creditLimit: 10000 },
  { name: 'Mehedi Hasan', phone: '01816-220106', address: 'Badda, Dhaka', creditLimit: 7500 },
  { name: 'Nusrat Jahan', phone: '01917-220107', address: 'Bashundhara R/A, Dhaka', creditLimit: 12000 },
  { name: 'Fatema Akter', phone: '01718-220108', address: 'Moghbazar, Dhaka', creditLimit: 8000 },
  { name: 'Sumaiya Rahman', phone: '01819-220109', address: 'Jatrabari, Dhaka', creditLimit: 9000 },
  { name: 'Sadia Islam', phone: '01920-220110', address: 'Wari, Dhaka', creditLimit: 10000 },
]

export async function getDemoStatus(prisma: Awaited<ReturnType<typeof import('./db').getPrisma>>) {
  const [products, customers, suppliers, purchases, sales] = await Promise.all([
    prisma.product.count({ where: { isDemo: true } }),
    prisma.customer.count({ where: { isDemo: true } }),
    prisma.supplier.count({ where: { isDemo: true } }),
    prisma.purchase.count({ where: { isDemo: true } }),
    prisma.sale.count({ where: { isDemo: true } }),
  ])
  return {
    hasDemoData: products > 0 || customers > 0 || suppliers > 0 || purchases > 0 || sales > 0,
    counts: { products, customers, suppliers, purchases, sales },
  }
}

export async function seedDemoDataset(actor: { id: string; fullName: string }) {
  return runWriteTx(async (tx) => {
    const today = dayKeyUTCOrLocal()

    const categoryNames = [...new Set(DEMO_PRODUCTS.map((p) => p.category))]
    const categoryByName = new Map<string, string>()
    for (const cname of categoryNames) {
      const existing = await tx.category.findUnique({ where: { name: cname } })
      if (existing) {
        categoryByName.set(cname, existing.id)
      } else {
        const created = await tx.category.create({ data: { name: cname, isDemo: true } })
        categoryByName.set(cname, created.id)
      }
    }

    for (const s of DEMO_SUPPLIERS) {
      const existing = await tx.supplier.findFirst({ where: { name: s.name } })
      if (!existing) {
        await tx.supplier.create({
          data: {
            name: s.name,
            phone: s.phone,
            email: s.email,
            address: s.address,
            notes: s.notes,
            isDemo: true,
            isActive: true,
          },
        })
      }
    }

    let productsAdded = 0
    for (const def of DEMO_PRODUCTS) {
      const existingSku = await tx.product.findUnique({ where: { sku: def.sku } })
      if (existingSku) continue

      const purchasePaisa = toPaisa(def.purchasePrice)
      const sellingPaisa = toPaisa(def.sellingPrice)
      const discountedPaisa = def.discountedPrice !== null ? toPaisa(def.discountedPrice) : null
      const effectiveSellPaisa = discountedPaisa ?? sellingPaisa
      const qtyMilli = toMilli(def.initialStock)

      const matchedImg = findCuratedSpecByName(def.name, def.sku)
      const resolvedImageUrl = def.imageUrl || matchedImg?.publicPath || null

      const product = await tx.product.create({
        data: {
          name: def.name,
          sku: def.sku,
          barcode: def.barcode,
          categoryId: categoryByName.get(def.category) ?? null,
          brand: def.brand,
          unit: def.unit,
          packageSize: def.packageSize,
          defaultPurchasePricePaisa: purchasePaisa,
          defaultSellingPricePaisa: sellingPaisa,
          discountedPricePaisa: discountedPaisa,
          reorderLevelMilli: toMilli(def.minStock),
          description: def.description,
          supplierName: def.supplierName,
          imageUrl: resolvedImageUrl,
          isDemo: true,
          isActive: true,
        },
      })

      const batchNo = `GRC-INIT-${String(def.num).padStart(3, '0')}`
      const expiryDate = def.expiryOffsetDays ? addDaysKey(today, def.expiryOffsetDays) : null

      const batch = await tx.inventoryBatch.create({
        data: {
          productId: product.id,
          batchNo,
          initialQtyMilli: qtyMilli,
          remainingQtyMilli: qtyMilli,
          unitCostPaisa: purchasePaisa,
          unitPricePaisa: effectiveSellPaisa,
          expiryDate,
          isDemo: true,
        },
      })

      await tx.stockMovement.create({
        data: {
          productId: product.id,
          batchId: batch.id,
          movementType: 'stock_in',
          deltaQtyMilli: qtyMilli,
          previousBatchQtyMilli: 0,
          newBatchQtyMilli: qtyMilli,
          referenceType: 'starter_catalog',
          referenceId: batchNo,
          note: `Opening stock for grocery item ${def.sku}`,
          isDemo: true,
          createdById: actor.id,
        },
      })

      productsAdded++
    }

    let customersAdded = 0
    for (const c of DEMO_CUSTOMERS) {
      const existing = await tx.customer.findFirst({ where: { phone: c.phone } })
      if (existing) continue
      await tx.customer.create({
        data: {
          name: c.name,
          phone: c.phone,
          address: c.address,
          creditLimitPaisa: toPaisa(c.creditLimit),
          isDemo: true,
          isActive: true,
        },
      })
      customersAdded++
    }

    if (productsAdded === 0 && customersAdded === 0) {
      return {
        alreadySeeded: true,
        message: 'Sample 30 Bangladeshi products and 10 customers are already loaded.',
      }
    }

    await writeActivity(
      tx,
      actor,
      'Starter grocery data seeded',
      'catalog',
      'seed',
      `Loaded ${productsAdded} Bangladeshi grocery products and ${customersAdded} sample customers`,
    )

    return {
      alreadySeeded: false,
      message: `Loaded ${productsAdded} Bangladeshi grocery products and ${customersAdded} sample customers.`,
    }
  })
}

export async function seedInitialGroceryDemoIfNeeded(prisma: Awaited<ReturnType<typeof import('./db').getPrisma>>) {
  const alreadyInitialized = await prisma.sequenceCounter.findUnique({ where: { name: 'grocery_demo_v1_seeded' } })
  if (alreadyInitialized) return

  const [prodCount, custCount, owner] = await Promise.all([
    prisma.product.count(),
    prisma.customer.count(),
    prisma.user.findFirst({ where: { role: { name: 'owner' } } }),
  ])

  if (owner && prodCount === 0 && custCount === 0) {
    await seedDemoDataset({ id: owner.id, fullName: owner.fullName })
    const { ensureProductImagesHealthy } = await import('./services/productImages')
    await ensureProductImagesHealthy(prisma)
  }

  await prisma.sequenceCounter.upsert({
    where: { name: 'grocery_demo_v1_seeded' },
    update: { value: 1 },
    create: { name: 'grocery_demo_v1_seeded', value: 1 },
  })
}

export async function clearDemoDataset(actor: { id: string; fullName: string }) {
  return runWriteTx(async (tx) => {
    const realSaleRefs = await tx.saleItem.count({
      where: { product: { isDemo: true }, sale: { isDemo: false } },
    })

    await tx.paymentAllocation.deleteMany({
      where: {
        OR: [{ payment: { isDemo: true } }, { sale: { isDemo: true } }, { purchase: { isDemo: true } }],
      },
    })
    await tx.payment.deleteMany({ where: { isDemo: true } })
    await tx.returnItem.deleteMany({ where: { returnRecord: { isDemo: true } } })
    await tx.returnRecord.deleteMany({ where: { isDemo: true } })
    await tx.purchaseReturnItem.deleteMany({ where: { purchaseReturn: { isDemo: true } } })
    await tx.purchaseReturn.deleteMany({ where: { isDemo: true } })
    await tx.saleBatchAllocation.deleteMany({ where: { saleItem: { sale: { isDemo: true } } } })
    await tx.saleItem.deleteMany({ where: { sale: { isDemo: true } } })
    await tx.sale.deleteMany({ where: { isDemo: true } })
    await tx.stockMovement.deleteMany({ where: { isDemo: true } })

    if (realSaleRefs === 0) {
      await tx.inventoryBatch.deleteMany({ where: { isDemo: true } })
      await tx.purchaseItem.deleteMany({ where: { purchase: { isDemo: true } } })
      await tx.purchase.deleteMany({ where: { isDemo: true } })
      await tx.product.deleteMany({ where: { isDemo: true } })
    } else {
      await tx.inventoryBatch.deleteMany({
        where: { isDemo: true, saleAllocations: { none: {} }, movements: { none: {} } },
      })
      await tx.product.updateMany({
        where: { isDemo: true, OR: [{ saleItems: { some: {} } }, { batches: { some: {} } }] },
        data: { isActive: false, isDemo: false },
      })
      await tx.product.deleteMany({
        where: { isDemo: true, saleItems: { none: {} }, batches: { none: {} }, purchaseItems: { none: {} } },
      })
    }

    await tx.customerLedgerEntry.deleteMany({ where: { isDemo: true } })
    await tx.customerOpening.deleteMany({ where: { isDemo: true } })
    await tx.customer.deleteMany({
      where: { isDemo: true, sales: { none: {} }, payments: { none: {} }, openings: { none: {} } },
    })
    await tx.supplier.deleteMany({
      where: { isDemo: true, purchases: { none: {} }, payments: { none: {} } },
    })
    await tx.category.deleteMany({
      where: { isDemo: true, products: { none: {} } },
    })
    await tx.expense.deleteMany({ where: { isDemo: true } })

    await writeActivity(tx, actor, 'Starter catalog cleared', 'catalog', 'clear', 'Removed unreferenced starter products and customer entries safely')

    return {
      ok: true,
      preservedRealRefs: realSaleRefs > 0,
      message:
        realSaleRefs > 0
          ? 'Starter catalog cleared. Items used in active sales were deactivated to preserve invoice history.'
          : 'Starter grocery products and customer entries removed cleanly.',
    }
  })
}
