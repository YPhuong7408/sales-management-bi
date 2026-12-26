import dotenv from 'dotenv';
import { fileURLToPath } from 'node:url';

// Resolve relative to this module so starting from the repo root also works.
dotenv.config({ path: fileURLToPath(new URL('../../.env', import.meta.url)) });
