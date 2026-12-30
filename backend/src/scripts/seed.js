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
  if (process.env.NODE_ENV === 'production' && process.env.ALLOW_PROD_SEED !== 'true') {
    console.error('Refusing to run seed script in production without ALLOW_PROD_SEED=true.');
    process.exit(1);
  }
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
      enabledRentalUnits: ['hour', 'day', 'week', 'month', 'fixed'],
      bookingAttributes: [],
      subcategories: [
        {
          name: 'JCB / Backhoe Loader',
          nameTa: 'ஜேசிபி',
          slug: 'jcb',
          attributes: [
            { key: 'equipmentName', label: 'Equipment Name', type: 'text', required: true, errorMessage: 'Please enter Equipment Name' },
            { key: 'trackingType', label: 'Tracking Type', type: 'dropdown', options: ['Individual Unit', 'Bulk Quantity'], required: true },
            { key: 'machineCode', label: 'Machine / Asset Code', type: 'text', required: true, errorMessage: 'Please enter Machine / Asset Code' },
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
          ],
        },
      ],
      attributes: [
        { key: 'machineCode', label: 'Machine / Asset Code', type: 'text', required: true, errorMessage: 'Please enter Machine / Asset Code' },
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
      enabledRentalUnits: ['hour', 'day', 'week', 'month', 'fixed'],
      subcategories: [
        { name: 'Scaffolding', nameTa: 'சாரக்கட்டு', slug: 'scaffolding' },
        { name: 'Power Tools', nameTa: 'பவர் டூல்ஸ்', slug: 'power-tools' },
        { name: 'Generators', nameTa: 'ஜெனரேட்டர்', slug: 'generators' },
        { name: 'Welding Machines', slug: 'welding-machines' },
        { name: 'Water & Submersible Pumps', slug: 'water-pumps' },
      ],
      attributes: [
        { key: 'serialNumber', label: 'Serial Number', type: 'text', required: false },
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
      enabledRentalUnits: ['hour', 'day', 'week', 'month', 'fixed'],
      subcategories: [
        {
          name: 'Chairs & Tables',
          nameTa: 'நாற்காலி & மேசை',
          slug: 'chairs-tables',
          attributes: [
            { key: 'equipmentName', label: 'Item Name', type: 'text', required: true },
            { key: 'trackingType', label: 'Tracking Type', type: 'dropdown', options: ['Bulk Quantity', 'Individual Unit'], required: true },
            { key: 'totalQuantity', label: 'Total Stock Quantity', type: 'number', required: true },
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
          ],
        },
        { name: 'Stage & Decoration', slug: 'stage-decoration' },
        { name: 'Catering Vessels', slug: 'catering-vessels' },
      ],
      attributes: [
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
      enabledRentalUnits: ['hour', 'acre', 'day', 'week', 'month', 'fixed'],
      subcategories: [
        { name: 'Tractor', nameTa: 'டிராக்டர்', slug: 'tractor' },
        { name: 'Power Tiller & Rotavator', slug: 'power-tiller' },
        { name: 'Combine & Paddy Harvesters', slug: 'harvesters' },
        { name: 'Sprayers & Brush Cutters', slug: 'sprayers' },
      ],
      attributes: [
        { key: 'machineCode', label: 'Machine / Registration Code', type: 'text', required: false },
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
      enabledRentalUnits: ['hour', 'day', 'week', 'month', 'fixed'],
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
          ],
        },
      ],
      attributes: [
        { key: 'registrationNumber', label: 'Registration Number', type: 'text', required: true, errorMessage: 'Please enter Vehicle Registration Number' },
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
      enabledRentalUnits: ['hour', 'day', 'week', 'month', 'fixed'],
      subcategories: [
        { name: 'Laptops', slug: 'laptops' },
        { name: 'DSLR & Mirrorless Cameras', slug: 'cameras' },
        { name: 'Camera Lenses & Gimbals', slug: 'lenses-gimbals' },
        { name: 'Drones', slug: 'drones' },
        { name: 'Projectors & LED Displays', slug: 'projectors-displays' },
      ],
      attributes: [
        { key: 'serialNumber', label: 'Serial Number', type: 'text', required: false },
      ],
    },
    {
      name: 'Home Appliances',
      slug: 'home-appliances',
      description: 'Air Conditioners, Refrigerators, Washing Machines, Water Purifiers',
      icon: 'Kitchen',
      isLaunchFocus: false,
      displayOrder: 7,
      enabledRentalUnits: ['hour', 'day', 'week', 'month', 'fixed'],
      subcategories: [
        { name: 'Air Conditioners', slug: 'air-conditioners' },
        { name: 'Refrigerators', slug: 'refrigerators' },
        { name: 'Washing Machines', slug: 'washing-machines' },
        { name: 'Water Purifiers & Dispensers', slug: 'water-purifiers' },
      ],
      attributes: [
      ],
    },
    {
      name: 'Medical & Healthcare',
      slug: 'medical-healthcare',
      description: 'Hospital Beds, Wheelchairs, Oxygen Concentrators, Patient Monitors',
      icon: 'MedicalServices',
      isLaunchFocus: false,
      displayOrder: 8,
      enabledRentalUnits: ['hour', 'day', 'week', 'month', 'fixed'],
      subcategories: [
        { name: 'Hospital Beds', slug: 'hospital-beds' },
        { name: 'Wheelchairs & Mobility', slug: 'wheelchairs' },
        { name: 'Oxygen Concentrators', slug: 'oxygen-concentrators' },
        { name: 'Patient Monitors & CPAP', slug: 'patient-monitors' },
      ],
      attributes: [
      ],
    },
    {
      name: 'Cleaning & Gardening',
      slug: 'cleaning-gardening',
      description: 'Floor Scrubbers, Industrial Vacuums, Pressure Washers, Lawn Mowers, Chainsaws',
      icon: 'CleaningServices',
      isLaunchFocus: false,
      displayOrder: 9,
      enabledRentalUnits: ['hour', 'day', 'week', 'month', 'fixed'],
      subcategories: [
        { name: 'Floor Scrubbers & Polishers', slug: 'floor-scrubbers' },
        { name: 'Industrial Vacuum & Carpet Cleaners', slug: 'industrial-vacuums' },
        { name: 'Lawn Mowers & Hedge Trimmers', slug: 'lawn-mowers' },
        { name: 'Chainsaws & Leaf Blowers', slug: 'chainsaws' },
      ],
      attributes: [
      ],
    },
    {
      name: 'Party, Catering & Kitchen',
      slug: 'party-catering-kitchen',
      description: 'Commercial Cooking Ranges, Ovens, Food Warmers, Ice Machines, Chafing Dishes',
      icon: 'Restaurant',
      isLaunchFocus: false,
      displayOrder: 10,
      enabledRentalUnits: ['hour', 'day', 'week', 'month', 'fixed'],
      subcategories: [
        { name: 'Commercial Cooking Ranges & Ovens', slug: 'cooking-ranges' },
        { name: 'Food Warmers & Chafing Dishes', slug: 'food-warmers' },
        { name: 'Refrigerated Display & Ice Machines', slug: 'ice-machines' },
      ],
      attributes: [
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
      enabledRentalUnits: ['hour', 'day', 'week', 'month', 'fixed'],
      subcategories: [
        { name: 'Boats & Outboard Motors', slug: 'boats' },
        { name: 'Diving Equipment & Life Jackets', slug: 'diving-life-jackets' },
        { name: 'Water Storage Tanks', slug: 'water-tanks' },
      ],
      attributes: [
      ],
    },
    {
      name: 'Surveying & Geospatial',
      slug: 'surveying-geospatial',
      description: 'Total Stations, GNSS/RTK Receivers, Auto Levels, Laser Levels, Survey Drones',
      icon: 'Explore',
      isLaunchFocus: false,
      displayOrder: 12,
      enabledRentalUnits: ['hour', 'day', 'week', 'month', 'fixed'],
      subcategories: [
        { name: 'Total Stations & Theodolites', slug: 'total-stations' },
        { name: 'GNSS / RTK & DGPS Receivers', slug: 'gnss-rtk' },
        { name: 'Auto & Laser Levels', slug: 'laser-levels' },
      ],
      attributes: [
        { key: 'serialNumber', label: 'Serial Number', type: 'text', required: false },
      ],
    },
    {
      name: 'Safety & Industrial Protection',
      slug: 'safety-industrial-protection',
      description: 'Safety Harnesses, Barriers, Fire Extinguishers, Gas Detectors, Safety Nets',
      icon: 'HealthAndSafety',
      isLaunchFocus: false,
      displayOrder: 13,
      enabledRentalUnits: ['hour', 'day', 'week', 'month', 'fixed'],
      subcategories: [
        { name: 'Safety Harnesses & Fall Protection', slug: 'safety-harnesses' },
        { name: 'Barriers, Cones & Fencing', slug: 'safety-barriers' },
        { name: 'Gas Detectors & Fire Extinguishers', slug: 'gas-detectors' },
      ],
      attributes: [
      ],
    },
    {
      name: 'Office & Furniture',
      slug: 'office-furniture',
      description: 'Office Chairs, Desks, Conference Tables, Workstations, Storage Racks',
      icon: 'Chair',
      isLaunchFocus: false,
      displayOrder: 14,
      enabledRentalUnits: ['hour', 'day', 'week', 'month', 'fixed'],
      subcategories: [
        { name: 'Office Chairs & Sofas', slug: 'office-chairs' },
        { name: 'Desks & Conference Tables', slug: 'office-desks' },
        { name: 'Workstations & Storage Racks', slug: 'workstations' },
      ],
      attributes: [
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
      enabledRentalUnits: ['hour', 'day', 'week', 'month', 'fixed'],
      subcategories: [
        { name: 'Industrial & Solar Generators', slug: 'industrial-generators' },
        { name: 'UPS, Inverters & Battery Banks', slug: 'ups-inverters' },
        { name: 'Distribution Boards & Transformers', slug: 'distribution-boards' },
      ],
      attributes: [
      ],
    },
    {
      name: 'Sports & Recreation',
      slug: 'sports-recreation',
      description: 'Bicycles, E-Bikes, Treadmills, Gym Equipment, Camping Tents, Kayaks',
      icon: 'SportsSoccer',
      isLaunchFocus: false,
      displayOrder: 16,
      enabledRentalUnits: ['hour', 'day', 'week', 'month', 'fixed'],
      subcategories: [
        { name: 'Bicycles & Electric Bikes', slug: 'bicycles' },
        { name: 'Treadmills & Gym Equipment', slug: 'gym-equipment' },
        { name: 'Camping Tents & Kayaks', slug: 'camping-kayaks' },
      ],
      attributes: [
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
      enabledRentalUnits: ['hour', 'day', 'week', 'month', 'fixed'],
      subcategories: [
        { name: 'Forklifts & Electric Stackers', slug: 'forklifts' },
        { name: 'Pallet Trucks & Scissor Tables', slug: 'pallet-trucks' },
        { name: 'Chain Blocks, Jacks & Winches', slug: 'winches' },
      ],
      attributes: [
      ],
    },
    {
      name: 'Audio & Visual Equipment',
      slug: 'audio-visual-equipment',
      description: 'PA Systems, Line Array Speakers, Mixers, Microphones, LED Video Walls',
      icon: 'Speaker',
      isLaunchFocus: false,
      displayOrder: 18,
      enabledRentalUnits: ['hour', 'day', 'week', 'month', 'fixed'],
      subcategories: [
        { name: 'Speakers & Amplifiers', slug: 'av-speakers' },
        { name: 'Mixers & Microphones', slug: 'av-mixers' },
        { name: 'LED Video Walls', slug: 'led-walls' },
      ],
      attributes: [
      ],
    },
    {
      name: 'Lighting & Electrical Equipment',
      slug: 'lighting-electrical-equipment',
      description: 'Tower Lights, Flood Lights, Stage Truss Lighting, Industrial Cables',
      icon: 'Lightbulb',
      isLaunchFocus: false,
      displayOrder: 19,
      enabledRentalUnits: ['hour', 'day', 'week', 'month', 'fixed'],
      subcategories: [
        { name: 'Tower & Flood Lights', slug: 'tower-lights' },
        { name: 'Stage & Event Lighting', slug: 'stage-lighting' },
      ],
      attributes: [
      ],
    },
    {
      name: 'Plumbing & Water Works',
      slug: 'plumbing-water-works',
      description: 'Dewatering Pumps, Pipe Threaders, Pressure Testers, Submersible Pumps',
      icon: 'Plumbing',
      isLaunchFocus: false,
      displayOrder: 20,
      enabledRentalUnits: ['hour', 'day', 'week', 'month', 'fixed'],
      subcategories: [
        { name: 'Dewatering & Submersible Pumps', slug: 'dewatering-pumps' },
        { name: 'Pipe Threaders & Testers', slug: 'pipe-threaders' },
      ],
      attributes: [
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
      enabledRentalUnits: ['hour', 'day', 'week', 'month', 'fixed'],
      subcategories: [
        { name: 'Rock Breakers & Jackhammers', slug: 'rock-breakers' },
        { name: 'Drilling Rigs & Crushers', slug: 'drilling-rigs' },
      ],
      attributes: [
      ],
    },
    {
      name: 'Agriculture Storage & Processing',
      slug: 'agriculture-storage-processing',
      description: 'Grain Dryers, Cold Storage Units, Threshers, Milling Machines',
      icon: 'Warehouse',
      isLaunchFocus: false,
      displayOrder: 22,
      enabledRentalUnits: ['hour', 'day', 'week', 'month', 'fixed'],
      subcategories: [
        { name: 'Grain Dryers & Threshers', slug: 'grain-dryers' },
        { name: 'Portable Cold Storage', slug: 'cold-storage' },
      ],
      attributes: [
      ],
    },
    {
      name: 'Hotel, Lodge & Rooms',
      nameTa: 'ஹோட்டல், லாட்ஜ் & அறைகள்',
      slug: 'hotel-lodge-rooms',
      description: 'AC & Non-AC Rooms, Deluxe Suites, Homestays, Guest Houses, PG Beds, Party & Conference Halls',
      icon: 'Hotel',
      isLaunchFocus: false,
      requiresMeterFuel: false,
      displayOrder: 23,
      enabledRentalUnits: ['hour', 'day', 'week', 'month', 'fixed'],
      subcategories: [],
      attributes: [
        { key: 'roomNumber', label: 'Room / Bed Code', labelTa: 'அறை / படுக்கை எண்', type: 'text', required: false, filterable: true },
        { key: 'acType', label: 'AC / Non-AC', labelTa: 'ஏசி / நான்-ஏசி', type: 'dropdown', options: ['AC', 'Non-AC', 'Cooler'], required: false, filterable: true },
        { key: 'bedType', label: 'Bed Type', labelTa: 'படுக்கை வகை', type: 'dropdown', options: ['Single Bed', 'Double Bed', 'Queen Bed', 'King Bed', 'Twin Beds', 'Dorm / Bunk Bed', 'Hall (No Bed)'], required: false },
        { key: 'maxGuests', label: 'Max Guests', labelTa: 'அதிகபட்ச நபர்கள்', type: 'number', unit: 'Guests', required: false },
        { key: 'floor', label: 'Floor / Block', labelTa: 'தளம் / பிளாக்', type: 'dropdown', options: ['Ground Floor', '1st Floor', '2nd Floor', '3rd Floor', '4th Floor+', 'Annex / Block B'], required: false, filterable: true },
        { key: 'amenities', label: 'Amenities', labelTa: 'வசதிகள்', type: 'multi_select', options: ['Wi-Fi', 'TV', 'Geyser / Hot Water', 'Attached Bath', 'Balcony', 'Kitchen', 'Parking', 'Power Backup', 'Wardrobe', 'Lift'], required: false },
      ],
      bookingAttributes: [
        { key: 'numGuests', label: 'No. of Guests', labelTa: 'நபர்களின் எண்ணிக்கை', type: 'number', required: false },
        { key: 'idProofType', label: 'ID Proof Type', labelTa: 'அடையாள அட்டை வகை', type: 'dropdown', options: ['Aadhaar Card', 'Passport', 'Driving License', 'Voter ID', 'PAN Card', 'Company ID'], required: false },
        { key: 'idProofNumber', label: 'ID Proof Number', labelTa: 'அடையாள அட்டை எண்', type: 'text', required: false },
        { key: 'mealPlan', label: 'Meal Plan', labelTa: 'உணவு திட்டம்', type: 'dropdown', options: ['Room Only (EP)', 'With Breakfast (CP)', 'Breakfast + Dinner (MAP)', 'All Meals (AP)'], required: false },
        { key: 'purposeOfStay', label: 'Purpose of Stay', labelTa: 'தங்கும் நோக்கம்', type: 'dropdown', options: ['Business', 'Family / Leisure', 'Medical', 'Student / Work (PG)', 'Event / Function'], required: false },
        { key: 'extraBeds', label: 'Extra Beds Requested', labelTa: 'கூடுதல் படுக்கைகள்', type: 'number', required: false },
      ],
      inspectionTemplate: {
        dispatchChecklist: [
          'Room cleaned & sanitized',
          'Fresh bedsheet & pillows',
          'AC / Fan / Lights working',
          'Geyser & water supply OK',
          'TV remote & room key handed over',
          'Guest ID proof verified',
        ],
        returnChecklist: [
          'Room key / AC remote returned',
          'No linen / furniture damage',
          'Check extra charges (food / laundry / damage)',
          'Lights / AC / Taps switched off',
          'Settle balance & refund deposit',
        ],
      },
    },
    {
      name: 'Other / Custom Equipment',
      slug: 'other-custom-equipment',
      description: 'General or custom rental items configured by Super Admin',
      icon: 'Category',
      isLaunchFocus: false,
      displayOrder: 24,
      enabledRentalUnits: ['hour', 'day', 'week', 'month', 'fixed'],
      subcategories: [{ name: 'Custom Item', slug: 'custom-item' }],
      attributes: [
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
      limits: { maxEquipment: 10, maxAssets: 25, maxStaff: 1, maxBranches: 1 },
      features: [
        '14 Days Free Trial',
        'Fast Bookings (Walk-in & Hourly/Daily/Monthly)',
        'Unlimited Bulk Qty (Chairs, Tables, Sheets)',
        'PDF Bills & WhatsApp Share',
        'Owner + 1 Staff • 1 Branch',
        'Tamil, English & Malayalam + Dark Mode',
      ],
      displayOrder: 0,
    },
    {
      name: 'Starter',
      slug: 'starter',
      monthlyPricePaise: 19900,
      annualPricePaise: 199900,
      trialDays: 0,
      limits: { maxEquipment: 15, maxAssets: 40, maxStaff: 1, maxBranches: 1 },
      features: [
        'Fast Bookings (Walk-in & Load/Fixed)',
        'Unlimited Bulk Qty (Chairs, Tables, Sheets)',
        'Live Availability & Calendar',
        'Dispatch, Return & Checklists',
        'PDF Bills & WhatsApp Share',
        'Customers & Due Balance Tracking',
        'Up to 15 Equipment / 40 Units',
        'Owner + 1 Staff • 1 Branch',
      ],
      displayOrder: 1,
    },
    {
      name: 'Business',
      slug: 'business',
      monthlyPricePaise: 39900,
      annualPricePaise: 399900,
      trialDays: 0,
      limits: { maxEquipment: 75, maxAssets: 250, maxStaff: 8, maxBranches: 3 },
      features: [
        'Everything in Starter',
        'Staff Attendance (Daily & Monthly)',
        'Staff Salaries & Booking Payouts',
        'Booking Expenses & Net Profit',
        'Custom Staff Roles & Permissions',
        'Maintenance & Multi-Branch Support',
        'Up to 75 Equipment / 250 Units',
        'Owner + 8 Staff • 3 Branches',
      ],
      displayOrder: 2,
    },
    {
      name: 'Professional',
      slug: 'professional',
      monthlyPricePaise: 69900,
      annualPricePaise: 699900,
      trialDays: 0,
      limits: { maxEquipment: 300, maxAssets: 1000, maxStaff: 25, maxBranches: 6 },
      features: [
        'Everything in Business',
        'Reports & Profit Analytics',
        'Bulk CSV Equipment Import',
        'Up to 300 Equipment / 1,000 Units',
        'Owner + 25 Staff • 6 Branches',
        'Priority Support & Onboarding Help',
      ],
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
        'attendance.view',
        'attendance.manage',
      ],
      createdBy: owner1._id,
    });

    await Customer.create([
      {
        businessId: biz1._id,
        name: 'Rajan Contractors',
        phone: '9443112233',
        customerType: 'contractor',
        town: 'Kaliakkavilai',
        outstandingPaise: 0,
        totalBookings: 0,
      },
      {
        businessId: biz1._id,
        name: 'Selvam Events',
        phone: '9442233445',
        customerType: 'business',
        town: 'Kuzhithurai',
        outstandingPaise: 0,
        totalBookings: 0,
      },
    ]);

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

