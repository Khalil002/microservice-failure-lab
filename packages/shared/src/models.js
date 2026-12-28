import mongoose from 'mongoose';

const name = { type: String, required: true, trim: true, maxLength: 60 };

const personSchema = new mongoose.Schema(
  {
    idNumber: { type: Number, required: true, unique: true, min: 1, max: 9_999_999_999 },
    firstName: name,
    lastName: name,
    email: { type: String, required: true, match: [/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'Invalid email'] },

    // Filled in on the registry site. The lab's sample people do not have them.
    idType: { type: String, enum: ['Identity Card', 'Cedula'] },
    middleName: { type: String, trim: true, maxLength: 60 },
    birthDate: { type: Date, max: [() => new Date(), 'Birth date cannot be in the future'] },
    gender: { type: String, enum: ['Male', 'Female', 'Non binary', 'I prefer not to say'] },
    phone: { type: String, match: [/^\d{10}$/, 'Phone must have 10 digits'] },
    // The site shrinks photos before sending them.
    photo: { type: String, maxLength: 90_000, match: [/^data:image\/jpeg;base64,/, 'Photo must be a JPEG'] },

    // Sample people belong to the lab's automatic traffic, which only ever changes its own.
    sample: { type: Boolean, default: false },
  },
  { timestamps: true, versionKey: false },
);

const auditSchema = new mongoose.Schema(
  {
    idNumber: { type: Number, required: true },
    action: { type: String, required: true, enum: ['create', 'read', 'update', 'delete'] },
    sample: { type: Boolean, default: false },
    // The dashboard generates traffic constantly, so entries expire after a day.
    createdAt: { type: Date, default: Date.now, expires: '1d' },
  },
  { versionKey: false },
);

export const Person = mongoose.model('Person', personSchema);
export const AuditLog = mongoose.model('AuditLog', auditSchema);
