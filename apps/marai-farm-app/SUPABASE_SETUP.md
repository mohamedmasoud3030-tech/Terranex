# TerraNex cloud setup

1. In the intended Supabase project, run `supabase/schema.sql` in the SQL editor. It creates the `marai_farm` application schema and a separate `marai_private` owner allowlist without touching the legacy `public` schema.
2. In Data API settings, append `marai_farm` to the current exposed schemas without removing any entries. Never expose `marai_private`.
3. Add the verified UUID of the existing farm owner's confirmed Supabase Auth account to `marai_private.farm_owner_accounts`. The app does not offer public signup, and other authenticated accounts cannot create an owner membership or read cloud records.
4. Set `VITE_SUPABASE_URL` to the project API URL and `VITE_SUPABASE_ANON_KEY` to its browser-safe publishable key. Never put a secret or service-role key in a Vite environment variable. Build and deploy.
5. Under Account and Settings, sign in with the existing owner account. The first successful sync creates an empty farm with the default settings; seed records are not published. Verify persistence on a second browser or device, not just a refresh of the same local database.

Without the two build-time settings the local demo remains available. Records that reference demo items cannot be uploaded as real records.
