-- HealthDekho Sample Seed Data (Aligned with capstone-req.pdf Section 5.5; excludes FE-1)
-- Default password for all seeded customer accounts: Password@123

INSERT INTO customer (customer_id, email, password_hash, full_name, date_of_birth, phone, status)
VALUES
    (1001, 'aarav.sharma@example.com', '$2a$10$XAyZiZPNCnQmd/yifwJrq.mhSmyxkhy7DI9Eanu0xtzN1PrEAU.XC', 'Aarav Sharma', '1990-04-15', '9876501001', 'ACTIVE'),
    (1002, 'meera.iyer@example.com', '$2a$10$XAyZiZPNCnQmd/yifwJrq.mhSmyxkhy7DI9Eanu0xtzN1PrEAU.XC', 'Meera Iyer', '1985-09-22', '9876501002', 'ACTIVE'),
    (1003, 'rohan.verma@example.com', '$2a$10$XAyZiZPNCnQmd/yifwJrq.mhSmyxkhy7DI9Eanu0xtzN1PrEAU.XC', 'Rohan Verma', '2000-01-10', '9876501003', 'ACTIVE');

INSERT INTO insurance_product (product_id, product_code, policy_name, policy_type, term_months, premium_frequency, premium_amount, sum_insured, min_entry_age, max_entry_age, active)
VALUES
    (2001, 'HD-TERM-001', 'HealthDekho Secure Term', 'TERM', 240, 'MONTHLY', 1250.00, 5000000.00, 18, 60, TRUE),
    (2002, 'HD-HEALTH-001', 'HealthDekho Family Health', 'HEALTH', 12, 'YEARLY', 18000.00, 1000000.00, 18, 65, TRUE),
    (2003, 'HD-SAV-001', 'HealthDekho Smart Savings', 'SAVINGS', 120, 'QUARTERLY', 7500.00, 1500000.00, 21, 55, TRUE),
    (2004, 'HD-CRIT-001', 'HealthDekho Critical Care', 'HEALTH', 36, 'HALF_YEARLY', 9500.00, 2000000.00, 18, 60, TRUE),
    (2005, 'HD-TERM-002', 'HealthDekho Flexi Term', 'TERM', 120, 'YEARLY', 11000.00, 2500000.00, 18, 60, TRUE);

INSERT INTO customer_policy (policy_id, policy_number, customer_id, product_id, start_date, maturity_date, premium_frequency, premium_amount, sum_insured, total_premium_payable, status)
VALUES
    (3001, 'HDP-2026-0001', 1001, 2001, '2026-11-20', '2046-11-19', 'MONTHLY', 1250.00, 5000000.00, 300000.00, 'ACTIVE'),
    (3002, 'HDP-2026-0002', 1002, 2002, '2026-11-20', '2027-11-19', 'YEARLY', 18000.00, 1000000.00, 18000.00, 'FULLY_PAID');

INSERT INTO premium_installment (installment_id, policy_id, installment_number, due_date, grace_period_end_date, scheduled_amount, paid_amount, payment_status)
VALUES
    (4001, 3001, 1, '2026-11-20', '2026-12-20', 1250.00, 1250.00, 'PAID'),
    (4002, 3001, 2, '2026-12-20', '2027-01-20', 1250.00, 500.00, 'PARTIALLY_PAID'),
    (4003, 3001, 3, '2027-01-20', '2027-02-20', 1250.00, 0.00, 'PENDING'),
    (4004, 3002, 1, '2026-11-20', '2026-12-20', 18000.00, 18000.00, 'PAID');

INSERT INTO premium_payment (payment_id, installment_id, transaction_reference, payment_date, amount_paid, penalty_amount, payment_method)
VALUES
    (5001, 4001, 'TXN-HD-000001', '2026-11-20', 1250.00, 0.00, 'UPI'),
    (5002, 4002, 'TXN-HD-000002', '2026-12-20', 500.00, 0.00, 'NET_BANKING'),
    (5003, 4004, 'TXN-HD-000003', '2026-11-20', 18000.00, 0.00, 'CARD');

INSERT INTO ai_recommendation_request (recommendation_request_id, customer_id, insurance_goals, preferred_term, preferred_policy_type, calculated_age, model_name, model_version, prompt_version)
VALUES
    (6001, 1001, 'Family income protection', '20 years', 'TERM', 36, 'configured-chat-model', 'deployment-v1', 'rec-v1'),
    (6002, 1003, 'Health coverage for self and parents', '1 year', 'HEALTH', 26, 'configured-chat-model', 'deployment-v1', 'rec-v1');

INSERT INTO ai_recommendation_item (recommendation_item_id, recommendation_request_id, product_id, rank_order, recommendation_reason, suitability, selected_for_registration)
VALUES
    (7001, 6001, 2001, 1, 'Long-term protection aligned with income-replacement goal', 'HIGH', TRUE),
    (7002, 6001, 2003, 2, 'Savings option supports a secondary wealth goal', 'MEDIUM', FALSE),
    (7003, 6002, 2002, 1, 'Annual family health cover matches stated preference', 'HIGH', FALSE);

ALTER TABLE customer ALTER COLUMN customer_id RESTART WITH 1010;
ALTER TABLE insurance_product ALTER COLUMN product_id RESTART WITH 2010;
ALTER TABLE customer_policy ALTER COLUMN policy_id RESTART WITH 3010;
ALTER TABLE premium_installment ALTER COLUMN installment_id RESTART WITH 4010;
ALTER TABLE premium_payment ALTER COLUMN payment_id RESTART WITH 5010;
ALTER TABLE ai_recommendation_request ALTER COLUMN recommendation_request_id RESTART WITH 6010;
ALTER TABLE ai_recommendation_item ALTER COLUMN recommendation_item_id RESTART WITH 7010;

-- Section 5.5.8 FE-1 Sample Data (aligned 1:1 with Section 5.4 columns)
INSERT INTO insurance_claim (
    claim_id, claim_number, policy_id, customer_id, claim_date, claim_amount,
    description, document_status, claim_status, submitted_at
) VALUES (
    8001, 'CLM-2027-0001', 3002, 1002, '2027-03-15', 85000.00,
    'Hospitalization claim for inpatient treatment and diagnostic procedures.',
    'VERIFIED', 'APPROVED', TIMESTAMP WITH TIME ZONE '2027-03-15 10:15:00+05:30'
);

INSERT INTO claim_assessment (
    assessment_id, claim_id, premium_compliance, policy_validity, document_verified,
    ai_summary, model_name, model_version, assessed_at
) VALUES (
    8101, 8001, 'COMPLIANT', 'VALID', TRUE,
    'Policy and payment checks passed; manual review required.',
    'configured-chat-model', 'deployment-v1', TIMESTAMP WITH TIME ZONE '2027-03-15 10:15:05+05:30'
);

INSERT INTO claim_decision (
    decision_id, claim_id, final_status, decision_reasons, processing_user_id, decision_timestamp
) VALUES (
    8201, 8001, 'APPROVED', 'All mandatory deterministic conditions satisfied.',
    'OPS-USER-101', TIMESTAMP WITH TIME ZONE '2027-03-16 14:30:00+05:30'
);

ALTER TABLE insurance_claim ALTER COLUMN claim_id RESTART WITH 8010;
ALTER TABLE claim_assessment ALTER COLUMN assessment_id RESTART WITH 8110;
ALTER TABLE claim_decision ALTER COLUMN decision_id RESTART WITH 8210;
