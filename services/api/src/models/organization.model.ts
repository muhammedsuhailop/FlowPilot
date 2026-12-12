import {
  ORGANIZATION_STATUSES,
  UAE_DEFAULTS,
  WEEK_DAYS,
  type OrganizationStatus,
  type WeekDay,
} from "@flowpilot/shared-types";
import { Schema, model, type HydratedDocument, type Types } from "mongoose";
import { publicJson } from "../db/serialize.js";

/** The organization is the tenant: its _id is the tenantId on every tenant-owned document. */
export interface Organization {
  _id: Types.ObjectId;
  name: string;
  slug: string;
  currency: string;
  timezone: string;
  operatingHours: { days: WeekDay[]; start: string; end: string };
  status: OrganizationStatus;
  createdAt: Date;
  updatedAt: Date;
}

export type OrganizationDocument = HydratedDocument<Organization>;

const HH_MM = /^([01]\d|2[0-3]):[0-5]\d$/;
export const ORGANIZATION_SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const operatingHoursSchema = new Schema<Organization["operatingHours"]>(
  {
    days: {
      type: [{ type: String, enum: WEEK_DAYS }],
      default: () => ["MON", "TUE", "WED", "THU", "FRI", "SAT"],
      validate: {
        validator: (days: WeekDay[]) => days.length > 0 && new Set(days).size === days.length,
        message: "operatingHours.days must be a non-empty list of unique days",
      },
    },
    start: { type: String, default: "08:00", match: HH_MM },
    end: { type: String, default: "20:00", match: HH_MM },
  },
  { _id: false },
);

// Cross-field rule runs on document validation (create/save). Settings changes must therefore go
// through document.save(), not findOneAndUpdate, which skips document validators.
operatingHoursSchema.pre("validate", function () {
  // Zero-padded HH:mm strings compare correctly as text.
  if (this.end <= this.start) {
    this.invalidate("end", "operatingHours.end must be after operatingHours.start", this.end);
  }
});

const organizationSchema = new Schema<Organization>(
  {
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 120 },
    slug: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
      minlength: 3,
      maxlength: 63,
      match: ORGANIZATION_SLUG,
      unique: true,
    },
    currency: { type: String, default: UAE_DEFAULTS.currency, match: /^[A-Z]{3}$/ },
    timezone: { type: String, default: UAE_DEFAULTS.timezone, trim: true },
    operatingHours: { type: operatingHoursSchema, default: () => ({}) },
    status: { type: String, enum: ORGANIZATION_STATUSES, default: "ACTIVE" },
  },
  { timestamps: true, collection: "organizations" },
);

organizationSchema.set("toJSON", publicJson());

export const OrganizationModel = model<Organization>("Organization", organizationSchema);
