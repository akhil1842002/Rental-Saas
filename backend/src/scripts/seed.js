import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { connectDB } from '../config/db.js';
import { User } from '../models/User.js';
import { Business } from '../models/Business.js';
import { BusinessMember } from '../models/BusinessMember.js';
import { Category } from '../models/Category.js';
import { SubscriptionPlan } from '../models/SubscriptionPlan.js';
import { Subscription } from '../models/Subscription.js';
import { Equipment } from '../models/Equipment.js';
import { EquipmentAsset } from '../models/EquipmentAsset.js';
import { Customer } from '../models/Customer.js';
import { Booking } from '../models/Booking.js';
import { Invoice } from '../models/Invoice.js';
import { Payment } from '../models/Payment.js';
import { TenantRole } from '../models/TenantRole.js';
import { Branch } from '../models/Branch.js';
import { MaintenanceRecord } from '../models/MaintenanceRecord.js';
import { SupportTicket } from '../models/SupportTicket.js';
import { PlatformSettings } from '../models/PlatformSettings.js';

async function seed() {
  await connectDB();
  console.log('Connected to MongoDB. Seeding initial data...');

  const categories = [
    {
      name: 'Construction Equipment',
      nameTa: 'கட்டுமான இயந்திரங்கள்',
      slug: 'construction-equipment',
      description: 'JCB, Excavators, Concrete Mixers, Road Rollers',
      icon: 'Engineering',
      isLaunchFocus: true,
      requiresMeterFuel: true,
      displayOrder: 1,
      enabledRentalUnits: ['hour', 'day', 'week', 'month'],
      bookingAttributes: [
        { key: 'site_contact', label: 'Site Contact Phone', type: 'text', required: false, isActive: true, displayOrder: 0 },
        { key: 'operator_required', label: 'Operator Required', type: 'boolean', required: false, isActive: true, displayOrder: 1 },
        { key: 'work_type', label: 'Work Type', type: 'text', required: false, isActive: true, displayOrder: 2 },
      ],
      subcategories: [
        {
          name: 'JCB / Backhoe Loader',
          nameTa: 'ஜேசிபி',
          slug: 'jcb',
          attributes: [
            { key: 'equipmentName', label: 'Equipment Name', type: 'text', required: true, errorMessage: 'Please enter Equipment Name' },
            { key: 'trackingType', label: 'Tracking Type', type: 'dropdown', options: ['Individual Unit', 'Bulk Quantity'], required: true },
            { key: 'machineCode', label: 'Machine / Asset Code', type: 'text', required: true, errorMessage: 'Please enter Machine / Asset Code' },
            { key: 'dailyRate', label: 'Daily Rental Rate (₹)', type: 'number', unit: '₹/day', required: true },
            { key: 'hourlyRate', label: 'Hourly Rental Rate (₹)', type: 'number', unit: '₹/hr', required: false },
            { key: 'fuelType', label: 'Fuel Type', type: 'dropdown', options: ['Diesel', 'Electric'], required: false },
            { key: 'enginePowerHp', label: 'Engine Power', type: 'number', unit: 'HP', required: false },
            { key: 'bucketCapacity', label: 'Bucket Capacity', type: 'text', required: false },
            { key: 'hourMeter', label: 'Hour Meter', type: 'number', unit: 'hrs', required: false },
            { key: 'operatorIncluded', label: 'Operator Included', type: 'boolean', required: false },
          ],
        },
        { name: 'Excavators', nameTa: 'எக்ஸ்கவேட்டர்', slug: 'excavator' },
        { name: 'Mini Excavators', slug: 'mini-excavator' },
        { name: 'Bulldozers', slug: 'bulldozer' },
        { name: 'Wheel Loaders', slug: 'wheel-loader' },
        { name: 'Cranes & Mobile Cranes', slug: 'crane' },
        {
          name: 'Concrete Mixers',
          nameTa: 'கான்கிரீட் மிக்ஸர்',
          slug: 'concrete-mixer',
          attributes: [
            { key: 'equipmentName', label: 'Mixer Name', type: 'text', required: true },
            { key: 'trackingType', label: 'Tracking Type', type: 'dropdown', options: ['Individual Unit', 'Bulk Quantity'], required: true },
            { key: 'machineCode', label: 'Machine Code', type: 'text', required: false },
            { key: 'dailyRate', label: 'Daily Rental Rate (₹)', type: 'number', unit: '₹/day', required: true },
            { key: 'fuelType', label: 'Power / Fuel Type', type: 'dropdown', options: ['Diesel', 'Electric', 'Petrol'], required: false },
            { key: 'mixingCapacity', label: 'Mixing Capacity', type: 'text', required: false },
            { key: 'motorPower', label: 'Motor Power', type: 'text', required: false },
          ],
        },
        { name: 'Road Rollers & Compactors', slug: 'road-roller' },
        {
          name: 'Scaffolding & Shuttering',
          slug: 'scaffolding-shuttering',
          attributes: [
            { key: 'equipmentName', label: 'Item Name', type: 'text', required: true },
            { key: 'trackingType', label: 'Tracking Type', type: 'dropdown', options: ['Bulk Quantity', 'Individual Unit'], required: true },
            { key: 'totalQuantity', label: 'Total Stock Quantity', type: 'number', required: true },
            { key: 'dailyRate', label: 'Daily Rate per Unit (₹)', type: 'number', unit: '₹/day', required: true },
            { key: 'material', label: 'Material', type: 'dropdown', options: ['Steel', 'Aluminium', 'MS Pipe'], required: false },
            { key: 'heightSize', label: 'Height / Panel Size', type: 'text', required: false },
            { key: 'frameType', label: 'Frame Type', type: 'text', required: false },
          ],
        },
      ],
      attributes: [
        { key: 'machineCode', label: 'Machine / Asset Code', type: 'text', required: true, errorMessage: 'Please enter Machine / Asset Code' },
        { key: 'dailyRate', label: 'Daily Rental Rate (₹)', type: 'number', unit: '₹/day', required: true, errorMessage: 'Please enter Daily Rental Rate' },
        { key: 'hourlyRate', label: 'Hourly Rental Rate (₹)', type: 'number', unit: '₹/hr', required: false },
        { key: 'fuelType', label: 'Fuel Type', labelTa: 'எரிபொருள்', type: 'dropdown', options: ['Diesel', 'Electric', 'Petrol'], required: false },
        { key: 'capacityTonnage', label: 'Capacity / Tonnage', type: 'text', required: false },
        { key: 'enginePowerHp', label: 'Engine Power', type: 'number', unit: 'HP', required: false },
        { key: 'operatingWeight', label: 'Operating Weight', type: 'text', unit: 'kg', required: false },
        { key: 'bucketCapacity', label: 'Bucket / Boom Capacity', type: 'text', required: false },
        { key: 'hourMeter', label: 'Hour Meter', labelTa: 'மணி நேர மீட்டர்', type: 'number', unit: 'hrs', required: false },
        { key: 'operatorIncluded', label: 'Operator Included', type: 'boolean', required: false },
        { key: 'transportAvailable', label: 'Transport Available', type: 'boolean', required: false },
        { key: 'machineCondition', label: 'Machine Condition', type: 'dropdown', options: ['Excellent', 'Good', 'Fair'], required: false },
        { key: 'attachmentsIncluded', label: 'Attachments Included', type: 'text', required: false },
      ],
      inspectionTemplate: {
        dispatchChecklist: ['Engine oil & coolant checked', 'Hydraulic hoses intact', 'Starting meter reading recorded'],
        returnChecklist: ['Body & bucket condition checked', 'Ending meter reading recorded', 'Fuel level verified'],
      },
    },
    {
      name: 'Tools & Machinery',
      nameTa: 'கருவிகள் & இயந்திரங்கள்',
      slug: 'tools-machinery',
      description: 'Drills, Cutters, Scaffolding, Vibrators, Generators',
      icon: 'Handyman',
      isLaunchFocus: true,
      displayOrder: 2,
      enabledRentalUnits: ['day', 'week', 'month', 'quantity'],
      subcategories: [
        { name: 'Scaffolding', nameTa: 'சாரக்கட்டு', slug: 'scaffolding' },
        { name: 'Power Tools', nameTa: 'பவர் டூல்ஸ்', slug: 'power-tools' },
        { name: 'Generators', nameTa: 'ஜெனரேட்டர்', slug: 'generators' },
        { name: 'Welding Machines', slug: 'welding-machines' },
        { name: 'Water & Submersible Pumps', slug: 'water-pumps' },
      ],
      attributes: [
        { key: 'dailyRate', label: 'Daily Rental Rate (₹)', type: 'number', unit: '₹/day', required: true, errorMessage: 'Please enter Daily Rental Rate' },
        { key: 'powerSource', label: 'Power Source', type: 'dropdown', options: ['Electric 220V', '3-Phase', 'Battery', 'Diesel', 'Manual'], required: false },
        { key: 'powerRating', label: 'Power / Output Rating', labelTa: 'மின் திறன்', type: 'text', required: false },
        { key: 'sizeHeight', label: 'Size / Height', type: 'text', required: false },
        { key: 'brand', label: 'Brand', type: 'text', required: false },
        { key: 'model', label: 'Model', type: 'text', required: false },
        { key: 'serialNumber', label: 'Serial Number', type: 'text', required: false },
        { key: 'accessoriesIncluded', label: 'Accessories Included', type: 'text', required: false },
        { key: 'condition', label: 'Condition', type: 'dropdown', options: ['Excellent', 'Good', 'Fair'], required: false },
        { key: 'safetyInspectionStatus', label: 'Safety Inspection Status', type: 'dropdown', options: ['Passed', 'Pending', 'Due'], required: false },
      ],
      inspectionTemplate: {
        dispatchChecklist: ['Tool tested working', 'Power cable / accessories included'],
        returnChecklist: ['Tool working properly', 'All accessories returned'],
      },
    },
    {
      name: 'Event & Function Equipment',
      nameTa: 'விழா & நிகழ்ச்சி உபகரணங்கள்',
      slug: 'event-function',
      description: 'Chairs, Tables, Shamiana Tents, Sound Systems, Lighting',
      icon: 'Celebration',
      isLaunchFocus: true,
      displayOrder: 3,
      enabledRentalUnits: ['day', 'quantity', 'custom'],
      subcategories: [
        {
          name: 'Chairs & Tables',
          nameTa: 'நாற்காலி & மேசை',
          slug: 'chairs-tables',
          attributes: [
            { key: 'equipmentName', label: 'Item Name', type: 'text', required: true },
            { key: 'trackingType', label: 'Tracking Type', type: 'dropdown', options: ['Bulk Quantity', 'Individual Unit'], required: true },
            { key: 'totalQuantity', label: 'Total Stock Quantity', type: 'number', required: true },
            { key: 'dailyRate', label: 'Daily Rate per Piece (₹)', type: 'number', unit: '₹/day', required: true },
            { key: 'material', label: 'Material', type: 'dropdown', options: ['Plastic', 'Steel', 'Wooden', 'Fabric'], required: false },
            { key: 'color', label: 'Color', type: 'text', required: false },
            { key: 'missingItemCharge', label: 'Missing Item Charge (₹)', type: 'number', unit: '₹', required: false },
          ],
        },
        { name: 'Shamiana & Tents', nameTa: 'பந்தல் & டென்ட்', slug: 'tents' },
        {
          name: 'Sound & Lighting',
          nameTa: 'ஒலி & ஒளி',
          slug: 'sound-lighting',
          attributes: [
            { key: 'equipmentName', label: 'System / Light Name', type: 'text', required: true },
            { key: 'trackingType', label: 'Tracking Type', type: 'dropdown', options: ['Individual Unit', 'Bulk Quantity'], required: true },
            { key: 'totalQuantity', label: 'Total Stock Quantity', type: 'number', required: false },
            { key: 'dailyRate', label: 'Daily Rental Rate (₹)', type: 'number', unit: '₹/day', required: true },
            { key: 'outputPower', label: 'Output Power (Watts)', type: 'number', unit: 'W', required: false },
            { key: 'brand', label: 'Brand', type: 'text', required: false },
            { key: 'setupIncluded', label: 'Setup / Technician Included', type: 'boolean', required: false },
          ],
        },
        { name: 'Stage & Decoration', slug: 'stage-decoration' },
        { name: 'Catering Vessels', slug: 'catering-vessels' },
      ],
      attributes: [
        { key: 'dailyRate', label: 'Daily / Per-Piece Rate (₹)', type: 'number', unit: '₹/day', required: true, errorMessage: 'Please enter Daily / Per-Piece Rate' },
        { key: 'material', label: 'Material / Type', labelTa: 'பொருள்', type: 'dropdown', options: ['Plastic', 'Steel', 'Wooden', 'Fabric'], required: false },
        { key: 'sizeCapacity', label: 'Size / Capacity', type: 'text', required: false },
        { key: 'color', label: 'Color', type: 'text', required: false },
        { key: 'brand', label: 'Brand', type: 'text', required: false },
        { key: 'condition', label: 'Condition', type: 'dropdown', options: ['Excellent', 'Good', 'Fair'], required: false },
        { key: 'deliveryAvailable', label: 'Delivery Available', type: 'boolean', required: false },
        { key: 'setupIncluded', label: 'Setup / Installation Included', type: 'boolean', required: false },
        { key: 'missingItemCharge', label: 'Missing Item Charge (₹)', type: 'number', unit: '₹', required: false },
        { key: 'damageCharge', label: 'Damage Charge (₹)', type: 'number', unit: '₹', required: false },
      ],
      inspectionTemplate: {
        dispatchChecklist: ['Exact quantity counted', 'Cleanliness checked'],
        returnChecklist: ['Exact quantity returned', 'Check for broken/missing items'],
      },
    },
    {
      name: 'Agricultural Equipment',
      nameTa: 'விவசாய இயந்திரங்கள்',
      slug: 'agricultural-equipment',
      description: 'Tractors, Tillers, Harvesters, Sprayers',
      icon: 'Agriculture',
      isLaunchFocus: false,
      requiresMeterFuel: true,
      displayOrder: 4,
      enabledRentalUnits: ['hour', 'acre', 'day'],
      subcategories: [
        { name: 'Tractor', nameTa: 'டிராக்டர்', slug: 'tractor' },
        { name: 'Power Tiller & Rotavator', slug: 'power-tiller' },
        { name: 'Combine & Paddy Harvesters', slug: 'harvesters' },
        { name: 'Sprayers & Brush Cutters', slug: 'sprayers' },
      ],
      attributes: [
        { key: 'machineCode', label: 'Machine / Registration Code', type: 'text', required: false },
        { key: 'dailyRate', label: 'Daily Rental Rate (₹)', type: 'number', unit: '₹/day', required: true, errorMessage: 'Please enter Daily Rental Rate' },
        { key: 'hourlyRate', label: 'Hourly Rental Rate (₹)', type: 'number', unit: '₹/hr', required: false },
        { key: 'perAcreRate', label: 'Per Acre Rate (₹)', type: 'number', unit: '₹/acre', required: false },
        { key: 'engineHp', label: 'HP / Engine Power', type: 'number', unit: 'HP', required: false },
        { key: 'implementType', label: 'Attachment / Implement Type', type: 'dropdown', options: ['Rotavator', 'Cultivator', 'Trailer', 'Harvester', 'None'], required: false },
        { key: 'fuelType', label: 'Fuel Type', type: 'dropdown', options: ['Diesel', 'Petrol'], required: false },
        { key: 'workingWidth', label: 'Working Width', type: 'text', required: false },
        { key: 'hourMeter', label: 'Hour Meter', type: 'number', unit: 'hrs', required: false },
        { key: 'acreCapacity', label: 'Acre Capacity', type: 'text', required: false },
        { key: 'operatorIncluded', label: 'Operator Included', type: 'boolean', required: false },
        { key: 'transportAvailable', label: 'Transport Available', type: 'boolean', required: false },
      ],
    },
    {
      name: 'Vehicles & Car Rental',
      nameTa: 'வாகனங்கள் & கார் வாடகை',
      slug: 'vehicles-car-rental',
      description: 'Cars, Vans, Tempo Travellers, Pickup Trucks',
      icon: 'DirectionsCar',
      isLaunchFocus: false,
      requiresMeterFuel: true,
      displayOrder: 5,
      enabledRentalUnits: ['hour', 'day', 'week', 'month'],
      subcategories: [
        { name: 'Sedan / Hatchback', nameTa: 'கார்', slug: 'car' },
        { name: 'SUV / MUV', nameTa: 'எஸ்யூவி', slug: 'suv' },
        { name: 'Tempo Travellers', slug: 'tempo-travellers' },
        { name: 'Goods Carrier', nameTa: 'சரக்கு வாகனம்', slug: 'goods-carrier' },
        {
          name: 'Motorcycles & Scooters',
          slug: 'two-wheelers',
          attributes: [
            { key: 'equipmentName', label: 'Bike / Scooter Model', type: 'text', required: true },
            { key: 'trackingType', label: 'Tracking Type', type: 'dropdown', options: ['Individual Unit', 'Bulk Quantity'], required: true },
            { key: 'registrationNumber', label: 'Registration Number', type: 'text', required: true },
            { key: 'dailyRate', label: 'Daily Rental Rate (₹)', type: 'number', unit: '₹/day', required: true },
            { key: 'hourlyRate', label: 'Hourly Rental Rate (₹)', type: 'number', unit: '₹/hr', required: false },
            { key: 'fuelType', label: 'Fuel Type', type: 'dropdown', options: ['Petrol', 'Electric'], required: false },
            { key: 'engineCc', label: 'Engine CC', type: 'number', unit: 'cc', required: false },
            { key: 'odometer', label: 'Odometer', type: 'number', unit: 'km', required: false },
          ],
        },
      ],
      attributes: [
        { key: 'registrationNumber', label: 'Registration Number', type: 'text', required: true, errorMessage: 'Please enter Vehicle Registration Number' },
        { key: 'dailyRate', label: 'Daily Rental Rate (₹)', type: 'number', unit: '₹/day', required: true, errorMessage: 'Please enter Daily Rental Rate' },
        { key: 'hourlyRate', label: 'Hourly Rental Rate (₹)', type: 'number', unit: '₹/hr', required: false },
        { key: 'fuelType', label: 'Fuel Type', type: 'dropdown', options: ['Petrol', 'Diesel', 'EV', 'CNG'], required: true },
        { key: 'transmission', label: 'Transmission', type: 'dropdown', options: ['Manual', 'Automatic'], required: true },
        { key: 'seatingCapacity', label: 'Seating Capacity', type: 'number', unit: 'seats', required: false },
        { key: 'odometer', label: 'Odometer', type: 'number', unit: 'km', required: false },
        { key: 'acAvailable', label: 'AC Available', type: 'boolean', required: false },
        { key: 'insuranceExpiry', label: 'Insurance Expiry', type: 'date', required: false },
        { key: 'rcDocumentNumber', label: 'RC Document Number', type: 'text', required: false },
        { key: 'driverIncluded', label: 'Driver Included', type: 'boolean', required: false },
        { key: 'kmLimit', label: 'Kilometre Limit (per day)', type: 'number', unit: 'km', required: false },
        { key: 'extraKmRate', label: 'Extra Kilometre Rate (₹)', type: 'number', unit: '₹/km', required: false },
        { key: 'fuelPolicy', label: 'Fuel Policy', type: 'dropdown', options: ['Full-to-Full', 'Same-to-Same', 'Without Fuel'], required: false },
      ],
    },
    {
      name: 'Electronics, Camera & Laptop',
      nameTa: 'எலக்ட்ரானிக்ஸ், கேமரா & லேப்டாப்',
      slug: 'electronics-camera-laptop',
      description: 'Laptops, DSLR & Mirrorless Cameras, Drones, Projectors, LED Displays',
      icon: 'Laptop',
      isLaunchFocus: true,
      displayOrder: 6,
      enabledRentalUnits: ['day', 'week', 'month'],
      subcategories: [
        { name: 'Laptops', slug: 'laptops' },
        { name: 'DSLR & Mirrorless Cameras', slug: 'cameras' },
        { name: 'Camera Lenses & Gimbals', slug: 'lenses-gimbals' },
        { name: 'Drones', slug: 'drones' },
        { name: 'Projectors & LED Displays', slug: 'projectors-displays' },
      ],
      attributes: [
        { key: 'dailyRate', label: 'Daily Rental Rate (₹)', type: 'number', unit: '₹/day', required: true, errorMessage: 'Please enter Daily Rental Rate' },
        { key: 'weeklyRate', label: 'Weekly Rental Rate (₹)', type: 'number', unit: '₹/week', required: false },
        { key: 'brandSpecs', label: 'Brand / Model Specs', type: 'text', required: false },
        { key: 'processorRamStorage', label: 'Processor / RAM / Storage', type: 'text', required: false },
        { key: 'serialNumber', label: 'Serial Number', type: 'text', required: false },
        { key: 'accessoriesIncluded', label: 'Accessories Included', type: 'text', required: false },
        { key: 'condition', label: 'Condition', type: 'dropdown', options: ['Excellent', 'Good', 'Fair'], required: false },
        { key: 'warranty', label: 'Warranty / Coverage', type: 'text', required: false },
        { key: 'replacementValue', label: 'Replacement Value (₹)', type: 'number', unit: '₹', required: false },
        { key: 'damageMissingCharge', label: 'Damage / Missing Accessory Charge (₹)', type: 'number', unit: '₹', required: false },
      ],
    },
    {
      name: 'Home Appliances',
      slug: 'home-appliances',
      description: 'Air Conditioners, Refrigerators, Washing Machines, Water Purifiers',
      icon: 'Kitchen',
      isLaunchFocus: false,
      displayOrder: 7,
      enabledRentalUnits: ['day', 'week', 'month', 'custom'],
      subcategories: [
        { name: 'Air Conditioners', slug: 'air-conditioners' },
        { name: 'Refrigerators', slug: 'refrigerators' },
        { name: 'Washing Machines', slug: 'washing-machines' },
        { name: 'Water Purifiers & Dispensers', slug: 'water-purifiers' },
      ],
      attributes: [
        { key: 'dailyRate', label: 'Daily Rental Rate (₹)', type: 'number', unit: '₹/day', required: true, errorMessage: 'Please enter Daily Rental Rate' },
        { key: 'monthlyRate', label: 'Monthly Rental Rate (₹)', type: 'number', unit: '₹/month', required: false },
        { key: 'applianceType', label: 'Appliance Type', type: 'dropdown', options: ['AC', 'Refrigerator', 'Washing Machine', 'Water Purifier', 'Microwave', 'TV', 'Other'], required: false },
        { key: 'brand', label: 'Brand', type: 'text', required: false },
        { key: 'capacity', label: 'Capacity (Ton / L / kg)', type: 'text', required: false },
        { key: 'powerRating', label: 'Power / Star Rating', type: 'text', required: false },
        { key: 'inverterOrAuto', label: 'Inverter / Automatic', type: 'boolean', required: false },
        { key: 'installationIncluded', label: 'Installation Included', type: 'boolean', required: false },
        { key: 'condition', label: 'Condition', type: 'dropdown', options: ['Excellent', 'Good', 'Fair'], required: false },
      ],
    },
    {
      name: 'Medical & Healthcare',
      slug: 'medical-healthcare',
      description: 'Hospital Beds, Wheelchairs, Oxygen Concentrators, Patient Monitors',
      icon: 'MedicalServices',
      isLaunchFocus: false,
      displayOrder: 8,
      enabledRentalUnits: ['day', 'week', 'month'],
      subcategories: [
        { name: 'Hospital Beds', slug: 'hospital-beds' },
        { name: 'Wheelchairs & Mobility', slug: 'wheelchairs' },
        { name: 'Oxygen Concentrators', slug: 'oxygen-concentrators' },
        { name: 'Patient Monitors & CPAP', slug: 'patient-monitors' },
      ],
      attributes: [
        { key: 'dailyRate', label: 'Daily Rental Rate (₹)', type: 'number', unit: '₹/day', required: true, errorMessage: 'Please enter Daily Rental Rate' },
        { key: 'monthlyRate', label: 'Monthly Rental Rate (₹)', type: 'number', unit: '₹/month', required: false },
        { key: 'operationType', label: 'Operation Type', type: 'dropdown', options: ['Manual', 'Electric / Motorized'], required: false },
        { key: 'capacityOutput', label: 'Load Capacity / Output (LPM)', type: 'text', required: false },
        { key: 'weightCapacity', label: 'Max Patient Weight', type: 'number', unit: 'kg', required: false },
        { key: 'powerBackup', label: 'Battery / Power Backup', type: 'boolean', required: false },
        { key: 'sanitizedChecked', label: 'Sanitized & Safety Checked', type: 'boolean', required: false },
        { key: 'safetyInspectionDate', label: 'Last Safety Inspection Date', type: 'date', required: false },
        { key: 'condition', label: 'Condition', type: 'dropdown', options: ['Excellent', 'Good', 'Fair'], required: false },
      ],
    },
    {
      name: 'Cleaning & Gardening',
      slug: 'cleaning-gardening',
      description: 'Floor Scrubbers, Industrial Vacuums, Pressure Washers, Lawn Mowers, Chainsaws',
      icon: 'CleaningServices',
      isLaunchFocus: false,
      displayOrder: 9,
      enabledRentalUnits: ['hour', 'day', 'week', 'month'],
      subcategories: [
        { name: 'Floor Scrubbers & Polishers', slug: 'floor-scrubbers' },
        { name: 'Industrial Vacuum & Carpet Cleaners', slug: 'industrial-vacuums' },
        { name: 'Lawn Mowers & Hedge Trimmers', slug: 'lawn-mowers' },
        { name: 'Chainsaws & Leaf Blowers', slug: 'chainsaws' },
      ],
      attributes: [
        { key: 'dailyRate', label: 'Daily Rental Rate (₹)', type: 'number', unit: '₹/day', required: true, errorMessage: 'Please enter Daily Rental Rate' },
        { key: 'powerSource', label: 'Power Source', type: 'dropdown', options: ['Electric', 'Petrol', 'Battery'], required: false },
        { key: 'widthOrCapacity', label: 'Cleaning / Cutting Width', type: 'text', required: false },
        { key: 'pressureOrPower', label: 'Pressure / Power Rating', type: 'text', required: false },
        { key: 'tankCapacity', label: 'Tank Capacity', type: 'number', unit: 'L', required: false },
        { key: 'brand', label: 'Brand', type: 'text', required: false },
        { key: 'accessoriesIncluded', label: 'Nozzles / Blades Included', type: 'text', required: false },
        { key: 'condition', label: 'Condition', type: 'dropdown', options: ['Excellent', 'Good', 'Fair'], required: false },
      ],
    },
    {
      name: 'Party, Catering & Kitchen',
      slug: 'party-catering-kitchen',
      description: 'Commercial Cooking Ranges, Ovens, Food Warmers, Ice Machines, Chafing Dishes',
      icon: 'Restaurant',
      isLaunchFocus: false,
      displayOrder: 10,
      enabledRentalUnits: ['day', 'quantity', 'custom'],
      subcategories: [
        { name: 'Commercial Cooking Ranges & Ovens', slug: 'cooking-ranges' },
        { name: 'Food Warmers & Chafing Dishes', slug: 'food-warmers' },
        { name: 'Refrigerated Display & Ice Machines', slug: 'ice-machines' },
      ],
      attributes: [
        { key: 'dailyRate', label: 'Daily Rental Rate (₹)', type: 'number', unit: '₹/day', required: true, errorMessage: 'Please enter Daily Rental Rate' },
        { key: 'fuelOrPower', label: 'Fuel / Power Type', type: 'dropdown', options: ['LPG / Gas', 'Electric', 'Manual'], required: false },
        { key: 'capacityBurners', label: 'Capacity / Burner Count', type: 'text', required: false },
        { key: 'material', label: 'Material', type: 'dropdown', options: ['Stainless Steel', 'Aluminium', 'Other'], required: false },
        { key: 'sizeDimensions', label: 'Size / Dimensions', type: 'text', required: false },
        { key: 'deliveryAvailable', label: 'Delivery Available', type: 'boolean', required: false },
        { key: 'setupIncluded', label: 'Setup Included', type: 'boolean', required: false },
        { key: 'missingItemCharge', label: 'Missing Item Charge (₹)', type: 'number', unit: '₹', required: false },
        { key: 'condition', label: 'Condition', type: 'dropdown', options: ['Excellent', 'Good', 'Fair'], required: false },
      ],
    },
    {
      name: 'Marine & Water Equipment',
      slug: 'marine-water-equipment',
      description: 'Boats, Outboard Motors, Water Pumps, Diving Gear, Life Jackets',
      icon: 'DirectionsBoat',
      isLaunchFocus: false,
      requiresMeterFuel: true,
      displayOrder: 11,
      enabledRentalUnits: ['hour', 'day', 'week', 'month'],
      subcategories: [
        { name: 'Boats & Outboard Motors', slug: 'boats' },
        { name: 'Diving Equipment & Life Jackets', slug: 'diving-life-jackets' },
        { name: 'Water Storage Tanks', slug: 'water-tanks' },
      ],
      attributes: [
        { key: 'dailyRate', label: 'Daily Rental Rate (₹)', type: 'number', unit: '₹/day', required: true, errorMessage: 'Please enter Daily Rental Rate' },
        { key: 'hourlyRate', label: 'Hourly Rental Rate (₹)', type: 'number', unit: '₹/hr', required: false },
        { key: 'capacityPassengers', label: 'Capacity / Passenger Rating', type: 'text', required: false },
        { key: 'engineHp', label: 'Engine Power (HP)', type: 'number', unit: 'HP', required: false },
        { key: 'fuelType', label: 'Fuel Type', type: 'dropdown', options: ['Petrol', 'Diesel', 'Electric', 'Manual'], required: false },
        { key: 'lengthFeet', label: 'Length / Size', type: 'number', unit: 'ft', required: false },
        { key: 'lifeJacketsIncluded', label: 'Life Jackets Included', type: 'boolean', required: false },
        { key: 'safetyInspected', label: 'Safety Inspected', type: 'boolean', required: false },
        { key: 'condition', label: 'Condition', type: 'dropdown', options: ['Excellent', 'Good', 'Fair'], required: false },
      ],
    },
    {
      name: 'Surveying & Geospatial',
      slug: 'surveying-geospatial',
      description: 'Total Stations, GNSS/RTK Receivers, Auto Levels, Laser Levels, Survey Drones',
      icon: 'Explore',
      isLaunchFocus: false,
      displayOrder: 12,
      enabledRentalUnits: ['hour', 'day', 'week', 'month'],
      subcategories: [
        { name: 'Total Stations & Theodolites', slug: 'total-stations' },
        { name: 'GNSS / RTK & DGPS Receivers', slug: 'gnss-rtk' },
        { name: 'Auto & Laser Levels', slug: 'laser-levels' },
      ],
      attributes: [
        { key: 'dailyRate', label: 'Daily Rental Rate (₹)', type: 'number', unit: '₹/day', required: true, errorMessage: 'Please enter Daily Rental Rate' },
        { key: 'brandModel', label: 'Brand & Model', type: 'text', required: false },
        { key: 'accuracy', label: 'Accuracy', type: 'text', required: false },
        { key: 'rangeOrChannels', label: 'Range / Channels', type: 'text', required: false },
        { key: 'serialNumber', label: 'Serial Number', type: 'text', required: false },
        { key: 'calibrationExpiry', label: 'Calibration Expiry', type: 'date', required: false },
        { key: 'tripodIncluded', label: 'Tripod / Prism Included', type: 'boolean', required: false },
        { key: 'condition', label: 'Condition', type: 'dropdown', options: ['Excellent', 'Good', 'Fair'], required: false },
      ],
    },
    {
      name: 'Safety & Industrial Protection',
      slug: 'safety-industrial-protection',
      description: 'Safety Harnesses, Barriers, Fire Extinguishers, Gas Detectors, Safety Nets',
      icon: 'HealthAndSafety',
      isLaunchFocus: false,
      displayOrder: 13,
      enabledRentalUnits: ['day', 'week', 'month', 'quantity'],
      subcategories: [
        { name: 'Safety Harnesses & Fall Protection', slug: 'safety-harnesses' },
        { name: 'Barriers, Cones & Fencing', slug: 'safety-barriers' },
        { name: 'Gas Detectors & Fire Extinguishers', slug: 'gas-detectors' },
      ],
      attributes: [
        { key: 'dailyRate', label: 'Daily Rental Rate (₹)', type: 'number', unit: '₹/day', required: true, errorMessage: 'Please enter Daily Rental Rate' },
        { key: 'protectionType', label: 'Protection Type', type: 'dropdown', options: ['Fall Protection', 'Barrier / Fencing', 'Fire Safety', 'Gas Detection', 'Other'], required: false },
        { key: 'loadRating', label: 'Load / Protection Rating', type: 'text', required: false },
        { key: 'sizeDimensions', label: 'Size / Dimensions', type: 'text', required: false },
        { key: 'certificationStandard', label: 'Certification Standard', type: 'text', required: false },
        { key: 'inspectionExpiry', label: 'Inspection / Calibration Date', type: 'date', required: false },
        { key: 'condition', label: 'Condition', type: 'dropdown', options: ['Excellent', 'Good', 'Fair'], required: false },
      ],
    },
    {
      name: 'Office & Furniture',
      slug: 'office-furniture',
      description: 'Office Chairs, Desks, Conference Tables, Workstations, Storage Racks',
      icon: 'Chair',
      isLaunchFocus: false,
      displayOrder: 14,
      enabledRentalUnits: ['day', 'week', 'month', 'quantity'],
      subcategories: [
        { name: 'Office Chairs & Sofas', slug: 'office-chairs' },
        { name: 'Desks & Conference Tables', slug: 'office-desks' },
        { name: 'Workstations & Storage Racks', slug: 'workstations' },
      ],
      attributes: [
        { key: 'dailyRate', label: 'Daily Rental Rate (₹)', type: 'number', unit: '₹/day', required: true, errorMessage: 'Please enter Daily Rental Rate' },
        { key: 'monthlyRate', label: 'Monthly Rental Rate (₹)', type: 'number', unit: '₹/month', required: false },
        { key: 'furnitureType', label: 'Furniture Type', type: 'dropdown', options: ['Chair', 'Desk / Table', 'Sofa', 'Workstation', 'Storage Rack', 'Bed / Wardrobe'], required: false },
        { key: 'material', label: 'Material', type: 'dropdown', options: ['Wood', 'Metal', 'Mesh / Fabric', 'Plastic'], required: false },
        { key: 'color', label: 'Color', type: 'text', required: false },
        { key: 'dimensionsSeats', label: 'Dimensions / Seating Capacity', type: 'text', required: false },
        { key: 'deliveryAvailable', label: 'Delivery Available', type: 'boolean', required: false },
        { key: 'assemblyIncluded', label: 'Assembly Included', type: 'boolean', required: false },
        { key: 'condition', label: 'Condition', type: 'dropdown', options: ['Excellent', 'Good', 'Fair'], required: false },
      ],
    },
    {
      name: 'Power & Energy',
      slug: 'power-energy',
      description: 'Solar Generators, UPS Systems, Inverters, Battery Banks, Transformers',
      icon: 'Bolt',
      isLaunchFocus: false,
      requiresMeterFuel: true,
      displayOrder: 15,
      enabledRentalUnits: ['hour', 'day', 'week', 'month'],
      subcategories: [
        { name: 'Industrial & Solar Generators', slug: 'industrial-generators' },
        { name: 'UPS, Inverters & Battery Banks', slug: 'ups-inverters' },
        { name: 'Distribution Boards & Transformers', slug: 'distribution-boards' },
      ],
      attributes: [
        { key: 'dailyRate', label: 'Daily Rental Rate (₹)', type: 'number', unit: '₹/day', required: true, errorMessage: 'Please enter Daily Rental Rate' },
        { key: 'hourlyRate', label: 'Hourly Rental Rate (₹)', type: 'number', unit: '₹/hr', required: false },
        { key: 'capacityKva', label: 'Output Capacity (kVA / kW)', type: 'text', required: false },
        { key: 'phase', label: 'Phase', type: 'dropdown', options: ['Single Phase', 'Three Phase', 'DC / Battery'], required: false },
        { key: 'fuelType', label: 'Fuel / Source', type: 'dropdown', options: ['Diesel', 'Solar', 'Battery', 'Electric'], required: false },
        { key: 'outputVoltage', label: 'Output Voltage', type: 'text', unit: 'V', required: false },
        { key: 'hourMeter', label: 'Hour Meter', type: 'number', unit: 'hrs', required: false },
        { key: 'cableIncluded', label: 'Power Cables Included', type: 'boolean', required: false },
        { key: 'operatorIncluded', label: 'Operator Included', type: 'boolean', required: false },
        { key: 'condition', label: 'Condition', type: 'dropdown', options: ['Excellent', 'Good', 'Fair'], required: false },
      ],
    },
    {
      name: 'Sports & Recreation',
      slug: 'sports-recreation',
      description: 'Bicycles, E-Bikes, Treadmills, Gym Equipment, Camping Tents, Kayaks',
      icon: 'SportsSoccer',
      isLaunchFocus: false,
      displayOrder: 16,
      enabledRentalUnits: ['hour', 'day', 'week', 'month', 'quantity'],
      subcategories: [
        { name: 'Bicycles & Electric Bikes', slug: 'bicycles' },
        { name: 'Treadmills & Gym Equipment', slug: 'gym-equipment' },
        { name: 'Camping Tents & Kayaks', slug: 'camping-kayaks' },
      ],
      attributes: [
        { key: 'dailyRate', label: 'Daily Rental Rate (₹)', type: 'number', unit: '₹/day', required: true, errorMessage: 'Please enter Daily Rental Rate' },
        { key: 'hourlyRate', label: 'Hourly Rental Rate (₹)', type: 'number', unit: '₹/hr', required: false },
        { key: 'sportType', label: 'Equipment Type', type: 'dropdown', options: ['Bicycle / E-Bike', 'Gym / Fitness', 'Camping / Trekking', 'Water Sports', 'Team Sports'], required: false },
        { key: 'brand', label: 'Brand', type: 'text', required: false },
        { key: 'sizeOrCapacity', label: 'Frame Size / Capacity', type: 'text', required: false },
        { key: 'maxLoad', label: 'Max Weight / Load', type: 'number', unit: 'kg', required: false },
        { key: 'accessoriesIncluded', label: 'Helmet / Accessories Included', type: 'text', required: false },
        { key: 'condition', label: 'Condition', type: 'dropdown', options: ['Excellent', 'Good', 'Fair'], required: false },
      ],
    },
    {
      name: 'Logistics & Material Handling',
      slug: 'logistics-material-handling',
      description: 'Forklifts, Pallet Trucks, Electric Stackers, Scissor Tables, Winches',
      icon: 'LocalShipping',
      isLaunchFocus: false,
      requiresMeterFuel: true,
      displayOrder: 17,
      enabledRentalUnits: ['hour', 'day', 'week', 'month'],
      subcategories: [
        { name: 'Forklifts & Electric Stackers', slug: 'forklifts' },
        { name: 'Pallet Trucks & Scissor Tables', slug: 'pallet-trucks' },
        { name: 'Chain Blocks, Jacks & Winches', slug: 'winches' },
      ],
      attributes: [
        { key: 'dailyRate', label: 'Daily Rental Rate (₹)', type: 'number', unit: '₹/day', required: true, errorMessage: 'Please enter Daily Rental Rate' },
        { key: 'hourlyRate', label: 'Hourly Rental Rate (₹)', type: 'number', unit: '₹/hr', required: false },
        { key: 'loadCapacity', label: 'Lifting / Load Capacity', type: 'text', required: false },
        { key: 'liftHeight', label: 'Lift / Platform Height', type: 'text', required: false },
        { key: 'fuelType', label: 'Power / Fuel Type', type: 'dropdown', options: ['Diesel', 'Electric', 'Manual'], required: false },
        { key: 'hourMeter', label: 'Hour Meter', type: 'number', unit: 'hrs', required: false },
        { key: 'operatorIncluded', label: 'Operator Included', type: 'boolean', required: false },
        { key: 'safetyInspectionDate', label: 'Safety Inspection Date', type: 'date', required: false },
        { key: 'condition', label: 'Condition', type: 'dropdown', options: ['Excellent', 'Good', 'Fair'], required: false },
      ],
    },
    {
      name: 'Audio & Visual Equipment',
      slug: 'audio-visual-equipment',
      description: 'PA Systems, Line Array Speakers, Mixers, Microphones, LED Video Walls',
      icon: 'Speaker',
      isLaunchFocus: false,
      displayOrder: 18,
      enabledRentalUnits: ['day', 'week', 'quantity'],
      subcategories: [
        { name: 'Speakers & Amplifiers', slug: 'av-speakers' },
        { name: 'Mixers & Microphones', slug: 'av-mixers' },
        { name: 'LED Video Walls', slug: 'led-walls' },
      ],
      attributes: [
        { key: 'dailyRate', label: 'Daily Rental Rate (₹)', type: 'number', unit: '₹/day', required: true, errorMessage: 'Please enter Daily Rental Rate' },
        { key: 'equipmentType', label: 'AV Equipment Type', type: 'dropdown', options: ['Speakers', 'Amplifier', 'Mixer', 'Microphone', 'LED Screen', 'Projector'], required: false },
        { key: 'outputPower', label: 'Output Power (Watts)', type: 'number', unit: 'W', required: false },
        { key: 'connectivity', label: 'Wired / Wireless / Channels', type: 'text', required: false },
        { key: 'cablesIncluded', label: 'Cables & Stands Included', type: 'boolean', required: false },
        { key: 'technicianIncluded', label: 'Sound Technician Included', type: 'boolean', required: false },
        { key: 'condition', label: 'Condition', type: 'dropdown', options: ['Excellent', 'Good', 'Fair'], required: false },
      ],
    },
    {
      name: 'Lighting & Electrical Equipment',
      slug: 'lighting-electrical-equipment',
      description: 'Tower Lights, Flood Lights, Stage Truss Lighting, Industrial Cables',
      icon: 'Lightbulb',
      isLaunchFocus: false,
      displayOrder: 19,
      enabledRentalUnits: ['day', 'week', 'quantity'],
      subcategories: [
        { name: 'Tower & Flood Lights', slug: 'tower-lights' },
        { name: 'Stage & Event Lighting', slug: 'stage-lighting' },
      ],
      attributes: [
        { key: 'dailyRate', label: 'Daily Rental Rate (₹)', type: 'number', unit: '₹/day', required: true, errorMessage: 'Please enter Daily Rental Rate' },
        { key: 'wattage', label: 'Power Rating (Watts)', type: 'number', unit: 'W', required: false },
        { key: 'lightType', label: 'Light Type', type: 'dropdown', options: ['LED', 'Halogen', 'Moving Head', 'Tower Light'], required: false },
        { key: 'powerSource', label: 'Power Source', type: 'dropdown', options: ['Electric 220V', 'Diesel Generator', 'Battery'], required: false },
        { key: 'standIncluded', label: 'Stand / Tripod Included', type: 'boolean', required: false },
        { key: 'cablesIncluded', label: 'Cables Included', type: 'boolean', required: false },
        { key: 'condition', label: 'Condition', type: 'dropdown', options: ['Excellent', 'Good', 'Fair'], required: false },
      ],
    },
    {
      name: 'Plumbing & Water Works',
      slug: 'plumbing-water-works',
      description: 'Dewatering Pumps, Pipe Threaders, Pressure Testers, Submersible Pumps',
      icon: 'Plumbing',
      isLaunchFocus: false,
      displayOrder: 20,
      enabledRentalUnits: ['hour', 'day', 'week', 'month'],
      subcategories: [
        { name: 'Dewatering & Submersible Pumps', slug: 'dewatering-pumps' },
        { name: 'Pipe Threaders & Testers', slug: 'pipe-threaders' },
      ],
      attributes: [
        { key: 'dailyRate', label: 'Daily Rental Rate (₹)', type: 'number', unit: '₹/day', required: true, errorMessage: 'Please enter Daily Rental Rate' },
        { key: 'pumpCapacity', label: 'Flow / Discharge Capacity', type: 'text', required: false },
        { key: 'headHeight', label: 'Head Height / Pipe Size', type: 'text', required: false },
        { key: 'powerSource', label: 'Power Source', type: 'dropdown', options: ['Electric', 'Diesel', 'Petrol', 'Manual'], required: false },
        { key: 'hoseIncluded', label: 'Suction / Delivery Hose Included', type: 'boolean', required: false },
        { key: 'condition', label: 'Condition', type: 'dropdown', options: ['Excellent', 'Good', 'Fair'], required: false },
      ],
    },
    {
      name: 'Mining & Quarry Equipment',
      slug: 'mining-quarry-equipment',
      description: 'Rock Breakers, Jackhammers, Stone Crushers, Drilling Rigs',
      icon: 'Terrain',
      isLaunchFocus: false,
      requiresMeterFuel: true,
      displayOrder: 21,
      enabledRentalUnits: ['hour', 'day', 'week', 'month'],
      subcategories: [
        { name: 'Rock Breakers & Jackhammers', slug: 'rock-breakers' },
        { name: 'Drilling Rigs & Crushers', slug: 'drilling-rigs' },
      ],
      attributes: [
        { key: 'dailyRate', label: 'Daily Rental Rate (₹)', type: 'number', unit: '₹/day', required: true, errorMessage: 'Please enter Daily Rental Rate' },
        { key: 'hourlyRate', label: 'Hourly Rental Rate (₹)', type: 'number', unit: '₹/hr', required: false },
        { key: 'fuelOrPower', label: 'Power / Fuel Type', type: 'dropdown', options: ['Diesel', 'Pneumatic', 'Hydraulic', 'Electric'], required: false },
        { key: 'capacityWeight', label: 'Operating Weight / Output', type: 'text', required: false },
        { key: 'impactEnergy', label: 'Impact Energy / Pressure', type: 'text', required: false },
        { key: 'hourMeter', label: 'Hour Meter', type: 'number', unit: 'hrs', required: false },
        { key: 'operatorIncluded', label: 'Operator Included', type: 'boolean', required: false },
        { key: 'condition', label: 'Condition', type: 'dropdown', options: ['Excellent', 'Good', 'Fair'], required: false },
      ],
    },
    {
      name: 'Agriculture Storage & Processing',
      slug: 'agriculture-storage-processing',
      description: 'Grain Dryers, Cold Storage Units, Threshers, Milling Machines',
      icon: 'Warehouse',
      isLaunchFocus: false,
      displayOrder: 22,
      enabledRentalUnits: ['day', 'week', 'month'],
      subcategories: [
        { name: 'Grain Dryers & Threshers', slug: 'grain-dryers' },
        { name: 'Portable Cold Storage', slug: 'cold-storage' },
      ],
      attributes: [
        { key: 'dailyRate', label: 'Daily Rental Rate (₹)', type: 'number', unit: '₹/day', required: true, errorMessage: 'Please enter Daily Rental Rate' },
        { key: 'storageCapacity', label: 'Capacity (Ton / Liters)', type: 'text', required: false },
        { key: 'powerSource', label: 'Power Source', type: 'dropdown', options: ['Electric', '3-Phase', 'Diesel'], required: false },
        { key: 'temperatureRange', label: 'Temperature Range (for Cold Storage)', type: 'text', required: false },
        { key: 'throughputCapacity', label: 'Throughput / Output per Hour', type: 'text', required: false },
        { key: 'condition', label: 'Condition', type: 'dropdown', options: ['Excellent', 'Good', 'Fair'], required: false },
      ],
    },
    {
      name: 'Other / Custom Equipment',
      slug: 'other-custom-equipment',
      description: 'General or custom rental items configured by Super Admin',
      icon: 'Category',
      isLaunchFocus: false,
      displayOrder: 23,
      enabledRentalUnits: ['hour', 'day', 'week', 'month', 'quantity', 'custom'],
      subcategories: [{ name: 'Custom Item', slug: 'custom-item' }],
      attributes: [
        { key: 'dailyRate', label: 'Daily Rental Rate (₹)', type: 'number', unit: '₹/day', required: true, errorMessage: 'Please enter Daily Rental Rate' },
        { key: 'brand', label: 'Brand', type: 'text', required: false },
        { key: 'model', label: 'Model', type: 'text', required: false },
        { key: 'specifications', label: 'Specifications', type: 'text', required: false },
        { key: 'condition', label: 'Condition', type: 'dropdown', options: ['Excellent', 'Good', 'Fair'], required: false },
      ],
    },
  ];

  const coreDynamicFields = [
    {
      key: 'equipmentName',
      label: 'Equipment Name',
      type: 'text',
      required: true,
      errorMessage: 'Please enter Equipment Name',
    },
    {
      key: 'trackingType',
      label: 'Tracking Type',
      type: 'dropdown',
      options: ['Individual Unit', 'Bulk Quantity'],
      required: true,
      errorMessage: 'Please select Tracking Type',
    },
    {
      key: 'totalQuantity',
      label: 'Total Stock Quantity',
      type: 'number',
      required: false,
    },
  ];

  for (const cat of categories) {
    const { attributes = [], subcategories = [], ...rest } = cat;
    const existing = await Category.findOne({ slug: cat.slug }).select('attributes subcategories');
    const existingAttrs = existing?.attributes || [];
    const existingKeys = new Set(existingAttrs.map((a) => a.key));
    const missingCore = coreDynamicFields.filter((a) => !existingKeys.has(a.key));
    const missingOthers = attributes.filter((a) => !existingKeys.has(a.key));
    const mergedAttrs = [...missingCore, ...existingAttrs, ...missingOthers].map((a, idx) => ({
      ...(a.toObject?.() || a),
      displayOrder: a.displayOrder ?? idx,
    }));

    const existingSubs = existing?.subcategories || [];
    const existingSubBySlug = new Map(existingSubs.map((s) => [s.slug, s.toObject?.() || s]));
    const mergedSubs = subcategories.map((s) => {
      const prev = existingSubBySlug.get(s.slug);
      if (!prev) return s;
      const prevAttrs = prev.attributes || [];
      return {
        ...prev,
        ...s,
        attributes: prevAttrs.length > 0 ? prevAttrs : (s.attributes || []),
      };
    });
    for (const prev of existingSubs) {
      if (!subcategories.some((s) => s.slug === prev.slug)) {
        mergedSubs.push(prev.toObject?.() || prev);
      }
    }

    await Category.findOneAndUpdate(
      { slug: cat.slug },
      { $set: { ...rest, subcategories: mergedSubs, attributes: mergedAttrs }, $setOnInsert: { isActive: true } },
      { upsert: true, new: true }
    );
  }

  const plans = [
    {
      name: 'Free Trial',
      slug: 'free-trial',
      monthlyPricePaise: 0,
      annualPricePaise: 0,
      trialDays: 14,
      limits: { maxEquipment: 10, maxAssets: 50, maxStaff: 2, maxBranches: 1 },
      features: ['14 Days Free Trial', 'Fast Phone Bookings', 'WhatsApp Bills', 'Tamil & English'],
      displayOrder: 0,
    },
    {
      name: 'Starter',
      slug: 'starter',
      monthlyPricePaise: 49900,
      annualPricePaise: 499000,
      trialDays: 0,
      limits: { maxEquipment: 25, maxAssets: 100, maxStaff: 3, maxBranches: 1 },
      features: ['Fast Phone Bookings', 'Conflict-free Calendar', 'WhatsApp Bills', 'Tamil & English'],
      displayOrder: 1,
    },
    {
      name: 'Business',
      slug: 'business',
      monthlyPricePaise: 99900,
      annualPricePaise: 999000,
      trialDays: 0,
      limits: { maxEquipment: 100, maxAssets: 500, maxStaff: 10, maxBranches: 3 },
      features: ['Everything in Starter', 'Custom Staff Roles', 'Multi-Branch Support', 'Utilization Reports'],
      displayOrder: 2,
    },
    {
      name: 'Professional',
      slug: 'professional',
      monthlyPricePaise: 249900,
      annualPricePaise: 2499000,
      trialDays: 0,
      limits: { maxEquipment: 500, maxAssets: 3000, maxStaff: 50, maxBranches: 10 },
      features: ['Everything in Business', 'Priority Support', 'Advanced Analytics', 'Custom Onboarding'],
      displayOrder: 3,
    },
  ];

  const planDocs = {};
  for (const p of plans) {
    planDocs[p.slug] = await SubscriptionPlan.findOneAndUpdate(
      { slug: p.slug },
      { $set: p },
      { upsert: true, new: true }
    );
  }

  // Super Admin
  const adminPasswordHash = await bcrypt.hash('Admin@123', 10);
  await User.findOneAndUpdate(
    { phone: '9000000000' },
    {
      $set: {
        name: 'Platform Super Admin',
        phone: '9000000000',
        email: 'admin@rentalsaas.in',
        passwordHash: adminPasswordHash,
        userType: 'super_admin',
        status: 'active',
      },
    },
    { upsert: true, new: true }
  );

  // Demo Business 1: Marthandam Earthmovers & Tools
  const ownerPasswordHash = await bcrypt.hash('Owner@123', 10);
  const owner1 = await User.findOneAndUpdate(
    { phone: '9876543210' },
    {
      $set: {
        name: 'Suresh Kumar',
        phone: '9876543210',
        email: 'suresh@kumarijcb.in',
        passwordHash: ownerPasswordHash,
        userType: 'business_owner',
        status: 'active',
      },
    },
    { upsert: true, new: true }
  );

  let biz1 = await Business.findOne({ ownerId: owner1._id });
  if (!biz1) {
    biz1 = await Business.create({
      name: 'Kumari Earthmovers & Tools',
      ownerId: owner1._id,
      phone: '9876543210',
      email: 'suresh@kumarijcb.in',
      primaryCategorySlug: 'construction-equipment',
      address: 'Main Road, Near Bus Stand',
      town: 'Marthandam',
      district: 'Kanyakumari',
      state: 'Tamil Nadu',
      pinCode: '629165',
      status: 'active',
    });

    await BusinessMember.create({
      businessId: biz1._id,
      userId: owner1._id,
      isOwner: true,
      status: 'active',
    });

    const now = new Date();
    const renewal = new Date(now);
    renewal.setDate(renewal.getDate() + 30);
    await Subscription.create({
      businessId: biz1._id,
      planId: planDocs.business._id,
      billingCycle: 'monthly',
      status: 'active',
      startDate: now,
      renewalDate: renewal,
      amountPaise: planDocs.business.monthlyPricePaise,
    });

    await TenantRole.create({
      businessId: biz1._id,
      name: 'Yard Supervisor',
      description: 'Manages bookings, dispatch, and returns',
      permissionKeys: [
        'dashboard.view',
        'equipment.view',
        'customers.view',
        'customers.create',
        'bookings.view',
        'bookings.create',
        'dispatch.manage',
        'returns.manage',
        'payments.record',
      ],
      createdBy: owner1._id,
    });

    const jcb = await Equipment.create({
      businessId: biz1._id,
      name: 'JCB 3DX Backhoe Loader',
      categorySlug: 'construction-equipment',
      subcategorySlug: 'jcb',
      brand: 'JCB',
      model: '3DX EcoXcellence',
      trackingType: 'serialized',
      rates: { hourlyPaise: 120000, dailyPaise: 900000 },
      defaultUnit: 'hour',
      securityDepositPaise: 500000,
      operatorRequired: true,
    });

    const jcb1 = await EquipmentAsset.create({
      businessId: biz1._id,
      equipmentId: jcb._id,
      assetCode: 'JCB-001',
      registrationNumber: 'TN 74 AB 4521',
      meterReading: 1420,
      status: 'available',
    });

    await EquipmentAsset.create({
      businessId: biz1._id,
      equipmentId: jcb._id,
      assetCode: 'JCB-002',
      registrationNumber: 'TN 74 AC 8812',
      meterReading: 980,
      status: 'available',
    });

    const chairs = await Equipment.create({
      businessId: biz1._id,
      name: 'Plastic Event Chairs',
      categorySlug: 'event-function',
      subcategorySlug: 'chairs-tables',
      brand: 'Supreme',
      trackingType: 'quantity',
      totalQuantity: 250,
      rates: { dailyPaise: 1500, quantityPaise: 1500 },
      defaultUnit: 'quantity',
      securityDepositPaise: 100000,
    });

    const cust1 = await Customer.create({
      businessId: biz1._id,
      name: 'Rajan Contractors',
      phone: '9443112233',
      customerType: 'contractor',
      town: 'Kaliakkavilai',
      outstandingPaise: 460000,
      totalBookings: 1,
    });

    const cust2 = await Customer.create({
      businessId: biz1._id,
      name: 'Selvam Events',
      phone: '9442233445',
      customerType: 'business',
      town: 'Kuzhithurai',
      outstandingPaise: 0,
      totalBookings: 1,
    });

    const start1 = new Date();
    const end1 = new Date(start1.getTime() + 8 * 3600 * 1000);
    const bk1 = await Booking.create({
      businessId: biz1._id,
      bookingNumber: 'BK-1001',
      customerId: cust1._id,
      customerName: cust1.name,
      customerPhone: cust1.phone,
      items: [
        {
          equipmentId: jcb._id,
          equipmentName: jcb.name,
          assetId: jcb1._id,
          assetCode: jcb1.assetCode,
          quantity: 1,
          rentalUnit: 'hour',
          duration: 8,
          unitRatePaise: 120000,
          lineTotalPaise: 960000,
        },
      ],
      startDate: start1,
      endDate: end1,
      deliveryMode: 'delivery',
      siteLocation: 'Kaliakkavilai Bypass Site',
      operatorRequired: true,
      assignedOperator: 'Mani',
      pricing: {
        rentalSubtotalPaise: 960000,
        totalAmountPaise: 960000,
        securityDepositPaise: 500000,
        advancePaidPaise: 500000,
        paidAmountPaise: 500000,
        balancePaise: 460000,
      },
      status: 'confirmed',
      createdBy: owner1._id,
    });

    const inv1 = await Invoice.create({
      businessId: biz1._id,
      invoiceNumber: 'INV-1001',
      bookingId: bk1._id,
      customerId: cust1._id,
      customerName: cust1.name,
      customerPhone: cust1.phone,
      subtotalPaise: 960000,
      totalPaise: 960000,
      paidPaise: 500000,
      balancePaise: 460000,
      status: 'partial',
    });

    await Payment.create({
      businessId: biz1._id,
      bookingId: bk1._id,
      invoiceId: inv1._id,
      customerId: cust1._id,
      amountPaise: 500000,
      paymentType: 'advance',
      method: 'upi',
      referenceNumber: 'UPI-452189',
      receivedBy: owner1._id,
    });

    // Second booking for chairs
    const start2 = new Date(Date.now() + 86400000);
    const end2 = new Date(Date.now() + 2 * 86400000);
    await Booking.create({
      businessId: biz1._id,
      bookingNumber: 'BK-1002',
      customerId: cust2._id,
      customerName: cust2.name,
      customerPhone: cust2.phone,
      items: [
        {
          equipmentId: chairs._id,
          equipmentName: chairs.name,
          quantity: 100,
          rentalUnit: 'quantity',
          duration: 1,
          unitRatePaise: 1500,
          lineTotalPaise: 150000,
        },
      ],
      startDate: start2,
      endDate: end2,
      pricing: {
        rentalSubtotalPaise: 150000,
        totalAmountPaise: 150000,
        securityDepositPaise: 100000,
        advancePaidPaise: 150000,
        paidAmountPaise: 150000,
        balancePaise: 0,
      },
      status: 'confirmed',
      createdBy: owner1._id,
    });

    await Branch.create([
      {
        businessId: biz1._id,
        name: 'Marthandam Main Yard',
        code: 'MRD-01',
        phone: '9876543210',
        town: 'Marthandam',
        district: 'Kanyakumari',
        isMain: true,
      },
      {
        businessId: biz1._id,
        name: 'Kaliakkavilai Depot',
        code: 'KLV-02',
        phone: '9876543211',
        town: 'Kaliakkavilai',
        district: 'Kanyakumari',
        isMain: false,
      },
    ]);

    await MaintenanceRecord.create({
      businessId: biz1._id,
      equipmentId: jcb._id,
      assetId: jcb1._id,
      recordType: 'scheduled',
      title: '1500-Hour Hydraulic Oil & Filter Service',
      description: 'Routine engine oil + hydraulic filter replacement',
      priority: 'medium',
      serviceProvider: 'Kumari JCB Service Center',
      costPaise: 450000,
      status: 'completed',
      completedDate: new Date(),
      createdBy: owner1._id,
    });

    await SupportTicket.create({
      ticketNumber: 'TKT-101',
      businessId: biz1._id,
      createdBy: owner1._id,
      subject: 'Need Tamil invoice header customization',
      description: 'Can we add our yard Tamil name on WhatsApp receipts?',
      category: 'feature_request',
      priority: 'low',
      status: 'open',
    });
  }

  await PlatformSettings.findOneAndUpdate(
    { key: 'global' },
    { $setOnInsert: { key: 'global', platformName: 'RentFlow SaaS' } },
    { upsert: true }
  );

  // Demo Business 2 (Pending Verification for Super Admin)
  const owner2 = await User.findOneAndUpdate(
    { phone: '9876500001' },
    {
      $set: {
        name: 'Anand Raj',
        phone: '9876500001',
        email: 'anand@parassalatools.in',
        passwordHash: ownerPasswordHash,
        userType: 'business_owner',
        status: 'active',
      },
    },
    { upsert: true, new: true }
  );

  const biz2 = await Business.findOne({ ownerId: owner2._id });
  if (!biz2) {
    const createdBiz2 = await Business.create({
      name: 'Parassala Power Tools & Scaffolding',
      ownerId: owner2._id,
      phone: '9876500001',
      email: 'anand@parassalatools.in',
      primaryCategorySlug: 'tools-machinery',
      town: 'Parassala',
      district: 'Thiruvananthapuram',
      state: 'Kerala',
      pinCode: '695502',
      status: 'pending',
    });
    await BusinessMember.create({
      businessId: createdBiz2._id,
      userId: owner2._id,
      isOwner: true,
      status: 'active',
    });
    const now = new Date();
    const renewal = new Date(now);
    renewal.setDate(renewal.getDate() + 14);
    await Subscription.create({
      businessId: createdBiz2._id,
      planId: planDocs.starter._id,
      billingCycle: 'trial',
      status: 'trialing',
      startDate: now,
      renewalDate: renewal,
      amountPaise: 0,
    });
  }

  console.log('Seed completed successfully.');
  console.log('Owner Demo Login -> Phone: 9876543210 | Password: Owner@123');
  console.log('Super Admin Login -> Phone: 9000000000 | Password: Admin@123');
  await mongoose.disconnect();
}

seed().catch((err) => {
  console.error('Seed error:', err);
  process.exit(1);
});

