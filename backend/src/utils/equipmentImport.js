import { Booking } from '../models/Booking.js';
import { Branch } from '../models/Branch.js';
import { Category } from '../models/Category.js';
import { Equipment } from '../models/Equipment.js';
import { EquipmentAsset } from '../models/EquipmentAsset.js';
import { AppError } from './errors.js';
import { assertPlanLimit } from './planLimits.js';

function escapeCsvCell(val) {
  const s = String(val ?? '');
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function getEffectiveAttributes(category, subcategorySlug = '') {
  if (!category) return [];
  if (subcategorySlug) {
    const sub = (category.subcategories || []).find(
      (s) => s.slug === subcategorySlug && s.isActive !== false
    );
    const subActive = (sub?.attributes || [])
      .filter((a) => a.isActive !== false)
      .sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0));
    if (subActive.length > 0) return subActive;
  }
  return (category.attributes || [])
    .filter((a) => a.isActive !== false)
    .sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0));
}

export function buildCategoryCsvTemplate(category, subcategorySlug = '') {
  const activeAttrs = getEffectiveAttributes(category, subcategorySlug);

  const columns = [
    { key: 'branchName', label: 'Branch Name (optional)' },
    { key: 'subcategorySlug', label: 'Subcategory Slug (optional)' },
    ...activeAttrs.map((a) => ({ key: a.key, label: a.label, attr: a })),
  ];

  const headerRow = columns.map((c) => escapeCsvCell(c.key)).join(',');
  const sampleRow = columns
    .map((c) => {
      if (c.key === 'branchName') return '';
      if (c.key === 'subcategorySlug') return subcategorySlug || category?.subcategories?.[0]?.slug || '';
      const attr = c.attr;
      if (!attr) return '';
      if (attr.key === 'equipmentName') return `Sample ${category?.name || 'Equipment'}`;
      if (attr.key === 'dailyRate') return '1500';
      if (attr.key === 'totalQuantity') return '1';
      if (attr.type === 'boolean') return 'true';
      if (attr.type === 'dropdown' && attr.options?.length) return attr.options[0];
      if (attr.type === 'multi_select' && attr.options?.length) return attr.options[0];
      if (attr.type === 'number' || attr.type === 'decimal') return '100';
      if (attr.type === 'date') return '2026-12-31';
      return `Sample ${attr.label}`;
    })
    .map(escapeCsvCell)
    .join(',');

  return {
    filename: `${category?.slug || 'equipment'}-template.csv`,
    columns: columns.map((c) => ({ key: c.key, label: c.label, required: !!c.attr?.required })),
    csv: `${headerRow}\n${sampleRow}\n`,
  };
}

export function parseCsvText(csvText = '') {
  const rows = [];
  let row = [];
  let cell = '';
  let inQuotes = false;
  const text = String(csvText || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\n') {
      row.push(cell.trim());
      if (row.some((c) => c !== '')) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  row.push(cell.trim());
  if (row.some((c) => c !== '')) rows.push(row);

  if (rows.length < 2) return [];
  const headers = rows[0];
  return rows.slice(1).map((vals) => {
    const obj = {};
    headers.forEach((h, idx) => {
      if (h) obj[h] = vals[idx] ?? '';
    });
    return obj;
  });
}

export async function resolveUniqueAssetCode({ businessId, explicitCode, baseName }) {
  const trimmed = String(explicitCode || '').trim();
  if (trimmed) {
    const exists = await EquipmentAsset.findOne({ businessId, assetCode: trimmed }).select('_id');
    if (exists) {
      throw new AppError(
        `Machine / Asset code "${trimmed}" already exists in this business`,
        409,
        'DUPLICATE_ASSET_CODE'
      );
    }
    return trimmed;
  }
  const prefix =
    String(baseName || 'ASSET')
      .slice(0, 12)
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'ASSET';
  for (let n = 1; n <= 999; n += 1) {
    const candidate = `${prefix}-${String(n).padStart(2, '0')}`;
    const exists = await EquipmentAsset.findOne({ businessId, assetCode: candidate }).select('_id');
    if (!exists) return candidate;
  }
  return `${prefix}-${Date.now().toString().slice(-4)}`;
}

function toPaise(v) {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : 0;
}

export async function bulkImportEquipment({
  businessId,
  categorySlug,
  subcategorySlug: defaultSubSlug = '',
  csvText,
  rows,
  enforcePlanLimit = true,
}) {
  const category = await Category.findOne({ slug: categorySlug });
  if (!category) throw new AppError('Category not found', 404, 'CATEGORY_NOT_FOUND');

  const parsedRows = Array.isArray(rows) && rows.length ? rows : parseCsvText(csvText);
  if (!parsedRows.length) {
    throw new AppError('No data rows found in CSV', 400, 'EMPTY_IMPORT');
  }

  const branches = await Branch.find({ businessId }).select('_id name');
  const branchByName = new Map(branches.map((b) => [b.name.trim().toLowerCase(), b._id]));
  const branchById = new Map(branches.map((b) => [String(b._id), b._id]));

  const created = [];
  const errors = [];

  for (let i = 0; i < parsedRows.length; i += 1) {
    const raw = parsedRows[i];
    const rowNum = i + 2; // 1-indexed + header
    try {
      if (enforcePlanLimit) {
        await assertPlanLimit({ businessId, resource: 'equipment' });
      }

      const rowSubSlug = String(raw.subcategorySlug || raw.subcategory || defaultSubSlug || '').trim();
      const activeAttrs = getEffectiveAttributes(category, rowSubSlug);
      const keyLookup = new Map();
      for (const a of activeAttrs) {
        keyLookup.set(a.key.toLowerCase(), a);
        keyLookup.set(a.label.toLowerCase(), a);
      }

      const attributes = {};
      let branchId = null;
      if (raw.branchId) {
        const validBranch = branchById.get(String(raw.branchId));
        if (!validBranch) {
          throw new Error('Branch not found for this business');
        }
        branchId = validBranch;
      }
      let subcategorySlug = rowSubSlug;

      for (const [col, val] of Object.entries(raw)) {
        const lower = col.trim().toLowerCase();
        if (lower === 'branchname' || lower === 'branch') {
          if (val && branchByName.has(String(val).trim().toLowerCase())) {
            branchId = branchByName.get(String(val).trim().toLowerCase());
          }
          continue;
        }
        if (lower === 'subcategoryslug' || lower === 'subcategory') {
          subcategorySlug = String(val || '').trim();
          continue;
        }
        const attr = keyLookup.get(lower);
        if (!attr || val === undefined || val === null || String(val).trim() === '') continue;
        if (attr.type === 'boolean') {
          const s = String(val).trim().toLowerCase();
          attributes[attr.key] = s === 'true' || s === 'yes' || s === '1';
        } else if (attr.type === 'multi_select') {
          attributes[attr.key] = String(val)
            .split(/[,;|]/)
            .map((x) => x.trim())
            .filter(Boolean);
        } else {
          attributes[attr.key] = val;
        }
      }

      for (const attr of activeAttrs) {
        if (!attr.required) continue;
        const val = attributes[attr.key];
        const missing = Array.isArray(val)
          ? val.length === 0
          : val === undefined || val === null || String(val).trim() === '';
        if (missing) {
          throw new Error(attr.errorMessage || `${attr.label} is required`);
        }
      }

      const resolvedName =
        String(attributes.equipmentName || raw.name || attributes.brand || '').trim() || category.name;
      const rawTracking = String(attributes.trackingType || raw.trackingType || '').toLowerCase();
      const trackingType =
        rawTracking.includes('bulk') || rawTracking === 'quantity'
          ? 'quantity'
          : rawTracking.includes('individual') || rawTracking === 'serialized'
          ? 'serialized'
          : Number(attributes.totalQuantity || 0) > 1
          ? 'quantity'
          : 'serialized';
      const totalQuantity = Math.max(1, Number(attributes.totalQuantity || raw.totalQuantity || 1) || 1);

      const rates = {
        dailyPaise: toPaise(attributes.dailyRate),
        quantityPaise: toPaise(attributes.dailyRate),
        hourlyPaise: toPaise(attributes.hourlyRate),
        weeklyPaise: toPaise(attributes.weeklyRate),
        monthlyPaise: toPaise(attributes.monthlyRate),
        acrePaise: toPaise(attributes.perAcreRate),
      };

      const explicitCode =
        attributes.machineCode ||
        attributes.registrationNumber ||
        attributes.serialNumber ||
        attributes.assetCode ||
        '';
      const resolvedAssetCode =
        trackingType === 'serialized'
          ? await resolveUniqueAssetCode({ businessId, explicitCode, baseName: resolvedName })
          : '';

      if (enforcePlanLimit && trackingType === 'serialized' && resolvedAssetCode) {
        await assertPlanLimit({ businessId, resource: 'assets' });
      }

      const equipment = await Equipment.create({
        businessId,
        branchId,
        name: resolvedName,
        categorySlug,
        subcategorySlug,
        trackingType,
        totalQuantity,
        defaultUnit: category.enabledRentalUnits?.[0] || 'day',
        rates,
        attributes,
      });

      if (trackingType === 'serialized' && resolvedAssetCode) {
        await EquipmentAsset.create({
          businessId,
          equipmentId: equipment._id,
          assetCode: resolvedAssetCode,
          status: 'available',
        });
      }

      created.push(equipment);
    } catch (err) {
      errors.push({ row: rowNum, message: err.message || 'Invalid row' });
    }
  }

  return {
    importedCount: created.length,
    failedCount: errors.length,
    errors,
    equipment: created,
  };
}

export async function deleteEquipmentSafely({ businessId, equipmentId }) {
  const equipment = await Equipment.findOne({ _id: equipmentId, businessId });
  if (!equipment) {
    throw new AppError('Equipment not found', 404, 'NOT_FOUND');
  }
  const hasBlockingBooking = await Booking.exists({
    businessId,
    'items.equipmentId': equipment._id,
    status: { $in: ['confirmed', 'dispatched', 'active'] },
  });
  if (hasBlockingBooking) {
    throw new AppError(
      'Cannot delete equipment while it has active or confirmed orders',
      409,
      'EQUIPMENT_IN_USE'
    );
  }
  await EquipmentAsset.deleteMany({ businessId, equipmentId: equipment._id });
  await Equipment.deleteOne({ _id: equipment._id, businessId });
  return equipment;
}

