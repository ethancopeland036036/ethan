import { pool, sql } from './helpers';
/** Every test guest shares one address, so clear the limits left by the previous run. */
export default async () => { await sql('delete from rate_limits'); await pool.end(); };
