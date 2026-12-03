-- Support a single account holder adding and managing policies for multiple customers (e.g., family/dependents)

ALTER TABLE customer
    ADD COLUMN managed_by_customer_id BIGINT REFERENCES customer (customer_id);

ALTER TABLE customer
    ALTER COLUMN email DROP NOT NULL;

ALTER TABLE customer
    ALTER COLUMN password_hash DROP NOT NULL;

CREATE INDEX idx_customer_managed_by ON customer (managed_by_customer_id);
