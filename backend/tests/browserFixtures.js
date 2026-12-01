const jwt = require('jsonwebtoken');
const bcrypt = require('bcrypt');
const { sequelize, models } = require('./setup');
const AdCampaign = require('../src/models/adCampaignModel');
const { seedCommercialCatalog } = require('./commercialCatalog');
const { makeCity, makeUser, makeVendor, makeMenuItem, makeRider } = require('./setup');

async function seedWorld() {
  const city = await makeCity();
  let catalog;
  const accounts = {};
  for (const role of ['customer', 'rider', 'vendor', 'admin']) {
    const user = await makeUser(role, { city_id: city.id });
    accounts[role] = { id: user.id, phone: user.phone, password: 'test1234' };
    if (role === 'rider') await makeRider(user, city);
    if (role === 'vendor') {
      const { branch, brand } = await makeVendor(user, city);
      const item = await makeMenuItem(branch);
      catalog = { brandName: brand.name, branchId: branch.id, itemId: item.id, itemName: item.name };
    }
  }
  return { accounts, catalog, city: { id: city.id, slug: city.slug, name: city.name } };
}
async function seedBrowserFixtures() {
  const delivery = await seedWorld();
  const checkout = await seedWorld();
  const resilience = await seedWorld();
  const paymentRecovery = await seedWorld();
  const deliveryRecovery = await seedWorld();
  const authRecovery = await seedWorld();
  const responsive = {};
  for (const size of ['mobile', 'tablet', 'desktop']) responsive[size] = await seedWorld();
  const commercial = await seedCommercialCatalog({ sequelize, models, AdCampaign, passwordHash: await bcrypt.hash('test1234', 10), profileName: 'small', assetBase: 'http://127.0.0.1:5177/tests/fixtures/catalog' });
  commercial.accounts = Object.fromEntries(Object.entries(commercial.accounts).map(([role, account]) => [role, { ...account, password: 'test1234' }]));
  const expiredToken = jwt.sign({ id: authRecovery.accounts.customer.id, role: 'customer', phone: authRecovery.accounts.customer.phone }, process.env.JWT_SECRET, { expiresIn: -60 });
  return { ...delivery, checkout, resilience, paymentRecovery, deliveryRecovery, responsive, commercial, authRecovery: { ...authRecovery, expiredToken } };
}
module.exports = { seedBrowserFixtures };
