package com.healthdekho.ims;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.healthdekho.ims.ai.ClaimAssessmentTools;
import com.healthdekho.ims.dto.ClaimRegistrationRequest;
import com.healthdekho.ims.dto.LoginRequest;
import com.healthdekho.ims.dto.PolicyRegistrationRequest;
import com.healthdekho.ims.entity.InsuranceProduct;
import com.healthdekho.ims.entity.PremiumFrequency;
import com.healthdekho.ims.repository.InsuranceProductRepository;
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

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.greaterThan;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.is;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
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
    @DisplayName("AUTH-02 / DISC-02: Enforces auth boundaries and product lookup")
    void enforcesAuthBoundariesAndProductLookup() throws Exception {
        mockMvc.perform(get("/api/dashboard/policies"))
                .andExpect(status().isUnauthorized());

        String nehaToken = loginAs("neha@gmail.com");

        mockMvc.perform(get("/api/auth/me").header("Authorization", "Bearer " + nehaToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.role", is("CUSTOMER")))
                .andExpect(jsonPath("$.customerName", is("Neha Singh")));

        mockMvc.perform(get("/api/products/1").header("Authorization", "Bearer " + nehaToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.productCode", is("LIFE001")));

        mockMvc.perform(get("/api/products/99999").header("Authorization", "Bearer " + nehaToken))
                .andExpect(status().isNotFound());
    }

    @Test
    @DisplayName("REG-03 / DASH-03: Validates entry age bounds, timeline stages, and deregistration guards")
    void validatesEntryAgeBoundsTimelineStagesAndDeregistrationGuards() throws Exception {
        String amitToken = loginAs("amit@gmail.com");

        // Age-restricted product (minEntryAge=45) rejects Amit (born 1995-02-10)
        InsuranceProduct seniorPlan = new InsuranceProduct();
        seniorPlan.setProductCode("SENIOR-TEST");
        seniorPlan.setPolicyName("Senior Care Test Plan");
        seniorPlan.setPolicyType("HEALTH");
        seniorPlan.setPolicyTermYears(1);
        seniorPlan.setPremiumFrequency(PremiumFrequency.YEARLY);
        seniorPlan.setPremiumAmount(new BigDecimal("15000.00"));
        seniorPlan.setSumInsured(new BigDecimal("1000000.00"));
        seniorPlan.setMinEntryAge(45);
        seniorPlan.setMaxEntryAge(70);
        seniorPlan.setActive(true);
        seniorPlan = productRepository.save(seniorPlan);

        mockMvc.perform(post("/api/policies")
                        .header("Authorization", "Bearer " + amitToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(
                                new PolicyRegistrationRequest(seniorPlan.getProductId(), LocalDate.now(), null))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message", containsString("eligible entry age range")));

        // Monthly plan started 15 days ago triggers IN_GRACE (#1) and UPCOMING_DUE (#2)
        InsuranceProduct healthPlan = productRepository.findByProductCodeIgnoreCaseAndActiveTrue("HEALTH001").orElseThrow();
        mockMvc.perform(post("/api/policies")
                        .header("Authorization", "Bearer " + amitToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(
                                new PolicyRegistrationRequest(healthPlan.getProductId(), LocalDate.now().minusDays(15), null))))
                .andExpect(status().isCreated());

        // Yearly plan started 11 months and 10 days ago triggers MATURITY_SOON
        InsuranceProduct yearlyPlan = new InsuranceProduct();
        yearlyPlan.setProductCode("YEARLY-TEST");
        yearlyPlan.setPolicyName("Yearly Test Plan");
        yearlyPlan.setPolicyType("LIFE");
        yearlyPlan.setPolicyTermYears(1);
        yearlyPlan.setPremiumFrequency(PremiumFrequency.YEARLY);
        yearlyPlan.setPremiumAmount(new BigDecimal("12000.00"));
        yearlyPlan.setSumInsured(new BigDecimal("500000.00"));
        yearlyPlan.setMinEntryAge(18);
        yearlyPlan.setMaxEntryAge(65);
        yearlyPlan.setActive(true);
        yearlyPlan = productRepository.save(yearlyPlan);

        mockMvc.perform(post("/api/policies")
                        .header("Authorization", "Bearer " + amitToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(
                                new PolicyRegistrationRequest(yearlyPlan.getProductId(), LocalDate.now().minusMonths(11).minusDays(10), null))))
                .andExpect(status().isCreated());

        mockMvc.perform(get("/api/dashboard/timeline").header("Authorization", "Bearer " + amitToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.inGraceCount", greaterThan(0)))
                .andExpect(jsonPath("$.upcomingDueCount", greaterThan(0)))
                .andExpect(jsonPath("$.maturitySoonCount", greaterThan(0)));

        // Deregistration guards: 404 missing, 403 cross-customer, 400 already lapsed
        mockMvc.perform(post("/api/policies/HDK-9999-9999/deregister")
                        .header("Authorization", "Bearer " + amitToken))
                .andExpect(status().isNotFound());

        mockMvc.perform(post("/api/policies/HDK-2026-1001/deregister")
                        .header("Authorization", "Bearer " + amitToken))
                .andExpect(status().isForbidden());

        String rahulToken = loginAs("rahul@gmail.com");
        mockMvc.perform(post("/api/policies/HDK-2026-1001/deregister")
                        .header("Authorization", "Bearer " + rahulToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.action", is("LAPSED")));

        mockMvc.perform(post("/api/policies/HDK-2026-1001/deregister")
                        .header("Authorization", "Bearer " + rahulToken))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message", containsString("already lapsed")));
    }

    @Test
    @DisplayName("SEA-02: Validates DOB search guards, name search, and customer isolation")
    void validatesSearchCriteriaAndCustomerIsolation() throws Exception {
        String priyaToken = loginAs("priya@gmail.com");
        String rahulToken = loginAs("rahul@gmail.com");

        // DOB-only search rejected
        mockMvc.perform(get("/api/policies/search")
                        .param("dateOfBirth", "1985-08-20")
                        .header("Authorization", "Bearer " + priyaToken))
                .andExpect(status().isBadRequest());

        // Future DOB rejected
        mockMvc.perform(get("/api/policies/search")
                        .param("customerName", "Priya")
                        .param("dateOfBirth", LocalDate.now().plusDays(5).toString())
                        .header("Authorization", "Bearer " + priyaToken))
                .andExpect(status().isBadRequest());

        // Customer searches own policy by name
        mockMvc.perform(get("/api/policies/search")
                        .param("customerName", "Priya")
                        .header("Authorization", "Bearer " + priyaToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content", hasSize(1)))
                .andExpect(jsonPath("$.content[0].policyNumber", is("HDK-2026-1002")));

        // Customer searching another customer's name receives empty page (isolation enforced)
        mockMvc.perform(get("/api/policies/search")
                        .param("customerName", "Priya")
                        .header("Authorization", "Bearer " + rahulToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content", hasSize(0)));
    }

    @Test
    @DisplayName("FE1-04: Covers out-of-window claim checks, cross-customer isolation, and AI tools")
    void coversClaimOutOfWindowChecksAndAiTools() throws Exception {
        String priyaToken = loginAs("priya@gmail.com");
        String amitToken = loginAs("amit@gmail.com");

        // File claim without docs & outside coverage date + exceeding sum insured
        MvcResult created = mockMvc.perform(post("/api/claims")
                        .header("Authorization", "Bearer " + priyaToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new ClaimRegistrationRequest(
                                "HDK-2026-1002",
                                LocalDate.of(2025, 1, 1),
                                new BigDecimal("2500000.00"),
                                "Out-of-window high-value claim",
                                false
                        ))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.claimStatus", is("PENDING_DOCUMENTS")))
                .andExpect(jsonPath("$.documentsAttached", is(false)))
                .andExpect(jsonPath("$.documentStatus", is("PENDING")))
                .andExpect(jsonPath("$.latestAssessment.policyValidity", is("INVALID")))
                .andExpect(jsonPath("$.latestAssessment.deterministicEligible", is(false)))
                .andExpect(jsonPath("$.latestAssessment.validationReasons", containsString("exceeds policy sum insured")))
                .andReturn();

        String claimNumber = objectMapper.readTree(created.getResponse().getContentAsString())
                .get("claimNumber").asText();

        // Cross-customer access forbidden
        mockMvc.perform(get("/api/claims/" + claimNumber)
                        .header("Authorization", "Bearer " + amitToken))
                .andExpect(status().isForbidden());

        // Filtered claim list for customer
        mockMvc.perform(get("/api/claims")
                        .param("claimStatus", "PENDING_DOCUMENTS")
                        .param("policyNumber", "HDK-2026-1002")
                        .param("claimNumber", claimNumber)
                        .header("Authorization", "Bearer " + priyaToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content[*].claimNumber", hasItem(claimNumber)));

        // Verify ClaimAssessmentTools read-only callbacks
        var policySnap = claimAssessmentTools.getPolicyDetails("HDK-2026-1001");
        assertThat(policySnap.policyNumber()).isEqualTo("HDK-2026-1001");
        var paymentSnap = claimAssessmentTools.getPremiumPaymentHistory("HDK-2026-1001", "2026-04-01");
        assertThat(paymentSnap.paymentDefault()).isTrue();
    }

    private String loginAs(String email) throws Exception {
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
