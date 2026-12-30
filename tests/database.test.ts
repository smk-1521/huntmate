import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';

// Runs the real setup file on a real Postgres, with the few Supabase parts it relies on.
const A = '00000000-0000-0000-0000-00000000000a';
const B = '00000000-0000-0000-0000-00000000000b';
const db = new PGlite();
const setup = readFileSync('supabase/setup.sql', 'utf8');

const as = async (role: 'anon' | 'authenticated', uid: string, sql: string) => {
  await db.exec(`set role ${role}; select set_config('test.uid', '${uid}', false);`);
  try {
    return await db.query<Record<string, unknown>>(sql);
  } finally {
    await db.exec('reset role');
  }
};
const add = (uid: string, id: string, owner = uid) => as('authenticated', uid, `insert into public.jobs (user_id, id, data) values ('${owner}', '${id}', '{"company":"X"}')`);

beforeAll(async () => {
  await db.exec(`
    create role anon; create role authenticated;
    create schema auth; grant usage on schema auth to anon, authenticated;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    alter default privileges in schema public grant all on tables to anon, authenticated;
    alter default privileges in schema public grant execute on functions to anon, authenticated;
    insert into auth.users values ('${A}'), ('${B}');`);
  await db.exec(setup);
  await add(A, 'a1');
  await add(B, 'b1');
}, 30_000);

describe('account database', () => {
  it('the setup file can run twice without losing jobs', async () => {
    await db.exec(setup);
    expect((await db.query('select * from public.jobs')).rows).toHaveLength(2);
  });
  it('people see only their own jobs', async () => {
    expect((await as('authenticated', A, 'select id from public.jobs')).rows).toEqual([{ id: 'a1' }]);
  });
  it('people cannot add, change, move or delete rows of others', async () => {
    await expect(add(A, 'x', B)).rejects.toThrow(/row-level security/);
    await expect(as('authenticated', A, `update public.jobs set user_id = '${B}'`)).rejects.toThrow(/row-level security/);
    await as('authenticated', A, `update public.jobs set data = '{"company":"hacked"}' where user_id = '${B}'`);
    await as('authenticated', A, `delete from public.jobs where user_id = '${B}'`);
    expect((await as('authenticated', B, 'select data from public.jobs')).rows).toEqual([{ data: { company: 'X' } }]);
    await expect(as('authenticated', A, `insert into public.profiles (user_id, data) values ('${B}', '{}')`)).rejects.toThrow(/row-level security/);
  });
  it('people who are not signed in reach nothing', async () => {
    await expect(as('anon', '', 'select * from public.jobs')).rejects.toThrow(/permission denied/);
    await expect(as('anon', '', 'select * from public.profiles')).rejects.toThrow(/permission denied/);
    await expect(as('anon', '', 'select public.delete_my_account()')).rejects.toThrow(/permission denied/);
  });
  it('very large rows are refused', async () => {
    await expect(as('authenticated', A, `insert into public.jobs (user_id, id, data) values ('${A}', 'big', jsonb_build_object('n', repeat('x', 50000)))`)).rejects.toThrow(/check constraint/);
  });
  it('deleting an account removes that person and their jobs only', async () => {
    await as('authenticated', A, 'select public.delete_my_account()');
    expect((await db.query('select id from auth.users')).rows).toEqual([{ id: B }]);
    expect((await db.query('select id from public.jobs')).rows).toEqual([{ id: 'b1' }]);
  });
});
