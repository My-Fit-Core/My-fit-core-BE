import { copyFile } from 'node:fs/promises';

await copyFile(new URL('../node_modules/@supabase/supabase-js/dist/umd/supabase.js', import.meta.url),
  new URL('../public/web-closet-account/supabase.js', import.meta.url));
