ALTER TABLE expenses ADD COLUMN note TEXT;
ALTER TABLE expenses ADD COLUMN payer TEXT;
ALTER TABLE expenses ADD COLUMN account TEXT;
INSERT INTO notification_types(code,name,created_at)
VALUES ('OVERDUE_REMINDER','Lejárt tartozás emlékeztető',CURRENT_TIMESTAMP);
