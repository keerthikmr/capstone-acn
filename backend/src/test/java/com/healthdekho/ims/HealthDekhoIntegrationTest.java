package com.healthdekho.ims;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.healthdekho.ims.ai.ClaimAssessmentTools;
import com.healthdekho.ims.dto.ClaimDecisionRequest;
import com.healthdekho.ims.dto.ClaimRegistrationRequest;
import com.healthdekho.ims.dto.CreateManagedCustomerRequest;
import com.healthdekho.ims.dto.DocumentVerificationRequest;
import com.healthdekho.ims.dto.InstallmentPaymentRequestItem;
import com.healthdekho.ims.dto.LoginRequest;
import com.healthdekho.ims.dto.PolicyRegistrationRequest;
import com.healthdekho.ims.dto.PremiumPaymentRequest;
import com.healthdekho.ims.dto.RecommendationRequestDto;
import com.healthdekho.ims.dto.SignupRequest;
import com.healthdekho.ims.dto.UpdateManagedCustomerRequest;
import com.healthdekho.ims.entity.ClaimStatus;
import com.healthdekho.ims.entity.DocumentStatus;
import com.healthdekho.ims.entity.PolicyType;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.everyItem;
import static org.hamcrest.Matchers.greaterThan;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.is;
import static org.hamcrest.Matchers.not;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Transactional
class HealthDekhoIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private ClaimAssessmentTools claimAssessmentTools;

    @Test
    @DisplayName("AUTH-01: Rejects invalid credentials and authenticates seeded customer")
    void loginRejectsInvalidCredentialsAndAuthenticatesSeededCustomer() throws Exception {
        mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(
                                new LoginRequest("aarav.sharma@example.com", "WrongPassword"))))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.message", containsString("Invalid email or password")));

        String token = loginAs("aarav.sharma@example.com");

        mockMvc.perform(get("/api/auth/me")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.email", is("aarav.sharma@example.com")))
                .andExpect(jsonPath("$.fullName", is("Aarav Sharma")));
    }

    @Test
    @DisplayName("AUTH-02: Signs up new customer, returns JWT, rejects duplicates and invalid payloads")
    void signupCreatesCustomerRejectsDuplicatesAndInvalidPayloads() throws Exception {
        // Invalid payload (short password + future DOB) -> 400
        SignupRequest invalidRequest = new SignupRequest(
                "Priya Nair",
                "priya.nair@example.com",
                "9876543210",
                LocalDate.now().plusDays(1),
                "short"
        );
        mockMvc.perform(post("/api/auth/signup")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(invalidRequest)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors.password").exists())
                .andExpect(jsonPath("$.fieldErrors.dateOfBirth").exists());

        // Duplicate seeded customer email -> 409 Conflict
        SignupRequest duplicateCustomer = new SignupRequest(
                "Aarav Duplicate",
                "AARAV.SHARMA@example.com",
                "9876543210",
                LocalDate.of(1992, 6, 15),
                "StrongPass@123"
        );
        mockMvc.perform(post("/api/auth/signup")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(duplicateCustomer)))
                .andExpect(status().isConflict());

        // Configured admin email -> 409 Conflict
        SignupRequest adminEmailSignup = new SignupRequest(
                "Fake Admin",
                "ops.admin@healthdekho.com",
                "9876543210",
                LocalDate.of(1992, 6, 15),
                "StrongPass@123"
        );
        mockMvc.perform(post("/api/auth/signup")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(adminEmailSignup)))
                .andExpect(status().isConflict());

        // Valid signup -> 201 Created with token and profile
        SignupRequest validSignup = new SignupRequest(
                "Priya Nair",
                "  Priya.Nair@example.com ",
                "9876543210",
                LocalDate.of(1995, 3, 18),
                "StrongPass@123"
        );
        MvcResult signupResult = mockMvc.perform(post("/api/auth/signup")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(validSignup)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.token").isNotEmpty())
                .andExpect(jsonPath("$.customer.email", is("priya.nair@example.com")))
                .andExpect(jsonPath("$.customer.fullName", is("Priya Nair")))
                .andExpect(jsonPath("$.customer.role", is("CUSTOMER")))
                .andReturn();

        String signupToken = objectMapper.readTree(signupResult.getResponse().getContentAsString())
                .get("token").asText();

        // Returned token authenticates against /api/auth/me
        mockMvc.perform(get("/api/auth/me")
                        .header("Authorization", "Bearer " + signupToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.email", is("priya.nair@example.com")));

        // Subsequent login succeeds with the registered password
        mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(
                                new LoginRequest("priya.nair@example.com", "StrongPass@123"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.customer.fullName", is("Priya Nair")));
    }

    @Test
    @DisplayName("DASH-01 / DISC-01: Dashboard and available products exclude already registered policies")
    void dashboardAndAvailableProductsExcludeAlreadyRegisteredPolicies() throws Exception {
        String token = loginAs("aarav.sharma@example.com");

        mockMvc.perform(get("/api/dashboard/policies")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].policyNumber", is("HDP-2026-0001")));

        // Aarav already registered for HD-TERM-001 (productId 2001)
        mockMvc.perform(get("/api/products/available")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(4)))
                .andExpect(jsonPath("$[*].productCode", everyItem(not(is("HD-TERM-001")))));
    }

    @Test
    @DisplayName("AI-01: AI recommendations exclude registered products, validate DOB, and persist selection")
    void aiRecommendationsExcludeRegisteredProductsAndPersistRequest() throws Exception {
        String token = loginAs("aarav.sharma@example.com");

        RecommendationRequestDto futureDobRequest = new RecommendationRequestDto(
                LocalDate.now().plusDays(1),
                "Family health",
                "1 year",
                PolicyType.HEALTH
        );
        mockMvc.perform(post("/api/recommendations")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(futureDobRequest)))
                .andExpect(status().isBadRequest());

        RecommendationRequestDto validRequest = new RecommendationRequestDto(
                null,
                "Comprehensive family health coverage",
                "1 year",
                PolicyType.HEALTH
        );

        MvcResult result = mockMvc.perform(post("/api/recommendations")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(validRequest)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.calculatedAge", greaterThan(20)))
                .andExpect(jsonPath("$.recommendations", hasSize(greaterThan(0))))
                .andExpect(jsonPath("$.recommendations[*].productCode", everyItem(not(is("HD-TERM-001")))))
                .andExpect(jsonPath("$.recommendations[*].productCode", hasItem("HD-HEALTH-001")))
                .andReturn();

        JsonNode body = objectMapper.readTree(result.getResponse().getContentAsString());
        long recommendationItemId = body.get("recommendations").get(0).get("recommendationItemId").asLong();
        long recommendedProductId = body.get("recommendations").get(0).get("productId").asLong();

        mockMvc.perform(post("/api/policies")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(
                                new PolicyRegistrationRequest(recommendedProductId, LocalDate.now(), recommendationItemId))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.policyNumber", containsString("HDP-")));

        mockMvc.perform(get("/api/recommendations")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].recommendations[0].selectedForRegistration", is(true)));
    }

    @Test
    @DisplayName("REG-01 / PAY-01: Policy registration prevents duplicates, generates schedule, and blocks duplicate payment")
    void policyRegistrationPreventsDuplicatesAndGeneratesInstallments() throws Exception {
        String rohanToken = loginAs("rohan.verma@example.com");

        // Rohan registers for HD-HEALTH-001 (productId 2002: 12 months, YEARLY, 18000.00)
        MvcResult created = mockMvc.perform(post("/api/policies")
                        .header("Authorization", "Bearer " + rohanToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(
                                new PolicyRegistrationRequest(2002L, LocalDate.now(), null))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.installmentCount", is(1)))
                .andExpect(jsonPath("$.totalPremiumPayable", is(18000.00)))
                .andReturn();

        String policyNumber = objectMapper.readTree(created.getResponse().getContentAsString())
                .get("policyNumber").asText();

        // Duplicate registration must fail with 409 Conflict
        mockMvc.perform(post("/api/policies")
                        .header("Authorization", "Bearer " + rohanToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(
                                new PolicyRegistrationRequest(2002L, LocalDate.now(), null))))
                .andExpect(status().isConflict());

        // Pay the single installment and verify policy transitions to FULLY_PAID
        MvcResult detailsResult = mockMvc.perform(get("/api/payments/policies/" + policyNumber)
                        .header("Authorization", "Bearer " + rohanToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.installments", hasSize(1)))
                .andReturn();

        long installmentId = objectMapper.readTree(detailsResult.getResponse().getContentAsString())
                .get("installments").get(0).get("installmentId").asLong();

        mockMvc.perform(post("/api/payments")
                        .header("Authorization", "Bearer " + rohanToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new PremiumPaymentRequest(
                                policyNumber,
                                "UPI",
                                LocalDate.now(),
                                List.of(new InstallmentPaymentRequestItem(installmentId, new BigDecimal("18000.00")))
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.updatedPolicyDetails.policyStatus", is("FULLY_PAID")))
                .andExpect(jsonPath("$.updatedPolicyDetails.totalRemainingAmount", is(0.0)));

        // Duplicate payment against PAID installment must fail
        mockMvc.perform(post("/api/payments")
                        .header("Authorization", "Bearer " + rohanToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new PremiumPaymentRequest(
                                policyNumber,
                                "UPI",
                                LocalDate.now(),
                                List.of(new InstallmentPaymentRequestItem(installmentId, new BigDecimal("100.00")))
                        ))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message", containsString("already fully paid")));
    }

    @Test
    @DisplayName("PAY-02: Post-grace late payment applies 10% penalty and prevents overpayment")
    void latePaymentAfterGracePeriodAppliesTenPercentPenaltyAndPreventsOverpayment() throws Exception {
        String aaravToken = loginAs("aarav.sharma@example.com");

        // Installment 4002 on HDP-2026-0001 has scheduled=1250.00, paid=500.00, graceEnd=2027-01-20
        // Paying on 2027-02-01 (past grace period) incurs 10% of 750.00 = 75.00 penalty -> total due 825.00
        LocalDate latePaymentDate = LocalDate.of(2027, 2, 1);

        // Overpayment attempt (900.00 > 825.00) must be rejected
        mockMvc.perform(post("/api/payments")
                        .header("Authorization", "Bearer " + aaravToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new PremiumPaymentRequest(
                                "HDP-2026-0001",
                                "CARD",
                                latePaymentDate,
                                List.of(new InstallmentPaymentRequestItem(4002L, new BigDecimal("900.00")))
                        ))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message", containsString("exceeds outstanding balance")));

        // Partial late payment (300.00) records 75.00 penalty in premium_payment; remaining balance = 525.00 without double penalty
        mockMvc.perform(post("/api/payments")
                        .header("Authorization", "Bearer " + aaravToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new PremiumPaymentRequest(
                                "HDP-2026-0001",
                                "CARD",
                                latePaymentDate,
                                List.of(new InstallmentPaymentRequestItem(4002L, new BigDecimal("300.00")))
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.transactions[0].penaltyAmount", is(75.00)))
                .andExpect(jsonPath("$.transactions[0].amountPaid", is(300.00)))
                .andExpect(jsonPath("$.updatedPolicyDetails.installments[1].outstandingAmount", is(525.00)));

        // Final 525.00 settles installment #2 with 0.00 additional penalty
        mockMvc.perform(post("/api/payments")
                        .header("Authorization", "Bearer " + aaravToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new PremiumPaymentRequest(
                                "HDP-2026-0001",
                                "CARD",
                                latePaymentDate.plusDays(1),
                                List.of(new InstallmentPaymentRequestItem(4002L, new BigDecimal("525.00")))
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.transactions[0].penaltyAmount", is(0)))
                .andExpect(jsonPath("$.updatedPolicyDetails.installments[1].paymentStatus", is("PAID")));
    }

    @Test
    @DisplayName("SEA-01: Policy search validates criteria and enforces role-based customer isolation")
    void policySearchSupportsCriteriaValidationAndRoleScoping() throws Exception {
        String adminToken = loginAs("ops.admin@healthdekho.com");
        String aaravToken = loginAs("aarav.sharma@example.com");

        mockMvc.perform(get("/api/policies/search")
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isBadRequest());

        mockMvc.perform(get("/api/policies/search")
                        .param("policyNumber", "HDP-2026-0002")
                        .param("dateOfBirth", "1985-09-22")
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content", hasSize(1)))
                .andExpect(jsonPath("$.content[0].customerName", is("Meera Iyer")));

        // Customer cannot view another customer's policy in payment lookup
        mockMvc.perform(get("/api/payments/policies/HDP-2026-0002")
                        .header("Authorization", "Bearer " + aaravToken))
                .andExpect(status().isForbidden());
    }

    @Test
    @DisplayName("PAY-03: Enforces sequential installment payment order across single and batch payments")
    void enforcesSequentialInstallmentPaymentOrder() throws Exception {
        String aaravToken = loginAs("aarav.sharma@example.com");

        mockMvc.perform(post("/api/payments")
                        .header("Authorization", "Bearer " + aaravToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new PremiumPaymentRequest(
                                "HDP-2026-0001",
                                "UPI",
                                LocalDate.of(2026, 12, 25),
                                List.of(new InstallmentPaymentRequestItem(4003L, new BigDecimal("1250.00")))
                        ))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message", containsString("Upcoming installment #2 must be paid before paying future installment #3")));

        mockMvc.perform(post("/api/payments")
                        .header("Authorization", "Bearer " + aaravToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new PremiumPaymentRequest(
                                "HDP-2026-0001",
                                "UPI",
                                LocalDate.of(2026, 12, 25),
                                List.of(
                                        new InstallmentPaymentRequestItem(4002L, new BigDecimal("500.00")),
                                        new InstallmentPaymentRequestItem(4003L, new BigDecimal("1250.00"))
                                )
                        ))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message", containsString("Installment #2 must be paid in full before paying future installment #3")));

        mockMvc.perform(post("/api/payments")
                        .header("Authorization", "Bearer " + aaravToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new PremiumPaymentRequest(
                                "HDP-2026-0001",
                                "UPI",
                                LocalDate.of(2026, 12, 25),
                                List.of(
                                        new InstallmentPaymentRequestItem(4002L, new BigDecimal("750.00")),
                                        new InstallmentPaymentRequestItem(4003L, new BigDecimal("1250.00"))
                                )
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.transactions", hasSize(2)))
                .andExpect(jsonPath("$.updatedPolicyDetails.installments[1].paymentStatus", is("PAID")))
                .andExpect(jsonPath("$.updatedPolicyDetails.installments[2].paymentStatus", is("PAID")));
    }

    @Test
    @DisplayName("DASH-02 / REG-02: Dashboard timeline stages and policy deregistration end-to-end")
    void dashboardTimelineAndPolicyDeregistrationWorkEndToEnd() throws Exception {
        String rohanToken = loginAs("rohan.verma@example.com");

        // Register a backdated policy (45 days old -> > 1 month grace period -> PAST_GRACE)
        MvcResult unpaidRes = mockMvc.perform(post("/api/policies")
                        .header("Authorization", "Bearer " + rohanToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(
                                new PolicyRegistrationRequest(2002L, LocalDate.now().minusDays(45), null))))
                .andExpect(status().isCreated())
                .andReturn();
        String unpaidPolicyNumber = objectMapper.readTree(unpaidRes.getResponse().getContentAsString())
                .get("policyNumber").asText();

        mockMvc.perform(get("/api/dashboard/timeline")
                        .header("Authorization", "Bearer " + rohanToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.pastGraceCount", greaterThan(0)))
                .andExpect(jsonPath("$.items[?(@.policyNumber=='" + unpaidPolicyNumber + "')].stage", hasItem("PAST_GRACE")));

        // De-register unpaid policy -> hard-deleted (DELETED)
        mockMvc.perform(post("/api/policies/" + unpaidPolicyNumber + "/deregister")
                        .header("Authorization", "Bearer " + rohanToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.action", is("DELETED")));

        // De-register Aarav's partially paid policy -> marked CANCELLED
        String aaravToken = loginAs("aarav.sharma@example.com");
        mockMvc.perform(post("/api/policies/HDP-2026-0001/deregister")
                        .header("Authorization", "Bearer " + aaravToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.action", is("CANCELLED")))
                .andExpect(jsonPath("$.status", is("CANCELLED")));

        // Payment on cancelled policy is rejected
        mockMvc.perform(post("/api/payments")
                        .header("Authorization", "Bearer " + aaravToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new PremiumPaymentRequest(
                                "HDP-2026-0001",
                                "UPI",
                                LocalDate.now(),
                                List.of(new InstallmentPaymentRequestItem(4002L, new BigDecimal("100.00")))
                        ))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message", containsString("cancelled")));
    }

    @Test
    @DisplayName("FE1-01: Claims compliance gates block approval until all mandatory checks pass")
    void claimsComplianceGatesBlockApprovalUntilAllMandatoryChecksPass() throws Exception {
        String aaravToken = loginAs("aarav.sharma@example.com");
        String adminToken = loginAs("ops.admin@healthdekho.com");

        // Aarav's HDP-2026-0001 has installment #2 (due 2026-12-20) only partially paid -> NON_COMPLIANT on 2026-12-25
        MvcResult createdClaim = mockMvc.perform(post("/api/claims")
                        .header("Authorization", "Bearer " + aaravToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new ClaimRegistrationRequest(
                                "HDP-2026-0001",
                                LocalDate.of(2026, 12, 25),
                                new BigDecimal("50000.00"),
                                "Accident hospitalization claim.",
                                true
                        ))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.latestAssessment.premiumCompliance", is("NON_COMPLIANT")))
                .andExpect(jsonPath("$.latestAssessment.paymentDefault", is(true)))
                .andExpect(jsonPath("$.latestAssessment.deterministicEligible", is(false)))
                .andReturn();

        String claimNumber = objectMapper.readTree(createdClaim.getResponse().getContentAsString())
                .get("claimNumber").asText();

        // Admin cannot approve while unpaid due premium & unverified docs fail
        mockMvc.perform(post("/api/claims/" + claimNumber + "/decision")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(
                                new ClaimDecisionRequest(ClaimStatus.APPROVED, "Override attempt"))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message", containsString("mandatory business rules failed")));

        // Aarav pays remaining 750.00 on installment #2 (ID 4002) within grace period
        mockMvc.perform(post("/api/payments")
                        .header("Authorization", "Bearer " + aaravToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new PremiumPaymentRequest(
                                "HDP-2026-0001",
                                "UPI",
                                LocalDate.of(2026, 12, 22),
                                List.of(new InstallmentPaymentRequestItem(4002L, new BigDecimal("750.00")))
                        ))))
                .andExpect(status().isOk());

        // Re-assess claim -> premium compliance flips to COMPLIANT
        mockMvc.perform(post("/api/claims/" + claimNumber + "/assess")
                        .header("Authorization", "Bearer " + aaravToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.latestAssessment.premiumCompliance", is("COMPLIANT")))
                .andExpect(jsonPath("$.latestAssessment.paymentDefault", is(false)))
                .andExpect(jsonPath("$.assessments", hasSize(2)));

        // Admin verifies documents (stored in document_status='VERIFIED') and approves
        mockMvc.perform(patch("/api/claims/" + claimNumber + "/documents")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(
                                new DocumentVerificationRequest(DocumentStatus.AVAILABLE, true))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.documentVerified", is(true)))
                .andExpect(jsonPath("$.latestAssessment.deterministicEligible", is(true)));

        mockMvc.perform(post("/api/claims/" + claimNumber + "/decision")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(
                                new ClaimDecisionRequest(ClaimStatus.APPROVED, "Due installments settled and docs verified."))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.claimStatus", is("APPROVED")));

        // Verify ClaimAssessmentTools snapshots work against PDF schema
        var docSnapshot = claimAssessmentTools.getDocumentStatus(claimNumber);
        org.assertj.core.api.Assertions.assertThat(docSnapshot.documentVerified()).isTrue();
    }

    @Test
    @DisplayName("CUST-01: Account holder can manage multiple customers with per-customer product/policy/claim isolation")
    void accountHolderCanManageMultipleCustomersWithPerCustomerDuplicateChecks() throws Exception {
        String aaravToken = loginAs("aarav.sharma@example.com");
        String meeraToken = loginAs("meera.iyer@example.com");

        // Duplicate of account holder (name + DOB) must fail with 409 Conflict
        mockMvc.perform(post("/api/customers")
                        .header("Authorization", "Bearer " + aaravToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new CreateManagedCustomerRequest(
                                "  aarav   sharma ",
                                LocalDate.of(1990, 4, 15),
                                "9876501001",
                                null
                        ))))
                .andExpect(status().isConflict());

        // Add dependent customer (eligible for HD-TERM-001)
        MvcResult createdCust = mockMvc.perform(post("/api/customers")
                        .header("Authorization", "Bearer " + aaravToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new CreateManagedCustomerRequest(
                                "Vivaan Sharma",
                                LocalDate.of(2006, 5, 10),
                                "9876501099",
                                null
                        ))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.fullName", is("Vivaan Sharma")))
                .andExpect(jsonPath("$.self", is(false)))
                .andReturn();

        long vivaanId = objectMapper.readTree(createdCust.getResponse().getContentAsString())
                .get("customerId").asLong();

        // Duplicate dependent (same name + DOB) under same account must fail with 409 Conflict
        mockMvc.perform(post("/api/customers")
                        .header("Authorization", "Bearer " + aaravToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new CreateManagedCustomerRequest(
                                "vivaan sharma",
                                LocalDate.of(2006, 5, 10),
                                "9876501088",
                                null
                        ))))
                .andExpect(status().isConflict());

        // HD-TERM-001 (2001) is already owned by Aarav, but available for Vivaan
        mockMvc.perform(get("/api/products/available")
                        .param("customerId", String.valueOf(vivaanId))
                        .header("Authorization", "Bearer " + aaravToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[*].productCode", hasItem("HD-TERM-001")));

        // Generate recommendation specifically for Vivaan
        mockMvc.perform(post("/api/recommendations")
                        .header("Authorization", "Bearer " + aaravToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new RecommendationRequestDto(
                                null,
                                "Long-term protection",
                                "20 years",
                                PolicyType.TERM,
                                vivaanId
                        ))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.customerId", is((int) vivaanId)))
                .andExpect(jsonPath("$.customerName", is("Vivaan Sharma")));

        // Register HD-TERM-001 (2001) for Vivaan -> succeeds (duplicate check is per-customer)
        MvcResult childPolicy = mockMvc.perform(post("/api/policies")
                        .header("Authorization", "Bearer " + aaravToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new PolicyRegistrationRequest(
                                2001L,
                                LocalDate.now(),
                                null,
                                vivaanId
                        ))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.customerName", is("Vivaan Sharma")))
                .andReturn();

        String childPolicyNumber = objectMapper.readTree(childPolicy.getResponse().getContentAsString())
                .get("policyNumber").asText();

        // Registering HD-TERM-001 again for Vivaan must fail with 409 Conflict
        mockMvc.perform(post("/api/policies")
                        .header("Authorization", "Bearer " + aaravToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new PolicyRegistrationRequest(
                                2001L,
                                LocalDate.now(),
                                null,
                                vivaanId
                        ))))
                .andExpect(status().isConflict());

        // Account holder sees Vivaan's policy on dashboard, search, payments, and can file claims
        mockMvc.perform(get("/api/dashboard/policies")
                        .header("Authorization", "Bearer " + aaravToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[*].customerName", hasItem("Vivaan Sharma")));

        mockMvc.perform(get("/api/policies/search")
                        .param("customerName", "Vivaan")
                        .header("Authorization", "Bearer " + aaravToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content", hasSize(1)))
                .andExpect(jsonPath("$.content[0].policyNumber", is(childPolicyNumber)));

        mockMvc.perform(get("/api/payments/policies/" + childPolicyNumber)
                        .header("Authorization", "Bearer " + aaravToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.customerName", is("Vivaan Sharma")));

        MvcResult childClaim = mockMvc.perform(post("/api/claims")
                        .header("Authorization", "Bearer " + aaravToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new ClaimRegistrationRequest(
                                childPolicyNumber,
                                LocalDate.now(),
                                new BigDecimal("50000.00"),
                                "Dependent claim submission.",
                                false
                        ))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.customerId", is((int) vivaanId)))
                .andReturn();
        String childClaimNumber = objectMapper.readTree(childClaim.getResponse().getContentAsString())
                .get("claimNumber").asText();

        mockMvc.perform(get("/api/claims")
                        .header("Authorization", "Bearer " + aaravToken)
                        .param("claimNumber", childClaimNumber))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content", hasSize(1)))
                .andExpect(jsonPath("$.content[0].customerId", is((int) vivaanId)));

        // Unrelated account holder (Meera) must get 403 Forbidden for Vivaan's customerId, policy, and claim
        mockMvc.perform(get("/api/products/available")
                        .param("customerId", String.valueOf(vivaanId))
                        .header("Authorization", "Bearer " + meeraToken))
                .andExpect(status().isForbidden());

        mockMvc.perform(get("/api/payments/policies/" + childPolicyNumber)
                        .header("Authorization", "Bearer " + meeraToken))
                .andExpect(status().isForbidden());

        mockMvc.perform(get("/api/claims/" + childClaimNumber)
                        .header("Authorization", "Bearer " + meeraToken))
                .andExpect(status().isForbidden());
    }

    @Test
    @DisplayName("CUST-02: Account holder can edit and remove self and managed customers with guards")
    void accountHolderCanEditAndRemoveSelfAndManagedCustomersWithGuards() throws Exception {
        String aaravToken = loginAs("aarav.sharma@example.com");

        MvcResult firstDep = mockMvc.perform(post("/api/customers")
                        .header("Authorization", "Bearer " + aaravToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new CreateManagedCustomerRequest(
                                "Ananya Sharma",
                                LocalDate.of(2005, 3, 14),
                                "9876501055",
                                null
                        ))))
                .andExpect(status().isCreated())
                .andReturn();
        long ananyaId = objectMapper.readTree(firstDep.getResponse().getContentAsString()).get("customerId").asLong();

        // Editing Ananya to match Aarav's own name + DOB must fail with 409 Conflict
        mockMvc.perform(put("/api/customers/" + ananyaId)
                        .header("Authorization", "Bearer " + aaravToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new UpdateManagedCustomerRequest(
                                "Aarav Sharma",
                                LocalDate.of(1990, 4, 15),
                                "9876501055",
                                null
                        ))))
                .andExpect(status().isConflict());

        // Valid edit of Ananya
        mockMvc.perform(put("/api/customers/" + ananyaId)
                        .header("Authorization", "Bearer " + aaravToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new UpdateManagedCustomerRequest(
                                "Ananya K Sharma",
                                LocalDate.of(2005, 3, 14),
                                "9876501066",
                                "ananya.k@example.com"
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.customer.fullName", is("Ananya K Sharma")))
                .andExpect(jsonPath("$.customer.phone", is("9876501066")));

        // Cannot remove self while managed dependents still exist
        mockMvc.perform(delete("/api/customers/1001")
                        .header("Authorization", "Bearer " + aaravToken))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message", containsString("managed customers before removing")));

        // Remove Ananya (has 0 policies) -> succeeds
        mockMvc.perform(delete("/api/customers/" + ananyaId)
                        .header("Authorization", "Bearer " + aaravToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.accountRemoved", is(false)));

        // Edit self (Rohan) including email -> returns refreshedToken that works on /api/auth/me
        String rohanToken = loginAs("rohan.verma@example.com");
        MvcResult selfEdit = mockMvc.perform(put("/api/customers/1003")
                        .header("Authorization", "Bearer " + rohanToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new UpdateManagedCustomerRequest(
                                "Rohan K Verma",
                                LocalDate.of(2000, 1, 10),
                                "9876501999",
                                "rohan.updated@example.com"
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.customer.fullName", is("Rohan K Verma")))
                .andExpect(jsonPath("$.refreshedToken").isNotEmpty())
                .andReturn();

        String newRohanToken = objectMapper.readTree(selfEdit.getResponse().getContentAsString())
                .get("refreshedToken").asText();

        mockMvc.perform(get("/api/auth/me")
                        .header("Authorization", "Bearer " + newRohanToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.email", is("rohan.updated@example.com")))
                .andExpect(jsonPath("$.fullName", is("Rohan K Verma")));

        // Remove self (Rohan, 0 policies, 0 dependents) -> succeeds and disables login
        mockMvc.perform(delete("/api/customers/1003")
                        .header("Authorization", "Bearer " + newRohanToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.accountRemoved", is(true)));

        mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(
                                new LoginRequest("rohan.updated@example.com", "Password@123"))))
                .andExpect(status().isUnauthorized());
    }

    @Test
    @DisplayName("CUST-03: Policy deregistration cross-check blocks removal and preserves cancelled history")
    void policyDeregistrationCustomerRemovalCrossCheckWorksEndToEnd() throws Exception {
        String aaravToken = loginAs("aarav.sharma@example.com");

        // 1. Dependent with unpaid policy -> removal blocked -> deregister (DELETED) -> removal succeeds
        MvcResult dep1Res = mockMvc.perform(post("/api/customers")
                        .header("Authorization", "Bearer " + aaravToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new CreateManagedCustomerRequest(
                                "Riya Sharma",
                                LocalDate.of(1998, 7, 15),
                                "9876501881",
                                null
                        ))))
                .andExpect(status().isCreated())
                .andReturn();
        long riyaId = objectMapper.readTree(dep1Res.getResponse().getContentAsString()).get("customerId").asLong();

        MvcResult riyaPolRes = mockMvc.perform(post("/api/policies")
                        .header("Authorization", "Bearer " + aaravToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new PolicyRegistrationRequest(
                                2002L,
                                LocalDate.now().minusDays(45),
                                null,
                                riyaId
                        ))))
                .andExpect(status().isCreated())
                .andReturn();
        String riyaPolicyNumber = objectMapper.readTree(riyaPolRes.getResponse().getContentAsString())
                .get("policyNumber").asText();

        mockMvc.perform(get("/api/dashboard/timeline")
                        .header("Authorization", "Bearer " + aaravToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.pastGraceCount", greaterThan(0)))
                .andExpect(jsonPath("$.items[?(@.policyNumber=='" + riyaPolicyNumber + "')].stage", hasItem("PAST_GRACE")));

        mockMvc.perform(delete("/api/customers/" + riyaId)
                        .header("Authorization", "Bearer " + aaravToken))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message", containsString(riyaPolicyNumber)))
                .andExpect(jsonPath("$.message", containsString("de-register")));

        mockMvc.perform(post("/api/policies/" + riyaPolicyNumber + "/deregister")
                        .header("Authorization", "Bearer " + aaravToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.action", is("DELETED")));

        mockMvc.perform(delete("/api/customers/" + riyaId)
                        .header("Authorization", "Bearer " + aaravToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.accountRemoved", is(false)));

        // 2. Dependent with a payment -> deregister marks CANCELLED -> removal archives dependent
        MvcResult dep2Res = mockMvc.perform(post("/api/customers")
                        .header("Authorization", "Bearer " + aaravToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new CreateManagedCustomerRequest(
                                "Dev Sharma",
                                LocalDate.of(1996, 3, 20),
                                "9876501882",
                                null
                        ))))
                .andExpect(status().isCreated())
                .andReturn();
        long devId = objectMapper.readTree(dep2Res.getResponse().getContentAsString()).get("customerId").asLong();

        MvcResult devPolRes = mockMvc.perform(post("/api/policies")
                        .header("Authorization", "Bearer " + aaravToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new PolicyRegistrationRequest(
                                2001L,
                                LocalDate.now(),
                                null,
                                devId
                        ))))
                .andExpect(status().isCreated())
                .andReturn();
        String devPolicyNumber = objectMapper.readTree(devPolRes.getResponse().getContentAsString())
                .get("policyNumber").asText();

        JsonNode devSchedule = objectMapper.readTree(
                mockMvc.perform(get("/api/payments/policies/" + devPolicyNumber)
                                .header("Authorization", "Bearer " + aaravToken))
                        .andExpect(status().isOk())
                        .andReturn()
                        .getResponse()
                        .getContentAsString()
        );
        long inst1Id = devSchedule.get("installments").get(0).get("installmentId").asLong();

        mockMvc.perform(post("/api/payments")
                        .header("Authorization", "Bearer " + aaravToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new PremiumPaymentRequest(
                                devPolicyNumber,
                                "UPI",
                                LocalDate.now(),
                                List.of(new InstallmentPaymentRequestItem(inst1Id, new BigDecimal("500.00")))
                        ))))
                .andExpect(status().isOk());

        mockMvc.perform(post("/api/policies/" + devPolicyNumber + "/deregister")
                        .header("Authorization", "Bearer " + aaravToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.action", is("CANCELLED")));

        mockMvc.perform(delete("/api/customers/" + devId)
                        .header("Authorization", "Bearer " + aaravToken))
                .andExpect(status().isOk());

        mockMvc.perform(get("/api/customers")
                        .header("Authorization", "Bearer " + aaravToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[*].customerId", not(hasItem((int) devId))));
    }

    private String loginAs(String email) throws Exception {
        MvcResult loginResult = mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new LoginRequest(email, "Password@123"))))
                .andExpect(status().isOk())
                .andReturn();

        return objectMapper.readTree(loginResult.getResponse().getContentAsString())
                .get("token").asText();
    }
}
