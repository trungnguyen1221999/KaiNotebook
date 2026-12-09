import { drizzle, type PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from '@/db/schema';

const databaseUrl = process.env.DATABASE_URL || 'postgresql://placeholder-url';

const client = postgres(databaseUrl, { prepare: false });
export const db = drizzle({ client, schema });
export * from '@/db/schema';

/** A database with this app's schema: the platform's, or a user's own backend. */
export type Db = PostgresJsDatabase<typeof schema>;
