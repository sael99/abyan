CREATE TABLE IF NOT EXISTS push_devices (
 token text NOT NULL, channel text NOT NULL, subject text NOT NULL, registered timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(token,channel,subject)
);
CREATE TABLE IF NOT EXISTS push_delivery (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, token text NOT NULL, channel text NOT NULL, subject text NOT NULL,
 kind text NOT NULL, attempts integer NOT NULL DEFAULT 0, due timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(token,channel,subject) REFERENCES push_devices ON DELETE CASCADE
);
ALTER TABLE push_delivery ADD COLUMN IF NOT EXISTS item_id text;
ALTER TABLE push_devices ADD COLUMN IF NOT EXISTS binding text;
CREATE TABLE IF NOT EXISTS push_operations_seen (id text PRIMARY KEY, created timestamptz NOT NULL DEFAULT now());
CREATE OR REPLACE FUNCTION abyan_queue_push() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE channel_name text; target text; event_kind text; item text := NEW.id;
BEGIN
 IF NEW.collection='auditEvents' AND TG_OP='INSERT' AND NEW.body->>'action'='letter_received' THEN
   INSERT INTO push_delivery(token,channel,subject,kind,item_id)
   SELECT d.token,d.channel,d.subject,'letter',NEW.body->>'letterId' FROM push_devices d
   JOIN abyan_documents u ON u.collection='users' AND u.id=d.subject
   WHERE d.channel='staff' AND u.body->>'officeId'=NEW.body->>'officeId' AND u.body->>'isActive'='true';
   RETURN NEW;
 ELSIF NEW.collection='letterAssignments' AND NEW.body->>'uid' IS DISTINCT FROM OLD.body->>'uid' THEN
   channel_name:='staff'; target:=NEW.body->>'uid'; event_kind:='letter'; item:=split_part(NEW.id,':',1);
 ELSIF NEW.collection='citizenRequests' AND TG_OP='UPDATE' AND
  (NEW.body->'status' IS DISTINCT FROM OLD.body->'status' OR NEW.body->'reply' IS DISTINCT FROM OLD.body->'reply'
   OR NEW.body->'proposalState' IS DISTINCT FROM OLD.body->'proposalState') THEN
   channel_name:='citizen'; target:=NEW.id; event_kind:='citizen';
 ELSIF NEW.collection='portalArticles' AND NEW.body->>'status'='published' AND OLD.body->>'status' IS DISTINCT FROM 'published'
  AND NEW.body->>'kind' IN ('news','announcement') THEN
   channel_name:='public'; target:='all'; event_kind:=NEW.body->>'kind';
 ELSIF NEW.collection='portalBulletins' AND NEW.body#>>'{published,kind}' IN ('news','announcement') AND OLD.body#>>'{published,kind}' IS NULL THEN
   channel_name:='public'; target:='all'; event_kind:=NEW.body#>>'{published,kind}';
 ELSE RETURN NEW; END IF;
 INSERT INTO push_delivery(token,channel,subject,kind,item_id)
 SELECT token,channel,subject,event_kind,item FROM push_devices WHERE channel=channel_name AND subject=target;
 RETURN NEW;
END $$;
CREATE OR REPLACE TRIGGER abyan_push AFTER INSERT OR UPDATE ON abyan_documents FOR EACH ROW EXECUTE FUNCTION abyan_queue_push();
CREATE TABLE IF NOT EXISTS push_receipts(receipt uuid PRIMARY KEY,channel text NOT NULL,kind text NOT NULL,created timestamptz NOT NULL DEFAULT now(),displayed timestamptz);
