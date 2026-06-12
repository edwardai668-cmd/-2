import { sql } from "drizzle-orm"
import { pgTable, serial, varchar, text, timestamp, boolean, index } from "drizzle-orm/pg-core"



export const healthCheck = pgTable("health_check", {
	id: serial().notNull(),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'string' }).defaultNow(),
});

export const knowledgeDocuments = pgTable(
  "knowledge_documents",
  {
    id: serial().primaryKey(),
    doc_id: varchar("doc_id", { length: 64 }).notNull(),
    title: varchar("title", { length: 255 }).notNull(),
    category: varchar("category", { length: 64 }).default("other"),
    content_preview: text("content_preview"),
    file_name: varchar("file_name", { length: 255 }),
    file_key: varchar("file_key", { length: 512 }),
    is_deleted: boolean("is_deleted").default(false).notNull(),
    created_at: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updated_at: timestamp("updated_at", { withTimezone: true }),
  },
  (table) => [
    index("knowledge_documents_doc_id_idx").on(table.doc_id),
    index("knowledge_documents_category_idx").on(table.category),
    index("knowledge_documents_is_deleted_idx").on(table.is_deleted),
  ]
);
