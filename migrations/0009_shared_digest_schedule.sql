CREATE TABLE digest_schedule (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    digest_time TEXT NOT NULL,
    timezone TEXT NOT NULL
);
INSERT INTO digest_schedule VALUES (1, '08:00', 'Europe/Budapest');
