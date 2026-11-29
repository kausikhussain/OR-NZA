import { randomBytes } from 'node:crypto';
import { resolve } from 'node:path';

const truthy = (value) => ['1', 'true', 'yes'].includes(String(value).toLowerCase());

export function loadConfig(overrides = {}) {
  const production = overrides.production ?? process.env.NODE_ENV === 'production';
  const isVercel = truthy(process.env.VERCEL);
  const explicitDemo = process.env.SEED_DEMO_DATA;
  const seedDemoData = overrides.seedDemoData ?? (explicitDemo === undefined ? !production : truthy(explicitDemo));
  const allowedOrigins = (overrides.allowedOrigins ?? process.env.ALLOWED_ORIGINS ?? '')
    .split(',').map((origin) => origin.trim()).filter(Boolean);

  return {
    production,
    vercel: isVercel,
    host: overrides.host ?? process.env.HOST ?? '127.0.0.1',
    port: Number(overrides.port ?? process.env.PORT ?? 8787),
    dbPath: overrides.dbPath ?? process.env.CAFE_DATABASE_PATH ?? (isVercel ? '/tmp/orenza-cafe.sqlite' : resolve('server', 'data', 'cafe-platform.sqlite')),
    uploadsDir: overrides.uploadsDir ?? process.env.UPLOADS_DIRECTORY ?? (isVercel ? '/tmp/orenza-uploads' : resolve('server', 'uploads')),
    seedDemoData,
    allowedOrigins,
    currency: overrides.currency ?? process.env.CAFE_CURRENCY ?? 'INR',
    businessName: overrides.businessName ?? process.env.CAFE_BRAND_NAME ?? null,
    tagline: overrides.tagline ?? process.env.CAFE_TAGLINE ?? null,
    address: overrides.address ?? process.env.CAFE_ADDRESS ?? null,
    contactPhone: overrides.contactPhone ?? process.env.CAFE_CONTACT_PHONE ?? null,
    contactEmail: overrides.contactEmail ?? process.env.CAFE_CONTACT_EMAIL ?? null,
    timezone: overrides.timezone ?? process.env.CAFE_TIMEZONE ?? 'Asia/Kolkata',
    customerRegistrationEnabled: overrides.customerRegistrationEnabled ?? truthy(process.env.CUSTOMER_REGISTRATION_ENABLED),
    guestCheckoutEnabled: overrides.guestCheckoutEnabled ?? truthy(process.env.GUEST_CHECKOUT_ENABLED),
    cashPaymentsEnabled: overrides.cashPaymentsEnabled ?? truthy(process.env.CASH_PAYMENTS_ENABLED),
    fulfilmentMethods: overrides.fulfilmentMethods ?? parseFulfilmentMethods(process.env.FULFILMENT_METHODS, seedDemoData),
    taxBasisPoints: Number(overrides.taxBasisPoints ?? process.env.TAX_BASIS_POINTS ?? 0),
    pickupFeeMinor: Number(overrides.pickupFeeMinor ?? process.env.PICKUP_FEE_MINOR ?? 0),
    deliveryFeeMinor: Number(overrides.deliveryFeeMinor ?? process.env.DELIVERY_FEE_MINOR ?? 0),
    loyaltyMinorUnitsPerPoint: Number(overrides.loyaltyMinorUnitsPerPoint ?? process.env.LOYALTY_MINOR_UNITS_PER_POINT ?? 0),
    loyaltyPointValueMinor: Number(overrides.loyaltyPointValueMinor ?? process.env.LOYALTY_POINT_VALUE_MINOR ?? 0),
    reservationHours: overrides.reservationHours ?? parseHours(process.env.RESERVATION_HOURS),
    reservationAutoConfirm: overrides.reservationAutoConfirm ?? truthy(process.env.RESERVATION_AUTO_CONFIRM),
    qrOrderingEnabled: overrides.qrOrderingEnabled ?? truthy(process.env.QR_ORDERING_ENABLED),
    qrSigningSecret: overrides.qrSigningSecret ?? process.env.QR_SIGNING_SECRET ?? (production ? null : randomBytes(32).toString('hex')),
    bootstrapOwnerEmail: overrides.bootstrapOwnerEmail ?? process.env.BOOTSTRAP_OWNER_EMAIL ?? null,
    bootstrapOwnerPassword: overrides.bootstrapOwnerPassword ?? process.env.BOOTSTRAP_OWNER_PASSWORD ?? null,
    sessionDays: Number(overrides.sessionDays ?? process.env.SESSION_DAYS ?? 30),
    razorpayKeyId: overrides.razorpayKeyId ?? process.env.RAZORPAY_KEY_ID ?? null,
    razorpayKeySecret: overrides.razorpayKeySecret ?? process.env.RAZORPAY_KEY_SECRET ?? null,
    razorpayWebhookSecret: overrides.razorpayWebhookSecret ?? process.env.RAZORPAY_WEBHOOK_SECRET ?? null,
    razorpayApiBase: overrides.razorpayApiBase ?? process.env.RAZORPAY_API_BASE ?? 'https://api.razorpay.com/v1',
    publicBaseUrl: overrides.publicBaseUrl ?? process.env.PUBLIC_BASE_URL ?? null,
  };
}

function parseHours(value) {
  if (!value) return null;
  const [opensAt, closesAt] = value.split('-').map((part) => part.trim());
  return /^\d{2}:\d{2}$/.test(opensAt) && /^\d{2}:\d{2}$/.test(closesAt) ? { opensAt, closesAt } : null;
}

function parseFulfilmentMethods(value, seedDemoData) {
  const permitted = new Set(['dine_in', 'takeaway', 'pickup', 'delivery']);
  if (!value) return seedDemoData ? ['dine_in', 'takeaway', 'pickup'] : [];
  return [...new Set(value.split(',').map((method) => method.trim()).filter((method) => permitted.has(method)))];
}

// Development fixtures are never created in production unless an owner explicitly opts in.
export const demoSeed = {
  categories: [
    { id: 'hot-coffee', name: 'Hot Coffee', sortOrder: 1 },
    { id: 'cold-coffee', name: 'Cold Coffee', sortOrder: 2 },
    { id: 'tea', name: 'Tea', sortOrder: 3 },
    { id: 'bakery', name: 'Bakery', sortOrder: 4 },
    { id: 'breakfast', name: 'Breakfast', sortOrder: 5 },
  ],
  items: [
    {
      id: 'demo-espresso',
      categoryId: 'hot-coffee',
      name: 'Demo Single-Origin Espresso',
      description: 'Development fixture — replace with an approved café beverage before launch.',
      priceMinor: 18000,
      dietary: 'vegan',
      ingredients: 'Arabica espresso beans, filtered water',
      allergens: '',
      featured: 1,
      variants: [
        { id: 'single', name: 'Single', priceDeltaMinor: 0 },
        { id: 'double', name: 'Double', priceDeltaMinor: 6000 },
      ],
      addons: [
        { id: 'extra-shot', name: 'Extra shot', priceDeltaMinor: 5000 },
      ],
    },
    {
      id: 'demo-oat-latte',
      categoryId: 'hot-coffee',
      name: 'Demo Roasted Oat Latte',
      description: 'Development fixture — replace with an approved café beverage before launch.',
      priceMinor: 32000,
      dietary: 'vegan',
      ingredients: 'Espresso, steamed oat milk',
      allergens: 'Oats',
      featured: 1,
      variants: [
        { id: 'regular', name: 'Regular', priceDeltaMinor: 0 },
        { id: 'large', name: 'Large', priceDeltaMinor: 8000 },
      ],
      addons: [
        { id: 'vanilla', name: 'Madagascar vanilla', priceDeltaMinor: 3500 },
        { id: 'extra-shot', name: 'Extra shot', priceDeltaMinor: 5000 },
      ],
    },
    {
      id: 'demo-cold-brew',
      categoryId: 'cold-coffee',
      name: 'Demo Slow-Steeped Cold Brew',
      description: 'Development fixture — replace with an approved café beverage before launch.',
      priceMinor: 28000,
      dietary: 'vegan',
      ingredients: 'Coarse-ground coffee, cold filtered water',
      allergens: '',
      featured: 1,
      variants: [
        { id: 'tall', name: 'Tall (300ml)', priceDeltaMinor: 0 },
        { id: 'carafe', name: 'Carafe (500ml)', priceDeltaMinor: 11000 },
      ],
      addons: [
        { id: 'oat-splash', name: 'Oat milk splash', priceDeltaMinor: 4000 },
      ],
    },
    {
      id: 'demo-matcha-whisked',
      categoryId: 'tea',
      name: 'Demo Ceremonial Matcha',
      description: 'Development fixture — replace with an approved café beverage before launch.',
      priceMinor: 34000,
      dietary: 'vegetarian',
      ingredients: 'Stone-milled green tea, milk or plant milk',
      allergens: 'Optional dairy',
      featured: 0,
      variants: [
        { id: 'hot', name: 'Hot', priceDeltaMinor: 0 },
        { id: 'iced', name: 'Iced', priceDeltaMinor: 2000 },
      ],
      addons: [
        { id: 'oat-milk', name: 'Oat milk swap', priceDeltaMinor: 4500 },
      ],
    },
    {
      id: 'demo-cardamom-bun',
      categoryId: 'bakery',
      name: 'Demo Cardamom Brioche Bun',
      description: 'Development fixture — replace with an approved pastry item before launch.',
      priceMinor: 22000,
      dietary: 'vegetarian',
      ingredients: 'Wheat flour, cultured butter, freshly ground green cardamom, raw sugar',
      allergens: 'Gluten, Dairy',
      featured: 1,
      variants: [],
      addons: [
        { id: 'warmed', name: 'Served warm', priceDeltaMinor: 0 },
      ],
    },
    {
      id: 'demo-sourdough-toast',
      categoryId: 'breakfast',
      name: 'Demo Heritage Sourdough & Whipped Butter',
      description: 'Development fixture — replace with an approved kitchen plate before launch.',
      priceMinor: 29000,
      dietary: 'vegetarian',
      ingredients: 'Country sourdough, cultured sea-salt butter, seasonal preserve',
      allergens: 'Gluten, Dairy',
      featured: 0,
      variants: [
        { id: 'two-slices', name: '2 slices', priceDeltaMinor: 0 },
        { id: 'four-slices', name: '4 slices', priceDeltaMinor: 14000 },
      ],
      addons: [
        { id: 'poached-eggs', name: 'Two poached eggs', priceDeltaMinor: 9000 },
      ],
    },
  ],
  tables: [
    { id: 'hall-1', label: 'Window table 1', zone: 'Dining room', description: 'Sunlit corner beside the terrace glazing', seats: 4, minimumSpendMinor: 0, mapX: 33, mapY: 48, sceneX: -3.2, sceneZ: -4.4, tableType: 'square4' },
    { id: 'hall-2', label: 'Window table 2', zone: 'Dining room', description: 'Warm stone table facing the reflection pool', seats: 4, minimumSpendMinor: 0, mapX: 61, mapY: 48, sceneX: 2.0, sceneZ: -4.4, tableType: 'square4' },
    { id: 'hall-4', label: 'Dining table 4', zone: 'Dining room', description: 'Intimate two-top framed by carved timber screens', seats: 2, minimumSpendMinor: 0, mapX: 47, mapY: 68, sceneX: -0.6, sceneZ: -0.4, tableType: 'round2' },
    { id: 'bar-1', label: 'Bar table 1', zone: 'Bar', description: 'Front-row tasting seats at the espresso bar', seats: 2, minimumSpendMinor: 0, mapX: 28, mapY: 64, sceneX: -4.2, sceneZ: -1.2, tableType: 'bar2' },
    { id: 'lounge-1', label: 'Lounge table 1', zone: 'Lounge', description: 'Velvet banquette nook beneath brass gallery lights', seats: 4, minimumSpendMinor: 0, mapX: 81, mapY: 72, sceneX: 5.9, sceneZ: 0.4, tableType: 'lounge4' },
    { id: 'terrace-1', label: 'Terrace table 1', zone: 'Poolside terrace', description: 'Open-air stonework beside the reflecting pool', seats: 4, minimumSpendMinor: 0, mapX: 25, mapY: 17, sceneX: -4.8, sceneZ: -10.8, tableType: 'terrace4' },
    { id: 'deck-1', label: 'Sunset deck', zone: 'Sunset deck', description: 'Timber pergola table under evening string lights', seats: 6, minimumSpendMinor: 0, mapX: 78, mapY: 18, sceneX: 5.4, sceneZ: -10.6, tableType: 'deck6' },
  ],
  inventory: [
    { id: 'ing-espresso-beans', name: 'Demo Espresso Roast Beans', quantityMilliunits: 5000000, reorderLevelMilliunits: 1000000, unit: 'g' },
    { id: 'ing-oat-milk', name: 'Demo Barista Oat Milk', quantityMilliunits: 24000000, reorderLevelMilliunits: 5000000, unit: 'ml' },
    { id: 'ing-cardamom', name: 'Demo Green Cardamom Pods', quantityMilliunits: 850000, reorderLevelMilliunits: 250000, unit: 'g' },
  ],
  reservationHours: { opensAt: '08:00', closesAt: '22:00' },
};
