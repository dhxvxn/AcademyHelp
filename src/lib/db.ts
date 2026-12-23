import "server-only";
import { connection } from "next/server";
import { mkdirSync } from "node:fs";

// One small query helper over two backends:
//  - DATABASE_URL set  -> real Postgres (Neon, Supabase, ...) through `pg`
//  - DATABASE_URL empty -> PGlite, an embedded Postgres stored in ./.data (local use only)

type Row = Record<string, unknown>;
type Runner = {
  query: <T = Row>(sql: string, params?: unknown[]) => Promise<T[]>;
  exec: (sql: string) => Promise<void>;
};

const SCHEMA = `
create table if not exists users (
  id serial primary key,
  name text not null,
  username text not null unique,
  password_hash text not null,
  role text not null check (role in ('head','assistant')),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists batches (
  id serial primary key,
  name text not null,
  schedule text not null default '',
  active boolean not null default true
);

create table if not exists coach_batches (
  user_id int not null references users(id) on delete cascade,
  batch_id int not null references batches(id) on delete cascade,
  primary key (user_id, batch_id)
);

create table if not exists students (
  id serial primary key,
  student_no text not null unique,
  name text not null,
  batch_id int references batches(id) on delete set null,
  parent_name text not null default '',
  parent_phone text not null default '',
  monthly_fee int not null default 0,
  fees_from text not null,
  active boolean not null default true,
  view_token text not null unique,
  notes text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists attendance (
  student_id int not null references students(id) on delete cascade,
  date date not null,
  status text not null check (status in ('present','absent','excused')),
  marked_by int references users(id) on delete set null,
  marked_at timestamptz not null default now(),
  primary key (student_id, date)
);
create index if not exists attendance_date_idx on attendance(date);

create table if not exists payments (
  id serial primary key,
  student_id int not null references students(id) on delete cascade,
  month text not null,
  amount int not null default 0,
  method text not null default 'UPI',
  reference text not null default '',
  paid_on date not null,
  recorded_by int references users(id) on delete set null,
  recorded_at timestamptz not null default now(),
  unique (student_id, month)
);

create table if not exists settings (
  key text primary key,
  value text not null
);

-- Online payments (Razorpay Payment Links). One row per link handed to a parent.
create table if not exists online_payments (
  id serial primary key,
  student_id int not null references students(id) on delete cascade,
  months text[] not null,
  amounts int[] not null,
  total int not null,
  link_id text not null unique,
  reference_id text not null unique,
  short_url text not null,
  status text not null default 'created',
  payment_id text,
  conflict_months text[] not null default '{}',
  created_at timestamptz not null default now(),
  paid_at timestamptz
);
create index if not exists online_payments_student_idx on online_payments(student_id, status);

-- Parent page PIN: last 4 digits of the parent's number by default, or the child's birthday (DDMM).
-- Only day and month are stored, never the birth year.
alter table students add column if not exists pin_type text not null default 'phone';
alter table students add column if not exists birthday_ddmm text not null default '';

-- Wrong-guess counter for parent PINs and coach logins. Kept in the database so it holds
-- across server restarts and serverless instances.
create table if not exists throttle (
  key text primary key,
  fails int not null default 0,
  window_start timestamptz not null default now(),
  locked_until timestamptz
);
`;

async function makeRunner(): Promise<Runner> {
  const url = process.env.DATABASE_URL;
  if (url) {
    const { Pool } = await import("pg");
    const pool = new Pool({
      connectionString: url,
      max: 5,
      ssl: /localhost|127\.0\.0\.1/.test(url) ? undefined : { rejectUnauthorized: false },
    });
    // Return DATE columns as plain 'YYYY-MM-DD' strings, never JS Dates (avoids timezone shifts).
    const { types } = await import("pg");
    types.setTypeParser(1082, (v: string) => v);
    return {
      query: async (sql, params) => (await pool.query(sql, params as unknown[])).rows,
      exec: async (sql) => {
        await pool.query(sql);
      },
    };
  }
  if (process.env.VERCEL) {
    throw new Error("DATABASE_URL is not set. Add a Postgres connection string in the project settings.");
  }
  const { PGlite, types } = await import("@electric-sql/pglite");
  mkdirSync("./.data", { recursive: true });
  const db = await PGlite.create("./.data/pglite", {
    parsers: { [types.DATE]: (v: string) => v },
  });
  return {
    query: async (sql, params) => (await db.query(sql, params as unknown[])).rows as never,
    exec: async (sql) => {
      await db.exec(sql);
    },
  };
}

const g = globalThis as unknown as { __academyDb?: Promise<Runner> };

function runner(): Promise<Runner> {
  if (!g.__academyDb) {
    g.__academyDb = (async () => {
      const r = await makeRunner();
      await r.exec(SCHEMA);
      return r;
    })().catch((e) => {
      g.__academyDb = undefined;
      throw e;
    });
  }
  return g.__academyDb;
}

export async function q<T = Row>(sql: string, params: unknown[] = []): Promise<T[]> {
  // Every page reads live data: never prerender at build time or cache between requests.
  await connection();
  return (await runner()).query<T>(sql, params);
}

export async function q1<T = Row>(sql: string, params: unknown[] = []): Promise<T | undefined> {
  return (await q<T>(sql, params))[0];
}
