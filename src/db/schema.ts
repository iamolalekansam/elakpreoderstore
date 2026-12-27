import {
  pgTable,
  uuid,
  serial,
  text,
  integer,
  timestamp,
  jsonb,
  varchar,
} from "drizzle-orm/pg-core";

export const products = pgTable("products", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  price: integer("price").notNull(),
  description: text("description"),
  category: varchar("category", { length: 50 }).notNull(),
  variants: jsonb("variants").default("[]"),
  images: text("images").array(),
  availability: text("availability").notNull().default("In Stock"),
  arrivalMonths: integer("arrival_months").notNull().default(3),
  slug: text("slug").notNull(),
  stock: integer("stock").notNull().default(0),
  archivedAt: timestamp("archived_at", { withTimezone: true }),
  createdAt: timestamp("created_at").defaultNow(),
});

export const orders = pgTable("orders", {
  id: serial("id").primaryKey(),
  reference: uuid("reference").defaultRandom().notNull().unique(),
  customerName: text("customer_name").notNull(),
  customerPhone: text("customer_phone").notNull(),
  deliveryAddress: text("delivery_address").notNull(),
  items: jsonb("items").notNull(),
  orderType: text("order_type").notNull().default("regular"),
  arrivalMonths: integer("arrival_months"),
  termsAcceptedAt: timestamp("terms_accepted_at", { withTimezone: true }),
  termsVersion: text("terms_version"),
  termsText: text("terms_text"),
  total: integer("total").notNull(),
  status: varchar("status", { length: 50 })
    .notNull()
    .default("Pending Payment"),
  createdAt: timestamp("created_at").defaultNow(),
});

export const adminUsers = pgTable("admin_users", {
  id: serial("id").primaryKey(),
  email: text("email").notNull().unique(),
  hashedPassword: text("hashed_password").notNull(),
});
