-- HealthDekho Sample Seed Data (Aligned with final deployment schema for dev/test)

INSERT INTO customers (customer_name, date_of_birth, email, phone_number, address)
VALUES
    ('Rahul Sharma', DATE '1990-05-15', 'rahul@gmail.com', '9876543210', 'Delhi'),
    ('Priya Verma', DATE '1985-08-20', 'priya@gmail.com', '9876543211', 'Noida'),
    ('Amit Kumar', DATE '1995-02-10', 'amit@gmail.com', '9876543212', 'Gurgaon'),
    ('Neha Singh', DATE '1992-11-25', 'neha@gmail.com', '9876543213', 'Lucknow'),
    ('Vikas Mehta', DATE '1988-03-12', 'vikas@gmail.com', '9876543214', 'Jaipur');

INSERT INTO insurance_products (
    product_code, policy_name, policy_type, policy_term_years,
    sum_insured, premium_frequency, premium_amount, min_entry_age, max_entry_age, active
)
VALUES
    ('LIFE001', 'Secure Life Plan', 'LIFE', 10, 1000000.00, 'MONTHLY', 850.00, 18, 60, TRUE),
    ('HEALTH001', 'Health Plus Plan', 'HEALTH', 5, 500000.00, 'MONTHLY', 1200.00, 18, 65, TRUE),
    ('MOTOR001', 'Motor Shield Plan', 'MOTOR', 1, 500000.00, 'MONTHLY', 1500.00, 18, 80, TRUE),
    ('HEALTH002', 'Family Health Plan', 'HEALTH', 5, 1000000.00, 'MONTHLY', 2000.00, 18, 65, TRUE);

INSERT INTO customer_policies (
    policy_number, customer_id, product_id,
    policy_start_date, policy_maturity_date, policy_term_years, premium_frequency,
    premium_amount, sum_insured, total_premium_payable, policy_status
)
SELECT 'HDK-2026-1001', c.customer_id, p.product_id,
       DATE '2026-01-01', DATE '2031-01-01', 5, 'MONTHLY',
       1200.00, 500000.00, 72000.00, 'ACTIVE'
FROM customers c
JOIN insurance_products p ON p.product_code = 'HEALTH001'
WHERE c.email = 'rahul@gmail.com'
UNION ALL
SELECT 'HDK-2026-1002', c.customer_id, p.product_id,
       DATE '2026-03-01', DATE '2036-03-01', 10, 'MONTHLY',
       850.00, 1000000.00, 102000.00, 'ACTIVE'
FROM customers c
JOIN insurance_products p ON p.product_code = 'LIFE001'
WHERE c.email = 'priya@gmail.com'
UNION ALL
SELECT 'HDK-2026-1003', c.customer_id, p.product_id,
       DATE '2026-06-01', DATE '2027-06-01', 1, 'MONTHLY',
       1500.00, 500000.00, 18000.00, 'ACTIVE'
FROM customers c
JOIN insurance_products p ON p.product_code = 'MOTOR001'
WHERE c.email = 'amit@gmail.com';

INSERT INTO premium_installments (
    policy_id, installment_number, due_date, grace_period_end_date,
    premium_amount, penalty_amount, amount_paid, payment_status
)
WITH RECURSIVE nums(n) AS (
    SELECT 1
    UNION ALL
    SELECT n + 1 FROM nums WHERE n < 120
)
SELECT
    cp.policy_id,
    nums.n,
    CAST(DATEADD('MONTH', (nums.n - 1) *
        CASE cp.premium_frequency
            WHEN 'MONTHLY' THEN 1
            WHEN 'QUARTERLY' THEN 3
            WHEN 'HALF_YEARLY' THEN 6
            WHEN 'YEARLY' THEN 12
        END, cp.policy_start_date) AS DATE),
    CAST(DATEADD('MONTH', ((nums.n - 1) *
        CASE cp.premium_frequency
            WHEN 'MONTHLY' THEN 1
            WHEN 'QUARTERLY' THEN 3
            WHEN 'HALF_YEARLY' THEN 6
            WHEN 'YEARLY' THEN 12
        END) + 1, cp.policy_start_date) AS DATE),
    cp.premium_amount,
    0.00,
    0.00,
    CASE
        WHEN CURRENT_DATE > CAST(DATEADD('MONTH', ((nums.n - 1) *
            CASE cp.premium_frequency
                WHEN 'MONTHLY' THEN 1
                WHEN 'QUARTERLY' THEN 3
                WHEN 'HALF_YEARLY' THEN 6
                WHEN 'YEARLY' THEN 12
            END) + 1, cp.policy_start_date) AS DATE)
        THEN 'OVERDUE'
        ELSE 'PENDING'
    END
FROM customer_policies cp
JOIN nums ON nums.n <= cp.policy_term_years *
    CASE cp.premium_frequency
        WHEN 'MONTHLY' THEN 12
        WHEN 'QUARTERLY' THEN 4
        WHEN 'HALF_YEARLY' THEN 2
        WHEN 'YEARLY' THEN 1
    END;

INSERT INTO premium_payments (
    installment_id, receipt_number, payment_date,
    premium_paid, penalty_paid, payment_method, transaction_reference
)
SELECT pi.installment_id, 'REC-1001', DATE '2026-01-01', 1200.00, 0.00, 'UPI', 'TXN-1001'
FROM premium_installments pi
JOIN customer_policies cp ON cp.policy_id = pi.policy_id
WHERE cp.policy_number = 'HDK-2026-1001' AND pi.installment_number = 1
UNION ALL
SELECT pi.installment_id, 'REC-1002', DATE '2026-02-01', 1200.00, 0.00, 'CARD', 'TXN-1002'
FROM premium_installments pi
JOIN customer_policies cp ON cp.policy_id = pi.policy_id
WHERE cp.policy_number = 'HDK-2026-1001' AND pi.installment_number = 2
UNION ALL
SELECT pi.installment_id, 'REC-1003', DATE '2026-04-10', 850.00, 85.00, 'UPI', 'TXN-1003'
FROM premium_installments pi
JOIN customer_policies cp ON cp.policy_id = pi.policy_id
WHERE cp.policy_number = 'HDK-2026-1002' AND pi.installment_number = 1;

UPDATE premium_installments pi
SET amount_paid = (
        SELECT COALESCE(SUM(pp.premium_paid + pp.penalty_paid), 0)
        FROM premium_payments pp
        WHERE pp.installment_id = pi.installment_id
    ),
    penalty_amount = (
        SELECT COALESCE(SUM(pp.penalty_paid), 0)
        FROM premium_payments pp
        WHERE pp.installment_id = pi.installment_id
    ),
    payment_status = CASE
        WHEN (
            SELECT COALESCE(SUM(pp.premium_paid + pp.penalty_paid), 0)
            FROM premium_payments pp
            WHERE pp.installment_id = pi.installment_id
        ) >= pi.premium_amount + (
            SELECT COALESCE(SUM(pp.penalty_paid), 0)
            FROM premium_payments pp
            WHERE pp.installment_id = pi.installment_id
        )
        THEN 'PAID'
        ELSE 'PARTIALLY_PAID'
    END
WHERE EXISTS (
    SELECT 1 FROM premium_payments pp WHERE pp.installment_id = pi.installment_id
);

INSERT INTO policy_recommendations (
    customer_id, product_id, customer_goal, customer_age,
    recommendation_reason, suitability_description, ai_model
)
SELECT c.customer_id, p.product_id, 'Looking for additional family health coverage', 36,
       'Family health coverage is suitable based on the stated goal.',
       'Recommended based on the customer goal and available product information.',
       'Spring AI - GPT'
FROM customers c
JOIN insurance_products p ON p.product_code = 'HEALTH002'
WHERE c.email = 'rahul@gmail.com'
UNION ALL
SELECT c.customer_id, p.product_id, 'Looking for long-term financial protection', 41,
       'Life insurance provides financial protection over the selected policy term.',
       'Recommended based on the customer goal and available product information.',
       'Spring AI - GPT'
FROM customers c
JOIN insurance_products p ON p.product_code = 'LIFE001'
WHERE c.email = 'priya@gmail.com'
UNION ALL
SELECT c.customer_id, p.product_id, 'Looking for financial security for dependents', 33,
       'Life insurance may support the stated financial protection goal.',
       'Recommended based on the customer goal and available product information.',
       'Spring AI - GPT'
FROM customers c
JOIN insurance_products p ON p.product_code = 'LIFE001'
WHERE c.email = 'neha@gmail.com';

INSERT INTO insurance_claims (
    claim_number, policy_id, customer_id, claim_date, claim_amount, claim_description,
    documents_attached, document_status, premium_compliance_status, ai_assessment_summary,
    claim_status, decision_reason, approver_id, decision_timestamp
)
SELECT 'CLM-1001', cp.policy_id, c.customer_id, DATE '2026-02-15', 25000.00,
       'Medical hospitalization claim for treatment expenses.',
       TRUE, 'VERIFIED', 'COMPLIANT',
       'AI assessment indicates that the policy was active and premium payments were compliant at the time of claim.',
       'APPROVED',
       'Claim approved after policy validity, premium compliance and document checks.',
       'ADMIN001', TIMESTAMP '2026-02-20 11:30:00'
FROM customers c
JOIN customer_policies cp ON cp.customer_id = c.customer_id
WHERE c.email = 'rahul@gmail.com' AND cp.policy_number = 'HDK-2026-1001'
UNION ALL
SELECT 'CLM-1002', cp.policy_id, c.customer_id, DATE '2026-04-15', 50000.00,
       'Medical claim submitted for hospitalization expenses.',
       FALSE, 'PENDING', 'NON_COMPLIANT',
       'AI assessment identified premium compliance concerns. The claim requires review according to the defined business rules.',
       'REJECTED',
       'Claim rejected due to non-compliance with premium payment requirements.',
       'ADMIN001', TIMESTAMP '2026-04-18 14:30:00'
FROM customers c
JOIN customer_policies cp ON cp.customer_id = c.customer_id
WHERE c.email = 'priya@gmail.com' AND cp.policy_number = 'HDK-2026-1002';
