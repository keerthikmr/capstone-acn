package com.healthdekho.ims;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.healthdekho.ims.dto.InstallmentPaymentRequestItem;
import com.healthdekho.ims.dto.LoginRequest;
import com.healthdekho.ims.dto.PolicyRegistrationRequest;
import com.healthdekho.ims.dto.PremiumPaymentRequest;
import com.healthdekho.ims.dto.RecommendationRequestDto;
import com.healthdekho.ims.entity.PolicyType;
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

    @Test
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

        // Exact payment including 10% penalty (825.00) succeeds
        mockMvc.perform(post("/api/payments")
                        .header("Authorization", "Bearer " + aaravToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new PremiumPaymentRequest(
                                "HDP-2026-0001",
                                "CARD",
                                latePaymentDate,
                                List.of(new InstallmentPaymentRequestItem(4002L, new BigDecimal("825.00")))
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.transactions[0].penaltyAmount", is(75.00)))
                .andExpect(jsonPath("$.transactions[0].amountPaid", is(825.00)));
    }

    @Test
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
