package com.healthdekho.ims;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.healthdekho.ims.ai.ClaimAssessmentTools;
import com.healthdekho.ims.dto.ClaimDecisionRequest;
import com.healthdekho.ims.dto.ClaimRegistrationRequest;
import com.healthdekho.ims.dto.DocumentVerificationRequest;
import com.healthdekho.ims.dto.LoginRequest;
import com.healthdekho.ims.dto.PolicyRegistrationRequest;
import com.healthdekho.ims.dto.RecommendationRequestDto;
import com.healthdekho.ims.entity.ClaimStatus;
import com.healthdekho.ims.entity.DocumentStatus;
import com.healthdekho.ims.entity.InsuranceProduct;
import com.healthdekho.ims.entity.PolicyType;
import com.healthdekho.ims.entity.PremiumFrequency;
import com.healthdekho.ims.repository.InsuranceProductRepository;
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

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.greaterThan;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.is;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Transactional
class ServiceEdgeCasesIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private InsuranceProductRepository productRepository;

    @Autowired
    private ClaimAssessmentTools claimAssessmentTools;

    @Test
    @DisplayName("AUTH-02 / DISC-02: Enforces auth boundaries, admin empty scopes, and product lookup")
    void enforcesAuthBoundariesAdminScopesAndProductLookup() throws Exception {
        // Unauthenticated protected request must fail with 401
        mockMvc.perform(get("/api/dashboard/policies"))
                .andExpect(status().isUnauthorized());

        String adminToken = loginAs("ops.admin@healthdekho.com");
        String rohanToken = loginAs("rohan.verma@example.com");

        // Admin profile & empty customer-scoped lists
        mockMvc.perform(get("/api/auth/me").header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.role", is("ADMIN")));

        mockMvc.perform(get("/api/dashboard/policies").header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(0)));

        mockMvc.perform(get("/api/dashboard/timeline").header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items", hasSize(0)));

        mockMvc.perform(get("/api/recommendations").header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(0)));

        mockMvc.perform(post("/api/recommendations")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(
                                new RecommendationRequestDto(null, "Health", "1 year", PolicyType.HEALTH))))
                .andExpect(status().isBadRequest());

        // Product lookup valid & 404
        mockMvc.perform(get("/api/products/2001").header("Authorization", "Bearer " + rohanToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.productCode", is("HD-TERM-001")));

        mockMvc.perform(get("/api/products/99999").header("Authorization", "Bearer " + rohanToken))
                .andExpect(status().isNotFound());
    }

    @Test
    @DisplayName("REG-03 / DASH-03: Validates entry age bounds, timeline stages, and deregistration guards")
    void validatesEntryAgeBoundsTimelineStagesAndDeregistrationGuards() throws Exception {
        String rohanToken = loginAs("rohan.verma@example.com");
        String adminToken = loginAs("ops.admin@healthdekho.com");

        // Age-restricted product (minEntryAge=45) rejects Rohan (born 2000-01-10)
        InsuranceProduct seniorPlan = new InsuranceProduct();
        seniorPlan.setProductCode("HD-SENIOR-TEST");
        seniorPlan.setPolicyName("Senior Care Test Plan");
        seniorPlan.setPolicyType(PolicyType.HEALTH);
        seniorPlan.setTermMonths(12);
        seniorPlan.setPremiumFrequency(PremiumFrequency.YEARLY);
        seniorPlan.setPremiumAmount(new BigDecimal("15000.00"));
        seniorPlan.setSumInsured(new BigDecimal("1000000.00"));
        seniorPlan.setMinEntryAge(45);
        seniorPlan.setMaxEntryAge(70);
        seniorPlan.setActive(true);
        seniorPlan = productRepository.save(seniorPlan);

        mockMvc.perform(post("/api/policies")
                        .header("Authorization", "Bearer " + rohanToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(
                                new PolicyRegistrationRequest(seniorPlan.getProductId(), LocalDate.now(), null))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message", containsString("eligible entry age range")));

        // Admin cannot register customer policy without customer account
        mockMvc.perform(post("/api/policies")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(
                                new PolicyRegistrationRequest(2002L, LocalDate.now(), null))))
                .andExpect(status().isBadRequest());

        // Monthly plan started 15 days ago triggers IN_GRACE (#1) and UPCOMING_DUE (#2)
        mockMvc.perform(post("/api/policies")
                        .header("Authorization", "Bearer " + rohanToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(
                                new PolicyRegistrationRequest(2001L, LocalDate.now().minusDays(15), null))))
                .andExpect(status().isCreated());

        // Yearly 12-month plan started 11 months and 10 days ago triggers MATURITY_SOON
        mockMvc.perform(post("/api/policies")
                        .header("Authorization", "Bearer " + rohanToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(
                                new PolicyRegistrationRequest(2002L, LocalDate.now().minusMonths(11).minusDays(10), null))))
                .andExpect(status().isCreated());

        mockMvc.perform(get("/api/dashboard/timeline").header("Authorization", "Bearer " + rohanToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.inGraceCount", greaterThan(0)))
                .andExpect(jsonPath("$.upcomingDueCount", greaterThan(0)))
                .andExpect(jsonPath("$.maturitySoonCount", greaterThan(0)));

        // Deregistration guards: 404 missing, 403 cross-customer, 400 already cancelled
        mockMvc.perform(post("/api/policies/HDP-9999-9999/deregister")
                        .header("Authorization", "Bearer " + rohanToken))
                .andExpect(status().isNotFound());

        mockMvc.perform(post("/api/policies/HDP-2026-0001/deregister")
                        .header("Authorization", "Bearer " + rohanToken))
                .andExpect(status().isForbidden());

        mockMvc.perform(post("/api/policies/HDP-2026-0001/deregister")
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.action", is("CANCELLED")));

        mockMvc.perform(post("/api/policies/HDP-2026-0001/deregister")
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message", containsString("already cancelled")));
    }

    @Test
    @DisplayName("SEA-02: Validates DOB search guards, name search, and customer isolation")
    void validatesSearchCriteriaAndCustomerIsolation() throws Exception {
        String adminToken = loginAs("ops.admin@healthdekho.com");
        String aaravToken = loginAs("aarav.sharma@example.com");

        // DOB-only search rejected
        mockMvc.perform(get("/api/policies/search")
                        .param("dateOfBirth", "1985-09-22")
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isBadRequest());

        // Future DOB rejected
        mockMvc.perform(get("/api/policies/search")
                        .param("customerName", "Meera")
                        .param("dateOfBirth", LocalDate.now().plusDays(5).toString())
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isBadRequest());

        // Admin searches by customer name
        mockMvc.perform(get("/api/policies/search")
                        .param("customerName", "Meera")
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content", hasSize(1)))
                .andExpect(jsonPath("$.content[0].policyNumber", is("HDP-2026-0002")));

        // Customer searching another customer's name receives empty page (isolation enforced)
        mockMvc.perform(get("/api/policies/search")
                        .param("customerName", "Meera")
                        .header("Authorization", "Bearer " + aaravToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content", hasSize(0)));
    }

    @Test
    @DisplayName("FE1-04: Covers claim rejection, document guards, out-of-window checks, and AI tools")
    void coversClaimRejectionDocumentGuardsAndAiTools() throws Exception {
        String meeraToken = loginAs("meera.iyer@example.com");
        String rohanToken = loginAs("rohan.verma@example.com");
        String adminToken = loginAs("ops.admin@healthdekho.com");

        // File claim without docs & outside coverage date + exceeding sum insured
        MvcResult created = mockMvc.perform(post("/api/claims")
                        .header("Authorization", "Bearer " + meeraToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new ClaimRegistrationRequest(
                                "HDP-2026-0002",
                                LocalDate.of(2025, 1, 1),
                                new BigDecimal("2500000.00"),
                                "Out-of-window high-value claim",
                                false
                        ))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.claimStatus", is("PENDING_DOCUMENTS")))
                .andExpect(jsonPath("$.latestAssessment.policyValidity", is("INVALID")))
                .andExpect(jsonPath("$.latestAssessment.deterministicEligible", is(false)))
                .andExpect(jsonPath("$.latestAssessment.validationReasons", containsString("exceeds policy sum insured")))
                .andReturn();

        String claimNumber = objectMapper.readTree(created.getResponse().getContentAsString())
                .get("claimNumber").asText();

        // Cross-customer access forbidden
        mockMvc.perform(get("/api/claims/" + claimNumber)
                        .header("Authorization", "Bearer " + rohanToken))
                .andExpect(status().isForbidden());

        // Customer cannot verify documents (403)
        mockMvc.perform(patch("/api/claims/" + claimNumber + "/documents")
                        .header("Authorization", "Bearer " + meeraToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(
                                new DocumentVerificationRequest(DocumentStatus.AVAILABLE, true))))
                .andExpect(status().isForbidden());

        // Admin cannot mark NOT_AVAILABLE + verified=true
        mockMvc.perform(patch("/api/claims/" + claimNumber + "/documents")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(
                                new DocumentVerificationRequest(DocumentStatus.NOT_AVAILABLE, true))))
                .andExpect(status().isBadRequest());

        // Admin cannot reject without decision reasons
        mockMvc.perform(post("/api/claims/" + claimNumber + "/decision")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(
                                new ClaimDecisionRequest(ClaimStatus.REJECTED, " "))))
                .andExpect(status().isBadRequest());

        // Admin rejects with reason -> REJECTED
        mockMvc.perform(post("/api/claims/" + claimNumber + "/decision")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(
                                new ClaimDecisionRequest(ClaimStatus.REJECTED, "Claim date precedes policy start."))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.claimStatus", is("REJECTED")));

        // Filtered claim list for admin and customer
        mockMvc.perform(get("/api/claims")
                        .param("claimStatus", "REJECTED")
                        .param("policyNumber", "HDP-2026-0002")
                        .param("claimNumber", claimNumber)
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content[*].claimNumber", hasItem(claimNumber)));

        // Verify ClaimAssessmentTools read-only callbacks
        var policySnap = claimAssessmentTools.getPolicyDetails("HDP-2026-0001");
        assertThat(policySnap.policyNumber()).isEqualTo("HDP-2026-0001");
        var paymentSnap = claimAssessmentTools.getPremiumPaymentHistory("HDP-2026-0001", "2027-02-01");
        assertThat(paymentSnap.paymentDefault()).isTrue();

        // Approve a clean claim on HDP-2026-0002 (FULLY_PAID), then verify post-approval doc edit is blocked
        MvcResult validClaim = mockMvc.perform(post("/api/claims")
                        .header("Authorization", "Bearer " + meeraToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new ClaimRegistrationRequest(
                                "HDP-2026-0002",
                                LocalDate.of(2027, 2, 10),
                                new BigDecimal("50000.00"),
                                "Planned inpatient surgery",
                                true
                        ))))
                .andExpect(status().isCreated())
                .andReturn();
        String validClaimNumber = objectMapper.readTree(validClaim.getResponse().getContentAsString())
                .get("claimNumber").asText();

        // Admin marks AVAILABLE but not verified yet, then verifies, then approves with empty reasons (default text)
        mockMvc.perform(patch("/api/claims/" + validClaimNumber + "/documents")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(
                                new DocumentVerificationRequest(DocumentStatus.AVAILABLE, false))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.documentVerified", is(false)));

        mockMvc.perform(patch("/api/claims/" + validClaimNumber + "/documents")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(
                                new DocumentVerificationRequest(DocumentStatus.AVAILABLE, true))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.documentVerified", is(true)));

        mockMvc.perform(post("/api/claims/" + validClaimNumber + "/decision")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(
                                new ClaimDecisionRequest(ClaimStatus.APPROVED, ""))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.claimStatus", is("APPROVED")));

        // Modifying documents after APPROVED must fail with 400
        mockMvc.perform(patch("/api/claims/" + validClaimNumber + "/documents")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(
                                new DocumentVerificationRequest(DocumentStatus.NOT_AVAILABLE, false))))
                .andExpect(status().isBadRequest());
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
