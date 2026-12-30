import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { connectDB } from '../config/db.js';
import { User } from '../models/User.js';
import { Business } from '../models/Business.js';
import { BusinessMember } from '../models/BusinessMember.js';
import { SubscriptionPlan } from '../models/SubscriptionPlan.js';
import { Subscription } from '../models/Subscription.js';
import { Branch } from '../models/Branch.js';
import { Equipment } from '../models/Equipment.js';
import { EquipmentAsset } from '../models/EquipmentAsset.js';
import { Customer } from '../models/Customer.js';
import { Booking } from '../models/Booking.js';
import { MaintenanceRecord } from '../models/MaintenanceRecord.js';

const DEMO_EMAIL = (process.env.DEMO_EMAIL || 'akhil1842002@gmail.com').trim().toLowerCase();
const DEMO_PHONE = (process.env.DEMO_PHONE || '9000099999').trim();
const DEMO_PASSWORD = process.env.DEMO_PASSWORD || 'Demo@12345';

async function ensureEquipment({ businessId, branchId, name, assetCode, ...eqFields }) {
  let eq = await Equipment.findOne({ businessId, name });
  if (!eq) {
    eq = await Equipment.create({ businessId, branchId, name, ...eqFields });
  }
  let asset = null;
  if (eq.trackingType === 'serialized' && assetCode) {
    asset = await EquipmentAsset.findOne({ businessId, equipmentId: eq._id, assetCode });
    if (!asset) {
      asset = await EquipmentAsset.create({
        businessId,
        equipmentId: eq._id,
        branchId,
        assetCode,
        status: 'available',
      });
    }
  }
  return { eq, asset };
}

async function run() {
  await connectDB();

  let user = await User.findOne({ email: DEMO_EMAIL });
  if (!user) {
    const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);
    user = await User.create({
      name: 'Akhil Demo',
      email: DEMO_EMAIL,
      phone: DEMO_PHONE,
      passwordHash,
      userType: 'business_owner',
      status: 'active',
    });
    console.log(`Created demo owner user: ${DEMO_EMAIL}`);
  } else {
    console.log(`Found existing user: ${DEMO_EMAIL} (${user._id})`);
  }

  let business = await Business.findOne({ ownerId: user._id });
  if (!business) {
    business = await Business.create({
      name: 'RentFlow Demo Yard',
      ownerId: user._id,
      phone: user.phone || DEMO_PHONE,
      email: DEMO_EMAIL,
      primaryCategorySlug: 'construction-equipment',
      town: 'Marthandam',
      district: 'Kanyakumari',
      state: 'Tamil Nadu',
      pinCode: '629165',
      status: 'active',
    });
    console.log(`Created demo business: ${business.name} (${business._id})`);
  } else {
    console.log(`Found existing business: ${business.name} (${business._id})`);
  }

  await BusinessMember.findOneAndUpdate(
    { businessId: business._id, userId: user._id },
    { $set: { isOwner: true, status: 'active' } },
    { upsert: true, new: true }
  );

  const plan =
    (await SubscriptionPlan.findOne({ slug: 'professional', isActive: true })) ||
    (await SubscriptionPlan.findOne({ isActive: true }).sort({ displayOrder: -1 }));

  if (!plan) {
    throw new Error('No active SubscriptionPlan found in database.');
  }

  const now = new Date();
  const lifetimeRenewal = new Date('2099-12-31T23:59:59.000Z');
  await Subscription.findOneAndUpdate(
    { businessId: business._id },
    {
      $set: {
        planId: plan._id,
        billingCycle: 'annual',
        status: 'active',
        startDate: now,
        renewalDate: lifetimeRenewal,
        amountPaise: 0,
        entitlements: plan.limits,
      },
    },
    { upsert: true, new: true }
  );
  console.log(`Set lifetime active subscription (${plan.name}, expires 2099-12-31) for ${business.name}`);

  // 1. Branches
  let mainBranch = await Branch.findOne({ businessId: business._id, isMain: true });
  if (!mainBranch) {
    mainBranch = await Branch.findOneAndUpdate(
      { businessId: business._id, code: 'MAIN-01' },
      {
        $setOnInsert: {
          businessId: business._id,
          name: 'Main Yard',
          code: 'MAIN-01',
          phone: business.phone || DEMO_PHONE,
          town: business.town || 'Marthandam',
          district: business.district || 'Kanyakumari',
          isMain: true,
        },
      },
      { upsert: true, new: true }
    );
  }
  await Branch.findOneAndUpdate(
    { businessId: business._id, code: 'SOUTH-02' },
    {
      $setOnInsert: {
        businessId: business._id,
        name: 'South Depot (Demo)',
        code: 'SOUTH-02',
        phone: '9000088802',
        town: 'Kuzhithurai',
        district: business.district || 'Kanyakumari',
        isMain: false,
      },
    },
    { upsert: true, new: true }
  );
  console.log('Ensured sample branches');

  // 2. Equipment & Assets
  const jcbData = await ensureEquipment({
    businessId: business._id,
    branchId: mainBranch._id,
    name: 'JCB 3DX Backhoe Loader (Demo)',
    categorySlug: 'construction-equipment',
    subcategorySlug: 'jcb',
    trackingType: 'serialized',
    totalQuantity: 1,
    defaultUnit: 'hour',
    rates: { hourlyPaise: 120000, dailyPaise: 850000 },
    securityDepositPaise: 500000,
    assetCode: 'DEMO-JCB-01',
  });

  const genData = await ensureEquipment({
    businessId: business._id,
    branchId: mainBranch._id,
    name: '15 kVA Diesel Generator (Demo)',
    categorySlug: 'construction-equipment',
    trackingType: 'serialized',
    totalQuantity: 1,
    defaultUnit: 'day',
    rates: { dailyPaise: 250000, weeklyPaise: 1500000 },
    securityDepositPaise: 300000,
    assetCode: 'DEMO-GEN-01',
  });

  const mixerData = await ensureEquipment({
    businessId: business._id,
    branchId: mainBranch._id,
    name: 'Concrete Mixer 10/7 (Demo)',
    categorySlug: 'construction-equipment',
    subcategorySlug: 'concrete-mixer',
    trackingType: 'serialized',
    totalQuantity: 1,
    defaultUnit: 'day',
    rates: { dailyPaise: 180000, weeklyPaise: 1000000 },
    securityDepositPaise: 200000,
    assetCode: 'DEMO-MIX-01',
  });

  const propsData = await ensureEquipment({
    businessId: business._id,
    branchId: mainBranch._id,
    name: 'MS Scaffolding Props (Demo)',
    categorySlug: 'construction-equipment',
    subcategorySlug: 'scaffolding-shuttering',
    trackingType: 'quantity',
    totalQuantity: 100,
    defaultUnit: 'day',
    rates: { dailyPaise: 2500, monthlyPaise: 50000 },
  });
  console.log('Ensured sample equipment & assets');

  // 3. Customers
  const custDefs = [
    { name: 'Kumar Builders (Demo)', phone: '9000011101', customerType: 'contractor', town: 'Marthandam' },
    { name: 'Siva Events (Demo)', phone: '9000011102', customerType: 'business', town: 'Kuzhithurai' },
    { name: 'Arun Walk-in (Demo)', phone: '9000011103', customerType: 'individual', town: 'Kaliakkavilai' },
  ];
  const customers = [];
  for (const c of custDefs) {
    const doc = await Customer.findOneAndUpdate(
      { businessId: business._id, phone: c.phone },
      { $setOnInsert: { businessId: business._id, ...c } },
      { upsert: true, new: true }
    );
    customers.push(doc);
  }
  console.log('Ensured sample customers');

  // 4. Bookings
  const bookingDefs = [
    {
      bookingNumber: 'DEMO-BK-101',
      customerId: customers[0]._id,
      customerName: customers[0].name,
      customerPhone: customers[0].phone,
      items: [
        {
          equipmentId: genData.eq._id,
          equipmentName: genData.eq.name,
          assetId: genData.asset?._id,
          assetCode: genData.asset?.assetCode || 'DEMO-GEN-01',
          quantity: 1,
          rentalUnit: 'day',
          duration: 2,
          unitRatePaise: 250000,
          lineTotalPaise: 500000,
        },
      ],
      startDate: new Date(now.getTime() + 86400000),
      endDate: new Date(now.getTime() + 3 * 86400000),
      pricing: {
        rentalSubtotalPaise: 500000,
        totalAmountPaise: 500000,
        securityDepositPaise: 200000,
        advancePaidPaise: 150000,
        paidAmountPaise: 150000,
        balancePaise: 350000,
      },
      status: 'confirmed',
    },
    {
      bookingNumber: 'DEMO-BK-102',
      customerId: customers[1]._id,
      customerName: customers[1].name,
      customerPhone: customers[1].phone,
      items: [
        {
          equipmentId: propsData.eq._id,
          equipmentName: propsData.eq.name,
          quantity: 20,
          rentalUnit: 'day',
          duration: 2,
          returnedQuantity: 20,
          unitRatePaise: 2500,
          lineTotalPaise: 100000,
        },
      ],
      startDate: new Date(now.getTime() - 5 * 86400000),
      endDate: new Date(now.getTime() - 3 * 86400000),
      pricing: {
        rentalSubtotalPaise: 100000,
        totalAmountPaise: 100000,
        paidAmountPaise: 100000,
        balancePaise: 0,
      },
      status: 'completed',
    },
    {
      bookingNumber: 'DEMO-BK-103',
      customerId: customers[2]._id,
      customerName: customers[2].name,
      customerPhone: customers[2].phone,
      items: [
        {
          equipmentId: mixerData.eq._id,
          equipmentName: mixerData.eq.name,
          assetId: mixerData.asset?._id,
          assetCode: mixerData.asset?.assetCode || 'DEMO-MIX-01',
          quantity: 1,
          rentalUnit: 'day',
          duration: 3,
          unitRatePaise: 180000,
          lineTotalPaise: 540000,
        },
      ],
      startDate: new Date(now.getTime() - 86400000),
      endDate: new Date(now.getTime() + 2 * 86400000),
      pricing: {
        rentalSubtotalPaise: 540000,
        totalAmountPaise: 540000,
        securityDepositPaise: 100000,
        advancePaidPaise: 200000,
        paidAmountPaise: 200000,
        balancePaise: 340000,
      },
      status: 'active',
    },
  ];
  for (const bk of bookingDefs) {
    await Booking.findOneAndUpdate(
      { businessId: business._id, bookingNumber: bk.bookingNumber },
      { $setOnInsert: { businessId: business._id, ...bk } },
      { upsert: true, new: true }
    );
  }
  console.log('Ensured sample bookings');

  // 5. Maintenance Logs
  const maintDefs = [
    {
      equipmentId: jcbData.eq._id,
      assetId: jcbData.asset?._id,
      recordType: 'scheduled',
      title: 'Hydraulic oil & filter service (Demo)',
      description: '500-hour routine hydraulic filter and oil replacement',
      priority: 'medium',
      scheduledDate: now,
      expectedReturnDate: new Date(now.getTime() + 2 * 86400000),
      serviceProvider: 'Marthandam Heavy Service',
      costPaise: 350000,
      status: 'in_progress',
      createdBy: user._id,
    },
    {
      equipmentId: genData.eq._id,
      assetId: genData.asset?._id,
      recordType: 'scheduled',
      title: 'AVR & coolant inspection (Demo)',
      description: 'Completed pre-rental alternator check',
      priority: 'low',
      scheduledDate: new Date(now.getTime() - 7 * 86400000),
      completedDate: new Date(now.getTime() - 6 * 86400000),
      serviceProvider: 'PowerTech Workshop',
      costPaise: 120000,
      status: 'completed',
      createdBy: user._id,
    },
  ];
  for (const m of maintDefs) {
    await MaintenanceRecord.findOneAndUpdate(
      { businessId: business._id, title: m.title },
      { $setOnInsert: { businessId: business._id, ...m } },
      { upsert: true, new: true }
    );
  }
  console.log('Ensured sample maintenance logs');

  console.log('Demo seed completed cleanly.');
  await mongoose.disconnect();
}

run().catch((err) => {
  console.error('Demo seed failed:', err);
  process.exit(1);
});
