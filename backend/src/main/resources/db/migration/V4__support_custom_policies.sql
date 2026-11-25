-- Support customizable insurance policies while preserving UNIQUE(customer_id, product_id)

ALTER TABLE customer_policy
    ADD COLUMN policy_name VARCHAR(200);

ALTER TABLE customer_policy
    ADD COLUMN term_months INTEGER;

ALTER TABLE customer_policy
    ADD COLUMN customized BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE customer_policy
    ADD COLUMN customization_summary TEXT;

ALTER TABLE customer_policy
    ADD COLUMN configuration_signature VARCHAR(255);

UPDATE customer_policy cp
SET policy_name = (SELECT ip.policy_name FROM insurance_product ip WHERE ip.product_id = cp.product_id),
    term_months = (SELECT ip.term_months FROM insurance_product ip WHERE ip.product_id = cp.product_id),
    configuration_signature = 'PRESET:' || CAST(cp.product_id AS VARCHAR(50));

ALTER TABLE customer_policy
    ALTER COLUMN policy_name SET NOT NULL;

ALTER TABLE customer_policy
    ALTER COLUMN term_months SET NOT NULL;

ALTER TABLE customer_policy
    ALTER COLUMN configuration_signature SET NOT NULL;

ALTER TABLE customer_policy
    ADD CONSTRAINT chk_customer_policy_term_months CHECK (term_months > 0);

ALTER TABLE customer_policy
    ADD CONSTRAINT uq_customer_policy_customer_config UNIQUE (customer_id, configuration_signature);
