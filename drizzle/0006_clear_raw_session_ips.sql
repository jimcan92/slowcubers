-- Sessions created before IP hashing hold the raw address; new sessions store a salted hash.
UPDATE "session" SET "ip_address" = NULL WHERE "ip_address" IS NOT NULL;
