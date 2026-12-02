package com.healthdekho.ims;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.healthdekho.ims.ai.ClaimAssessmentTools;
import com.healthdekho.ims.dto.ClaimRegistrationRequest;
import com.healthdekho.ims.dto.InstallmentPaymentRequestItem;
import com.healthdekho.ims.dto.LoginRequest;
import com.healthdekho.ims.dto.PolicyRegistrationRequest;
import com.healthdekho.ims.dto.PremiumPaymentRequest;
import com.healthdekho.ims.dto.RecommendationRequestDto;
import com.healthdekho.ims.service.AuthService;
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
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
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
    @DisplayName("AUTH-01: Rejects wrong password or unregistered email, authenticates DB customers, and disables /signup")
    void loginVerifiesPasswordRejectsUnknownEmailAndDisablesSignup() throws Exception {
        mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(
                                new LoginRequest("rahul@gmail.com", "WrongPassword"))))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.message", containsString("Invalid email or password")));

        mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(
                                new LoginRequest("not-an-email", "sha256:" + AuthService.sha256Hex("Password@123")))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors.email").exists());

        // Random email not present in customers table must be rejected with 401
        mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(
                                new LoginRequest("unknown.user@example.com", "sha256:" + AuthService.sha256Hex("Password@123")))))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.message", containsString("Invalid email or password")));

        // Existing seeded customer with SHA-256 encrypted password succeeds
        String rahulToken = loginEncryptedAs("rahul@gmail.com");
        mockMvc.perform(get("/api/auth/me")
                        .header("Authorization", "Bearer " + rahulToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.email", is("rahul@gmail.com")))
                .andExpect(jsonPath("$.customerName", is("Rahul Sharma")))
                .andExpect(jsonPath("$.role", is("CUSTOMER")));

        // /api/auth/signup is disabled
        mockMvc.perform(post("/api/auth/signup")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{}"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    @DisplayName("DASH-01 / DISC-01: Dashboard and available products exclude already registered policies")
    void dashboardAndAvailableProductsExcludeAlreadyRegisteredPolicies() throws Exception {
        String token = loginEncryptedAs("rahul@gmail.com");

        mockMvc.perform(get("/api/dashboard/policies")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].policyNumber", is("HDK-2026-1001")));

        // Rahul already registered for HEALTH001 -> 3 of 4 products available
        mockMvc.perform(get("/api/products/available")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(3)))
                .andExpect(jsonPath("$[*].productCode", everyItem(not(is("HEALTH001")))));
    }

    @Test
    @DisplayName("AI-01: AI recommendations exclude registered products, validate DOB, and infer registration")
    void aiRecommendationsExcludeRegisteredProductsAndPersistRequest() throws Exception {
        String token = loginEncryptedAs("rahul@gmail.com");

        RecommendationRequestDto futureDobRequest = new RecommendationRequestDto(
                LocalDate.now().plusDays(1),
                "Family health",
                "5 years",
                "HEALTH"
        );
        mockMvc.perform(post("/api/recommendations")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(futureDobRequest)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors.dateOfBirth", containsString("future")));

        // Edited DOB for age 70 restricts recommendations strictly to plans eligible at age 70 (MOTOR001: 18-80)
        RecommendationRequestDto seniorDobRequest = new RecommendationRequestDto(
                LocalDate.now().minusYears(70),
                "Comprehensive coverage",
                "5 years",
                null
        );
        mockMvc.perform(post("/api/recommendations")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(seniorDobRequest)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.customerAge", is(70)))
                .andExpect(jsonPath("$.recommendations", hasSize(1)))
                .andExpect(jsonPath("$.recommendations[0].productCode", is("MOTOR001")));

        // Edited DOB with no eligible policies (age 10 and age 85) returns 400 with descriptive error
        mockMvc.perform(post("/api/recommendations")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(
                                new RecommendationRequestDto(LocalDate.now().minusYears(10), "Health", "5 years", null))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message", containsString("No eligible insurance policies are available for age 10 years.")));

        mockMvc.perform(post("/api/recommendations")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(
                                new RecommendationRequestDto(LocalDate.now().minusYears(85), "Health", "5 years", null))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message", containsString("No eligible insurance policies are available for age 85 years.")));

        RecommendationRequestDto validRequest = new RecommendationRequestDto(
                null,
                "Looking for additional family health coverage",
                "5 years",
                "HEALTH"
        );

        MvcResult result = mockMvc.perform(post("/api/recommendations")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(validRequest)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.customerAge", greaterThan(20)))
                .andExpect(jsonPath("$.recommendations", hasSize(greaterThan(0))))
                .andExpect(jsonPath("$.recommendations[*].productCode", everyItem(not(is("HEALTH001")))))
                .andExpect(jsonPath("$.recommendations[*].productCode", hasItem("HEALTH002")))
                .andReturn();

        JsonNode body = objectMapper.readTree(result.getResponse().getContentAsString());
        long recommendedProductId = body.get("recommendations").get(0).get("productId").asLong();

        mockMvc.perform(post("/api/policies")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(
                                new PolicyRegistrationRequest(recommendedProductId, LocalDate.now(), null))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.policyNumber", containsString("HDK-")));

        mockMvc.perform(get("/api/recommendations")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].recommendationId", is(body.get("recommendationId").asInt())))
                .andExpect(jsonPath("$[0].recommendations[0].productId", is((int) recommendedProductId)))
                .andExpect(jsonPath("$[0].recommendations[0].selectedForRegistration", is(true)));
    }

    @Test
    @DisplayName("REG-01 / PAY-01: Policy registration prevents duplicates, generates schedule, and tracks fullyPaid")
    void policyRegistrationPreventsDuplicatesAndGeneratesInstallments() throws Exception {
        String vikasToken = loginEncryptedAs("vikas@gmail.com");

        // Register for MOTOR001 (productId 3: 1 year, MONTHLY, 1500.00 -> 12 installments, 18000.00)
        MvcResult motorRes = mockMvc.perform(get("/api/products/available")
                        .header("Authorization", "Bearer " + vikasToken))
                .andExpect(status().isOk())
                .andReturn();
        JsonNode products = objectMapper.readTree(motorRes.getResponse().getContentAsString());
        long motorId = -1L;
        for (JsonNode p : products) {
            if ("MOTOR001".equals(p.get("productCode").asText())) {
                motorId = p.get("productId").asLong();
            }
        }

        MvcResult created = mockMvc.perform(post("/api/policies")
                        .header("Authorization", "Bearer " + vikasToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(
                                new PolicyRegistrationRequest(motorId, LocalDate.now(), null))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.installmentCount", is(12)))
                .andExpect(jsonPath("$.totalPremiumPayable", is(18000.00)))
                .andReturn();

        String policyNumber = objectMapper.readTree(created.getResponse().getContentAsString())
                .get("policyNumber").asText();

        // Duplicate registration must fail with 409 Conflict
        mockMvc.perform(post("/api/policies")
                        .header("Authorization", "Bearer " + vikasToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(
                                new PolicyRegistrationRequest(motorId, LocalDate.now(), null))))
                .andExpect(status().isConflict());

        // Pay first installment and verify receiptNumber + premiumPaid
        MvcResult detailsResult = mockMvc.perform(get("/api/payments/policies/" + policyNumber)
                        .header("Authorization", "Bearer " + vikasToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.installments", hasSize(12)))
                .andReturn();

        long installmentId = objectMapper.readTree(detailsResult.getResponse().getContentAsString())
                .get("installments").get(0).get("installmentId").asLong();

        mockMvc.perform(post("/api/payments")
                        .header("Authorization", "Bearer " + vikasToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new PremiumPaymentRequest(
                                policyNumber,
                                "UPI",
                                LocalDate.now(),
                                List.of(new InstallmentPaymentRequestItem(installmentId, new BigDecimal("1500.00")))
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.transactions[0].receiptNumber", containsString("REC-")))
                .andExpect(jsonPath("$.transactions[0].premiumPaid", is(1500.00)))
                .andExpect(jsonPath("$.updatedPolicyDetails.policyStatus", is("ACTIVE")));

        // Duplicate payment against PAID installment must fail
        mockMvc.perform(post("/api/payments")
                        .header("Authorization", "Bearer " + vikasToken)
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
        String rahulToken = loginEncryptedAs("rahul@gmail.com");

        MvcResult detailsRes = mockMvc.perform(get("/api/payments/policies/HDK-2026-1001")
                        .header("Authorization", "Bearer " + rahulToken))
                .andExpect(status().isOk())
                .andReturn();
        JsonNode inst3 = objectMapper.readTree(detailsRes.getResponse().getContentAsString())
                .get("installments").get(2);
        long inst3Id = inst3.get("installmentId").asLong();
        LocalDate latePaymentDate = LocalDate.parse(inst3.get("gracePeriodEndDate").asText()).plusDays(5);

        // Installment #3 is 1200.00 -> 10% late penalty = 120.00 -> total 1320.00
        mockMvc.perform(post("/api/payments")
                        .header("Authorization", "Bearer " + rahulToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new PremiumPaymentRequest(
                                "HDK-2026-1001",
                                "CARD",
                                latePaymentDate,
                                List.of(new InstallmentPaymentRequestItem(inst3Id, new BigDecimal("1400.00")))
                        ))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message", containsString("exceeds outstanding balance")));

        // Partial late payment (320.00) records 120.00 penaltyPaid + 200.00 premiumPaid
        mockMvc.perform(post("/api/payments")
                        .header("Authorization", "Bearer " + rahulToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new PremiumPaymentRequest(
                                "HDK-2026-1001",
                                "CARD",
                                latePaymentDate,
                                List.of(new InstallmentPaymentRequestItem(inst3Id, new BigDecimal("320.00")))
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.transactions[0].penaltyPaid", is(120.00)))
                .andExpect(jsonPath("$.transactions[0].premiumPaid", is(200.00)))
                .andExpect(jsonPath("$.updatedPolicyDetails.installments[2].outstandingAmount", is(1000.00)));

        // Final 1000.00 settles installment #3 with 0.00 additional penalty
        mockMvc.perform(post("/api/payments")
                        .header("Authorization", "Bearer " + rahulToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new PremiumPaymentRequest(
                                "HDK-2026-1001",
                                "CARD",
                                latePaymentDate.plusDays(1),
                                List.of(new InstallmentPaymentRequestItem(inst3Id, new BigDecimal("1000.00")))
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.transactions[0].penaltyPaid", is(0)))
                .andExpect(jsonPath("$.updatedPolicyDetails.installments[2].paymentStatus", is("PAID")));
    }

    @Test
    @DisplayName("SEA-01: Policy search validates criteria and enforces customer isolation")
    void policySearchSupportsCriteriaValidationAndRoleScoping() throws Exception {
        String rahulToken = loginEncryptedAs("rahul@gmail.com");
        String priyaToken = loginEncryptedAs("priya@gmail.com");

        mockMvc.perform(get("/api/policies/search")
                        .header("Authorization", "Bearer " + priyaToken))
                .andExpect(status().isBadRequest());

        mockMvc.perform(get("/api/policies/search")
                        .param("policyNumber", "HDK-2026-1002")
                        .param("dateOfBirth", "1985-08-20")
                        .header("Authorization", "Bearer " + priyaToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content", hasSize(1)))
                .andExpect(jsonPath("$.content[0].customerName", is("Priya Verma")));

        // Customer cannot view another customer's policy in payment lookup
        mockMvc.perform(get("/api/payments/policies/HDK-2026-1002")
                        .header("Authorization", "Bearer " + rahulToken))
                .andExpect(status().isForbidden());
    }

    @Test
    @DisplayName("PAY-03: Enforces sequential installment payment order across single and batch payments")
    void enforcesSequentialInstallmentPaymentOrder() throws Exception {
        String rahulToken = loginEncryptedAs("rahul@gmail.com");

        MvcResult detailsRes = mockMvc.perform(get("/api/payments/policies/HDK-2026-1001")
                        .header("Authorization", "Bearer " + rahulToken))
                .andExpect(status().isOk())
                .andReturn();
        JsonNode installments = objectMapper.readTree(detailsRes.getResponse().getContentAsString())
                .get("installments");
        long inst3Id = installments.get(2).get("installmentId").asLong();
        long inst4Id = installments.get(3).get("installmentId").asLong();
        LocalDate onTimeDate = LocalDate.parse(installments.get(2).get("dueDate").asText());

        mockMvc.perform(post("/api/payments")
                        .header("Authorization", "Bearer " + rahulToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new PremiumPaymentRequest(
                                "HDK-2026-1001",
                                "UPI",
                                onTimeDate,
                                List.of(new InstallmentPaymentRequestItem(inst4Id, new BigDecimal("1200.00")))
                        ))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message", containsString("Upcoming installment #3 must be paid before paying future installment #4")));

        mockMvc.perform(post("/api/payments")
                        .header("Authorization", "Bearer " + rahulToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new PremiumPaymentRequest(
                                "HDK-2026-1001",
                                "UPI",
                                onTimeDate,
                                List.of(
                                        new InstallmentPaymentRequestItem(inst3Id, new BigDecimal("500.00")),
                                        new InstallmentPaymentRequestItem(inst4Id, new BigDecimal("1200.00"))
                                )
                        ))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message", containsString("Installment #3 must be paid in full before paying future installment #4")));

        mockMvc.perform(post("/api/payments")
                        .header("Authorization", "Bearer " + rahulToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new PremiumPaymentRequest(
                                "HDK-2026-1001",
                                "UPI",
                                onTimeDate,
                                List.of(
                                        new InstallmentPaymentRequestItem(inst3Id, new BigDecimal("1200.00")),
                                        new InstallmentPaymentRequestItem(inst4Id, new BigDecimal("1200.00"))
                                )
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.transactions", hasSize(2)))
                .andExpect(jsonPath("$.updatedPolicyDetails.installments[2].paymentStatus", is("PAID")))
                .andExpect(jsonPath("$.updatedPolicyDetails.installments[3].paymentStatus", is("PAID")));
    }

    @Test
    @DisplayName("DASH-02 / REG-02: Dashboard timeline stages and policy deregistration end-to-end")
    void dashboardTimelineAndPolicyDeregistrationWorkEndToEnd() throws Exception {
        String vikasToken = loginEncryptedAs("vikas@gmail.com");

        MvcResult motorRes = mockMvc.perform(get("/api/products/available")
                        .header("Authorization", "Bearer " + vikasToken))
                .andExpect(status().isOk())
                .andReturn();
        long productId = objectMapper.readTree(motorRes.getResponse().getContentAsString())
                .get(0).get("productId").asLong();

        MvcResult unpaidRes = mockMvc.perform(post("/api/policies")
                        .header("Authorization", "Bearer " + vikasToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(
                                new PolicyRegistrationRequest(productId, LocalDate.now().minusDays(45), null))))
                .andExpect(status().isCreated())
                .andReturn();
        String unpaidPolicyNumber = objectMapper.readTree(unpaidRes.getResponse().getContentAsString())
                .get("policyNumber").asText();

        mockMvc.perform(get("/api/dashboard/timeline")
                        .header("Authorization", "Bearer " + vikasToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.pastGraceCount", greaterThan(0)))
                .andExpect(jsonPath("$.items[?(@.policyNumber=='" + unpaidPolicyNumber + "')].stage", hasItem("PAST_GRACE")));

        // De-register unpaid policy -> hard-deleted (DELETED)
        mockMvc.perform(post("/api/policies/" + unpaidPolicyNumber + "/deregister")
                        .header("Authorization", "Bearer " + vikasToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.action", is("DELETED")));

        // De-register Rahul's paid policy -> marked LAPSED
        String rahulToken = loginEncryptedAs("rahul@gmail.com");
        mockMvc.perform(post("/api/policies/HDK-2026-1001/deregister")
                        .header("Authorization", "Bearer " + rahulToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.action", is("LAPSED")))
                .andExpect(jsonPath("$.policyStatus", is("LAPSED")));
    }

    @Test
    @DisplayName("FE1-01: Claims showcase evaluates deterministic compliance and AI summary")
    void claimsShowcaseEvaluatesComplianceAndAiSummary() throws Exception {
        String rahulToken = loginEncryptedAs("rahul@gmail.com");

        // Rahul's HDK-2026-1001 has installments #1 and #2 paid; installment #3 (due 2026-03-01) is unpaid
        MvcResult createdClaim = mockMvc.perform(post("/api/claims")
                        .header("Authorization", "Bearer " + rahulToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new ClaimRegistrationRequest(
                                "HDK-2026-1001",
                                LocalDate.of(2026, 3, 15),
                                new BigDecimal("25000.00"),
                                "Hospitalization showcase claim.",
                                true
                        ))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.premiumComplianceStatus", is("NON_COMPLIANT")))
                .andExpect(jsonPath("$.documentsAttached", is(true)))
                .andExpect(jsonPath("$.documentStatus", is("PENDING")))
                .andExpect(jsonPath("$.latestAssessment.deterministicEligible", is(false)))
                .andReturn();

        String claimNumber = objectMapper.readTree(createdClaim.getResponse().getContentAsString())
                .get("claimNumber").asText();

        // Re-assess claim and verify seeded claim CLM-1001 is accessible
        mockMvc.perform(post("/api/claims/" + claimNumber + "/assess")
                        .header("Authorization", "Bearer " + rahulToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.aiAssessmentSummary").isNotEmpty());

        mockMvc.perform(get("/api/claims/CLM-1001")
                        .header("Authorization", "Bearer " + rahulToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.claimStatus", is("APPROVED")))
                .andExpect(jsonPath("$.approverId", is("ADMIN001")));

        var docSnapshot = claimAssessmentTools.getDocumentStatus("CLM-1001");
        org.assertj.core.api.Assertions.assertThat(docSnapshot.documentVerified()).isTrue();
    }

    private String loginEncryptedAs(String email) throws Exception {
        String encrypted = "sha256:" + AuthService.sha256Hex("Password@123");
        MvcResult loginResult = mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new LoginRequest(email, encrypted))))
                .andExpect(status().isOk())
                .andReturn();

        return objectMapper.readTree(loginResult.getResponse().getContentAsString())
                .get("token").asText();
    }
}
