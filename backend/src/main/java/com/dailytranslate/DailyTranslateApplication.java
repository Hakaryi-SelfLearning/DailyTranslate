package com.dailytranslate;

import com.dailytranslate.auth.service.AuthService;
import com.dailytranslate.common.config.DatabaseInitializer;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.annotation.Bean;

@SpringBootApplication
public class DailyTranslateApplication {
    public static void main(String[] args) {
        SpringApplication.run(DailyTranslateApplication.class, args);
    }

    @Bean
    ApplicationRunner bootstrapAdminRunner(DatabaseInitializer databaseInitializer, AuthService authService) {
        return args -> {
            // Parameter guarantees schema initialization runs before bootstrapping admin
            if (databaseInitializer != null) {
                authService.bootstrapAdminFromEnv();
                databaseInitializer.seedAdminFromResource("local-admin");
            }
        };
    }
}
