import { Booking } from '../models/Booking.js';
import { Equipment } from '../models/Equipment.js';
import { EquipmentAsset } from '../models/EquipmentAsset.js';
import { AppError } from './errors.js';

const BLOCKING_STATUSES = ['confirmed', 'dispatched', 'active'];

export async function checkAvailability({
  businessId,
  equipmentId,
  assetId = null,
  quantity = 1,
  startDate,
  endDate,
  excludeBookingId = null,
}) {
  const equipment = await Equipment.findOne({ _id: equipmentId, businessId });
  if (!equipment) {
    throw new AppError('Equipment not found', 404, 'EQUIPMENT_NOT_FOUND');
  }
  if (equipment.status === 'archived') {
    throw new AppError(`${equipment.name} is archived and cannot be booked`, 409, 'EQUIPMENT_ARCHIVED');
  }

  const start = new Date(startDate);
  const end = new Date(endDate);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end <= start) {
    throw new AppError('End date must be after start date', 400, 'INVALID_DATES');
  }

  const overlapFilter = {
    businessId,
    status: { $in: BLOCKING_STATUSES },
    startDate: { $lt: end },
    endDate: { $gt: start },
  };
  if (excludeBookingId) {
    overlapFilter._id = { $ne: excludeBookingId };
  }

  if (equipment.trackingType === 'serialized') {
    if (!assetId) {
      throw new AppError(`Please select a physical asset for ${equipment.name}`, 400, 'ASSET_REQUIRED');
    }
    const asset = await EquipmentAsset.findOne({ _id: assetId, businessId, equipmentId });
    if (!asset) {
      throw new AppError('Selected asset not found for this equipment', 404, 'ASSET_NOT_FOUND');
    }
    if (asset.status === 'maintenance' || asset.status === 'inactive') {
      throw new AppError(`Asset ${asset.assetCode} is currently ${asset.status}`, 409, 'ASSET_UNAVAILABLE');
    }

    const candidateBookings = await Booking.find({
      ...overlapFilter,
      'items.assetId': assetId,
    }).select('bookingNumber items');
    const conflictingBooking = candidateBookings.find((b) =>
      (b.items || []).some(
        (item) =>
          String(item.assetId || '') === String(assetId) &&
          (item.returnedQuantity || 0) < (item.quantity || 1)
      )
    );
    if (conflictingBooking) {
      throw new AppError(
        `Asset ${asset.assetCode} is already booked (${conflictingBooking.bookingNumber})`,
        409,
        'ASSET_CONFLICT'
      );
    }
    return { available: true, equipment, asset };
  }

  // Quantity-based equipment
  const overlappingBookings = await Booking.find({
    ...overlapFilter,
    'items.equipmentId': equipmentId,
  }).select('items');

  let reservedQty = 0;
  for (const b of overlappingBookings) {
    for (const item of b.items) {
      if (String(item.equipmentId) === String(equipmentId)) {
        const unreturnedQty = Math.max(0, (item.quantity || 1) - (item.returnedQuantity || 0));
        reservedQty += unreturnedQty;
      }
    }
  }

  const remaining = Math.max(0, equipment.totalQuantity - reservedQty);
  if (quantity > remaining) {
    throw new AppError(
      `Only ${remaining} unit(s) of ${equipment.name} available for the selected dates`,
      409,
      'QUANTITY_CONFLICT'
    );
  }

  return { available: true, equipment, remaining };
}

