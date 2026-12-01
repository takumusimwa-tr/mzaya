'use strict';
const { randomUUID } = require('node:crypto');
const PROFILES = Object.freeze({
  small: Object.freeze({ customers: 20, vendors: 18, riders: 12, products: 180 }),
  demo: Object.freeze({ customers: 1000, vendors: 100, riders: 150, products: 5000 }),
  stress: Object.freeze({ customers: 10000, vendors: 1000, riders: 1500, products: 50000 }),
});
const CATEGORIES = ['food', 'grocery', 'materials'];
const PRODUCTS = {
  food: [['Sadza with slow-cooked beef stew and seasonal greens', 'Mains', 4.25, 0.7], ['Grilled chicken and chips', 'Meals', 6, 0.6], ['Maheu 500 ml', 'Drinks', 1.25, 0.5], ['Family vegetable rice platter', 'Family', 12.5, 1.5], ['Tomato and onion relish', 'Sides', 2, 0.3]],
  grocery: [['Roller meal 10 kg', 'Staples', 8.5, 10], ['Fresh tomatoes 1 kg', 'Produce', 1.75, 1], ['Cooking oil 2 L', 'Pantry', 4.5, 2], ['Long-life whole milk 1 L', 'Dairy', 1.6, 1], ['Free-range eggs tray of 30', 'Fresh', 5.75, 2]],
  materials: [['Portland cement 50 kg', 'Building', 10.5, 50], ['PVC plumbing pipe 110 mm', 'Plumbing', 7, 2], ['Weather-resistant exterior paint 5 L', 'Paint', 19.5, 6], ['Galvanised roofing sheet 3 m', 'Roofing', 14, 5], ['Box of masonry screws', 'Tools', 3.5, 0.5]],
};
const SHOP_NAMES = { food: 'Acacia Community Kitchen and Family Restaurant', grocery: 'Mopane Fresh Food and Household Market', materials: 'Msasa Building Materials and Home Improvement Supply' };
function planCatalog(profileName) {
  const profile = PROFILES[profileName];
  if (!Object.hasOwn(PROFILES, profileName)) throw new Error('Profile must be small, demo or stress');
  const vendors = Array.from({ length: profile.vendors }, (_, i) => ({ index: i, category: CATEGORIES[i % 3], paused: i % 7 === 6, rating: i % 5 === 0 ? 0 : 3.5 + (i % 15) / 10 }));
  const products = Array.from({ length: profile.products }, (_, i) => {
    const vendorIndex = i % profile.vendors;
    const category = vendors[vendorIndex].category;
    const round = Math.floor(i / profile.vendors);
    const [name, section, price, weight] = PRODUCTS[category][round % PRODUCTS[category].length];
    return { vendorIndex, name: `${name}${round >= 5 ? ` (variant ${round + 1})` : ''}`, category: section, price_usd: Number((price + (vendorIndex % 5) * 0.25).toFixed(2)), weight_kg: weight, is_available: round % 10 !== 9, prep_minutes: category === 'food' ? 15 : 5, imageCategory: category, hasImage: i % 4 !== 3 };
  });
  return { profile, vendors, products };
}
async function bulk(Model, rows, transaction) {
  for (let start = 0; start < rows.length; start += 500) await Model.bulkCreate(rows.slice(start, start + 500), { transaction, validate: true });
}
async function seedCommercialCatalog({ sequelize, models, AdCampaign, passwordHash, profileName = 'small', assetBase = null }) {
  // Defence in depth: only exact local integration/demo URLs, matching database name.
  const { assertIntegrationUrl } = require('./integrationDatabaseGuard');
  const { assertDemoUrl } = require('./demoDatabaseGuard');
  if (process.env.NODE_ENV !== 'test') throw new Error('STOP: Catalog seeding is synthetic-test only');
  let target;
  try { target = assertIntegrationUrl(process.env.DB_URL); } catch { target = assertDemoUrl(process.env.DB_URL); }
  const [db] = await sequelize.query('SELECT current_database() AS name');
  if (db[0]?.name !== target.pathname.slice(1)) throw new Error('STOP: Connected DB does not match synthetic catalog target');
  if (!passwordHash || typeof passwordHash !== 'string') throw new Error('Password hash is required');
  const { profile, vendors, products } = planCatalog(profileName);
  const { City, User, Brand, Vendor, MenuItem, Rider } = models;
  const cityId = randomUUID();
  const city = { id: cityId, name: 'Harare Demo City and Greater Metropolitan Area', slug: 'harare-demo-city', is_active: true, center: { lat: -17.8292, lng: 31.0522 }, bounds: { north: -17.70, south: -17.95, east: 31.20, west: 30.95 } };
  const users = [], brands = [], branches = [], riders = [], accounts = {}, branchIds = [];
  let sequence = 0;
  const user = (role, name) => {
    const u = { id: randomUUID(), role, name, phone: `079${String(++sequence).padStart(7, '0')}`, password: passwordHash, city_id: cityId, isVerified: true };
    users.push(u);
    if (!accounts[role]) accounts[role] = { id: u.id, phone: u.phone };
    return u;
  };
  const asset = (category) => assetBase ? `${assetBase}/${category}.svg` : null;
  for (let i = 0; i < profile.customers; i++) user('customer', `Demo Customer ${i + 1}`);
  user('admin', 'Demo Administrator');
  for (let i = 0; i < profile.riders; i++) {
    const u = user('rider', `Demo Mzaya ${i + 1}`);
    riders.push({ id: randomUUID(), user_id: u.id, city_id: cityId, vehicle_type: 'bike', is_online: i % 4 !== 3, is_approved: true, current_location: { lat: -17.83 + (i % 20) * 0.001, lng: 31.05, updated_at: new Date().toISOString() } });
  }
  for (const v of vendors) {
    const u = user('vendor', `Demo Vendor ${v.index + 1}`);
    const brandId = randomUUID(), branchId = randomUUID();
    const name = `${SHOP_NAMES[v.category]} ${v.index + 1} (Demo)`;
    brands.push({ id: brandId, owner_id: u.id, name, category: v.category, is_active: true, rating: v.rating, cover_url: v.index % 4 === 3 ? null : asset(v.category) });
    branches.push({ id: branchId, owner_id: u.id, brand_id: brandId, branch_name: `Demo Branch ${v.index + 1}`, name, city_id: cityId, category: v.category, phone: u.phone, address: `Synthetic test address ${v.index + 1}, Harare`, location: { lat: -17.83, lng: 31.05 + (v.index % 20) * 0.001 }, is_active: true, is_open: !v.paused, is_paused: v.paused });
    branchIds.push(branchId);
  }
  const items = products.map(({ vendorIndex, imageCategory, hasImage, ...p }) => ({ ...p, id: randomUUID(), vendor_id: branchIds[vendorIndex], description: 'Synthetic catalog item for interface testing. Not an actual offer.', image_url: hasImage ? asset(imageCategory) : null }));
  const now = Date.now();
  const campaigns = brands.filter((_, i) => i < Math.min(50, brands.length) && i % 2 === 0).map((brand, i) => ({ id: randomUUID(), brand_id: brand.id, city_id: cityId, category: brand.category, title: `Demo offer ${i + 1}: discover something new today`, description: 'Synthetic sponsored placement for responsive and accessibility testing.', image_url: asset(brand.category), cta: 'Explore vendor', status: 'approved', starts_at: new Date(now - 86400000), ends_at: new Date(now + 7 * 86400000) }));
  await sequelize.transaction(async transaction => {
    await City.create(city, { transaction });
    await bulk(User, users, transaction);
    await bulk(Brand, brands, transaction);
    await bulk(Vendor, branches, transaction);
    await bulk(Rider, riders, transaction);
    await bulk(MenuItem, items, transaction);
    await bulk(AdCampaign, campaigns, transaction);
  });
  return { accounts, city: { id: cityId, name: city.name, slug: city.slug }, counts: { ...profile, campaigns: campaigns.length }, firstFoodBrand: brands[0].name };
}
module.exports = { PROFILES, planCatalog, seedCommercialCatalog };
