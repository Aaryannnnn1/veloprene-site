import { desc, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/mysql2";
import { nanoid } from "nanoid";
import { InsertLead, InsertUser, Lead, leads, users } from "../drizzle/schema";
import { CreateLeadInput, LeadStatus } from "../shared/leads";
import { ENV } from "./_core/env";

let _db: ReturnType<typeof drizzle> | null = null;

// Lazily create the drizzle instance so local tooling can run without a DB.
export async function getDb() {
  if (!_db && process.env.DATABASE_URL) {
    try {
      _db = drizzle(process.env.DATABASE_URL);
    } catch (error) {
      console.warn("[Database] Failed to connect:", error);
      _db = null;
    }
  }
  return _db;
}

async function requireDb() {
  const db = await getDb();
  if (!db) {
    throw new Error("Database is not available");
  }
  return db;
}

/**
 * In-memory leads store used ONLY when no DATABASE_URL is configured
 * (i.e. local dev without a MySQL running). In production on Manus the
 * MySQL connection is always available, so this branch never runs.
 * Without this fallback, local preview of the admin dashboard can't
 * exercise the full read/write/delete paths.
 */
const inMemoryLeads: Lead[] = [];
let inMemoryIdCounter = 1;

function isInMemoryMode(): boolean {
  return !process.env.DATABASE_URL;
}

function insertInMemoryLead(values: InsertLead): Lead {
  const now = new Date();
  const lead: Lead = {
    id: inMemoryIdCounter++,
    publicId: values.publicId,
    name: values.name,
    email: values.email,
    company: values.company,
    phone: values.phone ?? null,
    country: values.country,
    application: values.application,
    resin: values.resin ?? null,
    message: values.message ?? null,
    status: (values.status as LeadStatus | undefined) ?? "new",
    createdAt: values.createdAt ?? now,
    updatedAt: values.updatedAt ?? now,
  };
  inMemoryLeads.unshift(lead);
  return lead;
}

export async function upsertUser(user: InsertUser): Promise<void> {
  if (!user.openId) {
    throw new Error("User openId is required for upsert");
  }

  const db = await getDb();
  if (!db) {
    console.warn("[Database] Cannot upsert user: database not available");
    return;
  }

  try {
    const values: InsertUser = {
      openId: user.openId,
    };
    const updateSet: Record<string, unknown> = {};

    const textFields = ["name", "email", "loginMethod"] as const;
    type TextField = (typeof textFields)[number];

    const assignNullable = (field: TextField) => {
      const value = user[field];
      if (value === undefined) return;
      const normalized = value ?? null;
      values[field] = normalized;
      updateSet[field] = normalized;
    };

    textFields.forEach(assignNullable);

    if (user.lastSignedIn !== undefined) {
      values.lastSignedIn = user.lastSignedIn;
      updateSet.lastSignedIn = user.lastSignedIn;
    }
    if (user.role !== undefined) {
      values.role = user.role;
      updateSet.role = user.role;
    } else if (user.openId === ENV.ownerOpenId) {
      values.role = "admin";
      updateSet.role = "admin";
    }

    if (!values.lastSignedIn) {
      values.lastSignedIn = new Date();
    }

    if (Object.keys(updateSet).length === 0) {
      updateSet.lastSignedIn = new Date();
    }

    await db.insert(users).values(values).onDuplicateKeyUpdate({
      set: updateSet,
    });
  } catch (error) {
    console.error("[Database] Failed to upsert user:", error);
    throw error;
  }
}

export async function getUserByOpenId(openId: string) {
  const db = await getDb();
  if (!db) {
    console.warn("[Database] Cannot get user: database not available");
    return undefined;
  }

  const result = await db.select().from(users).where(eq(users.openId, openId)).limit(1);

  return result.length > 0 ? result[0] : undefined;
}

function toIsoString(value: Date | string | null | undefined) {
  if (!value) return new Date().toISOString();
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

export function serializeLead(lead: Lead) {
  const createdAt = toIsoString(lead.createdAt);
  const updatedAt = toIsoString(lead.updatedAt);

  return {
    id: lead.publicId,
    name: lead.name,
    email: lead.email,
    company: lead.company,
    phone: lead.phone ?? "",
    country: lead.country,
    application: lead.application,
    resin: lead.resin ?? "",
    message: lead.message ?? "",
    status: lead.status,
    date: createdAt,
    createdAt,
    updatedAt,
  };
}

export async function createLead(input: CreateLeadInput) {
  const values: InsertLead = {
    publicId: nanoid(12),
    name: input.name,
    email: input.email,
    company: input.company,
    phone: input.phone,
    country: input.country,
    application: input.application,
    resin: input.resin,
    message: input.message,
    status: "new",
  };

  if (isInMemoryMode()) {
    return insertInMemoryLead(values);
  }

  const db = await requireDb();
  await db.insert(leads).values(values);

  const result = await db.select().from(leads).where(eq(leads.publicId, values.publicId)).limit(1);
  if (!result[0]) {
    throw new Error("Lead insert succeeded but could not be loaded");
  }

  return result[0];
}

export async function listLeads() {
  if (isInMemoryMode()) {
    return [...inMemoryLeads].sort((a, b) => {
      const ta = (a.createdAt ?? new Date(0)).getTime();
      const tb = (b.createdAt ?? new Date(0)).getTime();
      if (tb !== ta) return tb - ta;
      return b.id - a.id;
    });
  }
  const db = await requireDb();
  return db.select().from(leads).orderBy(desc(leads.createdAt), desc(leads.id));
}

export async function updateLeadStatus(publicId: string, status: LeadStatus) {
  if (isInMemoryMode()) {
    const lead = inMemoryLeads.find(l => l.publicId === publicId);
    if (!lead) return null;
    lead.status = status;
    lead.updatedAt = new Date();
    return lead;
  }

  const db = await requireDb();
  await db.update(leads).set({ status }).where(eq(leads.publicId, publicId));
  const result = await db.select().from(leads).where(eq(leads.publicId, publicId)).limit(1);
  return result[0] ?? null;
}

export async function deleteLead(publicId: string): Promise<boolean> {
  if (isInMemoryMode()) {
    const idx = inMemoryLeads.findIndex(l => l.publicId === publicId);
    if (idx < 0) return false;
    inMemoryLeads.splice(idx, 1);
    return true;
  }

  const db = await requireDb();
  const existing = await db
    .select({ id: leads.id })
    .from(leads)
    .where(eq(leads.publicId, publicId))
    .limit(1);

  if (!existing[0]) return false;

  await db.delete(leads).where(eq(leads.publicId, publicId));
  return true;
}

export async function createDemoLeads() {
  const now = Date.now();

  const demoLeads: InsertLead[] = [
    {
      publicId: nanoid(12),
      name: "Rajesh Kumar",
      email: "rajesh@polyplast.in",
      company: "PolyPlast Industries",
      country: "India",
      application: "Injection Moulding",
      resin: "PP H110MA",
      message: "Looking to replace impact copolymer in our furniture components line.",
      status: "new",
      createdAt: new Date(now - 86400000 * 1),
      updatedAt: new Date(now - 86400000 * 1),
    },
    {
      publicId: nanoid(12),
      name: "Sarah Chen",
      email: "sarah.c@packright.com.sg",
      company: "PackRight Solutions",
      country: "Singapore",
      application: "Thermoforming",
      resin: "PP 1100N",
      message: "Interested in improving our thin-wall packaging yield and reducing regrind waste.",
      status: "contacted",
      createdAt: new Date(now - 86400000 * 2),
      updatedAt: new Date(now - 86400000 * 2),
    },
    {
      publicId: nanoid(12),
      name: "Ahmad bin Hassan",
      email: "ahmad@myplastics.my",
      company: "MY Plastics Sdn Bhd",
      country: "Malaysia",
      application: "Sheet Extrusion",
      resin: "PP H350F",
      message: "Need higher impact for industrial filter plates without losing HDT.",
      status: "qualified",
      createdAt: new Date(now - 86400000 * 3),
      updatedAt: new Date(now - 86400000 * 3),
    },
    {
      publicId: nanoid(12),
      name: "Thomas Weber",
      email: "tweber@compoundwerk.de",
      company: "CompoundWerk GmbH",
      country: "Germany",
      application: "Custom Compounding",
      resin: "Various PP-H grades",
      message: "We are a specialty compounder exploring beta-nucleation for our product range.",
      status: "new",
      createdAt: new Date(now - 86400000 * 5),
      updatedAt: new Date(now - 86400000 * 5),
    },
    {
      publicId: nanoid(12),
      name: "Linh Nguyen",
      email: "linh@vinaplast.vn",
      company: "VinaPlast JSC",
      country: "Vietnam",
      application: "Injection Moulding",
      resin: "PP Y101",
      message: "High volume caps and closures. Need better hinge performance.",
      status: "contacted",
      createdAt: new Date(now - 86400000 * 7),
      updatedAt: new Date(now - 86400000 * 7),
    },
  ];

  if (isInMemoryMode()) {
    demoLeads.forEach(values => insertInMemoryLead(values));
    return listLeads();
  }

  const db = await requireDb();
  await db.insert(leads).values(demoLeads);
  return listLeads();
}
