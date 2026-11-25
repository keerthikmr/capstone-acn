package com.healthdekho.ims.service;

import com.healthdekho.ims.dto.PolicyCustomizationOptions;
import com.healthdekho.ims.entity.InsuranceProduct;
import com.healthdekho.ims.entity.PolicyType;
import com.healthdekho.ims.entity.PremiumFrequency;
import com.healthdekho.ims.exception.BusinessValidationException;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.text.NumberFormat;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;

/**
 * Validates Indian insurance customization options and deterministically computes
 * realistic BigDecimal premiums, configuration fingerprints, and human-readable summaries.
 */
@Service
public class CustomPolicyPricingService {

    private static final BigDecimal MIN_CUSTOM_SUM_INSURED = new BigDecimal("100000.00");
    private static final BigDecimal MAX_CUSTOM_SUM_INSURED = new BigDecimal("50000000.00");
    private static final BigDecimal MIN_INSTALLMENT_PREMIUM = new BigDecimal("100.00");
    private static final BigDecimal MAX_LIFE_RIDER_SURCHARGE = new BigDecimal("0.30");

    private static final Map<String, BigDecimal> TERM_RIDERS = Map.of(
            "ADB", new BigDecimal("0.08"),
            "CI", new BigDecimal("0.14"),
            "WOP", new BigDecimal("0.06")
    );

    private static final Map<String, BigDecimal> HEALTH_RIDERS = Map.of(
            "CONSUMABLES", new BigDecimal("0.07"),
            "RESTORATION", new BigDecimal("0.09"),
            "NCB_BOOSTER", new BigDecimal("0.08"),
            "HOSPITAL_CASH", new BigDecimal("0.05")
    );

    private static final Map<String, BigDecimal> SAVINGS_RIDERS = Map.of(
            "ADB", new BigDecimal("0.06"),
            "CI", new BigDecimal("0.10"),
            "WOP", new BigDecimal("0.05")
    );

    private static final Map<String, String> RIDER_LABELS = new LinkedHashMap<>();

    static {
        RIDER_LABELS.put("ADB", "Accidental Death Benefit");
        RIDER_LABELS.put("CI", "Critical Illness Cover");
        RIDER_LABELS.put("WOP", "Waiver of Premium");
        RIDER_LABELS.put("CONSUMABLES", "Consumables Cover");
        RIDER_LABELS.put("RESTORATION", "100% Sum Insured Restoration");
        RIDER_LABELS.put("NCB_BOOSTER", "Protected NCB Booster");
        RIDER_LABELS.put("HOSPITAL_CASH", "Hospital Daily Cash");
    }

    public ResolvedPolicySpec resolvePreset(InsuranceProduct product) {
        int monthsPerInstallment = product.getPremiumFrequency().monthsPerInstallment();
        int installmentCount = Math.ceilDiv(product.getTermMonths(), monthsPerInstallment);
        BigDecimal totalPayable = product.getPremiumAmount()
                .multiply(BigDecimal.valueOf(installmentCount))
                .setScale(2, RoundingMode.HALF_UP);

        return new ResolvedPolicySpec(
                false,
                product.getPolicyName(),
                product.getTermMonths(),
                product.getPremiumFrequency(),
                product.getPremiumAmount(),
                product.getSumInsured(),
                totalPayable,
                installmentCount,
                null,
                "PRESET:" + product.getProductId()
        );
    }

    public ResolvedPolicySpec resolveCustom(
            InsuranceProduct preset,
            int entryAge,
            PolicyCustomizationOptions rawOptions
    ) {
        if (rawOptions == null) {
            throw new BusinessValidationException("Customization options are required when customizing a policy.");
        }

        PolicyType type = preset.getPolicyType();
        int termMonths = rawOptions.termMonths() != null ? rawOptions.termMonths() : preset.getTermMonths();
        PremiumFrequency frequency = rawOptions.premiumFrequency() != null
                ? rawOptions.premiumFrequency()
                : preset.getPremiumFrequency();
        BigDecimal sumInsured = (rawOptions.sumInsured() != null ? rawOptions.sumInsured() : preset.getSumInsured())
                .setScale(2, RoundingMode.HALF_UP);

        validateTermAndCoverage(type, termMonths, frequency, sumInsured);

        String defaultPlanOption = defaultPlanOptionFor(type);
        String planOption = normalizeCode(rawOptions.planOption(), defaultPlanOption);
        String deductibleOption = type == PolicyType.HEALTH
                ? normalizeCode(rawOptions.deductibleOption(), "NONE")
                : "NONE";

        BigDecimal optionFactor = resolveOptionFactor(type, planOption, deductibleOption);
        List<String> normalizedRiders = normalizeAndValidateRiders(type, rawOptions.riders());

        boolean matchesPresetExactly = termMonths == preset.getTermMonths()
                && frequency == preset.getPremiumFrequency()
                && sumInsured.compareTo(preset.getSumInsured().setScale(2, RoundingMode.HALF_UP)) == 0
                && planOption.equals(defaultPlanOption)
                && deductibleOption.equals("NONE")
                && normalizedRiders.isEmpty();

        if (matchesPresetExactly) {
            throw new BusinessValidationException(
                    "No customizations selected. Adjust term, coverage, frequency, plan options, or riders, "
                            + "or register using Standard Preset mode."
            );
        }

        BigDecimal riderSurcharge = calculateRiderSurcharge(type, normalizedRiders);
        BigDecimal ageFactor = resolveAgeFactor(type, entryAge);
        BigDecimal termFactor = resolveTermFactor(type, termMonths);
        BigDecimal modalFactor = resolveModalFactor(frequency);

        int presetInstallmentsPerYear = 12 / preset.getPremiumFrequency().monthsPerInstallment();
        BigDecimal presetAnnual = preset.getPremiumAmount()
                .multiply(BigDecimal.valueOf(presetInstallmentsPerYear));
        BigDecimal coverageRatio = sumInsured.divide(preset.getSumInsured(), 6, RoundingMode.HALF_UP);
        BigDecimal baseAnnual = presetAnnual.multiply(coverageRatio);

        BigDecimal adjustedAnnual = baseAnnual
                .multiply(ageFactor)
                .multiply(termFactor)
                .multiply(optionFactor)
                .multiply(BigDecimal.ONE.add(riderSurcharge))
                .multiply(modalFactor);

        int customInstallmentsPerYear = 12 / frequency.monthsPerInstallment();
        BigDecimal installmentPremium = adjustedAnnual
                .divide(BigDecimal.valueOf(customInstallmentsPerYear), 2, RoundingMode.HALF_UP)
                .max(MIN_INSTALLMENT_PREMIUM);

        int installmentCount = Math.ceilDiv(termMonths, frequency.monthsPerInstallment());
        BigDecimal totalPayable = installmentPremium
                .multiply(BigDecimal.valueOf(installmentCount))
                .setScale(2, RoundingMode.HALF_UP);

        String signature = buildSignature(
                preset.getProductId(),
                termMonths,
                frequency,
                sumInsured,
                planOption,
                deductibleOption,
                normalizedRiders
        );
        String summary = buildSummary(type, termMonths, frequency, sumInsured, planOption, deductibleOption, normalizedRiders);
        String customName = normalizeCustomName(rawOptions.customPolicyName());

        return new ResolvedPolicySpec(
                true,
                customName,
                termMonths,
                frequency,
                installmentPremium,
                sumInsured,
                totalPayable,
                installmentCount,
                summary,
                signature
        );
    }

    public String buildAutoCustomPolicyName(InsuranceProduct preset, ResolvedPolicySpec spec, String policyNumber) {
        String formattedCover = formatInrCompact(spec.sumInsured());
        String termLabel = spec.termMonths() % 12 == 0
                ? (spec.termMonths() / 12) + "Y"
                : spec.termMonths() + "M";
        return "%s (Custom %s · %s) [%s]".formatted(preset.getPolicyName(), formattedCover, termLabel, policyNumber);
    }

    private void validateTermAndCoverage(
            PolicyType type,
            int termMonths,
            PremiumFrequency frequency,
            BigDecimal sumInsured
    ) {
        if (sumInsured.compareTo(MIN_CUSTOM_SUM_INSURED) < 0 || sumInsured.compareTo(MAX_CUSTOM_SUM_INSURED) > 0) {
            throw new BusinessValidationException(
                    "Custom sum insured must be between ₹1,00,000 and ₹5,00,00,000."
            );
        }
        int interval = frequency.monthsPerInstallment();
        if (termMonths <= 0 || termMonths % interval != 0) {
            throw new BusinessValidationException(
                    "Policy term (%d months) must be positive and compatible with %s billing."
                            .formatted(termMonths, frequency.name())
            );
        }
        switch (type) {
            case TERM -> {
                if (termMonths < 60 || termMonths > 480) {
                    throw new BusinessValidationException("Custom Term Life tenure must be between 5 and 40 years (60–480 months).");
                }
            }
            case HEALTH -> {
                if (termMonths != 12 && termMonths != 24 && termMonths != 36) {
                    throw new BusinessValidationException("Custom Health tenure must be 1, 2, or 3 years (12, 24, or 36 months).");
                }
            }
            case SAVINGS -> {
                if (termMonths < 60 || termMonths > 360) {
                    throw new BusinessValidationException("Custom Savings tenure must be between 5 and 30 years (60–360 months).");
                }
            }
        }
    }

    private BigDecimal resolveOptionFactor(PolicyType type, String planOption, String deductibleOption) {
        return switch (type) {
            case TERM -> switch (planOption) {
                case "LUMP_SUM" -> BigDecimal.ONE;
                case "MONTHLY_INCOME" -> new BigDecimal("1.04");
                default -> throw new BusinessValidationException("Unsupported Term payout option: " + planOption);
            };
            case HEALTH -> {
                BigDecimal roomFactor = switch (planOption) {
                    case "SHARED_OR_CAPPED" -> new BigDecimal("0.92");
                    case "SINGLE_PRIVATE_AC" -> BigDecimal.ONE;
                    case "NO_ROOM_CAP" -> new BigDecimal("1.08");
                    default -> throw new BusinessValidationException("Unsupported Health room rent option: " + planOption);
                };
                BigDecimal deductibleFactor = switch (deductibleOption) {
                    case "NONE" -> BigDecimal.ONE;
                    case "COPAY_10" -> new BigDecimal("0.92");
                    case "DEDUCTIBLE_25K" -> new BigDecimal("0.85");
                    default -> throw new BusinessValidationException("Unsupported Health deductible option: " + deductibleOption);
                };
                yield roomFactor.multiply(deductibleFactor);
            }
            case SAVINGS -> switch (planOption) {
                case "GUARANTEED_NON_PAR" -> BigDecimal.ONE;
                case "PARTICIPATING_BONUS" -> new BigDecimal("1.06");
                default -> throw new BusinessValidationException("Unsupported Savings plan variant: " + planOption);
            };
        };
    }

    private List<String> normalizeAndValidateRiders(PolicyType type, List<String> rawRiders) {
        if (rawRiders == null || rawRiders.isEmpty()) {
            return List.of();
        }
        Map<String, BigDecimal> allowed = switch (type) {
            case TERM -> TERM_RIDERS;
            case HEALTH -> HEALTH_RIDERS;
            case SAVINGS -> SAVINGS_RIDERS;
        };
        List<String> normalized = rawRiders.stream()
                .filter(Objects::nonNull)
                .map(r -> r.trim().toUpperCase(Locale.ROOT))
                .filter(r -> !r.isEmpty())
                .distinct()
                .sorted()
                .toList();

        for (String code : normalized) {
            if (!allowed.containsKey(code)) {
                throw new BusinessValidationException(
                        "Rider '%s' is not available for %s policies.".formatted(code, type.name())
                );
            }
        }
        return normalized;
    }

    private BigDecimal calculateRiderSurcharge(PolicyType type, List<String> riders) {
        Map<String, BigDecimal> rates = switch (type) {
            case TERM -> TERM_RIDERS;
            case HEALTH -> HEALTH_RIDERS;
            case SAVINGS -> SAVINGS_RIDERS;
        };
        BigDecimal total = riders.stream()
                .map(rates::get)
                .reduce(BigDecimal.ZERO, BigDecimal::add);

        if (type == PolicyType.TERM || type == PolicyType.SAVINGS) {
            return total.min(MAX_LIFE_RIDER_SURCHARGE);
        }
        return total;
    }

    private BigDecimal resolveAgeFactor(PolicyType type, int age) {
        if (type == PolicyType.SAVINGS) {
            if (age <= 25) return new BigDecimal("0.96");
            if (age <= 35) return BigDecimal.ONE;
            if (age <= 45) return new BigDecimal("1.06");
            if (age <= 55) return new BigDecimal("1.14");
            return new BigDecimal("1.22");
        }
        if (age <= 25) return new BigDecimal("0.90");
        if (age <= 35) return BigDecimal.ONE;
        if (age <= 45) return new BigDecimal("1.18");
        if (age <= 55) return new BigDecimal("1.42");
        return new BigDecimal("1.70");
    }

    private BigDecimal resolveTermFactor(PolicyType type, int termMonths) {
        return switch (type) {
            case HEALTH -> switch (termMonths) {
                case 12 -> BigDecimal.ONE;
                case 24 -> new BigDecimal("0.95");
                case 36 -> new BigDecimal("0.90");
                default -> BigDecimal.ONE;
            };
            case TERM -> {
                if (termMonths <= 120) yield new BigDecimal("0.92");
                if (termMonths <= 180) yield new BigDecimal("0.96");
                if (termMonths <= 240) yield BigDecimal.ONE;
                if (termMonths <= 300) yield new BigDecimal("1.06");
                yield new BigDecimal("1.12");
            }
            case SAVINGS -> {
                if (termMonths <= 60) yield new BigDecimal("1.10");
                if (termMonths <= 120) yield BigDecimal.ONE;
                if (termMonths <= 180) yield new BigDecimal("0.95");
                yield new BigDecimal("0.90");
            }
        };
    }

    private BigDecimal resolveModalFactor(PremiumFrequency frequency) {
        return switch (frequency) {
            case YEARLY -> BigDecimal.ONE;
            case HALF_YEARLY -> new BigDecimal("1.020");
            case QUARTERLY -> new BigDecimal("1.035");
            case MONTHLY -> new BigDecimal("1.050");
        };
    }

    private String buildSignature(
            Long productId,
            int termMonths,
            PremiumFrequency frequency,
            BigDecimal sumInsured,
            String planOption,
            String deductibleOption,
            List<String> riders
    ) {
        return "CUSTOM:%d|%d|%s|%s|%s|%s|%s".formatted(
                productId,
                termMonths,
                frequency.name(),
                sumInsured.setScale(2, RoundingMode.HALF_UP).toPlainString(),
                planOption,
                deductibleOption,
                String.join(",", riders)
        );
    }

    private String buildSummary(
            PolicyType type,
            int termMonths,
            PremiumFrequency frequency,
            BigDecimal sumInsured,
            String planOption,
            String deductibleOption,
            List<String> riders
    ) {
        List<String> parts = new ArrayList<>();
        parts.add("Cover " + formatInrCompact(sumInsured));
        parts.add(termMonths % 12 == 0 ? (termMonths / 12) + "Y" : termMonths + "M");
        parts.add(frequency.name());

        switch (type) {
            case TERM -> parts.add(planOption.equals("MONTHLY_INCOME") ? "Monthly Income Payout" : "Lump Sum Payout");
            case HEALTH -> {
                parts.add(switch (planOption) {
                    case "SHARED_OR_CAPPED" -> "Twin-Sharing Room";
                    case "NO_ROOM_CAP" -> "No Room Rent Cap";
                    default -> "Single Private AC Room";
                });
                if (!deductibleOption.equals("NONE")) {
                    parts.add(deductibleOption.equals("COPAY_10") ? "10% Co-Pay" : "₹25K Deductible");
                }
            }
            case SAVINGS -> parts.add(
                    planOption.equals("PARTICIPATING_BONUS") ? "Participating (With-Profit)" : "Guaranteed Non-Par"
            );
        }

        if (!riders.isEmpty()) {
            List<String> riderNames = riders.stream()
                    .map(code -> RIDER_LABELS.getOrDefault(code, code))
                    .toList();
            parts.add("Riders: " + String.join(", ", riderNames));
        }

        return String.join(" · ", parts);
    }

    private static String defaultPlanOptionFor(PolicyType type) {
        return switch (type) {
            case TERM -> "LUMP_SUM";
            case HEALTH -> "SINGLE_PRIVATE_AC";
            case SAVINGS -> "GUARANTEED_NON_PAR";
        };
    }

    private static String normalizeCode(String value, String fallback) {
        if (value == null || value.isBlank()) {
            return fallback;
        }
        return value.trim().toUpperCase(Locale.ROOT);
    }

    private static String normalizeCustomName(String rawName) {
        if (rawName == null || rawName.isBlank()) {
            return null;
        }
        String normalized = rawName.trim().replaceAll("\\s+", " ");
        if (normalized.length() > 160) {
            throw new BusinessValidationException("Custom policy name must not exceed 160 characters.");
        }
        return normalized;
    }

    private static String formatInrCompact(BigDecimal amount) {
        long val = amount.setScale(0, RoundingMode.HALF_UP).longValue();
        if (val >= 10_000_000L && val % 1_000_000L == 0) {
            BigDecimal cr = amount.divide(new BigDecimal("10000000"), 2, RoundingMode.HALF_UP).stripTrailingZeros();
            return "₹" + cr.toPlainString() + " Cr";
        }
        if (val >= 100_000L && val % 100_000L == 0) {
            return "₹" + (val / 100_000L) + "L";
        }
        return "₹" + NumberFormat.getIntegerInstance(Locale.of("en", "IN")).format(val);
    }

    public record ResolvedPolicySpec(
            boolean customized,
            String policyName,
            int termMonths,
            PremiumFrequency premiumFrequency,
            BigDecimal installmentPremium,
            BigDecimal sumInsured,
            BigDecimal totalPremiumPayable,
            int installmentCount,
            String customizationSummary,
            String configurationSignature
    ) {
    }
}
