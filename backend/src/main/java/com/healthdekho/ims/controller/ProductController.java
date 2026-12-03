package com.healthdekho.ims.controller;

import com.healthdekho.ims.dto.InsuranceProductDto;
import com.healthdekho.ims.security.AuthenticatedUser;
import com.healthdekho.ims.service.ProductService;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/api/products")
public class ProductController {

    private final ProductService productService;

    public ProductController(ProductService productService) {
        this.productService = productService;
    }

    @GetMapping("/available")
    public ResponseEntity<List<InsuranceProductDto>> getAvailableProducts(
            @AuthenticationPrincipal AuthenticatedUser user,
            @RequestParam(required = false) Long customerId
    ) {
        return ResponseEntity.ok(productService.getAvailableProductsForAccount(user.getCustomerId(), customerId));
    }

    @GetMapping("/{productId}")
    public ResponseEntity<InsuranceProductDto> getProductById(@PathVariable Long productId) {
        return ResponseEntity.ok(productService.getActiveProductById(productId));
    }
}
