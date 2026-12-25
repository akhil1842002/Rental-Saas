import mongoose from 'mongoose';

const attributeSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, trim: true },
    label: { type: String, required: true, trim: true },
    labelTa: { type: String, default: '' },
    type: {
      type: String,
      enum: ['text', 'number', 'decimal', 'boolean', 'date', 'dropdown', 'multi_select', 'measurement'],
      default: 'text',
    },
    unit: { type: String, default: '' },
    options: { type: [String], default: [] },
    required: { type: Boolean, default: false },
    errorMessage: { type: String, default: '' },
    filterable: { type: Boolean, default: false },
    displayOrder: { type: Number, default: 0 },
    isActive: { type: Boolean, default: true },
  },
  { _id: false }
);

const categorySchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    nameTa: { type: String, default: '' },
    slug: { type: String, required: true, unique: true, trim: true },
    description: { type: String, default: '' },
    icon: { type: String, default: 'Build' },
    isLaunchFocus: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true },
    requiresMeterFuel: { type: Boolean, default: false },
    displayOrder: { type: Number, default: 0 },
    subcategories: {
      type: [
        {
          name: { type: String, required: true },
          nameTa: { type: String, default: '' },
          slug: { type: String, required: true },
          isActive: { type: Boolean, default: true },
          attributes: { type: [attributeSchema], default: [] },
          bookingAttributes: { type: [attributeSchema], default: [] },
        },
      ],
      default: [],
    },
    enabledRentalUnits: {
      type: [String],
      enum: ['hour', 'day', 'week', 'month', 'acre', 'quantity', 'fixed', 'custom'],
      default: ['day', 'hour'],
    },
    attributes: { type: [attributeSchema], default: [] },
    bookingAttributes: { type: [attributeSchema], default: [] },
    inspectionTemplate: {
      dispatchChecklist: { type: [String], default: [] },
      returnChecklist: { type: [String], default: [] },
    },
  },
  { timestamps: true }
);

export const Category = mongoose.model('Category', categorySchema);

