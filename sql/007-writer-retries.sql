BEGIN;
ALTER TABLE writer_calls DROP CONSTRAINT IF EXISTS writer_calls_attempt_check;
ALTER TABLE writer_calls ADD CONSTRAINT writer_calls_attempt_check CHECK (attempt BETWEEN 1 AND 4);
CREATE OR REPLACE FUNCTION reserve_writer(c jsonb) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE reserved integer; a integer := (c->>'writer_attempt')::integer;
BEGIN
 IF a IS NULL OR a NOT BETWEEN 1 AND 4 OR a>COALESCE((c#>>'{config,llm,max_calls_per_run}')::integer,0) THEN
  RETURN c||jsonb_build_object('writer_reserved',false);
 END IF;
 PERFORM 1 FROM runs WHERE run_id=c->>'db_run_id' AND status='running'
  AND lease_owner=c->>'run_id' AND lease_until>now() FOR UPDATE;
 IF NOT FOUND THEN RETURN c||jsonb_build_object('writer_reserved',false); END IF;
 INSERT INTO writer_calls(run_id,attempt) VALUES(c->>'db_run_id',a)
 ON CONFLICT DO NOTHING RETURNING attempt INTO reserved;
 IF reserved IS NOT NULL THEN
  UPDATE runs SET lease_until=greatest(lease_until,now()+interval '10 minutes') WHERE run_id=c->>'db_run_id';
 END IF;
 RETURN c||jsonb_build_object('writer_reserved',reserved IS NOT NULL);
END $$;
INSERT INTO schema_migrations(version) VALUES(7) ON CONFLICT DO NOTHING;
COMMIT;
